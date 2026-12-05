export const dynamic = 'force-dynamic';
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

/**
 * The public student directory: active students, with the subjects and level
 * they're after (from their profile), how many open requests they have, and how
 * many classes they've completed. Students aren't rated or approved, so the
 * listing is lighter than the teacher one. Shared by Explore's Students tab.
 */
export async function GET() {
    try {
        const students = await prisma.user.findMany({
            where: { role: "STUDENT", isActive: true },
            // Public listing: no email or other contact details.
            select: {
                id: true,
                firstName: true,
                lastName: true,
                studentProfile: { select: { grade: true, interests: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 50,
        });

        const ids = students.map((s) => s.id);

        // Open requests (active student posts) and completed classes, per student.
        const [openReqGroups, completedGroups] = await Promise.all([
            prisma.post.groupBy({
                by: ["userId"],
                where: { userId: { in: ids }, type: "STUDENT_REQUEST", isActive: true },
                _count: { _all: true },
            }),
            prisma.booking.groupBy({
                by: ["studentId"],
                where: { studentId: { in: ids }, status: "COMPLETED" },
                _count: { _all: true },
            }),
        ]);

        const openByUser = new Map(openReqGroups.map((g) => [g.userId, g._count._all]));
        const doneByUser = new Map(completedGroups.map((g) => [g.studentId, g._count._all]));

        const list = students.map((s) => ({
            id: s.id,
            firstName: s.firstName,
            lastName: s.lastName,
            grade: s.studentProfile?.grade ?? null,
            interests: s.studentProfile?.interests ?? [],
            openRequests: openByUser.get(s.id) ?? 0,
            classesTaken: doneByUser.get(s.id) ?? 0,
        }));

        // Most active first: students with open requests, then the busiest learners.
        list.sort((a, b) => {
            if (b.openRequests !== a.openRequests) return b.openRequests - a.openRequests;
            return b.classesTaken - a.classesTaken;
        });

        return NextResponse.json(list);
    } catch (error) {
        console.error("Error fetching students:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
