import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { METALS, offeredMaterials } from "@/lib/catalog/filters";
import { MATERIAL_SLUGS } from "@/lib/catalog/material-pages";
import type { MaterialCount } from "@/types/api";

/**
 * The catalog by material (#640): precious metals first, then bijouterie materials in their groups. Only what has
 * products is there, and a plated metal stands in its own group, never under gold or silver.
 */
export function MaterialLinks({ counts }: { counts: MaterialCount[] }) {
  const t = useTranslations("Product");
  const count = (key: string) => counts.find((c) => (c.metal ?? c.material) === key)?.productCount;
  const groups = [
    {
      group: "PRECIOUS" as const,
      links: METALS.filter((m) => count(m)).map((m) => ({
        key: m,
        label: t(`metal.${m}`),
        href: `/materials/${MATERIAL_SLUGS[m]}`,
      })),
    },
    ...offeredMaterials(counts).map((g) => ({
      group: g.group,
      links: g.materials.map((m) => ({
        key: m,
        label: t(`material.${m}`),
        href: m === "OTHER" ? "/products?material=OTHER" : `/materials/${MATERIAL_SLUGS[m]}`,
      })),
    })),
  ].filter((g) => g.links.length > 0);
  return (
    <dl className="flex flex-col gap-6">
      {groups.map((g) => (
        <div key={g.group} className="flex flex-col gap-2">
          <dt className="text-sm font-semibold">{t(`materialGroup.${g.group}`)}</dt>
          <dd className="flex flex-wrap gap-2">
            {g.links.map((l) => (
              <Link
                key={l.key}
                href={l.href}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border bg-card px-4 text-sm hover:bg-muted"
              >
                {l.label}
                <span className="text-muted-foreground tabular-nums">{count(l.key)}</span>
              </Link>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
