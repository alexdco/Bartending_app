# 0080. Drink of the day and seasonal picks: rationale

## Context

The homepage (spec 0016) is built from personal carousels: recommended or classics, recently viewed, drink ideas, popular by region. For a visitor whose pantry and history barely change, it looks the same every visit, and because it is client rendered it gives search engines nothing new. Scope feature 107 asks for a daily featured drink and seasonal or holiday collections chosen by tag and date.

Forces that shaped the design:
- **Tags already exist.** The imported catalog carries season tags (Summer 140 drinks, Spring 139, Fall 117, Winter 85) and holiday tags with very uneven coverage (New Year's Eve 94, Christmas 76, Valentine's Day 72 down to Halloween 13, Cinco de Mayo 6, St. Patrick's Day 4). Selection must cope with thin tags.
- **Mobile releases are slow.** Anything that changes with the calendar (a holiday date, a new collection, switching one off) should not need an app store release.
- **Movable holidays.** Easter, Mother's Day, Memorial Day, Father's Day, Labor Day, and Thanksgiving fall on different dates each year.
- **Time zones and locales.** Visitors span 9 locales, including Portuguese, whose main market is in the southern hemisphere. "Today" differs by time zone.
- **Mocktails only mode** (spec 0063) must filter in the database before limits, and hide server rendered alcoholic content before paint.
- **Pool quality.** 599 live recipes, 580 with a photo, 458 with both a photo and a fame score; only 39 non alcoholic drinks have a photo.

Without a decision, the homepage keeps offering nothing new to returning visitors and the scope's search goal stays unmet.

## Options considered

### Option 1: Code defined collections, date seeded daily rotation

Collections as a typed constant in `packages/shared`, the daily pick as the same date function.

**Pros**:
- Pure and trivially unit testable; no new tables.
- Types checked at build time.

**Cons**:
- Every date fix, new holiday, or off switch needs a web deploy and a mobile app release.
- Collection names and blurbs in 9 locales sit in message files, so even copy edits ship with the app.

### Option 2: Database defined collections, date seeded daily rotation (chosen)

Four small tables seeded by migration, `stable` Postgres functions for reads, the daily pick computed from the date in SQL.

**Pros**:
- Changes are one SQL statement, live on both apps at once.
- Mocktail filtering, the 8 drink minimum, and limits all happen in one query, like every other catalog read.
- Translations follow the existing `*_translations` pattern.

**Cons**:
- More schema and four functions to maintain.
- No admin screen, so changes need SQL access.

### Option 3: Admin curated calendar

Admins schedule the daily drink and the active collection per date in an admin screen.

**Pros**:
- Full editorial control, can tie picks to events or promotions.

**Cons**:
- Needs someone to fill every day; a missed day goes blank.
- An admin screen plus a scheduling table is far more to build for a one person team.

### Option 4: Precomputed schedule table filled by a cron job

A job writes the next N days of picks into a table.

**Pros**:
- Guarantees no repeats even when the pool changes; picks are inspectable in advance.

**Cons**:
- A cron job, its monitoring (scope feature 21 is still planned), and a table, to solve a rare repeat.
- If the job stops, the card goes blank.

## Rationale

Option 2 fits the two strongest forces: calendar driven content must change without a mobile release, and mocktail filtering plus the thin tag minimum must be applied in the database so counts and limits stay correct. Option 1 fails the release force; Option 3 needs editorial time the team does not have; Option 4 adds an operational dependency (a job nobody monitors yet) to prevent an occasional repeat that visitors will barely notice.

Decisions made inside the chosen option (picked during design, runner up in brackets):
- **Local midnight boundary** [UTC midnight]: a pick flipping at 4pm in the Americas feels broken; the client date is trusted within one day, which every real time zone fits.
- **Pool of photo plus fame score** [all drinks with a photo]: the card is a showcase, so vetted, photographed drinks only; 458 drinks is about 15 months between repeats.
- **One row, holiday wins, kind plus priority** [two rows]: the scope asks for "the seasonal collection that fits the date", and one row keeps the homepage short. Priority is seeded so the earlier holiday in an overlapping pair keeps its own day.
- **8 drink minimum, applied at read time** [seed only well stocked holidays]: thin holidays switch on by themselves once tagged, and the homepage row is never half empty.
- **Recurring plus dated windows** [date rules in code]: the dated rows cost a reseed every three years, but there is no Easter calculation or "nth weekday" logic to test.
- **Northern hemisphere for everyone** [flip by time zone]: the holiday tags are largely US holidays, and each URL needs one stable meaning for search.
- **Fame order on pages, daily shuffle on the homepage** [fame everywhere]: stable lists for crawlers, a different 10 for returning visitors.
- **Translation table** [message files by slug]: keeps the "no release needed" property for copy too.
- **md5 based shuffle with a cycle salt** [precomputed schedule, Option 4]: deterministic, stateless, no repeats within a stable cycle.
- **Two separate functions for the homepage** [one combined call]: each row fails or empties on its own, matching the one query per row pattern.
- **Paged collection pages, 48 per page** [render everything]: Summer alone matches around 200 drinks once related tags are included.
- **One hour revalidation for the web pages** [daily]: keeps "In season now" and off switches reasonably fresh without rendering on every request.

## Evidence

Live catalog counts gathered on 2026-12-03 from the `BartendingAppWeb` project: 599 live recipes, 580 with `image_url`, 458 with `image_url` and `fame_score` (range 3 to 98), 39 non alcoholic or optional with a photo. Tag counts as listed in Context. Movable holiday dates for 2027 to 2029 computed with the standard Easter algorithm and US weekday rules (Mother's Day second Sunday of May, Memorial Day last Monday of May, Father's Day third Sunday of June, Labor Day first Monday of September, Thanksgiving fourth Thursday of November).
