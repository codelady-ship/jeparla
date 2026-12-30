import type { LocalizedText } from "./api";

/** The guided WhatsApp message (#361). Mirrors the backend package `az.jeparla.contact`. */
export type PromptOption = { id: number; label: LocalizedText };

export type ContactPrompt = {
  id: number;
  title: LocalizedText;
  /** The size guide is linked under it. */
  sizeGuide: boolean;
  options: PromptOption[];
};

export type AdminPrompt = ContactPrompt & {
  /** Null: for every product; a category covers its subcategories too. */
  categoryId: number | null;
  /** The answer suggested to stores. */
  reply: LocalizedText;
  preciousOnly: boolean;
  sortOrder: number;
  active: boolean;
};

export type StorePrompt = {
  id: number;
  title: LocalizedText;
  clicks: number;
  answers: { label: LocalizedText; clicks: number }[];
  suggestion: LocalizedText;
  /** The store's own text; null while it uses the suggestion. */
  reply: string | null;
};

/** What the product page gets when the window opens: one language, with its texts. */
export type GuidedMessage = {
  labels: Record<"title" | "text" | "sizeGuide" | "send" | "close", string>;
  prompts: {
    id: number;
    title: string;
    sizeGuide: boolean;
    options: { id: number; label: string }[];
  }[];
};
