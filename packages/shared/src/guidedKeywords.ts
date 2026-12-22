// Guided make it mode (spec 0103 AC-8, AC-9): the words that place the shake
// or stir timer and read its length, one entry per locale. Matching always
// adds the English entry, since untranslated catalog text falls back to
// English. Pure data plus one matcher; no I/O.
//
// Entry syntax: a plain entry matches a whole word; a trailing `*` matches a
// word that starts with it ("agit*" matches agita, agite, agitar). Entries in
// Chinese, Japanese, or Korean script match anywhere, since those languages
// put no spaces between words. Keep shaker words out of the shake lists
// ("shaker", "शेकर", "摇酒壶", "シェーカー", "셰이커"): they name the tool, not
// the action, and would put the timer on the "add to the shaker" step.
// Spec: docs/specs/0103-guided-make-it-mode/index.md

import type { Locale } from "./locale";

export interface GuidedLocaleKeywords {
  readonly shake: readonly string[];
  readonly stir: readonly string[];
  /** Strain or pour words: the timer falls back to the step before the first one. */
  readonly strainPour: readonly string[];
  /** Words that follow a number of seconds ("15 seconds", "15秒"). */
  readonly seconds: readonly string[];
  /** Words between the two ends of a range, besides the dashes and tildes every locale shares. */
  readonly rangeWords: readonly string[];
}

export const GUIDED_KEYWORDS: Readonly<Record<Locale, GuidedLocaleKeywords>> = {
  en: {
    shake: ["shake", "shakes", "shaken", "shaking", "shook"],
    stir: ["stir", "stirs", "stirred", "stirring"],
    strainPour: ["strain*", "pour*"],
    seconds: ["seconds", "second", "secs", "sec", "s"],
    rangeWords: ["to"],
  },
  es: {
    shake: ["agit*", "batir", "bate", "bata"],
    stir: ["remov*", "remuev*", "remuév*", "revolv*", "revuelv*"],
    strainPour: ["cuel*", "colar", "colado", "vierte", "vierta", "verter"],
    seconds: ["segundos", "segundo", "seg"],
    rangeWords: ["a"],
  },
  pt: {
    shake: ["agit*", "bata", "bater"],
    stir: ["mexa", "mexer", "mexe", "mexendo"],
    strainPour: ["coe", "coar", "coado", "coada", "despej*", "verta", "verter"],
    seconds: ["segundos", "segundo", "seg"],
    rangeWords: ["a"],
  },
  fr: {
    shake: ["secou*", "agit*"],
    stir: ["remu*", "touill*"],
    strainPour: ["filtr*", "versez", "verser", "versé", "passez"],
    seconds: ["secondes", "seconde", "s"],
    rangeWords: ["à"],
  },
  ru: {
    shake: ["встряхн*", "встряхив*", "взболта*", "взбей*"],
    stir: ["перемеш*", "помеш*", "размеш*"],
    strainPour: ["процед*", "налей*", "нали*", "вылей*", "перелей*"],
    seconds: ["секунд*", "сек"],
    rangeWords: ["до"],
  },
  hi: {
    shake: ["शेक", "हिलाएं", "हिलाएँ", "हिलाइए", "झाड़ें", "झाड़िए"],
    stir: ["स्टर", "चलाएं", "चलाएँ", "चलाइए", "हिलाइए", "हिलाएं"],
    strainPour: ["स्ट्रेन", "छान*", "उड़ेल*"],
    seconds: ["सेकंड", "सेकेंड", "सेकण्ड"],
    rangeWords: ["से"],
  },
  ja: {
    shake: ["シェイク", "シェーク", "振り", "振って", "振る"],
    stir: ["ステア", "かき混ぜ", "混ぜ"],
    strainPour: ["ストレーン", "ストレイン", "ストレーニング", "注ぎ", "注ぐ", "濾", "漉"],
    seconds: ["秒"],
    rangeWords: ["から"],
  },
  ko: {
    shake: ["셰이크", "쉐이크", "흔들"],
    stir: ["저어", "젓", "스터", "스테어"],
    strainPour: ["스트레인", "걸러", "거르", "부어", "붓", "따르"],
    seconds: ["초"],
    rangeWords: ["에서"],
  },
  zh: {
    shake: ["摇匀", "摇晃", "摇动", "摇和", "摇荡", "摇一摇", "摇制"],
    stir: ["搅拌", "搅匀", "搅动"],
    strainPour: ["滤入", "过滤", "滤出", "倒入", "倒进", "斟入"],
    seconds: ["秒钟", "秒"],
    rangeWords: ["至", "到"],
  },
};

/** The dashes and tildes every locale uses between the ends of a range. */
export const GUIDED_RANGE_SYMBOLS: readonly string[] = ["-", "–", "—", "~", "～", "〜"];

const CJK_SCRIPT =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\u1100-\u11ff]/u;

/** True for an entry written in Chinese, Japanese, or Korean script (matched anywhere). */
export function isCjkKeyword(entry: string): boolean {
  return CJK_SCRIPT.test(entry);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/** The regex source for one entry, with word edges for scripts that space their words. */
export function keywordPattern(entry: string): string {
  const prefix = entry.endsWith("*");
  const word = escapeRegExp(prefix ? entry.slice(0, -1) : entry).replace(/ /gu, "\\s+");
  if (isCjkKeyword(entry)) return word;
  // Letters and combining marks (Devanagari vowel signs) both count as part of a word.
  return `(?<![\\p{L}\\p{M}])${word}${prefix ? "" : "(?![\\p{L}\\p{M}])"}`;
}

/** The entries for a language, with the English ones always added (AC-8, AC-9). */
export function keywordsWithEnglish(
  language: Locale,
  pick: (keywords: GuidedLocaleKeywords) => readonly string[],
): readonly string[] {
  const own = pick(GUIDED_KEYWORDS[language]);
  return language === "en" ? own : [...own, ...pick(GUIDED_KEYWORDS.en)];
}

/** Whether `text` contains any of the entries. */
export function textHasKeyword(text: string, entries: readonly string[]): boolean {
  if (entries.length === 0) return false;
  const pattern = new RegExp(entries.map(keywordPattern).join("|"), "iu");
  return pattern.test(text.normalize("NFC"));
}
