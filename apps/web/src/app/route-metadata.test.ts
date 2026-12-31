import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { LEARN_CATEGORIES } from "@bartendingapp/shared";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import pt from "../../messages/pt.json";
import fr from "../../messages/fr.json";

// Spec 0037, AC-2 and AC-3: every route has its own translated title, and
// every indexable route its own description. This mirrors the spec's Route
// titles table; a new route fails here until it is added to the table.

type Messages = Record<string, Record<string, string>>;

type RouteMeta = {
  // Message namespace and key of the title, or "data" for a title read from
  // the route's own data (recipe name, article title, quiz title).
  readonly title: readonly [string, string] | "data";
  // Message key of the description, "data" when built from the route's data,
  // or null for private routes that fall back to the site description.
  readonly description: readonly [string, string] | "data" | null;
};

const ROUTES: Record<string, RouteMeta> = {
  "page.tsx": { title: ["home", "siteTitle"], description: ["home", "metaDescription"] },
  "search/page.tsx": {
    title: ["search", "metaTitle"],
    description: ["search", "metaDescription"],
  },
  // Where the For you sort links without a taste profile; never indexed.
  "search/for-you/page.tsx": { title: ["forYouLocked", "metaTitle"], description: null },
  "recipes/[slug]/page.tsx": { title: "data", description: ["recipe", "metaDescription"] },
  // Spec 0083 AC-1: the private version editor, never indexed.
  "recipes/[slug]/my-version/page.tsx": {
    title: ["recipeVersion", "editorMetaTitle"],
    description: null,
  },
  // Spec 0103 AC-3: guided make it mode, never indexed.
  "recipes/[slug]/make/page.tsx": { title: ["guidedMode", "pageTitle"], description: null },
  "recipes/[slug]/more-like-this/page.tsx": {
    title: ["moreLikeThis", "metaTitle"],
    description: ["moreLikeThis", "metaDescription"],
  },
  "popular/page.tsx": {
    title: ["popular", "title"],
    description: ["popular", "indexMetaDescription"],
  },
  "popular/[region]/page.tsx": {
    title: ["popular", "metaTitle"],
    description: ["popular", "metaDescription"],
  },
  "learn/page.tsx": {
    title: ["learn", "landingTitle"],
    description: ["learn", "landingDescription"],
  },
  // One title and description per category (spec 0033 AC-8), checked below.
  "learn/[category]/page.tsx": { title: "data", description: "data" },
  // Its description is the article's summary column (spec 0033 AC-6).
  "learn/[category]/[slug]/page.tsx": { title: "data", description: "data" },
  "quizzes/page.tsx": { title: ["quizzes", "title"], description: ["quizzes", "metaDescription"] },
  "quizzes/[slug]/page.tsx": {
    title: "data",
    description: ["quizzes", "detailMetaDescription"],
  },
  "drink-ideas/page.tsx": {
    title: ["drinkIdeas", "title"],
    description: ["drinkIdeas", "metaDescription"],
  },
  "privacy/page.tsx": {
    title: ["privacy", "metaTitle"],
    description: ["privacy", "metaDescription"],
  },
  "pantry/page.tsx": { title: ["pantry", "title"], description: null },
  "favorites/page.tsx": { title: ["favorites", "title"], description: null },
  // Spec 0086 AC-21: the offline page, noindex and not in the sitemap.
  "offline/page.tsx": { title: ["offline", "title"], description: null },
  "shopping-list/page.tsx": { title: ["shoppingList", "title"], description: null },
  // Spec 0077 AC-16: noindex, but titled and described.
  "starter-kit/page.tsx": {
    title: ["starterKit", "metaTitle"],
    description: ["starterKit", "metaDescription"],
  },
  // Spec 0095 AC-7: public and indexed, titled and described.
  "best-starter-bottles/page.tsx": {
    title: ["starterBottles", "metaTitle"],
    description: ["starterBottles", "metaDescription"],
  },
  "party/page.tsx": { title: ["party", "title"], description: null },
  "party/[id]/page.tsx": { title: ["party", "planMetaTitle"], description: null },
  // Spec 0113: a device local tool, not indexed.
  "batch/page.tsx": { title: ["batchCalculator", "title"], description: null },
  "saved/page.tsx": { title: ["saved", "title"], description: null },
  // Spec 0073 AC-8: titled by the collection's name; no description, since
  // drink counts depend on the viewer's mocktails mode.
  "c/[token]/page.tsx": { title: "data", description: null },
  // Spec 0110 AC-14: titled and described by the creator's screened name.
  "creators/[publicId]/page.tsx": { title: "data", description: "data" },
  // Spec 0089 AC-7: titled by the plan's name; no description, since totals
  // depend on the viewer's unit and mocktails mode.
  "p/[token]/page.tsx": { title: "data", description: null },
  "saved/[id]/page.tsx": { title: ["saved", "collectionMetaTitle"], description: null },
  // Spec 0079 AC-7: owner private, never indexed.
  "saved/made-it/page.tsx": { title: ["recipeJournal", "historyTitle"], description: null },
  // Spec 0083 AC-9, AC-10: private version pages, never indexed.
  "saved/versions/page.tsx": { title: ["recipeVersion", "myVersionsTitle"], description: null },
  "saved/versions/[id]/page.tsx": {
    title: ["recipeVersion", "versionMetaTitle"],
    description: null,
  },
  "saved/versions/[id]/edit/page.tsx": {
    title: ["recipeVersion", "editMetaTitle"],
    description: null,
  },
  // Spec 0080 AC-9, AC-10: the index has hand written copy; a collection page
  // takes its name and blurb from the collection's translation row.
  "seasonal/page.tsx": {
    title: ["seasonal", "indexMetaTitle"],
    description: ["seasonal", "indexMetaDescription"],
  },
  "seasonal/[slug]/page.tsx": {
    title: ["seasonal", "collectionMetaTitle"],
    description: "data",
  },
  "account/page.tsx": { title: ["account", "metaTitle"], description: null },
  "account/reset-password/page.tsx": {
    title: ["account", "resetPasswordMetaTitle"],
    description: null,
  },
  "auth/callback/page.tsx": { title: ["account", "callbackMetaTitle"], description: null },
  "admin/ingredients/page.tsx": { title: ["admin", "ingredientsMetaTitle"], description: null },
  "admin/swaps/page.tsx": { title: ["admin", "swapsMetaTitle"], description: null },
  "admin/swaps/[id]/page.tsx": { title: ["admin", "swapEditorMetaTitle"], description: null },
  "admin/glossary/page.tsx": { title: ["admin", "glossaryMetaTitle"], description: null },
  "admin/glossary/new/page.tsx": { title: ["admin", "glossaryNewMetaTitle"], description: null },
  "admin/glossary/[id]/page.tsx": { title: ["admin", "glossaryEditMetaTitle"], description: null },
  "admin/comments/page.tsx": { title: ["admin", "commentsMetaTitle"], description: null },
  "admin/recipes/page.tsx": { title: ["admin", "recipesMetaTitle"], description: null },
  "admin/recipes/new/page.tsx": { title: ["admin", "newRecipeMetaTitle"], description: null },
  "admin/recipes/[id]/edit/page.tsx": {
    title: ["admin", "editRecipeMetaTitle"],
    description: null,
  },
  "admin/articles/page.tsx": { title: ["admin", "articlesMetaTitle"], description: null },
  "admin/articles/new/page.tsx": { title: ["admin", "newArticleMetaTitle"], description: null },
  "admin/articles/[id]/edit/page.tsx": {
    title: ["admin", "editArticleMetaTitle"],
    description: null,
  },
  "admin/submissions/page.tsx": { title: ["admin", "submissionsMetaTitle"], description: null },
  "admin/submissions/[id]/page.tsx": {
    title: ["admin", "submissionReviewMetaTitle"],
    description: null,
  },
  "my-recipes/page.tsx": { title: ["submissions", "myRecipesMetaTitle"], description: null },
  "taste-profile/page.tsx": { title: ["tasteProfile", "metaTitle"], description: null },
  "my-recipes/new/page.tsx": { title: ["submissions", "submitMetaTitle"], description: null },
  "my-recipes/[id]/edit/page.tsx": { title: ["submissions", "editMetaTitle"], description: null },
  // Spec 0103 AC-2: guided make it mode for a submission, never indexed.
  "my-recipes/[id]/make/page.tsx": {
    title: ["guidedMode", "submissionPageTitle"],
    description: null,
  },
  "service/page.tsx": { title: ["service", "metaTitle"], description: null },
  "service/search/page.tsx": { title: ["service", "searchMetaTitle"], description: null },
  "service/build/[kind]/[id]/page.tsx": {
    title: ["service", "buildMetaTitle"],
    description: null,
  },
  "service/recipes/new/page.tsx": {
    title: ["service", "newRecipeMetaTitle"],
    description: null,
  },
  "service/invite/page.tsx": { title: ["service", "inviteMetaTitle"], description: null },
  "service/invites/page.tsx": { title: ["service", "invitesMetaTitle"], description: null },
};

const LOCALE_DIR = join(__dirname, "[locale]");

const pageFiles = readdirSync(LOCALE_DIR, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name === "page.tsx")
  .map((entry) => relative(LOCALE_DIR, join(entry.parentPath, entry.name)).split(sep).join("/"))
  // The catch all only routes unknown paths to not-found.tsx.
  .filter((file) => file !== "[...rest]/page.tsx")
  .sort();

const source = (file: string) => readFileSync(join(LOCALE_DIR, file), "utf8");

const LOCALES: Record<string, Messages> = { en, es, pt, fr } as unknown as Record<string, Messages>;

const keyed = (meta: RouteMeta["title"] | RouteMeta["description"]) =>
  Array.isArray(meta) ? (meta as readonly [string, string]) : null;

describe("route metadata coverage", () => {
  it("lists every route under [locale] in the table", () => {
    expect(pageFiles).toEqual(Object.keys(ROUTES).sort());
  });

  it.each(Object.keys(ROUTES))("%s defines generateMetadata", (file) => {
    expect(source(file)).toMatch(/export async function generateMetadata/);
  });

  it.each(Object.entries(ROUTES))("%s reads its title and description keys", (file, meta) => {
    const text = source(file);
    [keyed(meta.title), keyed(meta.description)]
      .filter((pair): pair is readonly [string, string] => pair !== null)
      .forEach(([namespace, key]) => {
        expect(text).toContain(`"${namespace}"`);
        expect(text).toContain(`t("${key}"`);
      });
  });

  it.each(Object.keys(LOCALES))("has every title and description in %s", (locale) => {
    const messages = LOCALES[locale];
    const missing = Object.values(ROUTES)
      .flatMap((meta) => [keyed(meta.title), keyed(meta.description)])
      .filter((pair): pair is readonly [string, string] => pair !== null)
      .filter(([namespace, key]) => !messages[namespace]?.[key]?.trim());
    expect(missing).toEqual([]);
  });

  it.each(Object.keys(LOCALES))("gives each route type its own title in %s", (locale) => {
    const messages = LOCALES[locale];
    const titles = Object.values(ROUTES)
      .map((meta) => keyed(meta.title))
      .filter((pair): pair is readonly [string, string] => pair !== null)
      .map(([namespace, key]) => messages[namespace][key]);
    const notFound = messages.common.notFoundTitle;
    expect(new Set([...titles, notFound]).size).toBe(titles.length + 1);
  });

  it("reads each Learn category's own title and description", () => {
    const text = source("learn/[category]/page.tsx");
    expect(text).toContain("t(`categoryTitles.${category}`)");
    expect(text).toContain("t(`categoryDescriptions.${category}`)");
  });

  // Spec 0071 AC-8: shared recipe links preview the generated card, not the raw photo.
  it("points a recipe page's og:image at its generated card", () => {
    const text = source("recipes/[slug]/page.tsx");
    expect(text).toContain("url: recipeCardImagePath(locale, canonicalSlugPath)");
    expect(text).toContain("alt: recipeCardName(recipe, locale)");
    expect(text).not.toMatch(/images: \[\{ url: recipe\.imageUrl/);
  });

  it("reads each Learn article's description from its summary", () => {
    const text = source("learn/[category]/[slug]/page.tsx");
    expect(text).toContain("description: article.summary");
  });

  it.each(Object.keys(LOCALES))(
    "has a hand written title and description for every Learn category in %s",
    (locale) => {
      const learn = LOCALES[locale].learn as unknown as Record<string, Record<string, string>>;
      LEARN_CATEGORIES.forEach((category) => {
        expect(learn.categoryTitles?.[category]?.trim()).toBeTruthy();
        expect(learn.categoryDescriptions?.[category]?.trim()).toBeTruthy();
      });
      const titles = LEARN_CATEGORIES.map((category) => learn.categoryTitles[category]);
      expect(new Set(titles).size).toBe(titles.length);
      expect(Object.values(learn.categoryDescriptions).join(" ")).not.toMatch(/Learn about/);
    },
  );

  it("titles the locale not found page", () => {
    const text = readFileSync(join(LOCALE_DIR, "not-found.tsx"), "utf8");
    expect(text).toMatch(/export async function generateMetadata/);
    expect(text).toContain('t("notFoundTitle")');
  });
});
