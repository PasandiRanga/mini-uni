import type { MetadataRoute } from "next";
import prisma from "@/lib/prisma";
import { SITE_URL } from "@/lib/seo";

// Rebuild the sitemap hourly so new teacher pages get picked up.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const staticRoutes: MetadataRoute.Sitemap = [
        { url: `${SITE_URL}/`, changeFrequency: "daily", priority: 1.0 },
        { url: `${SITE_URL}/teachers`, changeFrequency: "daily", priority: 0.9 },
        { url: `${SITE_URL}/how-it-works`, changeFrequency: "monthly", priority: 0.7 },
        { url: `${SITE_URL}/auth`, changeFrequency: "yearly", priority: 0.5 },
        { url: `${SITE_URL}/signup`, changeFrequency: "yearly", priority: 0.5 },
        { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.3 },
        { url: `${SITE_URL}/terms`, changeFrequency: "yearly", priority: 0.3 },
    ];

    // Public, approved teacher profiles are the most valuable pages to index.
    // Runs server-side on Vercel; if the DB is unreachable (e.g. local build),
    // fall back to the static routes rather than failing the build.
    try {
        const teachers = await prisma.user.findMany({
            where: { role: "TEACHER", teacherProfile: { verificationStatus: "APPROVED" } },
            select: { id: true, updatedAt: true },
        });
        const teacherRoutes: MetadataRoute.Sitemap = teachers.map((t) => ({
            url: `${SITE_URL}/teachers/${t.id}`,
            lastModified: t.updatedAt,
            changeFrequency: "weekly",
            priority: 0.8,
        }));
        return [...staticRoutes, ...teacherRoutes];
    } catch {
        return staticRoutes;
    }
}
