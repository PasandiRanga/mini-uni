export const dynamic = 'force-dynamic';
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

/**
 * One student's public profile: name, the level and subjects they're after, and
 * how many classes they've completed. No rating or approval — students aren't
 * rated. Their request posts are fetched separately via /api/posts?userId=.
 */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    try {
        const { id } = params;

        const student = await prisma.user.findUnique({
            where: { id },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                role: true,
                isActive: true,
                studentProfile: { select: { grade: true, interests: true } },
            },
        });

        if (!student || student.role !== "STUDENT" || !student.isActive) {
            return NextResponse.json({ error: "Student not found" }, { status: 404 });
        }

        const classesTaken = await prisma.booking.count({
            where: { studentId: student.id, status: "COMPLETED" },
        });

        return NextResponse.json({
            id: student.id,
            firstName: student.firstName,
            lastName: student.lastName,
            grade: student.studentProfile?.grade ?? null,
            interests: student.studentProfile?.interests ?? [],
            classesTaken,
        });
    } catch (error) {
        console.error("Error fetching student profile:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
