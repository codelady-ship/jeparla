/**
 * Whether buyers see an "AI" mark on product photos made or changed with AI. Off by the owner's
 * decision of 2026-12-21 (#503): such photos are shown like any other photo. The API still stores
 * `aiGenerated` on every photo, so turning this back on labels them all again. AI videos keep
 * their own label.
 */
export const SHOW_AI_IMAGE_LABEL = false;
