import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SHOW_AI_IMAGE_LABEL } from "@/lib/ai-label";

/** Says that a product's photo is AI-made, next to thumbnails too small to carry the mark (#457). */
export function AiImageBadge({
  image,
  label,
}: {
  image: { aiGenerated: boolean } | undefined;
  label: string;
}) {
  if (!SHOW_AI_IMAGE_LABEL || !image?.aiGenerated) return null;
  return (
    <Badge variant="secondary" className="self-start">
      <Sparkles aria-hidden />
      {label}
    </Badge>
  );
}
