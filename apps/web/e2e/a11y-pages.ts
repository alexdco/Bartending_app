import {
  buildLearnArticleSlugPath,
  buildQuizSlugPath,
  buildRecipeSlugPath,
  localizedPath,
  slugify,
  type Locale,
} from "@bartendingapp/shared";
import en from "../messages/en.json";

// Spec 0058: every page the axe suite scans. Paths come from the same shared
// slug builders the app links with, never typed out by hand.

/** What proves the real content rendered before a scan (AC-6). */
export type A11yReady =
  | { readonly kind: "css"; readonly value: string }
  | { readonly kind: "text"; readonly value: string };

export interface A11yPage {
  readonly id: string;
  readonly locale: Locale;
  readonly path: string;
  /**
   * Which overlay shows. The consent banner waits for a confirmed age gate
   * (spec 0037 AC-15), so the two never show together.
   */
  readonly overlays: "age-gate" | "consent" | "dismissed";
  readonly ready?: A11yReady;
}

// Pinned from the live catalog on 2026-11-15 (spec 0058).
const NEGRONI = {
  id: "b7e87815-6316-4b9e-988c-6b3d4dfb44fe",
  baseName: "Negroni",
  names: { en: "Negroni", ja: "ネグローニ", hi: "नेग्रोनी" },
} as const;
const JIGGER_ARTICLE = { id: "d7389446-31f0-48fd-bc9d-e2c7501bed50", title: "What Is a Jigger?" };
const BAR_TOOLS_QUIZ = { id: "1e13ad7b-3338-4989-aaf6-8723bba798d0", title: "Bar Tools Quiz" };
// /popular redirects to its first region once regions exist, so a region
// page is scanned instead (pinned 2027-01-01).
const POPULAR_REGION = "American";

const recipePath = (locale: keyof typeof NEGRONI.names): string =>
  localizedPath(
    locale,
    `/recipes/${buildRecipeSlugPath(NEGRONI.id, NEGRONI.names[locale], NEGRONI.baseName)}`,
  );

// The empty lists render their h1 before the data loads, so the empty state
// title (matched inside `main`) is the only proof the query settled.
const emptyTitle = (value: string): A11yReady => ({ kind: "text", value });

export const A11Y_PAGES = [
  { id: "home-en", locale: "en", path: localizedPath("en", "/"), overlays: "dismissed" },
  { id: "home-en-age-gate", locale: "en", path: localizedPath("en", "/"), overlays: "age-gate" },
  { id: "home-en-consent", locale: "en", path: localizedPath("en", "/"), overlays: "consent" },
  {
    id: "search-en",
    locale: "en",
    path: `${localizedPath("en", "/search")}?q=gin`,
    overlays: "dismissed",
    ready: { kind: "css", value: "main a[href*='/recipes/']" },
  },
  { id: "recipe-en", locale: "en", path: recipePath("en"), overlays: "dismissed" },
  {
    id: "popular-region-en",
    locale: "en",
    path: localizedPath("en", `/popular/${slugify(POPULAR_REGION, "region")}`),
    overlays: "dismissed",
  },
  {
    id: "learn-article-en",
    locale: "en",
    path: localizedPath(
      "en",
      `/learn/tools/${buildLearnArticleSlugPath(JIGGER_ARTICLE.id, JIGGER_ARTICLE.title)}`,
    ),
    overlays: "dismissed",
  },
  {
    id: "quiz-en",
    locale: "en",
    path: localizedPath(
      "en",
      `/quizzes/${buildQuizSlugPath(BAR_TOOLS_QUIZ.id, BAR_TOOLS_QUIZ.title)}`,
    ),
    overlays: "dismissed",
  },
  {
    id: "pantry-en",
    locale: "en",
    path: localizedPath("en", "/pantry"),
    overlays: "dismissed",
    ready: emptyTitle(en.pantry.emptyTitle),
  },
  {
    id: "favorites-en",
    locale: "en",
    path: localizedPath("en", "/favorites"),
    overlays: "dismissed",
    ready: emptyTitle(en.favorites.emptyTitle),
  },
  {
    id: "shopping-list-en",
    locale: "en",
    path: localizedPath("en", "/shopping-list"),
    overlays: "dismissed",
    ready: emptyTitle(en.shoppingList.emptyTitle),
  },
  { id: "home-ja", locale: "ja", path: localizedPath("ja", "/"), overlays: "dismissed" },
  { id: "recipe-ja", locale: "ja", path: recipePath("ja"), overlays: "dismissed" },
  { id: "home-hi", locale: "hi", path: localizedPath("hi", "/"), overlays: "dismissed" },
  { id: "recipe-hi", locale: "hi", path: recipePath("hi"), overlays: "dismissed" },
] as const satisfies readonly A11yPage[];

export type A11yPageId = (typeof A11Y_PAGES)[number]["id"];
