"use client";

import { BellRing } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { preload, useChunk } from "@/lib/use-chunk";
import type { Money } from "@/types/api";
import type { PriceAlertLabels } from "./price-alert-dialog";

const load = () => import("./price-alert-dialog");

/**
 * The "tell me when the price drops" button (#359). The dialog (form, sign-in prompt, price
 * parsing) is its own chunk, loaded when the button is pointed at, focused or pressed, so the
 * product page does not ship it with the first load (script budget).
 */
export function PriceAlertButton(props: {
  productId: number;
  slug: string;
  price: Money;
  labels: PriceAlertLabels;
}) {
  const [armed, setArmed] = useState(false);
  const { chunk, request } = useChunk(load);
  const open = async () => {
    setArmed(true);
    if (!(await request())) setArmed(false);
  };
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="self-start pointer-coarse:h-11"
      aria-haspopup="dialog"
      onPointerEnter={() => preload(load)}
      onPointerDown={() => preload(load)}
      onFocus={() => preload(load)}
      onClick={open}
    >
      <BellRing aria-hidden />
      {props.labels.open}
    </Button>
  );
  if (!armed || !chunk) return button;
  const Dialog = chunk.PriceAlertDialog;
  return <Dialog {...props} defaultOpen />;
}
