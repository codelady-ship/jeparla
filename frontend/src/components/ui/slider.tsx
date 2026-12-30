import { cn } from "cn";

/**
 * Vertical one-value slider: up is more. The browser's own range input, so keyboard, touch and screen readers are
 * built in; Base UI's slider put 1.5 KB more into the first load of the product page, over its script budget. The
 * knob is 28px, the touch area 44px wide.
 */
function Slider({
  className,
  label,
  valueText,
  value,
  onValueChange,
  ...props
}: {
  className?: string;
  label: string;
  /** What a screen reader says for the value. */
  valueText: (value: number) => string;
  value: number;
  onValueChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
}) {
  return (
    <input
      type="range"
      data-slot="slider"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuetext={valueText(value)}
      value={value}
      onChange={(e) => onValueChange(Number(e.target.value))}
      className={cn(
        "m-0 block h-full w-11 cursor-grab touch-none appearance-none bg-transparent outline-none [direction:rtl] [writing-mode:vertical-lr] active:cursor-grabbing",
        // The line, behind the knob.
        "bg-linear-to-b from-foreground/40 to-foreground/40 bg-size-[4px_100%] bg-center bg-no-repeat",
        "[&::-webkit-slider-runnable-track]:h-full [&::-webkit-slider-runnable-track]:w-11",
        "[&::-webkit-slider-thumb]:ml-2 [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-background [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:shadow-md",
        "[&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:size-7 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-background [&::-moz-range-thumb]:bg-primary",
        "focus-visible:[&::-moz-range-thumb]:ring-[3px] focus-visible:[&::-moz-range-thumb]:ring-ring focus-visible:[&::-webkit-slider-thumb]:ring-[3px] focus-visible:[&::-webkit-slider-thumb]:ring-ring",
        className,
      )}
      {...props}
    />
  );
}

export { Slider };
