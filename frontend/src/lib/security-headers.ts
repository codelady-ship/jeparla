/**
 * Response headers of every page and route (next.config.ts), not of the built script and style files. The policy holds only the directives that need no
 * list of script sources: no other site may frame Jeparla, and injected markup cannot load a plugin, move relative
 * links to another host or post a form elsewhere. Scripts are not limited: Next.js writes inline ones without a
 * nonce on prerendered pages.
 */
export const SECURITY_HEADERS = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Location is asked for by "near me" only; photos come from a file input, which needs no permission.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
];

/** Pages opened from a link with a one-time token (#131): the URL never leaves in a Referer. */
export const TOKEN_PAGES = ["reset-password", "verify-email"];

/**
 * The built files only get `nosniff`: the other headers mean nothing on a script or a style, and repeated on every
 * file of a product page they took it over the 250 KB script budget.
 */
const STATIC_FILES = "_next/static/";

/** All rules. Next.js lets a later rule replace the same header, so the token pages come last. */
export function securityHeaderRules() {
  return [
    { source: `/((?!${STATIC_FILES}).*)`, headers: SECURITY_HEADERS },
    {
      source: `/${STATIC_FILES}:path*`,
      headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
    },
    // An SVG file: its route sets this policy too, but a header from here wins over the route's own.
    {
      source: "/api/merchant/share/qr",
      headers: [
        {
          key: "Content-Security-Policy",
          value: "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        },
      ],
    },
    ...TOKEN_PAGES.map((page) => ({
      source: `/:locale(az|en|ru)/${page}`,
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    })),
  ];
}
