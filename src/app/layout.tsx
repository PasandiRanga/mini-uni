import type { Metadata } from "next";
// Poppins is bundled with the app (self-hosted), not fetched from Google at
// page load: no render-blocking third-party request, and it works offline.
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "@fontsource/poppins/400-italic.css";
import "@fontsource/poppins/500-italic.css";
import "@fontsource/poppins/600-italic.css";
import "@/index.css";
import { Providers } from "./providers";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { SITE_URL, SITE_NAME, SITE_DESCRIPTION, organizationJsonLd, websiteJsonLd } from "@/lib/seo";

const TITLE = "MiniUni - Find Verified Teachers & Learn Online in Sri Lanka";

export const metadata: Metadata = {
    // Resolves canonical, Open Graph and icon URLs against the real domain.
    metadataBase: new URL(SITE_URL),
    title: {
        default: TITLE,
        template: "%s | MiniUni",
    },
    description: SITE_DESCRIPTION,
    applicationName: SITE_NAME,
    keywords: ["MiniUni", "tutoring Sri Lanka", "online classes", "find teachers", "private tuition", "learn online", "verified teachers", "online tuition"],
    alternates: {
        canonical: "/",
    },
    openGraph: {
        title: TITLE,
        description: SITE_DESCRIPTION,
        url: SITE_URL,
        siteName: SITE_NAME,
        locale: "en_LK",
        type: "website",
        images: [{ url: `${SITE_URL}/og.png`, width: 1200, height: 630, alt: "MiniUni" }],
    },
    twitter: {
        card: "summary_large_image",
        title: TITLE,
        description: SITE_DESCRIPTION,
        site: "@miniuni",
        images: [`${SITE_URL}/og.png`],
    },
    robots: {
        index: true,
        follow: true,
        googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
        },
    },
    icons: {
        icon: [
            { url: "/favicon.ico", sizes: "48x48" },
            { url: "/icon.svg", type: "image/svg+xml" },
        ],
        apple: "/apple-icon.png",
    },
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en" suppressHydrationWarning>
            <body>
                <Providers>
                    {children}
                    <Toaster />
                    <Sonner />
                </Providers>
                {/* Brand entity for search: drives the logo in search features. */}
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
                />
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
                />
            </body>
        </html>
    );
}
