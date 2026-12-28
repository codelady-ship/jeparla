"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SelectField } from "@/components/sell/fields";
import { Input } from "@/components/ui/input";
import { normalizeQuery } from "@/lib/search/normalize";
import type { FashionMaterial } from "@/types/api";
import { MATERIAL_GROUPS } from "@/types/merchant";

/** The material of a bijouterie piece (#640): about 50 in groups, with a search that narrows the list. */
export function MaterialField({
  id,
  value,
  onChange,
  label,
  placeholder,
  error,
  hint,
}: {
  id: string;
  value: FashionMaterial | "";
  onChange: (value: FashionMaterial | "") => void;
  label: string;
  placeholder: string;
  error?: string;
  hint?: string;
}) {
  const t = useTranslations("Product");
  const [query, setQuery] = useState("");
  const needle = normalizeQuery(query);
  const found = MATERIAL_GROUPS.map(({ group, materials }) => ({
    label: t(`materialGroup.${group}`),
    options: (materials as readonly FashionMaterial[])
      .map((m) => ({ value: m, label: t(`material.${m}`) }))
      .filter((o) => normalizeQuery(o.label).includes(needle)),
  })).filter((g) => g.options.length > 0);
  // The chosen one stays in the list whatever is typed, so the field never shows another value.
  const hidden = value !== "" && !found.some((g) => g.options.some((o) => o.value === value));
  return (
    <div className="flex flex-col gap-2">
      <SelectField
        id={id}
        label={label}
        placeholder={placeholder}
        options={hidden ? [{ value, label: t(`material.${value}`) }] : []}
        groups={found}
        value={value}
        onChange={(e) => onChange(e.target.value as FashionMaterial | "")}
        error={error}
        hint={hint}
      />
      <Input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Enter takes the only match and never sends the form.
          if (e.key !== "Enter") return;
          e.preventDefault();
          const all = found.flatMap((g) => g.options);
          if (needle && all.length === 1) onChange(all[0].value);
        }}
        aria-label={t("materialSearch")}
        placeholder={t("materialSearch")}
        className="h-11"
      />
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {found.length === 0 ? t("materialNone") : ""}
      </p>
    </div>
  );
}
