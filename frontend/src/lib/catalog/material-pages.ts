import type { FashionMaterial, MaterialCount, MetalType } from "@/types/api";
import { FASHION_MATERIALS, MATERIAL_GROUPS, type MaterialGroup } from "@/types/merchant";
import { METALS } from "./filters";

/**
 * The address of each material's own page (#640), /materials/polad: the site's name of it in plain letters, the same in
 * all three languages, like the category addresses. "Digər material" is no material to search for and has no page.
 */
export const MATERIAL_SLUGS: Record<MetalType | Exclude<FashionMaterial, "OTHER">, string> = {
  GOLD: "qizil",
  SILVER: "gumus",
  PLATINUM: "platin",
  PALLADIUM: "palladium",
  STAINLESS_STEEL: "polad",
  TITANIUM: "titan",
  TUNGSTEN: "volfram",
  ALUMINIUM: "aluminium",
  COPPER: "mis",
  BRASS: "latun",
  BRONZE: "burunc",
  CUPRONICKEL: "melxior",
  COBALT_CHROME: "kobalt-xrom",
  IRON: "demir",
  METAL_ALLOY: "metal-erintisi",
  GOLD_PLATED: "qizil-suyu",
  ROSE_GOLD_PLATED: "cehrayi-qizil-suyu",
  SILVER_PLATED: "gumus-suyu",
  RHODIUM_PLATED: "rodium-ortuk",
  AGATE: "eqiq",
  AMETHYST: "ametist",
  TURQUOISE: "firuze",
  LAPIS_LAZULI: "lazurit",
  MALACHITE: "malaxit",
  JADE: "yesem",
  ONYX: "oniks",
  QUARTZ: "kvars",
  TIGER_EYE: "peleng-gozu",
  HEMATITE: "hematit",
  MOONSTONE: "ay-dasi",
  NATURAL_STONE: "tebii-das",
  PEARL: "mirvari",
  MOTHER_OF_PEARL: "sedef",
  AMBER: "kehreba",
  SHELL: "baliqqulagi",
  WOOD: "agac",
  LEATHER: "deri",
  FAUX_LEATHER: "suni-deri",
  TEXTILE: "parca",
  SILK: "ipek",
  CORD: "ip-ve-kordon",
  GLASS: "suse",
  CRYSTAL: "bullur",
  CERAMIC: "keramika",
  ENAMEL: "mina",
  RESIN: "qatran",
  POLYMER_CLAY: "polimer-gil",
  SILICONE: "silikon",
  BEADS: "muncuq",
  FAUX_PEARL: "suni-mirvari",
};

export type MaterialPage = { slug: string } & (
  | { metal: MetalType; material?: undefined; group: "PRECIOUS" }
  | { metal?: undefined; material: FashionMaterial; group: MaterialGroup }
);

const PAGES: MaterialPage[] = [
  ...METALS.map((metal) => ({ slug: MATERIAL_SLUGS[metal], metal, group: "PRECIOUS" as const })),
  ...FASHION_MATERIALS.flatMap((material) =>
    material === "OTHER"
      ? []
      : {
          slug: MATERIAL_SLUGS[material],
          material,
          group: MATERIAL_GROUPS.find((g) =>
            (g.materials as readonly FashionMaterial[]).includes(material),
          )!.group,
        },
  ),
];

export const materialPage = (slug: string) => PAGES.find((p) => p.slug === slug);

export const materialCount = (page: MaterialPage, counts: MaterialCount[]) =>
  counts.find((c) => (page.metal ? c.metal === page.metal : c.material === page.material))
    ?.productCount ?? 0;

/** The pages that have products, in the order of the groups. */
export const materialPagesWithProducts = (counts: MaterialCount[]) =>
  PAGES.filter((p) => materialCount(p, counts) > 0);
