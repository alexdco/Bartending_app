/**
 * Reads every row of a query by paging, because PostgREST returns at most
 * 1,000 rows per request (spec 0088). `page` runs the query for one
 * `.range(from, to)`; the read stops on the first error and returns it.
 * Never throws.
 */
export const FETCH_ALL_PAGE_SIZE = 1000;

export type FetchAllRowsResult<T> =
  | { readonly ok: true; readonly rows: readonly T[] }
  | { readonly ok: false; readonly message: string };

export async function fetchAllRows<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize: number = FETCH_ALL_PAGE_SIZE,
): Promise<FetchAllRowsResult<T>> {
  const read = async (from: number, acc: readonly T[]): Promise<FetchAllRowsResult<T>> => {
    try {
      const { data, error } = await page(from, from + pageSize - 1);
      if (error) return { ok: false, message: error.message };
      const rows = data ?? [];
      const all = [...acc, ...rows];
      return rows.length < pageSize ? { ok: true, rows: all } : read(from + pageSize, all);
    } catch (cause) {
      return { ok: false, message: cause instanceof Error ? cause.message : String(cause) };
    }
  };
  return read(0, []);
}
