// Ranking claims both stores reject or penalize. The listing test fails if
// any listing field contains one. Entries written only in Latin letters match
// whole words after normalizing (so "best" never hits "bestow"); any other
// entry matches as a substring. Spec 0057, AC-4.
import type { ListingLocale } from "./types";

const SHARED = ["best", "top", "#1", "number one"] as const;

export const BANNED_RANKING_WORDS: Readonly<Record<ListingLocale, readonly string[]>> = {
  en: [...SHARED, "greatest", "leading"],
  es: [...SHARED, "mejor", "mejores", "número uno", "líder"],
  pt: [...SHARED, "melhor", "melhores", "número um", "líder"],
  fr: [...SHARED, "meilleur", "meilleure", "meilleurs", "meilleures", "numéro un", "leader"],
  ja: [...SHARED, "最高", "最強", "一番", "ナンバーワン", "No.1", "１位", "トップ"],
  zh: [...SHARED, "最好", "最佳", "第一", "顶级", "头号", "排名"],
};
