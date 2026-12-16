# 0095. Public starter kit page: rationale

## Context

Spec 0077 shipped a personal starter kit (`/starter-kit`): a greedy pick of the bottles that unlock the most drinks from the user's own pantry. It renders on the client, is `noindex`, and stays out of the sitemap, because its content differs per visitor. Its Follow-up proposed a public, server rendered "best starter bottles" page for search traffic, and scope feature 122 enrolled it: a public page in every locale, in the sitemap with hreflang, linking into the app's kit.

Forces:
- **Data access.** The catalog comes from `public.starter_kit_catalog`, which raises `28000` when `auth.uid()` is null. A server render uses `supabasePublic` (the anon key with no session), so today the call fails. RLS on every table it reads already allows `anon`, and the helper functions it calls are already granted to `anon`.
- **One ranking.** `buildStarterKit` is a pure shared function. A second implementation, in SQL or anywhere else, would drift from the app.
- **Caching.** An indexed page must serve the same HTML to everyone and stay static. The seasonal pages (spec 0080) set the pattern: a literal `revalidate`, no cookies or headers, throw on error so a failed rebuild keeps the last good page.
- **Mocktails mode (spec 0063).** It also covers visitors the age gate put on mocktails. Public pages hide alcohol lists with `data-mocktails="hide"` plus a `data-mocktails="notice"` block, done in CSS before hydration.
- **Locales.** Nine launched locales, English paths under a locale prefix, hreflang via `localizedEntries` and `hreflangAlternates`.

## Options considered

### Option 1: Separate static page, guard removed from the existing RPC

A new `/best-starter-bottles` route renders `buildStarterKit` on an empty pantry from a public read, with a daily rebuild. The only database change is the removed session guard.

**Pros**:
- Stable, identical content for crawlers and people; spec 0077 is untouched.
- One function and one ranking for both pages.

**Cons**:
- A catalog RPC now runs with no session, unlike its siblings.
- Two URLs about starter kits that users could mix up.

### Option 2: Make `/starter-kit` itself indexable

Server render the empty pantry kit on `/starter-kit`, then swap in the personal kit on the client.

**Pros**:
- One URL; all ranking signals land on one page.

**Cons**:
- The indexed HTML differs from what most real visitors then see, and the swap flashes or shifts the layout.
- Reverses spec 0077 AC-16 and turns a client page that reads the session into a cached static one, a delicate refactor.

### Option 3: Separate page with a new public wrapper RPC

The same page, but a new `public_starter_kit_catalog(locale)` with no guard and bar kit only, leaving the original guarded.

**Pros**:
- The original function's contract does not change.

**Cons**:
- Two functions with the same body to keep in step; drift means the public and personal lists disagree.

### Option 4: Snapshot at build time

Compute the kit during `next build` and ship it as static data, with no database change.

**Pros**:
- No RPC change at all; zero runtime database load.

**Cons**:
- Updates only on deploy, and the build needs the database anyway, so it hides the dependency instead of removing it.

## Rationale

Option 1 is the smallest change that satisfies every force. The session guard protected nothing: `anon` can already select every row the function returns, so removing it changes who can call the function, not what it can see. RLS still applies because the function stays security invoker. Keeping one function and one `buildStarterKit` guarantees the public list equals the personal kit for an empty pantry, which Option 3 would put at risk and Option 2 would get only by reworking a shipped page. Option 4 trades freshness for nothing, since the build still needs the database.

A daily rebuild (over hourly, or on demand from admin saves) fits how rarely the catalog changes and avoids wiring admin actions to the page. ItemList JSON-LD describes a ranked list honestly without inventing article authorship. The engineer first picked "list visible plus a client notice" for mocktails mode, but that choice rested on my wrong claim that hiding would flash. Once the existing `data-mocktails` CSS came to light, they chose to hide the list and show a notice, which matches spec 0063 and how `/seasonal` and `/popular` behave.

Rows show 6 drinks inline with the rest in a native `<details>`, which keeps the first rows short (from an empty bar, the first bottle can complete dozens of drinks). Every link stays in the HTML for crawlers.
