import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import { AuthError, completePasswordReset } from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { PasswordInput } from "@/components/password-input";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { supabase } from "@/lib/supabase";
import { withMocktailsHidden } from "@/mocktails/with-mocktails-hidden";

function ResetPasswordScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const completeReset = useMutation({
    mutationFn: (newPassword: string) => completePasswordReset(supabase, newPassword),
    onSuccess: () => router.replace("/account"),
  });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={styles.topBar}>
        <BackButton />
      </View>
      <View style={styles.centered}>
        <Card style={styles.card}>
          <Text variant="heading">Set a new password</Text>
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            value={password}
            onChangeText={setPassword}
          />
          {completeReset.isError && (
            <Text variant="bodySmall" style={{ color: theme.danger }}>
              {completeReset.error instanceof AuthError &&
              completeReset.error.reason === "weak_password"
                ? "Password must be at least 6 characters."
                : "Something went wrong. Check your connection and try again."}
            </Text>
          )}
          <Button disabled={completeReset.isPending} onPress={() => completeReset.mutate(password)}>
            {completeReset.isPending ? "Saving…" : "Save new password"}
          </Button>
        </Card>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.six,
  },
  card: {
    gap: Spacing.two,
    width: "100%",
  },
});

// Hidden in mocktails only mode (spec 0063 AC-10 to AC-12).
export default withMocktailsHidden(ResetPasswordScreen);
