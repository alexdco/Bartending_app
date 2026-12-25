import type { StarterKitRow } from "@bartendingapp/shared";

// Spec 0095 AC-9: the ranked bottles as a schema.org ItemList. Bottles have
// no page of their own, so items carry a position and name but no url.
export function buildStarterBottlesItemListJsonLd({
  name,
  pageUrl,
  rows,
}: {
  readonly name: string;
  readonly pageUrl: string;
  readonly rows: readonly StarterKitRow[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url: pageUrl,
    numberOfItems: rows.length,
    itemListElement: rows.map((row) => ({
      "@type": "ListItem",
      position: row.rank,
      name: row.name,
    })),
  };
}
