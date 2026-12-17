/** The site's public address (production unless NEXT_PUBLIC_SITE_URL says otherwise), with no trailing slash. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://personastudio.amplify.app").replace(/\/+$/, "");
