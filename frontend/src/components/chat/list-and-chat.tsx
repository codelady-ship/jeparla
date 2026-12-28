import type { ReactNode } from "react";
import { cn } from "cn";

/** A list of conversations and one of them: side by side on a wide screen, one after the other on a phone. */
export function ListAndChat({
  list,
  open,
  children,
}: {
  list: ReactNode;
  /** A conversation is open: a phone shows it without the list. */
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-list-and-chat=""
      className="flex flex-col gap-10 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-6 xl:grid-cols-[24rem_minmax(0,1fr)] xl:gap-8"
    >
      {/* The negative margin leaves room for the focus rings. */}
      <div
        className={cn(
          "min-w-0 lg:sticky lg:top-20 lg:-m-1 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:p-1",
          open && "hidden lg:block",
        )}
      >
        {list}
      </div>
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
    </div>
  );
}
