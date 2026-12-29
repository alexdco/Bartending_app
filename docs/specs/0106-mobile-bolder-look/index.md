# 0106. A bolder mobile look

**Date**: 2026-12-27
**Status**: In Progress (the four tabs in AC-1, the account button in AC-3 and the segmented control in AC-4 are replaced by [spec 0108](../0108-mobile-feature-access/index.md))

## Summary

The mobile app gets a more distinctive look on the existing Emerald Speakeasy colors: forest green panels, arched drink photos, large Fraunces headings, and a floating tab bar with four tabs instead of six. Alex picked this version over a quieter refresh after comparing [both mockups](https://claude.ai/artifact/5RkoyNWLHB4cDEb68X1aXK).

## Requirements

**Acceptance criteria**:
- **AC-1**: The app has four tabs: Home, Search, My bar and Saved. This replaces the six tab set in spec 0102; the rest of 0102 (stack navigation, `goToTab`, back behavior) still applies.
- **AC-2**: The tab bar is a floating dark pill. Every tab has its own icon and an always visible label, and the selected tab has a sage fill. It hides while the keyboard is open, and every tab screen leaves room beneath its content so nothing ends up trapped under the bar.
- **AC-3**: Tab screens open with a full width forest panel that runs under the status bar, with light status bar text. The account button stays at the top right.
- **AC-4**: My bar holds Drink ideas, Pantry and Shopping list behind a segmented control. The section is a route parameter (`/my-bar?section=pantry`), and an unknown or missing value shows Drink ideas. Switching sections keeps what was typed and scrolled.
- **AC-5**: Recipe photos are arched, on cards and in rows. A recipe without a photo shows the cocktail glyph in the same shape.
- **AC-6**: Home opens on the drink of the day: arched photo, name, "Make it" and favorite. The name's size follows its length. Below it are rows for what you can make now, popular by region, mocktails only and learn the bar, then the existing carousels.
- **AC-7**: Search is a forest panel with a large text field and filter chips, then one drink per row. Popular and A to Z are the sort choices.
- **AC-8**: Popular by region is a stack screen opened from Home, with a back button.
- **AC-9**: Headings use Fraunces SemiBold, bundled with the app. Scripts Fraunces does not cover (Cyrillic, Hindi, Japanese, Korean, Chinese) fall back to the system font.
- **AC-10**: Both themes work, and every new string exists in all nine locale files.

## Decision

- **A custom bar on the JavaScript tabs**, because native tabs cannot float or take a custom selected shape. The cost is losing the platform's own tab bar behavior, such as the iOS 26 glass effect.
- **My bar groups the three screens about what you own.** They were three of six tabs, and Saved was only reachable through Account.
- **Body text stays on the system font.** Loading Inter as well is a separate change.

## Not covered

- The web app is unchanged.
- The store screenshots show the old look and need recapturing before the next release.
