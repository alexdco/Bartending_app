import en from "../../messages/en.json";
import es from "../../messages/es.json";

// Every visible text locator reads its string from the locale files, so a
// copy change never silently breaks a test (spec 0101).
export type SmokeLocale = "en" | "es";

const MESSAGES = { en, es } as const;

export const messagesFor = (locale: SmokeLocale): typeof en => MESSAGES[locale];
