import type { GuidedMessage } from "@/types/contact-prompts";

/** The chosen answers under the plain message of the product's WhatsApp link: "- Ring size: 17". */
export function guidedLink(
  href: string,
  prompts: GuidedMessage["prompts"],
  chosen: Record<number, number>,
): string {
  const lines = prompts.flatMap((p) => {
    const option = p.options.find((o) => o.id === chosen[p.id]);
    return option ? [`- ${p.title.replace(/[?:]\s*$/, "")}: ${option.label}`] : [];
  });
  if (lines.length === 0) return href;
  const url = new URL(href);
  const text = `${url.searchParams.get("text") ?? ""}\n${lines.join("\n")}`;
  return `${url.origin}${url.pathname}?text=${encodeURIComponent(text)}`;
}
