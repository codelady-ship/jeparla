type Placed = { city?: string | null; branchCities?: string[] };

/** The cities to filter stores by: main addresses and branches (#485), each once, in the order of the language. */
export const citiesOf = (stores: readonly Placed[], locale: string): string[] =>
  [...new Set(stores.flatMap((s) => [s.city || [], s.branchCities ?? []].flat()))].sort((a, b) =>
    a.localeCompare(b, locale),
  );
