# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

# Mobile

## Overview

The native iOS and Android app, built with React Native via Expo (managed, custom dev client), using Expo Router for navigation and TanStack Query for server state.

## Key files

| File | Owns |
|---|---|
| `src/app/_layout.tsx` | Root layout / navigation shell |
| `src/app/(tabs)/index.tsx` | Home screen |
| `src/lib/supabase.ts` | Supabase client for mobile |
| `src/constants/theme.ts` | Theme tokens |
| `src/components/app-tabs.tsx` | The five tabs (Home, Search, My bar, Saved, Menu; specs 0106, 0108) |
| `src/components/floating-tab-bar.tsx`, `tab-bar-space.ts` | The floating tab bar, and `useTabBarSpace()`, the bottom padding every tab screen needs |
| `src/app/(tabs)/my-bar.tsx` | The My bar overview and its sections (Drink ideas, Invent a drink, Pantry, Shopping list), picked by the `section` route parameter; `tab` picks a Pantry tab |
| `src/menu/menu-groups.ts` | What the Menu tab lists, and for whom. A new feature that is not a tab goes here (spec 0108) |
| `src/offline/` | Offline recipe reading (spec 0114): the owned `offlineQueryCache` persister, keep set, favorites prefetch, banner, and Saved for offline list |
| `src/i18n/index.ts`, `src/i18n/locales/` | i18next setup and UI strings per locale (`en.json`, `es.json`) |

## Commands

```bash
# Dev server
pnpm --filter mobile start

# iOS / Android
pnpm --filter mobile ios
pnpm --filter mobile android

# Lint
pnpm --filter mobile lint
```

## Conventions

- Folder by feature under `src/<feature>/` (e.g. `src/recipes/`, `src/pantry/`, `src/shopping-list/`) for hooks and components; Expo Router screens in `src/app/` stay thin. Shared UI primitives live in `src/components/`. Not by technical layer.
- Every user facing string goes through i18next, with the key added to every locale file in `src/i18n/locales/` (en, es, pt, fr, ru, hi, ja, ko, zh).
- Non UI logic (types, Supabase client, pantry matching) comes from `@bartendingapp/shared`, never duplicated here.
- Queries for owner scoped rows (pantry, shopping list) pass `enabled: session !== null` from `useSession()`, so the first visit waits for the guest session bootstrap instead of failing and retrying.
- Navigation (specs 0102, 0104): reach a tab only through `goToTab` / `dismissToTab` in `src/navigation/go-to-tab.ts`. The capture screens that open as modals are listed once in `src/navigation/modal-routes.ts`; each guards closing with `useCloseGuard`, and every exit from a stack or modal screen goes through `goBackOrHome` (`src/components/back-button.tsx`), never a bare `router.back()`, so a screen with nothing behind it still lands on Home.
- Look (spec 0106): tab screens open with `PanelHeader`, recipe photos go through `ArchImage`, and headings use the bundled Fraunces through the `Text` variants.
- Offline (spec 0114): NetInfo drives TanStack's `onlineManager` and every query and mutation runs with `networkMode: "always"`, so nothing pauses or queues offline. A mutation hook wraps its call in `onlineOnly` (`src/offline/online-status.ts`) so it is refused offline and its optimistic change rolls back. A new query key that must survive restarts goes in `PERSISTED_KEY_PATHS` (`src/app/_layout.tsx`), which also gives it `gcTime: Infinity`; the persistence rules themselves come from `@bartendingapp/shared` (`offlineCache.ts`).
- A section hidden offline that holds a typed draft (journal, comments) wraps in `LiveSection` (`src/offline/live-section.tsx`), which hides it with `display: none` instead of unmounting, so the draft survives a signal drop.
- Native module access goes through Expo config plugins (managed workflow with a custom dev client), not bare React Native ejection.
- Pantry local cache uses Expo SQLite (or AsyncStorage) as a thin cache; Postgres via Supabase remains the source of truth.

## Agent skills

- [react-native-best-practices](../../.claude/skills/react-native-best-practices/): `callstackincubator/agent-skills`, React Native/Expo performance and native module conventions
- [expo-data-fetching](../../.claude/skills/expo-data-fetching/): `expo/skills`, Expo data fetching, React Query, and offline support conventions
- [i18next-localization](../../.claude/skills/i18next-localization/): `i18next/i18next-cli`, i18next setup, wrapping strings in `t()`, and key extraction

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
