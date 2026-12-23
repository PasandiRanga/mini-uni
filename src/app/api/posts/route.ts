export const dynamic = 'force-dynamic';
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { offeringPriceError, slotsWithSeats } from "@/lib/seats";
import { storeImage } from "@/lib/blob";
import { isGoogleConfigured } from "@/lib/googleCalendar";

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const type = searchParams.get("type");
        const subject = searchParams.get("subject");
        // `userId` filters by any author; `teacherId` is the older alias for it.
        const authorId = searchParams.get("userId") || searchParams.get("teacherId");

        const where: any = { isActive: true };
        if (type) where.type = type;
        if (subject) where.subject = subject;
        if (authorId) where.userId = authorId;

        // Optional: a signed-in viewer also learns which posts they've liked.
        const { getSessionFromRequest } = await import("@/lib/auth");
        const session = await getSessionFromRequest(request);
        const viewerId: string | undefined = session?.sub;

        // Classes only go public once their teacher is approved (this also hides
        // any posted before approval was required). Student requests always
        // show, and a teacher still sees their own posts.
        if (!(authorId && authorId === viewerId)) {
            where.OR = [
                { type: { not: "TEACHER_OFFERING" } },
                { user: { teacherProfile: { verificationStatus: "APPROVED" } } },
            ];
        }

        const posts = await prisma.post.findMany({
            where,
            orderBy: { createdAt: "desc" },
            include: {
                user: {
                    select: { id: true, firstName: true, lastName: true, role: true },
                },
                timeSlots: slotsWithSeats,
                _count: { select: { likes: true } },
                ...(viewerId ? { likes: { where: { userId: viewerId }, select: { id: true } } } : {}),
            },
            take: 50,
        });

        return NextResponse.json(
            posts.map(({ likes, _count, ...post }: any) => ({
                ...post,
                likeCount: _count.likes,
                likedByMe: Boolean(likes?.length),
            }))
        );
    } catch (error) {
        console.error("Error fetching posts:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}

export async function POST(request: Request) {
    // To be implemented in separate route or shared if preferred.
    // NestJS uses the same path for GET and POST.
    // Next.js also supports this in route.ts
    return await createPost(request);
}

async function createPost(request: Request) {
    const { getSessionFromRequest } = await import("@/lib/auth");
    const session = await getSessionFromRequest(request);

    if (!session || !session.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const data = await request.json();
        const userId = session.sub;
        const role = session.role;

        // Infer post type
        let inferredType: string;
        if (role === "STUDENT") inferredType = "STUDENT_REQUEST";
        else if (role === "TEACHER") inferredType = "TEACHER_OFFERING";
        else inferredType = data.type || "STUDENT_REQUEST";

        // If teacher is creating an offering, ensure verified and capture their currency
        let teacherCurrency = "LKR";
        if (role === "TEACHER" && inferredType === "TEACHER_OFFERING") {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { currency: true, teacherProfile: { select: { verificationStatus: true } } },
            });
            if (!user?.teacherProfile || user.teacherProfile.verificationStatus !== "APPROVED") {
                return NextResponse.json({ error: "Your teacher profile is awaiting admin approval. You can post classes once it's approved.", code: "TEACHER_NOT_APPROVED" }, { status: 403 });
            }
            teacherCurrency = user.currency || "LKR";

            // Every booked class gets a Google Meet link from the teacher's own
            // calendar, so a class can only be posted once Google Calendar is
            // connected. (Skipped when Google isn't configured for this
            // deployment, since connecting would be impossible.)
            if (isGoogleConfigured()) {
                const googleAccount = await prisma.googleAccount.findUnique({
                    where: { userId },
                    select: { id: true },
                });
                if (!googleAccount) {
                    return NextResponse.json(
                        { error: "Connect Google Calendar before posting a class, so every booking gets a Meet link.", code: "CALENDAR_NOT_CONNECTED" },
                        { status: 403 }
                    );
                }
            }
        }

        // Sanitize payload
        const payload: any = {
            userId,
            type: inferredType as any,
            title: data.title,
            description: data.description,
            subject: data.subject,
            isActive: true,
        };

        if (inferredType === "STUDENT_REQUEST") {
            payload.grade = data.grade || null;
            payload.syllabus = data.syllabus || null;
            // The student's willing hourly rate, shown to teachers as a guide.
            payload.ratePerHour = data.ratePerHour != null ? Number(data.ratePerHour) : null;
            const student = await prisma.user.findUnique({ where: { id: userId }, select: { currency: true } });
            payload.currency = student?.currency || "LKR";
        } else {
            payload.grade = data.grade || null;
            payload.fee = data.fee != null ? Number(data.fee) : null;
            payload.ratePerHour = data.ratePerHour != null ? Number(data.ratePerHour) : null;
            payload.experience = data.experience != null ? Number(data.experience) : null;
            payload.currency = teacherCurrency;
            payload.thumbnailUrl = await storeImage(data.thumbnailUrl, `thumbnails/${userId}`);
            payload.maxStudents = data.maxStudents != null ? Number(data.maxStudents) : null;
            const offersGroup = Array.isArray(data.classTypes) && data.classTypes.includes("GROUP");
            payload.groupRatePerHour = offersGroup && data.groupRatePerHour != null ? Number(data.groupRatePerHour) : null;
            payload.groupFee = offersGroup && data.groupFee != null ? Number(data.groupFee) : null;
            if (Array.isArray(data.classTypes) && data.classTypes.length > 0) {
                const valid = ["INDIVIDUAL", "GROUP", "MASS"];
                payload.classTypes = data.classTypes.filter((t: string) => valid.includes(t));
            }
        }

        if (inferredType === "TEACHER_OFFERING") {
            const priceError = offeringPriceError(payload);
            if (priceError) return NextResponse.json({ error: priceError, code: "INVALID_PRICE" }, { status: 400 });
        }

        const post = await prisma.post.create({ data: payload });

        // Handle timeslots. A teacher offering's slots are bookable classes; a
        // student request's slots are the times the student is available, which a
        // teacher picks one of when replying.
        if (Array.isArray(data.availabilitySlots)) {
            for (const slot of data.availabilitySlots) {
                if (slot.start && slot.end) {
                    await prisma.timeSlot.create({
                        data: {
                            postId: post.id,
                            startTime: new Date(slot.start),
                            endTime: new Date(slot.end)
                        }
                    });
                }
            }
        }

        return NextResponse.json(post, { status: 201 });
    } catch (error: any) {
        console.error("Error creating post:", error);
        return NextResponse.json({ error: error.message || "Failed to create post" }, { status: 400 });
    }
}
