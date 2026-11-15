# Verify: Store listing copy and app icon · spec 0057 · updated 2026-11-15
_Steps derived from spec 0057 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Commands
- [x] `pnpm vitest run apps/mobile/store` → all pass: six locales, every field within its limit, brand prefix, keyword rules, age line, and no numbers, emoji, or banned words → AC-1, AC-2, AC-3, AC-4
- [x] Add one character to `en.ts`'s description so it goes past 4000, then run the test → it fails and names `en appStore.description`. Revert the change → AC-1
- [x] `NEXT_PUBLIC_SITE_URL=http://localhost:3000 pnpm --filter mobile store:metadata` → exits 1, and `apps/mobile/store/.generated/` does not exist → AC-5
- [x] Repeat with `https://foo.vercel.app`, `https://127.0.0.1`, and `https://www.example.com` → each exits 1 with its reason → AC-5
- [x] `NEXT_PUBLIC_SITE_URL=https://<real domain>/ pnpm --filter mobile store:metadata` → `store.config.json` has `en-US`, `es-MX`, `pt-BR`, `fr-FR`, `ja`, `zh-Hans`, categories `FOOD_AND_DRINK` then `LIFESTYLE`, no `releaseNotes`, and each locale's `supportUrl` is `<origin>/<web locale>/privacy#contact` with no double slash (for example `zh-Hans` → `/zh/`) → AC-5
- [x] Run the same with `--with-release-notes` → every locale now has `releaseNotes` → AC-5
- [x] `play.md` has the six Play locales (`en-US`, `es-419`, `pt-BR`, `fr-FR`, `ja-JP`, `zh-CN`), and the release notes are wrapped in `<es-419>…</es-419>` style tags → AC-5
- [x] `pnpm icons`, then `git status` → no PNG, ICO, or SVG changes beyond libvips byte noise, and `pnpm vitest run scripts` passes (sizes, gradient tile, safe zone, themed silhouette, the 4 to 20 box, 3:1 contrast, logo paths, bundle shape) → AC-7, AC-8, AC-9
- [x] Rename `<g id="garnish">` in `mark.svg` and run `pnpm icons` → exits 1 naming `garnish`. Revert the rename → AC-7

## UI / manual
- [x] Open `/en/privacy#contact`, `/ja/privacy#contact`, and `/zh/privacy#contact` → the page scrolls to the Contact card → AC-10
- [x] Web header logo and favicon at 360 px and 1280 px → the new coupe silhouette, crisp at favicon size → AC-7
- [ ] EAS preview build on an iPhone running iOS 26 → the layered icon (glass, liquid, rim, lime) shows in the default, dark, and tinted home screen modes, with the liquid and lime in front of the glass. If the layers stack backwards, the group order in `icon.json` is the first suspect (the generator writes it front to back) → AC-8
- [ ] EAS preview build on an Android phone → the adaptive icon shows the glass inside the mask on the gradient; with themed icons on, a white silhouette with the rim gap → AC-9
- [x] Read the `ja` and `zh` copy with a second model (or a native speaker) → every finding is resolved or recorded as declined before the first push → AC-6
- [ ] After `pnpm --filter mobile store:push`, check App Store Connect → all six locales show the name, subtitle, keywords, promotional text, description, and URLs; paste `play.md` into Play Console for the six Play locales; you or a native speaker skim the live listings → AC-5, AC-6

## Value sourcing
- [x] The brand prefix comes from `BRAND_NAME`: change it temporarily in `packages/shared/src/brand.ts` → the listing test fails for every locale. Revert the change
- [x] URLs come from `NEXT_PUBLIC_SITE_URL` plus the module `locale`: with a trailing slash origin, no URL has `//` after the host
- [x] Release notes go out only with `--with-release-notes` (covered above)
- [x] Glass contrast and tile colors come from `tokens.ts` (`colors.dark.bg`, `colors.dark.surfaceSelected`): the icon test fails if either drifts

## Acceptance criteria coverage
- AC-1: listing test, the 4000 overflow step · AC-2: listing test (brand prefix), copy review · AC-3: listing test (keywords) · AC-4: listing test (age line, numbers, emoji, banned words) · AC-5: the generator steps, the store push · AC-6: second model review, native skim · AC-7: `pnpm icons` and the script tests, the logo check · AC-8: script tests (bundle), iPhone build · AC-9: script tests (safe zone, silhouette), Android build · AC-10: the privacy anchor check

## AC-6 second model review (ja, zh)
- **Model**: Sonnet 5.5 (`claude-sonnet-5-5`), read only, reviewing copy drafted by Opus 5.5. **Date**: 2026-11-15.
- **Checklist**: native register, accuracy against `en.ts`, feature names against `apps/web/messages/<locale>.json`, keywords people search, the age line for the market, grammar, and consistency across App Store, Play, and release notes.
- **Glossary check**: every feature name matched the messages files in both locales (パントリー, ドリンクアイデア, バーテンダーモード, まとめて作る, 加水; 原料柜, 调酒灵感, 调酒师模式, 批量调制, 稀释).
- **Outcome**: 7 findings resolved, 3 declined, and 1 confirmed with no change. The listing test passes after the fixes (36 of 36).

| # | Locale | Field | Finding | Outcome |
|---|---|---|---|---|
| 1 | ja | description | バーにあるボトル reads as a bar venue, not your home stock | Resolved: お手元のボトル |
| 2 | ja | promotionalText | Same バー wording | Resolved: お手元のお酒 |
| 3 | ja | releaseNotes | Same バー wording | Resolved: お手元のお酒 |
| 4 | ja | keywords | ミクソロジー and 飲み物 are rarely searched | Resolved: replaced with ホームバー, マティーニ, モヒート |
| 5 | ja | description | 勤務先のバー in the bartender paragraph | Declined: here バー really is the venue |
| 6 | zh | ageLine | 法定饮酒年龄 reads as translated; mainland has no stated drinking age, the usual notice is a minors warning | Resolved: 未成年人请勿饮酒。过量饮酒有害健康，请理性饮酒。 |
| 7 | zh | keywords | 47 characters of the budget unused | Resolved: added 酒谱, 微醺, 白兰地, 马天尼 |
| 8 | zh | description | 调和饮料 clashes with 调和 (the stir technique in the app) | Resolved: 软饮 (the app has no mixer term to match) |
| 9 | zh | description, promo, release notes | 酒柜 next to 原料柜 is two terms for one idea | Declined: 酒柜 is the natural phrase for "your bar"; 原料柜 stays the feature name |
| 10 | zh | description | 无酒精饮品 vs 无酒精鸡尾酒 for mocktails | Declined: the reviewer itself marked it acceptable, and 无酒精 is already a keyword |
| 11 | ja | ageLine | お酒は二十歳になってから。飲酒は適量を。 | No change: the reviewer confirmed it as the standard notice |

The native skim of the live listings (the store push step above) still covers the rest of AC-6.
