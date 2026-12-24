import { getTranslations } from "next-intl/server";
import {
  buildRecipeSlugPath,
  localizedPath,
  splitStarterKitPreview,
  type Locale,
  type StarterKitCompletedRecipe,
  type StarterKitRow,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { EmptyState } from "@/components/empty-state";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { siteAbsoluteUrl } from "@/lib/site-url";
import { serializeJsonLd } from "@/seasonal/seasonal-json-ld";
import { StarterBottlesCtaLink } from "./starter-bottles-cta-link";
import { getStarterBottles } from "./starter-bottles-data";
import { buildStarterBottlesItemListJsonLd } from "./starter-bottles-json-ld";

/** Spec 0095 AC-4: completed drinks shown inline per row; the rest sit in a <details>. */
export const STARTER_BOTTLES_VISIBLE_DRINKS = 6;

// Spec 0095: the public "best starter bottles" page. Server rendered from the
// full bar catalog (the server never knows the visitor's mode); mocktails
// handling is CSS only (AC-10), so nothing here reads cookies or headers.
export async function StarterBottlesPage({ locale }: { readonly locale: Locale }) {
  const t = await getTranslations("starterBottles");
  const kit = await getStarterBottles(locale);
  const rows = kit.rows;
  const empty = rows.length === 0;

  const jsonLd = empty
    ? null
    : buildStarterBottlesItemListJsonLd({
        name: t("title"),
        pageUrl: siteAbsoluteUrl(localizedPath(locale, "/best-starter-bottles")),
        rows,
      });

  return (
    <main className="flex flex-1 flex-col gap-four p-six">
      {jsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
        />
      ) : null}
      <BackButton fallbackHref="/" />

      {/* AC-10: hidden before paint under either mocktails switch. */}
      <div data-mocktails="hide" data-drink-list="full" className="flex flex-col gap-four">
        <Text variant="display" as="h1">
          {t("title")}
        </Text>
        <Text variant="body" muted>
          {t("intro")}
        </Text>
        <StarterBottlesCtaLink position="top" label={t("cta")} />

        {empty ? (
          <EmptyState title={t("emptyTitle")} description={t("emptyDescription")} />
        ) : (
          <>
            <ol className="flex list-none flex-col gap-three">
              {rows.map((row) => (
                <StarterBottleRow key={row.ingredientId} row={row} />
              ))}
            </ol>
            <Text variant="bodySmall" muted>
              {t("methodNote")}
            </Text>
          </>
        )}

        <StarterBottlesCtaLink position="bottom" label={t("cta")} />
      </div>

      {/* AC-10: shown only under a mocktails switch (globals.css). */}
      <section
        data-starter-bottles-notice
        aria-labelledby="starter-bottles-notice-title"
        className="flex flex-col gap-two"
      >
        <Text variant="heading" as="h2" id="starter-bottles-notice-title">
          {t("noticeTitle")}
        </Text>
        <Text variant="body" muted>
          {t("noticeText")}
        </Text>
        <Link href="/starter-kit" className="self-start text-body text-accent underline">
          {t("noticeLink")}
        </Link>
      </section>
    </main>
  );
}

async function StarterBottleRow({ row }: { readonly row: StarterKitRow }) {
  const t = await getTranslations("starterBottles");
  const tKit = await getTranslations("starterKit");
  const { shown, remaining } = splitStarterKitPreview(row, STARTER_BOTTLES_VISIBLE_DRINKS);
  const hidden = row.completedRecipes.slice(STARTER_BOTTLES_VISIBLE_DRINKS);

  return (
    <li className="flex flex-col gap-two rounded-large border border-border bg-surface p-four">
      {/* AC-15: the rank is plain text, so the list is not numbered twice. */}
      <Text variant="subheading" as="h2">
        <span className="text-accent">{row.rank}.</span> {row.name}
      </Text>
      <Text variant="bodySmall" muted>
        {row.closerCount === null
          ? tKit("added", { count: row.addedCount })
          : tKit("closer", { count: row.closerCount })}
        {" · "}
        {tKit("runningTotal", { count: row.runningTotal })}
      </Text>

      {shown.length > 0 ? <DrinkLinks recipes={shown} /> : null}
      {remaining > 0 ? (
        <details className="flex flex-col gap-one">
          <summary className="cursor-pointer self-start text-body-small text-accent underline">
            {t("moreDrinks", { count: remaining })}
          </summary>
          <DrinkLinks recipes={hidden} />
        </details>
      ) : null}
    </li>
  );
}

function DrinkLinks({ recipes }: { readonly recipes: readonly StarterKitCompletedRecipe[] }) {
  return (
    <ul className="flex flex-wrap gap-x-three gap-y-one">
      {recipes.map((recipe) => (
        <li key={recipe.id}>
          <Link
            href={`/recipes/${buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName)}`}
            className="text-body-small text-accent underline"
          >
            {recipe.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
