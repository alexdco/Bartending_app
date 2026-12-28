import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@bartendingapp/shared";
import { SUPABASE_ANON_KEY, SUPABASE_URL, SUPABASE_COOKIE_OPTIONS } from "./supabase-env";

// TanStack Query owns retries for every client read. supabase-js 2.117 also
// retries failed GETs on its own (1s, 2s, 4s), which stacked under each
// TanStack attempt and made a `retry: 1` error take about 15 seconds instead
// of about one (spec 0038 AC-6).
export const supabase = createBrowserClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  cookieOptions: SUPABASE_COOKIE_OPTIONS,
  db: { retry: false },
});
