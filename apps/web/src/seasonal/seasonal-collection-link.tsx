"use client";

import type { ReactNode } from "react";
import { buildSeasonalCollectionOpenedEvent } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Link } from "@/i18n/navigation";

// Spec 0080 AC-16: a collection link on the server rendered `/seasonal` index.
// The click handler needs the client, so only the link is a client component.
export function SeasonalCollectionLink({
  slug,
  children,
}: {
  readonly slug: string;
  readonly children: ReactNode;
}) {
  return (
    <Link
      href={`/seasonal/${slug}`}
      onClick={() => {
        const event = buildSeasonalCollectionOpenedEvent({ slug, source: "index" });
        track(event.name, event.properties);
      }}
    >
      {children}
    </Link>
  );
}
