import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { offeringPriceError, slotsWithSeats } from "@/lib/seats";
import { deleteImage, storeImage } from "@/lib/blob";
import { getSessionFromRequest } from "@/lib/auth";

export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    try {
        const session = await getSessionFromRequest(request);
        const viewerId: string | undefined = session?.sub;
        const post = await prisma.post.findUnique({
            where: { id: params.id },
            include: {
                timeSlots: { ...slotsWithSeats, orderBy: { startTime: "asc" } },
                // Public fields only: the full row carries the password and OTP hashes.
                user: { select: { id: true, firstName: true, lastName: true, role: true } },
                _count: { select: { likes: true } },
                ...(viewerId ? { likes: { where: { userId: viewerId }, select: { id: true } } } : {}),
            },
        });

        if (!post) {
            return NextResponse.json({ error: "Post not found" }, { status: 404 });
        }

        const { likes, _count, ...rest } = post as typeof post & { likes?: { id: string }[] };
        return NextResponse.json({
            ...rest,
            likeCount: _count.likes,
            likedByMe: Boolean(likes?.length),
        });
    } catch (error) {
        console.error("Error fetching post:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}

export async function PUT(request: Request, props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const postId = params.id;
        const userId = session.sub;
        const role = session.role;

        const existing = await prisma.post.findUnique({ where: { id: postId } });
        if (!existing) {
            return NextResponse.json({ error: "Post not found" }, { status: 404 });
        }
        if (existing.userId !== userId) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        if (role === "TEACHER") {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                include: { teacherProfile: { select: { verificationStatus: true } } },
            });
            if (!user?.teacherProfile || user.teacherProfile.verificationStatus !== "APPROVED") {
                return NextResponse.json({ error: "Your teacher profile is awaiting admin approval. You can edit classes once it's approved.", code: "TEACHER_NOT_APPROVED" }, { status: 403 });
            }
        }

        // A class that has already taken place can't be edited: once every
        // scheduled slot has started, the post is in the past and locked.
        const scheduled = await prisma.timeSlot.findMany({
            where: { postId },
            select: { startTime: true },
        });
        if (scheduled.length > 0 && !scheduled.some((s) => s.startTime.getTime() > Date.now())) {
            return NextResponse.json(
                { error: "This class has already taken place and can no longer be edited.", code: "CLASS_IN_PAST" },
                { status: 400 }
            );
        }

        const data = await request.json();

        // Only persist real Post columns : the client also sends helper fields
        // (availabilitySlots, durationMin, …) that are not scalar columns.
        const updateData: any = {
            title: data.title,
            description: data.description,
            subject: data.subject,
        };

        if (existing.type === "STUDENT_REQUEST") {
            updateData.grade = data.grade ?? null;
            updateData.syllabus = data.syllabus ?? null;
        } else {
            updateData.grade = data.grade || null;
            updateData.fee = data.fee != null ? Number(data.fee) : null;
            updateData.ratePerHour = data.ratePerHour != null ? Number(data.ratePerHour) : null;
            updateData.thumbnailUrl = await storeImage(data.thumbnailUrl, `thumbnails/${userId}`);
            updateData.maxStudents = data.maxStudents != null ? Number(data.maxStudents) : null;
            const offersGroup = Array.isArray(data.classTypes)
                ? data.classTypes.includes("GROUP")
                : existing.classTypes.includes("GROUP");
            updateData.groupRatePerHour = offersGroup && data.groupRatePerHour != null ? Number(data.groupRatePerHour) : null;
            updateData.groupFee = offersGroup && data.groupFee != null ? Number(data.groupFee) : null;
            if (Array.isArray(data.classTypes)) {
                const valid = ["INDIVIDUAL", "GROUP", "MASS"];
                updateData.classTypes = data.classTypes.filter((t: string) => valid.includes(t));
            }
        }

        if (existing.type === "TEACHER_OFFERING") {
            const priceError = offeringPriceError(updateData);
            if (priceError) return NextResponse.json({ error: priceError, code: "INVALID_PRICE" }, { status: 400 });
        }

        const updated = await prisma.post.update({
            where: { id: postId },
            data: updateData,
        });

        // A replaced or removed thumbnail leaves its old file behind; clean it up.
        if (existing.thumbnailUrl && existing.thumbnailUrl !== updated.thumbnailUrl) {
            await deleteImage(existing.thumbnailUrl);
        }

        // Replace availability for teacher offerings. Only slots nobody has ever
        // booked are swapped out: deleting a slot cascades to its bookings, and a
        // group slot with seats taken is still AVAILABLE while it has room.
        if (existing.type === "TEACHER_OFFERING" && Array.isArray(data.availabilitySlots)) {
            await prisma.timeSlot.deleteMany({ where: { postId, status: "AVAILABLE", bookings: { none: {} } } });
            const kept = await prisma.timeSlot.findMany({ where: { postId }, select: { startTime: true, endTime: true } });
            const isKept = (start: Date, end: Date) =>
                kept.some((k) => k.startTime.getTime() === start.getTime() && k.endTime.getTime() === end.getTime());
            for (const slot of data.availabilitySlots) {
                // Never add a slot in the past : a class can only be scheduled ahead.
                const startsInFuture = slot.start && new Date(slot.start).getTime() > Date.now();
                if (slot.start && slot.end && startsInFuture && !isKept(new Date(slot.start), new Date(slot.end))) {
                    await prisma.timeSlot.create({
                        data: { postId, startTime: new Date(slot.start), endTime: new Date(slot.end) },
                    });
                }
            }
        }

        return NextResponse.json(updated);
    } catch (error: any) {
        console.error("Error updating post:", error);
        return NextResponse.json({ error: error.message || "Failed to update post" }, { status: 400 });
    }
}

export async function DELETE(request: Request, props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const postId = params.id;
        const userId = session.sub;

        const existing = await prisma.post.findUnique({ where: { id: postId } });
        if (!existing || existing.userId !== userId) {
            return NextResponse.json({ error: "Not found or forbidden" }, { status: 403 });
        }

        // A class that has already started is locked: it may carry bookings,
        // payments and settlements, so it stays on record and can't be deleted.
        // Mirrors the PUT guard. Posts with no slots (e.g. requests) stay deletable.
        const scheduled = await prisma.timeSlot.findMany({
            where: { postId },
            select: { startTime: true },
        });
        if (scheduled.length > 0 && !scheduled.some((s) => s.startTime.getTime() > Date.now())) {
            return NextResponse.json(
                { error: "This class has already taken place and can no longer be deleted.", code: "CLASS_IN_PAST" },
                { status: 400 }
            );
        }

        await prisma.post.update({
            where: { id: postId },
            data: { isActive: false },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Error deleting post:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
