import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            {
                userAgent: "*",
                allow: "/",
                // Keep private, authed and API surfaces out of the index.
                disallow: [
                    "/api/",
                    "/admin",
                    "/teacher/dashboard",
                    "/teacher/onboarding",
                    "/teacher/profile-completion",
                    "/student/dashboard",
                    "/post/create",
                    "/post/mine",
                    "/auth/complete",
                    "/verify-email",
                    "/reset-password",
                    "/forgot-password",
                ],
            },
        ],
        sitemap: `${SITE_URL}/sitemap.xml`,
        host: SITE_URL,
    };
}
