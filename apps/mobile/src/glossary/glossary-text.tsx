import { useCallback, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type Text as RNText,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import {
  buildGlossaryReadMoreClickedEvent,
  buildGlossaryTermOpenedEvent,
  createGlossaryMatcher,
  findGlossaryMatches,
  glossaryReadMoreArticle,
  indexGlossaryTerms,
  type GlossarySurface,
  type GlossaryTerm,
  type Locale,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { Text, type TextProps } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";

/** AC-14: sent every time a term opens. Only the slug, the text's locale, and the surface. */
export const trackGlossaryTermOpened = (slug: string, locale: Locale, surface: GlossarySurface) => {
  const event = buildGlossaryTermOpenedEvent({ term_slug: slug, locale, surface });
  track(event.name, event.properties);
};

interface GlossaryTextProps {
  readonly text: string;
  /** No terms (the default everywhere but the recipe and Learn screens) renders the plain text (AC-11). */
  readonly terms?: readonly GlossaryTerm[];
  /** The language the text is written in (AC-4), not the UI locale. */
  readonly locale: Locale;
  readonly surface: GlossarySurface;
  readonly variant?: TextProps["variant"];
}

const NO_TERMS: readonly GlossaryTerm[] = [];

/** Moves screen reader focus to `node`; a no op when it has no native view (a nested span on Android). */
export const focusNode = (node: RNText | null) => {
  const handle = node ? findNodeHandle(node) : null;
  if (handle !== null) {
    AccessibilityInfo.setAccessibilityFocus(handle);
  }
};

/**
 * Text with each linkable technique term as a tappable span at its first
 * occurrence (spec 0084 AC-1). Every other character, line breaks included,
 * renders exactly as given. A term opens `GlossarySheet` (AC-2).
 */
export function GlossaryText({
  text,
  terms = NO_TERMS,
  locale,
  surface,
  variant = "body",
}: GlossaryTextProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const matcher = useMemo(() => createGlossaryMatcher(terms, locale), [terms, locale]);
  const termsBySlug = useMemo(() => indexGlossaryTerms(terms), [terms]);
  const segments = useMemo(() => findGlossaryMatches(matcher, text).segments, [matcher, text]);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  // A nested span is not focusable on its own on Android, so screen reader
  // focus returns to the paragraph that holds the term (AC-2).
  const paragraphRef = useRef<RNText>(null);

  const close = useCallback(() => setOpenSlug(null), []);
  const returnFocus = useCallback(() => focusNode(paragraphRef.current), []);

  if (terms.length === 0) {
    return <Text variant={variant}>{text}</Text>;
  }

  const openTerm = openSlug === null ? undefined : termsBySlug.get(openSlug);

  return (
    <>
      <Text ref={paragraphRef} variant={variant}>
        {segments.map((segment, index) => {
          if (typeof segment === "string") {
            return segment;
          }
          const term = termsBySlug.get(segment.slug);
          if (!term) {
            return segment.text;
          }
          return (
            <Text
              key={index}
              variant={variant}
              accessibilityRole="button"
              accessibilityHint={t("glossary.termHint", { term: term.name })}
              onPress={() => {
                trackGlossaryTermOpened(term.slug, locale, surface);
                setOpenSlug(term.slug);
              }}
              style={[styles.term, { textDecorationColor: theme.text }]}
            >
              {segment.text}
            </Text>
          );
        })}
      </Text>
      <GlossarySheet
        term={openTerm ?? null}
        surface={surface}
        onClose={close}
        onClosed={returnFocus}
      />
    </>
  );
}

interface GlossarySheetProps {
  /** Null keeps the sheet closed. */
  readonly term: GlossaryTerm | null;
  /** Where the sheet was opened, sent with the Read more event (AC-14). */
  readonly surface: GlossarySurface;
  readonly onClose: () => void;
  /** After the sheet is gone, so focus lands on what is visible again. */
  readonly onClosed: () => void;
}

/**
 * The term's name and definition in a bottom sheet (AC-2). Close, a tap on
 * the backdrop, or the Android back action closes it. Read more opens the
 * term's Learn article when AC-6 allows.
 */
export function GlossarySheet({ term, surface, onClose, onClosed }: GlossarySheetProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const mocktailsOnly = useMocktailsOnly();
  const headingRef = useRef<RNText>(null);
  const readMore = term ? glossaryReadMoreArticle(term, mocktailsOnly) : null;

  const openReadMore = () => {
    if (!term || !readMore) return;
    const event = buildGlossaryReadMoreClickedEvent({ term_slug: term.slug, surface });
    track(event.name, event.properties);
    onClose();
    router.push({
      pathname: "/learn/[category]/[id]",
      params: { category: readMore.category, id: readMore.id },
    });
  };

  const close = () => {
    onClose();
    // iOS calls onDismiss once the sheet is gone; Android does not reliably.
    if (Platform.OS !== "ios") {
      onClosed();
    }
  };

  return (
    <Modal
      visible={term !== null}
      transparent
      animationType="slide"
      onRequestClose={close}
      onShow={() => focusNode(headingRef.current)}
      onDismiss={Platform.OS === "ios" ? onClosed : undefined}
    >
      <Pressable
        style={styles.overlay}
        onPress={close}
        accessible={false}
        importantForAccessibility="no"
      >
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={() => undefined}
          accessible={false}
          accessibilityViewIsModal
        >
          {term && (
            <View style={styles.content}>
              {/* Announced first when the sheet opens, so the reader hears the term name. */}
              <Text ref={headingRef} variant="subheading" accessibilityRole="header">
                {term.name}
              </Text>
              <Text variant="body">{term.definition}</Text>
              <View style={styles.actions}>
                {readMore ? (
                  <Pressable accessibilityRole="link" onPress={openReadMore} hitSlop={8}>
                    <Text variant="body" style={[styles.readMore, { color: theme.accent }]}>
                      {t("glossary.readMore")}
                      {/* Learn is English only, so say so in any other UI locale (AC-6). */}
                      {i18n.language !== "en" ? ` ${t("glossary.inEnglish")}` : null}
                    </Text>
                  </Pressable>
                ) : (
                  <View />
                )}
                <Button variant="secondary" onPress={close}>
                  {t("glossary.close")}
                </Button>
              </View>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  term: {
    textDecorationLine: "underline",
    // Dotted on iOS; Android draws only a solid underline. Either way the
    // term is not marked by color alone (AC-1).
    textDecorationStyle: "dotted",
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  sheet: {
    borderWidth: 1,
    borderTopLeftRadius: Radii.large,
    borderTopRightRadius: Radii.large,
    padding: Spacing.four,
    paddingBottom: Spacing.six,
  },
  content: {
    gap: Spacing.three,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
  },
  readMore: {
    textDecorationLine: "underline",
    fontWeight: "600",
  },
});
