import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import {
  BRAND_NAME,
  colors,
  extractIdFromRecipeSlug,
  fetchRecipeDetail,
  type Locale,
} from "@bartendingapp/shared";
import { routing } from "@/i18n/routing";
import { supabasePublic } from "@/lib/supabase-public";
import { OG_CARD_ID, OG_CARD_SIZE, SHARE_IMAGE_LOCALE, recipeCardName } from "@/lib/open-graph";
import { DISPLAY_FONT_BY_LOCALE, DISPLAY_FONT_FILES, isShareImageFont } from "@/lib/display-font";
import { loadRecipeCardPhoto } from "@/recipes/recipe-card-photo";

// Spec 0071 AC-8 to AC-11, AC-14: one share card per recipe and locale, the
// drink photo beside its name and the brand on charcoal. No
// generateStaticParams: each card renders on its first request, then stays
// cached for a day (AC-11).

export const revalidate = 86400;

const CONTENT_TYPE = "image/png";
const PHOTO_SIZE = OG_CARD_SIZE.height;
const NAME_SHORT_MAX = 24;
const { bg, surface, accent, text, textMuted } = colors.dark;

interface CardParams {
  locale: string;
  slug: string;
}

/**
 * The live recipe for these params, or null. It never follows a hidden
 * duplicate's redirect: the page already sends shared links to the kept
 * recipe, so its card is the one that gets requested.
 */
const findRecipe = cache(async (locale: string, slug: string) => {
  const id = extractIdFromRecipeSlug(slug);
  if (!hasLocale(routing.locales, locale) || !id) {
    return null;
  }
  const recipe = await fetchRecipeDetail(supabasePublic, id, locale);
  return recipe ? { recipe, locale: locale as Locale } : null;
});

/** The card's recipe, or a 404 for the image itself (AC-14). */
async function loadRecipe(locale: string, slug: string) {
  const loaded = await findRecipe(locale, slug);
  if (!loaded) {
    notFound();
  }
  return loaded;
}

function GlassMark({ size, fill, stroke }: { size: number; fill: string; stroke: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M4 4h16l-6.5 8.5V18h3a1 1 0 0 1 0 2H7.5a1 1 0 0 1 0-2h3v-5.5L4 4Z" fill={fill} />
      <path d="M7.5 6h9" stroke={stroke} strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

// Next also calls this from the route's own static params step, with only
// `locale` known and no `slug`; that step needs just the image id. The docs
// type params as a plain object, but on demand renders pass a Promise, so
// awaiting handles both. The page sets the card's alt itself (AC-8).
export async function generateImageMetadata({
  params,
}: {
  params: Partial<CardParams> | Promise<Partial<CardParams>>;
}) {
  const { locale, slug } = await params;
  const base = { id: OG_CARD_ID, size: OG_CARD_SIZE, contentType: CONTENT_TYPE };
  if (locale === undefined || slug === undefined) {
    return [base];
  }
  // Nested routes (guided mode at `make`, spec 0103 AC-15) inherit this, so a
  // missing recipe gets no card rather than a 404 here: each page shows its
  // own not found (the recipe page's `notFound()`, guided mode's own state).
  const loaded = await findRecipe(locale, slug);
  if (!loaded) {
    return [];
  }
  return [{ ...base, alt: recipeCardName(loaded.recipe, loaded.locale) }];
}

export default async function RecipeCardImage({ params }: { params: Promise<CardParams> }) {
  const { locale: requested, slug } = await params;
  const { recipe, locale } = await loadRecipe(requested, slug);

  const name = recipeCardName(recipe, locale);
  const font = DISPLAY_FONT_BY_LOCALE[SHARE_IMAGE_LOCALE[locale]];
  if (!isShareImageFont(font)) {
    throw new Error(`No bundled share image font for "${locale}"; map it in SHARE_IMAGE_LOCALE`);
  }
  const display = DISPLAY_FONT_FILES[font];
  const [fontData, photo] = await Promise.all([
    readFile(join(process.cwd(), "src/assets/fonts", display.file)),
    loadRecipeCardPhoto(recipe.imageUrl),
  ]);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: bg,
        borderBottom: `16px solid ${accent}`,
      }}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the image renderer draws plain <img> only
        <img
          src={photo}
          alt=""
          width={PHOTO_SIZE}
          height={PHOTO_SIZE}
          style={{ width: PHOTO_SIZE, height: PHOTO_SIZE, objectFit: "cover" }}
        />
      ) : (
        // AC-9: the placeholder glass where the photo would be.
        <div
          style={{
            width: PHOTO_SIZE,
            height: PHOTO_SIZE,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: surface,
          }}
        >
          <GlassMark size={240} fill={accent} stroke={surface} />
        </div>
      )}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 56px 48px",
        }}
      >
        <div
          style={{
            display: "block",
            fontFamily: display.name,
            fontSize: name.length > NAME_SHORT_MAX ? 56 : 72,
            lineHeight: 1.1,
            color: text,
            letterSpacing: -1,
            lineClamp: 3,
          }}
        >
          {name}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 16 }}>
          <GlassMark size={56} fill={accent} stroke={bg} />
          <div style={{ fontFamily: display.name, fontSize: 36, color: textMuted }}>
            {BRAND_NAME}
          </div>
        </div>
      </div>
    </div>,
    {
      ...OG_CARD_SIZE,
      fonts: [{ name: display.name, data: fontData, style: "normal", weight: 600 }],
    },
  );
}
