import { Link } from "@/i18n/navigation";
import { cn } from "cn";

export type ChatLink = {
  id: number;
  href: string;
  name: string;
  /** The time of the last message, as text. */
  at: string;
  text?: string | null;
};

/** The conversations beside the open one. */
export function ChatLinks({
  label,
  links,
  current,
}: {
  label: string;
  links: ChatLink[];
  current: number;
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-col divide-y overflow-hidden rounded-lg border bg-card">
        {links.map((c) => (
          <li key={c.id}>
            {/* Not prefetched: every opened chat is written to the audit log. */}
            <Link
              href={c.href}
              prefetch={false}
              aria-current={c.id === current ? "page" : undefined}
              className={cn(
                "flex min-h-11 flex-col gap-0.5 border-l-4 px-4 py-3 wrap-anywhere outline-none hover:bg-muted focus-visible:inset-ring-2 focus-visible:inset-ring-ring/50",
                c.id === current ? "border-l-gold bg-muted" : "border-l-transparent",
              )}
            >
              <span className="font-medium">{c.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{c.at}</span>
              {c.text && <span className="line-clamp-2 text-sm">{c.text}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
