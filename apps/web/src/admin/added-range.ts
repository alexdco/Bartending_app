/** Local midnight of a YYYY-MM-DD date, as ISO; undefined when empty or invalid. */
function localDayStart(date: string, dayOffset = 0): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return undefined;
  const [, year, month, day] = match;
  const start = new Date(Number(year), Number(month) - 1, Number(day) + dayOffset);
  return Number.isNaN(start.getTime()) ? undefined : start.toISOString();
}

/**
 * The created_at bounds for two date inputs in the admin's own time zone:
 * from the start of `addedFrom` up to the end of `addedTo` (inclusive).
 */
export function addedRange(
  addedFrom: string,
  addedTo: string,
): { addedFrom?: string; addedBefore?: string } {
  return {
    addedFrom: localDayStart(addedFrom),
    addedBefore: localDayStart(addedTo, 1),
  };
}
