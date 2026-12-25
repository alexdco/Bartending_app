# 0082. Homemade syrup tracker: rationale

## Context

Home bartenders make simple syrup, grenadine, orgeat, honey syrup, and fruit or herb syrups, keep them in the fridge, and lose track of when they made them. These syrups spoil (they grow mold or ferment), and the app made this worse: its Learn article once said simple syrup keeps indefinitely. The fact check fixed that article (1:1 syrup about a month, rich 2:1 syrup up to about six months, homemade grenadine about a week), but the pantry, where people actually record what they own, still says nothing about age.

The forces at play: the pantry is one row per user and ingredient in `pantry_items`, shared by guests (anonymous Supabase sessions) and signed in users, and that table deliberately has no update policy. The catalog has about 50 syrup like rows with messy, imported names, no syrup category, and a mix of things people make and things they buy. A store bought grenadine follows its label, so nagging about it after a week would teach people to ignore the warning. Shelf lives are food safety claims, and the project now holds them to a sourcing standard. Mobile has no push notification setup, and the project's rules favor reuse over new infrastructure. Everything ships on web and mobile, in every supported locale.

Without this, the corrected article is advice nobody acts on at the moment it matters, and the pantry keeps implying that a six week old grenadine is fine.

The workspace spans the whole repo: a Supabase migration, `packages/shared` (types, the age function, writes), `apps/web`, and `apps/mobile`.

## Options considered

### Option 1: Name match plus a date on every pantry row

Add `made_on` to `pantry_items`, offer it on any ingredient whose name contains "syrup", and use one default window.

**Pros**:
- The smallest change, with no curation.
- It works on new catalog rows automatically.

**Cons**:
- It misses grenadine and orgeat, and it catches measure junk and bought products ("Liber & Co. Gum Syrup", "Chocolate Syrup").
- It needs an update policy on `pantry_items`, breaking a deliberate invariant.
- A single window is wrong for rich syrup (6x longer) and grenadine (4x shorter).

### Option 2: Curated syrup kinds with an opt in batch table (chosen)

The admin tags ingredients with a `syrup_kind`. Windows live in a shared constant with one sourced number per kind (and a 1:1 versus rich split for simple syrup). A user opts in per item with a batch row in a separate owner only table that cascades from the pantry. The reminder is in app.

**Pros**:
- Precise: only real homemade syrups, with windows that match the fact checked article.
- No false alarms on store bought bottles, because the user opts in.
- `pantry_items` stays untouched, and the cascade cleans up for free.
- No new infrastructure, and it works the same for guests.

**Cons**:
- It needs an initial reviewed seed and ongoing tagging of new rows.
- Opt in means users who never mark a syrup get no protection.
- Window changes need a deploy.

### Option 3: Database driven kinds and windows with push reminders

A `syrup_kinds` table holds the windows, editable by admins, and a scheduled job sends mobile push notifications (and email for signed in users) when a batch passes its window.

**Pros**:
- It reaches users who don't open the pantry.
- Windows can be tuned without a deploy.

**Cons**:
- New infrastructure: `expo-notifications`, device tokens, a cron sender, an email provider, and nothing for web guests.
- Editable windows invite unsourced changes to food safety numbers.
- Much more to build and operate for a first version whose usage isn't known yet.

## Rationale

Option 2 puts the safety call where it belongs. The windows are a handful of sourced numbers in code, reviewed like any other change, and which ingredients count is a curated catalog fact rather than a guess from messy imported names. That precision is what makes the warning worth heeding. Option 1's false alarms on bought products and its one size window would train people to ignore it, which is worse than no warning.

Keeping batches in their own table, with a composite FK cascading from `pantry_items`, preserves the pantry's "no update" design and gives cleanup on remove and on account deletion for free. Storing a calendar date and computing age in the device's local day matches how people think ("I made it Saturday") and avoids a stored state that goes stale. A validating trigger, not only client checks, keeps the rules true for every client, consistent with how pantry writes already go straight to the table under RLS.

Option 3's reach is real, but it costs a whole notification stack before you know whether people use the tracker at all. In app reminders, plus the `syrup_window_warning_shown` event, let you measure first and add a home page nudge or push later if warnings go unseen. That is the Tracer Bullet order: prove the thin thread, then thicken.

## Window sources

To be filled in during build step 6 (AC-14). One entry per kind: the window, the source (title and publisher), and any note on storage assumptions (refrigerated, sealed, clean bottle).

- `simple` standard 30 days, rich 180 days: the fact checked Learn article "Simple Syrup… Explained" (migration `20261010130000_learn_fix_simple_syrup.sql`).
- `grenadine` 7 days: the same article, homemade grenadine section.
- `honey` **14 days** (shortened from the proposed 30, engineer's call 2026-12-05). No reputable source backs 30: Difford's Guide, "Honey Syrup: How to Make and Store It" (diffordsguide.com/g/1109), says to "only mix enough syrup to last a few days" and refrigerate it, with no number. The LCBO honey syrup recipe (lcbo.com, recipe F201902046) is reported to say two weeks refrigerated, but its page refused a direct read, so that figure is unverified. The month long figures come only from recipe blogs. 14 days sits inside every source and matches orgeat. Assumes refrigerated, sealed, plain 1:1 honey syrup; infused honey syrups are tagged `flavored`.
- `orgeat` **14 days**: PUNCH, "Orgeat" recipe by Eamon Rockey (punchdrink.com/recipes/orgeat): "Store, refrigerated, in an airtight container for up to 2 weeks." Assumes an unfortified syrup; a splash of spirit may stretch it, but the tracker uses the plain figure.
- `flavored` **7 days**: no source gives a firm safety number for infused fruit or herb syrups. Ask Extension, "How to best preserve simple syrup?" (ask.extension.org, FAQ 909161, 2025): "Extension does not have any instructions for preserving Simple Syrup other than refrigeration." Tasting Table, "How Long Can You Store Homemade Fruit Syrup?" (Simone Gerber, 2024): refrigerated syrups "generally last a few weeks (though the flavor is at its freshest during that first week)". 7 days is the short end of that range, chosen because fresh fruit and herbs add spoilage risk plain sugar syrup lacks. The same article's 1:1 "about a month" and 2:1 "about six months" agree with the `simple` windows.
- Checked 2026-12-05. A future source that supports a shorter window should shorten it; a longer one needs the engineer's sign off (AC-14).
