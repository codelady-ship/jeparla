import { Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

/**
 * Look of the header search button, shared by the light launcher and the dialog's own
 * trigger so nothing jumps when the dialog chunk takes over: an icon button on phones and
 * tablets, a quiet search field with its label on wide screens.
 */
export const SEARCH_TRIGGER = cn(
  buttonVariants({ variant: "ghost", size: "icon" }),
  // On touch screens the finger-size square wins over the field: a tablet has room for the icon
  // only, so its label is hidden there; from xl up the field is as wide as with a mouse.
  "xl:pointer-coarse:w-52",
  "lg:h-9 lg:w-44 lg:justify-start xl:w-52 lg:gap-2 lg:rounded-full lg:bg-muted lg:px-3.5 lg:text-sm lg:font-normal lg:text-muted-foreground",
  "lg:max-xl:pointer-coarse:justify-center lg:max-xl:pointer-coarse:px-0",
);

export function SearchTriggerContent({ label }: { label: string }) {
  return (
    <>
      <Search aria-hidden />
      <span aria-hidden className="hidden lg:inline lg:max-xl:pointer-coarse:hidden">
        {`${label}…`}
      </span>
    </>
  );
}
