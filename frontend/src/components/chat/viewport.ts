import type { Viewport } from "next";

/**
 * For every full-screen chat page: Android makes the page smaller when the keyboard opens (iOS is handled in ChatFrame),
 * and "cover" gives the safe areas of a phone with a notch, which the frame leaves free.
 */
export const chatViewport: Viewport = {
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
};
