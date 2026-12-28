"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "cn";

/** One-value slider; the thumb is 28px and its touch area, like the whole control, 44px wide. */
function Slider({
  className,
  label,
  valueText,
  ...props
}: Omit<SliderPrimitive.Root.Props<number>, "children" | "className"> & {
  className?: string;
  label: string;
  /** What a screen reader says for the value. */
  valueText: (value: number) => string;
}) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      thumbAlignment="edge"
      className={cn("data-[orientation=vertical]:h-full", className)}
      {...props}
    >
      <SliderPrimitive.Control
        data-slot="slider-control"
        className="flex touch-none items-center select-none data-[orientation=horizontal]:h-11 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-11 data-[orientation=vertical]:justify-center"
      >
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative rounded-full bg-foreground/40 data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1"
        >
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            aria-label={label}
            getAriaValueText={(_, value) => valueText(value)}
            className="block size-7 cursor-grab rounded-full border-2 border-background bg-primary shadow-md outline-none after:absolute after:-inset-2 after:content-[''] has-focus-visible:ring-[3px] has-focus-visible:ring-ring data-dragging:cursor-grabbing"
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
