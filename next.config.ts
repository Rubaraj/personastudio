import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/** The origin (scheme://host:port) of a URL setting, or nothing if it isn't set. */
function origin(url: string | undefined) {
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
}

/**
 * Content Security Policy: where this site's pages may load from and connect to. Without
 * nonces (they need every page rendered per request, which partial prerendering rules out),
 * so inline scripts stay allowed; everything else is our own site, plus exactly what the
 * browser talks to:
 * - the voice relay: a signed WebSocket to Bedrock AgentCore in us-east-1 (on a laptop, the
 *   local relay instead);
 * - the Amplify backend, for "Continue with GitHub" only (the browser client finishes the
 *   sign-in there).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  [
    "connect-src 'self'",
    "wss://bedrock-agentcore.us-east-1.amazonaws.com",
    origin(process.env.AMPLIFY_BACKEND_URL),
    origin(process.env.RELAY_LOCAL_URL),
  ]
    .filter(Boolean)
    .join(" "),
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          // No other site may show ours in a frame (older browsers; CSP frame-ancestors is the modern rule).
          { key: "X-Frame-Options", value: "DENY" },
          // Other sites see only our address, never the page path (which can hold ids).
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // The microphone is for our own voice calls; nothing else is needed.
          { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
  /* config options here */
  cacheComponents: true,
  // The backend URL and publishable key are safe in browser code (they grant only what row level
  // security allows). Browser code uses them only for the "Sign in with GitHub" redirect.
  env: {
    NEXT_PUBLIC_AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL ?? "",
    NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "",
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
