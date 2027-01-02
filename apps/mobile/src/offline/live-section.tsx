import { useState, type ReactNode } from "react";
import { View } from "react-native";

/**
 * Spec 0114 AC-8: a recipe screen section that needs the network, hidden
 * while offline. Never mounted until it has shown online on this visit, so a
 * screen opened offline starts no fetch that can't succeed. Once shown it
 * stays mounted and only hides, so a typed note or comment draft (local
 * state) survives a signal drop. `display: "none"` also hides it from screen
 * readers.
 */
export function LiveSection({
  online,
  children,
}: {
  readonly online: boolean;
  readonly children: ReactNode;
}) {
  const [shownOnline, setShownOnline] = useState(online);
  // Adjust state while rendering (React's pattern for state derived from a
  // prop), so the first online render mounts the section with no extra pass.
  if (online && !shownOnline) setShownOnline(true);
  if (!shownOnline) return null;
  return <View style={online ? undefined : styles.hidden}>{children}</View>;
}

const styles = { hidden: { display: "none" } } as const;
