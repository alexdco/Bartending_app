"use client";

import { PopularErrorState } from "@/popular/popular-error-state";

// Error boundaries must be client components. Wraps /popular and
// /popular/[region] (spec 0010 AC-5); `retry` renders the segment again.
export default function PopularError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <PopularErrorState onRetry={retry} />;
}
