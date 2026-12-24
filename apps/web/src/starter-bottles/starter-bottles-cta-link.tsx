"use client";

import { buildStarterBottlesCtaClickedEvent } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Link } from "@/i18n/navigation";

// Spec 0095 AC-6: "Build yours from your bar", top and bottom of the public
// page. The click handler needs the client, so only the link is a client component.
export function StarterBottlesCtaLink({
  position,
  label,
}: {
  readonly position: "top" | "bottom";
  readonly label: string;
}) {
  return (
    <Link
      href="/starter-kit"
      // The primary Button's look, as a link.
      className="inline-flex items-center justify-center self-start gap-two rounded-medium bg-accent px-four py-two text-label font-medium text-accent-text transition-colors hover:opacity-90"
      onClick={() => {
        const event = buildStarterBottlesCtaClickedEvent({ position, platform: "web" });
        track(event.name, event.properties);
      }}
    >
      {label}
    </Link>
  );
}
