import type { Locale } from "@bartendingapp/shared";

/**
 * A plan's party date (yyyy-mm-dd, no time zone) in the reader's locale.
 * Read and printed as UTC so the day never shifts across time zones.
 */
export function formatPartyDate(isoDate: string, locale: Locale): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? isoDate
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(parsed);
}
