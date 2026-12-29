# 0108. Easier ways to reach mobile features

**Date**: 2026-12-28
**Status**: In Progress

## Summary

After the bolder look (spec 0106), several mobile features took an extra tap or sat below long lists. My bar now opens on an overview, and a fifth tab, Menu, lists every feature that is not a tab. Alex picked this pair after comparing [three layouts](https://claude.ai/artifact/Jh4Y46XY7pVLXwzx27NmqR).

## Requirements

**Acceptance criteria**:
- **AC-1**: My bar opens on an overview: drinks the pantry covers in full, then rows for Pantry (with a Scan button), Drink ideas, Shopping list, Party plans, My gear, Invent a drink and Starter kit. Pantry, Shopping list and Party plans show live counts. A count that is loading or failed is left out and its row still opens. The section is a route parameter, and an unknown or missing value shows the overview.
- **AC-2**: A section keeps the tab bar and has a back button to the overview. Android back does the same, and so does pressing My bar while it is showing. Switching sections keeps what was typed and scrolled.
- **AC-3**: Pantry has three tabs, Bottles, My gear and Buy next, picked by the `tab` route parameter. Buy next holds the "One more ingredient" list, and says so when there is nothing to suggest.
- **AC-4**: Menu is a fifth tab. It groups Party plans, Shopping list, Scan your shelf, Starter kit, Popular by region, Taste profile, Learn the bar, Quizzes, Invent a drink, My recipes, Submit a recipe and Service.
- **AC-5**: A card at the top of Menu opens Account, or offers sign in to a guest. It replaces the account button in the top panels (spec 0106 AC-3). Sign out and the Bartender Mode switch are on the Account screen.
- **AC-6**: Service shows only to someone signed in with Bartender Mode on. Guests see My recipes and Submit a recipe, whose screens ask them to sign in. This widens spec 0064 AC-21 on mobile. Mocktails only mode hides the account card, Quizzes, My recipes, Submit a recipe and Service.
- **AC-7**: Both themes work, and every new string exists in all nine locale files.

## Decision

- **Sections stay inside the My bar tab**, not on the root stack, so the tab bar stays and existing `goToTab` links keep working. The cost is that iOS has no swipe back from a section.
- **Menu repeats a few My bar rows** (Shopping list, Scan your shelf, Party plans, Starter kit, Invent a drink), so someone who looks there first still finds them.

## Not covered

- Home, Search and Saved keep their content.
- The web app is unchanged.
- The store screenshots need recapturing before the next release.
