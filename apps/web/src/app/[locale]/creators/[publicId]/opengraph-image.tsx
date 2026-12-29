import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import {
  BRAND_NAME,
  colors,
  fetchCreatorPage,
  RATING_AVERAGE_FORMAT,
  type Locale,
} from "@bartendingapp/shared";
import { routing } from "@/i18n/routing";
import { supabasePublic } from "@/lib/supabase-public";
import { OG_CARD_ID, OG_CARD_SIZE, SHARE_IMAGE_LOCALE } from "@/lib/open-graph";
import { DISPLAY_FONT_BY_LOCALE, DISPLAY_FONT_FILES, isShareImageFont } from "@/lib/display-font";

// Spec 0110 AC-14: the creator page's share card, the name with its recipe
// count and overall rating on the brand's charcoal. Always read as a guest
// (the public key, no cookie), so an owner preview or a viewer's block never
// shapes it, and every request reads fresh, so a hidden page's card 404s at
// once.

export const dynamic = "force-dynamic";

const CONTENT_TYPE = "image/png";
const NAME_SHORT_MAX = 22;
const { bg, accent, text, textMuted } = colors.dark;

interface CardParams {
  locale: string;
  publicId: string;
}

/** The live page as a guest sees it, or null (unknown, not live, or bad params). */
const findCreator = cache(async (locale: string, publicId: string) => {
  if (!hasLocale(routing.locales, locale)) return null;
  const result = await fetchCreatorPage(supabasePublic, publicId);
  if (!result.ok || result.value.isOwner || !result.value.displayName) return null;
  return { page: result.value, locale: locale as Locale };
});

export async function generateImageMetadata({
  params,
}: {
  params: Partial<CardParams> | Promise<Partial<CardParams>>;
}) {
  const { locale, publicId } = await params;
  const base = { id: OG_CARD_ID, size: OG_CARD_SIZE, contentType: CONTENT_TYPE };
  if (locale === undefined || publicId === undefined) return [base];
  const found = await findCreator(locale, publicId);
  return found ? [{ ...base, alt: found.page.displayName ?? "" }] : [];
}

function GlassMark({ size, fill, stroke }: { size: number; fill: string; stroke: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M4 4h16l-6.5 8.5V18h3a1 1 0 0 1 0 2H7.5a1 1 0 0 1 0-2h3v-5.5L4 4Z" fill={fill} />
      <path d="M7.5 6h9" stroke={stroke} strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

export default async function CreatorCardImage({ params }: { params: Promise<CardParams> }) {
  const { locale: requested, publicId } = await params;
  const found = await findCreator(requested, publicId);
  if (!found) notFound();
  const { page, locale } = found;

  const cardLocale = SHARE_IMAGE_LOCALE[locale];
  const font = DISPLAY_FONT_BY_LOCALE[cardLocale];
  if (!isShareImageFont(font)) {
    throw new Error(`No bundled share image font for "${locale}"; map it in SHARE_IMAGE_LOCALE`);
  }
  const display = DISPLAY_FONT_FILES[font];
  const [fontData, t, tRatings] = await Promise.all([
    readFile(join(process.cwd(), "src/assets/fonts", display.file)),
    getTranslations({ locale: cardLocale, namespace: "creators" }),
    getTranslations({ locale: cardLocale, namespace: "ratings" }),
  ]);

  const name = page.displayName ?? "";
  const average =
    page.ratingAverage === null
      ? null
      : new Intl.NumberFormat(cardLocale, RATING_AVERAGE_FORMAT).format(page.ratingAverage);
  const stats = [
    t("recipeCount", { count: page.recipeCount }),
    average === null ? null : `★ ${tRatings("summary", { average, count: page.ratingCount })}`,
  ].filter((line): line is string => line !== null);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 72px 56px",
        background: bg,
        borderBottom: `16px solid ${accent}`,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div
          style={{
            display: "block",
            fontFamily: display.name,
            fontSize: name.length > NAME_SHORT_MAX ? 64 : 88,
            lineHeight: 1.1,
            color: text,
            letterSpacing: -1,
            lineClamp: 2,
          }}
        >
          {name}
        </div>
        <div
          style={{
            display: "flex",
            gap: 32,
            fontFamily: display.name,
            fontSize: 40,
            color: textMuted,
          }}
        >
          {stats.map((line) => (
            <div key={line} style={{ display: "flex" }}>
              {line}
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 16 }}>
        <GlassMark size={56} fill={accent} stroke={bg} />
        <div style={{ fontFamily: display.name, fontSize: 36, color: textMuted }}>{BRAND_NAME}</div>
      </div>
    </div>,
    {
      ...OG_CARD_SIZE,
      fonts: [{ name: display.name, data: fontData, style: "normal", weight: 600 }],
    },
  );
}
