import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { UserRole } from "@prisma/client";
import { encrypt } from "@/lib/auth";
import { sendEmail, buildNoticeEmail } from "@/lib/email";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordReset";

/** Sign-up can only create students and teachers; admins are made by hand. */
const SIGNUP_ROLES: string[] = [UserRole.STUDENT, UserRole.TEACHER];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const { firstName, lastName, phone, role } = body;
        const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body?.password === "string" ? body.password : "";

        // Basic validation
        if (!email || !password || !firstName || !lastName || !role) {
            return NextResponse.json(
                { error: "Missing required fields" },
                { status: 400 }
            );
        }

        if (!SIGNUP_ROLES.includes(role)) {
            return NextResponse.json({ error: "Choose student or teacher" }, { status: 400 });
        }
        if (!EMAIL_RE.test(email) || email.length > 254) {
            return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
        }
        if (password.length < MIN_PASSWORD_LENGTH) {
            return NextResponse.json({ error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters` }, { status: 400 });
        }

        // Check if user already exists
        const existingUser = await prisma.user.findFirst({
            where: { email: { equals: email, mode: "insensitive" } },
            select: { id: true },
        });

        if (existingUser) {
            return NextResponse.json(
                { error: "User with this email already exists" },
                { status: 409 }
            );
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Create user
        const user = await prisma.user.create({
            data: {
                email,
                password: hashedPassword,
                firstName,
                lastName,
                phone,
                role: role as UserRole,
                isActive: true,
                ...(role === UserRole.TEACHER && {
                    teacherProfile: {
                        create: {
                            verificationStatus: "PENDING",
                        },
                    },
                }),
                ...(role === UserRole.STUDENT && {
                    studentProfile: {
                        create: {},
                    },
                }),
            },
            select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                phone: true,
                role: true,
                isActive: true,
                createdAt: true,
            },
        });

        // Welcome email : best-effort, never blocks sign-up.
        try {
            const origin = new URL(request.url).origin;
            const dash = user.role === UserRole.TEACHER ? "teacher" : "student";
            await sendEmail({
                to: user.email,
                ...buildNoticeEmail({
                    subject: "Welcome to MiniUni",
                    heading: `Welcome, ${user.firstName}!`,
                    body:
                        user.role === UserRole.TEACHER
                            ? "Your account is ready. Verify your email, then complete your teaching profile to start offering classes."
                            : "Your account is ready. Verify your email to start booking classes.",
                    link: `${origin}/${dash}/dashboard`,
                    cta: "Open MiniUni",
                }),
            });
        } catch (e) {
            console.error("Failed to send welcome email:", e);
        }

        // Issue session immediately so the user lands signed-in after sign-up
        const token = await encrypt({
            sub: user.id,
            role: user.role,
        });

        const response = NextResponse.json({ user, token }, { status: 201 });

        response.cookies.set("token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 60 * 60 * 24, // 1 day
            path: "/",
        });

        return response;
    } catch (error: any) {
        console.error("Registration error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
