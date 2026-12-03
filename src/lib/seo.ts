/**
 * Central SEO configuration.
 *
 * SITE_URL is the one canonical origin Google should index. Set
 * NEXT_PUBLIC_SITE_URL in the environment to whichever host you redirect to
 * (apex vs. www must be consistent — pick one and 301 the other), otherwise it
 * falls back to the apex domain.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.miniuni.lk").replace(/\/$/, "");

export const SITE_NAME = "MiniUni";

export const SITE_DESCRIPTION =
    "MiniUni connects students in Sri Lanka with verified teachers. Post what you want to learn, find the right teacher, and book online classes with secure payments and video calls.";

/**
 * Organization structured data. Google uses the `logo` here to show the brand
 * logo in search features, so it must point at a crawlable raster image.
 * Add your real social/profile URLs to `sameAs` to help Google tie them to the
 * brand (leave entries out rather than guessing).
 */
export const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/logo.png`,
    description: SITE_DESCRIPTION,
    // sameAs: ["https://www.youtube.com/@miniuni", "https://www.facebook.com/..."],
};

export const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
};
