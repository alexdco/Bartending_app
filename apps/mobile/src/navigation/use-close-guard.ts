import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { useNavigation } from "expo-router";
// Expo Router 57 runs its own copy of React Navigation, so the hook comes
// from it, or it finds no navigation object (spec 0102 AC-2).
import { usePreventRemove } from "expo-router/react-navigation";

import { closeDecision, type CloseGuardState } from "./close-guard";

export interface CloseGuardPrompt {
  readonly title: string;
  readonly keep: string;
  readonly discard: string;
}

export interface CloseGuardOptions extends CloseGuardState {
  readonly prompt: CloseGuardPrompt;
}

export interface CloseGuard {
  /**
   * Leaves the screen on purpose (after a save, or a link that closes first)
   * without the guard stepping in. The exit runs from an effect on the next
   * render: `usePreventRemove` reads a render time value, so navigating in the
   * same tick would still hit the old prevention and show the prompt.
   */
  readonly leave: (exit: () => void) => void;
}

/**
 * Spec 0104: one guard for every way a capture modal closes. `block` eats the
 * close (the iOS sheet snaps back, Android back does nothing); `confirm` asks
 * first, the version editor's prompt; `allow` closes. Call it above any early
 * return so hook order never changes.
 */
export function useCloseGuard({ busy, dirty, prompt }: CloseGuardOptions): CloseGuard {
  const navigation = useNavigation();
  const [pendingExit, setPendingExit] = useState<{ readonly run: () => void } | null>(null);
  const decision = closeDecision({ busy, dirty });

  usePreventRemove(pendingExit === null && decision !== "allow", ({ data }) => {
    if (decision === "block") return;
    Alert.alert(prompt.title, undefined, [
      { text: prompt.keep, style: "cancel" },
      {
        text: prompt.discard,
        style: "destructive",
        onPress: () => navigation.dispatch(data.action),
      },
    ]);
  });

  useEffect(() => {
    pendingExit?.run();
  }, [pendingExit]);

  const leave = useCallback((exit: () => void) => setPendingExit({ run: exit }), []);
  return { leave };
}
