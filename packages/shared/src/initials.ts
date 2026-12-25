const WHITESPACE_RUN = /\s+/;

function firstCodePointUpper(word: string): string {
  const [first] = Array.from(word);
  return first ? Array.from(first.toLocaleUpperCase())[0] : "";
}

function initialsFromName(name: string): string {
  const tokens = name.trim().split(WHITESPACE_RUN).filter(Boolean);
  const letters = tokens.slice(0, 2).map(firstCodePointUpper).filter(Boolean);
  return letters.join("");
}

function initialFromEmail(email: string): string {
  const [first] = Array.from(email);
  return first ? Array.from(first.toLocaleUpperCase())[0] : "";
}

/**
 * Exact algorithm from spec 0018: name initials (1-2 code points, one per token),
 * falling back to the email's first code point, falling back to "?" if neither exists.
 */
export function getInitials(
  displayName: string | null | undefined,
  email: string | null | undefined,
): string {
  if (displayName) {
    const fromName = initialsFromName(displayName);
    if (fromName) {
      return fromName;
    }
  }

  if (email) {
    const fromEmail = initialFromEmail(email);
    if (fromEmail) {
      return fromEmail;
    }
  }

  return "?";
}

/** Spec 0068 AC-8, mirrored from apply_display_name on the server. */
export const DISPLAY_NAME_MAX_LENGTH = 50;

/**
 * Control (C0, DEL, C1), zero width, and bidi override or isolate
 * characters. The same class the server rejects with invalid_display_name.
 */
const REJECTED_DISPLAY_NAME_CHARACTERS = /[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁠-⁤⁦-⁩﻿]/u;

export type DisplayNameValidationError = "too_long" | "invalid_characters";

/**
 * Trims, NFC normalizes (as the server does), and validates the raw input.
 * A trimmed-to-empty value is valid: it means "clear the name". Otherwise the
 * name must be at most 50 characters (counted as code points, like Postgres
 * char_length) with no control, zero width, or bidi override characters.
 * Every script is allowed.
 */
export function validateDisplayName(
  rawValue: string,
): { trimmed: string; error: null } | { trimmed: string; error: DisplayNameValidationError } {
  const trimmed = rawValue.trim().normalize("NFC");

  if (trimmed.length === 0) {
    return { trimmed, error: null };
  }

  if (REJECTED_DISPLAY_NAME_CHARACTERS.test(trimmed)) {
    return { trimmed, error: "invalid_characters" };
  }

  if (Array.from(trimmed).length > DISPLAY_NAME_MAX_LENGTH) {
    return { trimmed, error: "too_long" };
  }

  return { trimmed, error: null };
}
