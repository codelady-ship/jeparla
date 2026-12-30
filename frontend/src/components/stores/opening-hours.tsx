import { Clock } from "lucide-react";
import { formatOpeningHours } from "@/lib/opening-hours";

/** The hours of a store, a line for each rule. */
export function OpeningHours({ value, locale }: { value: string; locale: string }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
      <ul>
        {formatOpeningHours(value, locale).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
