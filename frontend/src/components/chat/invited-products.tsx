"use client";

import { ImageOff } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatGrams, formatPrice } from "@/lib/money";
import type { InvitedProduct } from "@/types/sample";
import type { SellerKind } from "@/types/api";

/** More would push the question of the chat far down on a phone. */
const FIRST = 3;

/** What the chat will ask about a product after the sign-up, as `missingFields` has it. */
export function missingOf(p: InvitedProduct, kind: SellerKind) {
  const fashion = p.material !== null || (kind === "FASHION" && !p.metal);
  return [
    ...(p.ownPhoto ? [] : (["photo"] as const)),
    ...(p.categorySlug ? [] : (["category"] as const)),
    ...(p.metal || p.material ? [] : [fashion ? ("material" as const) : ("metal" as const)]),
    ...(fashion || p.fineness ? [] : (["fineness"] as const)),
    ...(fashion || p.weightGrams ? [] : (["weight"] as const)),
    ...(p.price ? [] : (["price"] as const)),
  ];
}

/** The products a take-over link brings (#735), with what is known of each and what the store has to add. */
export function InvitedProducts({
  products,
  sellerKind,
}: {
  products: InvitedProduct[];
  sellerKind: SellerKind;
}) {
  const t = useTranslations("Chat");
  const tp = useTranslations("Product");
  const locale = useLocale();
  const [all, setAll] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y">
        {(all ? products : products.slice(0, FIRST)).map((p) => {
          const known = [
            p.metal && [tp(`metal.${p.metal}`), p.fineness].filter(Boolean).join(" "),
            p.material && tp(`material.${p.material}`),
            p.weightGrams && formatGrams(p.weightGrams, locale),
            p.size && `${t("field.size")} ${p.size}`,
            p.price && formatPrice(p.price.amount, locale),
          ].filter(Boolean);
          const missing = missingOf(p, sellerKind);
          return (
            <li key={p.ref} className="flex gap-3 py-2.5">
              {p.image ? (
                <Image
                  src={p.image.url}
                  alt=""
                  width={64}
                  height={64}
                  className="size-16 shrink-0 rounded-lg border object-cover"
                />
              ) : (
                <span className="flex size-16 shrink-0 items-center justify-center rounded-lg border bg-muted text-muted-foreground">
                  <ImageOff aria-hidden className="size-5" />
                </span>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                <p className="font-medium break-words">
                  {p.name[locale as keyof typeof p.name] || p.name.az}
                </p>
                {known.length > 0 && <p className="text-muted-foreground">{known.join(", ")}</p>}
                <p className={missing.length ? "text-gold-text" : "text-success"}>
                  {missing.length
                    ? t("signup.sample.missing", {
                        fields: missing
                          .map((f) =>
                            f === "photo"
                              ? t("signup.sample.ownPhoto")
                              : t(`field.${f}`).toLocaleLowerCase(locale),
                          )
                          .join(", "),
                      })
                    : t("card.complete")}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {!all && products.length > FIRST && (
        <Button type="button" variant="outline" className="h-11" onClick={() => setAll(true)}>
          {t("signup.sample.all", { count: products.length })}
        </Button>
      )}
    </div>
  );
}
