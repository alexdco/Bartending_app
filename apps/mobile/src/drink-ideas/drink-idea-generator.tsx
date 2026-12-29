import type { ReactNode } from "react";
import { StyleSheet, Text as RNText } from "react-native";
import { useRouter } from "expo-router";
import { drinkIdeaLimitMessage, GenerateDrinkIdeaError, type Locale } from "@bartendingapp/shared";

import { Button, type ButtonProps } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { useActiveLocale } from "@/i18n";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { GeneratedRecipeCard } from "./generated-recipe-card";
import { useGenerateDrinkIdea } from "./use-generate-drink-idea";

export const MIN_PANTRY_INGREDIENTS_FOR_GENERATION = 2;

function generateErrorMessage(reason: GenerateDrinkIdeaError["reason"], resetsAt?: string): string {
  switch (reason) {
    case "no_session":
      return "We couldn't verify your session. Check your connection and try again.";
    case "quota_exceeded":
      return resetsAt
        ? `You've reached today's generation limit. Try again after ${new Date(resetsAt).toLocaleString()}.`
        : "You've reached today's generation limit. Try again tomorrow.";
    case "pantry_too_small":
      return "Add a couple more pantry ingredients to generate an idea.";
    default:
      return "We couldn't generate a drink idea. Try again.";
  }
}

// This screen has no translation support yet (feature 41), so its copy stays
// English; the reset time still follows the app's locale (spec 0034 AC-6).
const SCREEN_COPY_LOCALE: Locale = "en";

function generateErrorDescription(
  error: unknown,
  formatLocale: Locale,
  onSignIn: () => void,
  mocktailsOnly: boolean,
): ReactNode {
  if (!(error instanceof GenerateDrinkIdeaError)) {
    return generateErrorMessage("generation_failed");
  }

  const limitMessage =
    error.reason === "quota_exceeded"
      ? drinkIdeaLimitMessage(
          // Spec 0063 AC-12: the visitor stays a guest in mocktails only mode,
          // so the copy without the sign in offer is chosen.
          mocktailsOnly
            ? { resetsAt: error.resetsAt, limitReason: error.limitReason, signInHelps: false }
            : error,
          { copyLocale: SCREEN_COPY_LOCALE, formatLocale },
        )
      : null;

  if (!limitMessage) {
    return generateErrorMessage(error.reason, error.resetsAt);
  }

  return (
    <>
      {limitMessage.before}
      {limitMessage.signInText && (
        <RNText accessibilityRole="link" onPress={onSignIn} style={styles.inlineLink}>
          {limitMessage.signInText}
        </RNText>
      )}
      {limitMessage.after}
    </>
  );
}

/**
 * The AI drink idea button and its result. Show it only once the pantry holds
 * MIN_PANTRY_INGREDIENTS_FOR_GENERATION items.
 */
export function DrinkIdeaGenerator({ variant = "secondary" }: Pick<ButtonProps, "variant">) {
  const router = useRouter();
  const locale = useActiveLocale();
  const mocktailsOnly = useMocktailsOnly();
  const generateDrinkIdea = useGenerateDrinkIdea();

  if (generateDrinkIdea.data) {
    return <GeneratedRecipeCard idea={generateDrinkIdea.data} />;
  }

  if (generateDrinkIdea.error) {
    return (
      <EmptyState
        title="Couldn't generate an idea"
        description={generateErrorDescription(
          generateDrinkIdea.error,
          locale,
          () => router.push("/account"),
          mocktailsOnly,
        )}
        action={<Button onPress={() => generateDrinkIdea.mutate()}>Retry</Button>}
      />
    );
  }

  return (
    <Button
      variant={variant}
      onPress={() => generateDrinkIdea.mutate()}
      disabled={generateDrinkIdea.isPending}
    >
      {generateDrinkIdea.isPending ? "Generating…" : "Generate a new idea"}
    </Button>
  );
}

const styles = StyleSheet.create({
  inlineLink: {
    textDecorationLine: "underline",
  },
});
