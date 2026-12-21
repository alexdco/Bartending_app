import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Markdown from "react-native-markdown-display";
import { isLearnCategory, isMocktailsHiddenLearnCategory } from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing, TypeScale } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useLearnArticleDetail } from "@/learn/use-learn-articles";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { MocktailsUnavailable } from "@/mocktails/mocktails-unavailable";

function LearnArticleContent() {
  const theme = useTheme();
  const { category: categoryParam, id } = useLocalSearchParams<{ category: string; id: string }>();
  const category = isLearnCategory(categoryParam) ? categoryParam : null;

  const { data: article, error, isPending } = useLearnArticleDetail(category ?? "other", id);

  if (!category) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <BackButton />
        <View style={styles.centered}>
          <EmptyState title="Not found" description="This category doesn't exist." />
        </View>
      </SafeAreaView>
    );
  }

  if (isPending) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <BackButton />
        <View style={styles.centered}>
          <Spinner label="Loading article" />
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <BackButton />
        <View style={styles.centered}>
          <EmptyState
            title="Something went wrong"
            description="We couldn't load this article. Check your connection and try again."
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!article) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <BackButton />
        <View style={styles.centered}>
          <EmptyState title="Not found" description="This article isn't available." />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton />
        <Text variant="display">{article.title}</Text>
        <Markdown
          style={{
            body: { color: theme.text, fontSize: TypeScale.body.size },
            heading2: { color: theme.text, fontWeight: "600" },
            heading3: { color: theme.text, fontWeight: "600" },
            link: { color: theme.accent },
          }}
        >
          {article.bodyMarkdown}
        </Markdown>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: Spacing.three,
    padding: Spacing.four,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
});

// Spirits, wine, and beer articles show the notice in mocktails only mode,
// before the article is fetched (spec 0063 AC-9).
export default function LearnArticleScreen() {
  const { category } = useLocalSearchParams<{ category: string }>();
  const mocktailsOnly = useMocktailsOnly();
  if (mocktailsOnly && isMocktailsHiddenLearnCategory(category ?? "")) {
    return <MocktailsUnavailable />;
  }
  return <LearnArticleContent />;
}
