# 0099. Rationale: a random naming style for each AI drink idea

_Build spec: [index.md](index.md)._

## Context

`generate-drink-idea` (spec 0007, hardened by spec 0059) builds one prompt from the caller's pantry, staples, gear, taste profile, and locale, then asks Claude Haiku 4.5 for one structured idea. For a given user and pantry, that prompt is byte for byte the same on every request. During the spec 0052 and spec 0059 live reviews, the same pantry gave the same name every time. Spec 0059's own proof had to use three different pantries to get three different names. Scope feature 133 records the gap: repeat requests feel stuck, and the "another idea" action is close to pointless for a stable pantry.

The obvious knob is not there. The function sends no `temperature`, so it already runs at the API default of 1.0, the top of the range. Sameness at full temperature means the model's preferred name for that prompt is simply very likely. Turning a sampling knob further is not possible. It is also about to be ruled out: Claude Haiku 5.5 returns a 400 for non default `temperature` or `top_p`, and API version `2026-10-21` rejects them on every model. Feature 134 moves this function to Haiku 5.5, so any fix that relies on sampling parameters would break the moment that ships.

The forces are these. The done when line asks for different names on repeat requests, "with no drop in idea quality and no change to quota or cost limits." Spec 0059's name rules (no absent ingredient in the name, no established cocktail name) must keep holding in all nine locales. The server side name check catches false ingredient mentions, but not a borrowed cocktail name. The project rules favor pure functions with side effects at the edges, tests beside the source, and no new shared mutable state. The AI quota is 10 ideas a day for a signed in user, which bounds how much live proof is cheap.

## Options considered

### Option 1: A random naming style per request, picked by the server

The server keeps a fixed, reviewed list of naming styles (a place, a season, a color, a sound...) and picks one at random per request. One sentence in the prompt asks for a name drawn from that style, and says it shapes the name only.

**Pros**:
- Changes the prompt itself, which is what actually moves the model's choice. This works at any temperature and on any model.
- No storage, no schema change, no client change. About 40 extra input tokens.
- Pure and easy to test: the list, the picker, and the line are plain functions.

**Cons**:
- Memoryless: two requests can draw the same style and give the same name. With 24 styles, a set of 5 has about a 4% chance of only 3 distinct styles.
- Each style is a new nudge that could tempt a bad name, so the list needs a careful review, and the live proof has to read every name.

### Option 2: Remember each user's recent names and forbid them

A new table holds each user's last few idea names (or the function reads them from a log). The prompt lists them as names not to use.

**Pros**:
- A real guarantee of no repeats inside the window.
- Also tells the model what this user has already seen, which helps if they ask many times.

**Cons**:
- A new table, RLS policy, retention rule, and cleanup, all to store model written text per user, guest accounts included.
- One more read on the hot path, plus a write after every success, and a new failure mode if either fails.
- "Not these names" often gives a near copy ("Velvet Lime Dusk" after "Velvet Lime Dawn"), so the variety is shallower than it looks.

### Option 3: Several candidate names, server picks one

The schema asks for 3 names, each with its own `name_source_names`. The server keeps those that pass the spec 0059 name check and picks one at random.

**Pros**:
- No storage. A bad candidate is dropped without a retry.
- Uses the existing name check per candidate.

**Cons**:
- A schema change and more output tokens on every request, in every locale (CJK and Hindi names cost the most).
- Candidates from one prompt cluster together. The same pantry still yields the same 3 names, so a random pick among them gives only a little variety.
- Changes the field order logic spec 0059 relies on (ingredients, then the name basis, then the name).

### Option 4: Style hint plus candidates

Options 1 and 3 together.

**Pros**:
- The most variety per request.

**Cons**:
- All of Option 3's cost and schema churn, for a gain Option 1 already mostly delivers.

## Rationale

The decisive fact is that the prompt is identical across requests and the sampling is already at its maximum. Only changing the prompt per request moves the outcome, and it is the one lever that survives the Haiku 5.5 move (feature 134) and the API version that drops sampling parameters. Option 1 is the cheapest prompt change that does this. It adds no state, which fits the project's pure function and no shared mutable state rules, and no new data to protect, which matters because guests use this function too.

Option 2 buys a guarantee the done when line does not ask for ("usually give different names"), at the price of a table of stored model text per user and two extra database calls on every request. Option 3 spends output tokens on candidates that come from the same unchanged prompt, so they cluster, and it reopens the schema order that spec 0059 depends on. Both fail the "no change to cost limits" spirit more than Option 1 does.

The list size was chosen against the proof bar. With 12 styles, a set of 5 reaches 4 or more distinct styles only about 86% of the time, so a 5 set proof would often fail by chance. With 24, it is about 96%. The style shapes only the name (your choice), so the quality risk stays in the one field spec 0059 already polices. Keeping the same style on retry changes one thing at a time: the spec 0059 retry hint names the mistake, and a new style would muddy which fix worked. The style id goes into the failure report only, so a style that keeps causing name mismatches shows up in Sentry without widening the response type both apps parse. The cross check showed that the live proof cannot see the style of a successful idea that way. So each request also writes one plain function log line with the style id (no user id, no pantry). Sentry and the response stay as you chose, and the committed code is the code the proof ran. A temporary log line was the runner up, but then the deployed code would differ from the committed code. A random seed word or letter was also considered in place of a curated style. It is simpler, but it gives clumsier names and cannot be reviewed against the locale rules. `Math.random` is enough for the picker. Nothing about the choice is security sensitive, and injecting it keeps the picker testable. The runner up was `crypto.getRandomValues`, which adds code for no benefit.

Ordering: this ships on Haiku 4.5 first (your choice), so its effect is measured alone. Feature 134 then reruns one 5 repeat set as part of its sample review.
