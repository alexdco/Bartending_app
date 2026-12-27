import type { Ref } from "react";
import { Text as RNText, type TextProps as RNTextProps } from "react-native";

import { Fonts, TypeScale } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

type Variant =
  "hero" | "title" | "display" | "heading" | "subheading" | "body" | "bodySmall" | "label";

const DISPLAY_VARIANTS: ReadonlySet<Variant> = new Set([
  "hero",
  "title",
  "display",
  "heading",
  "subheading",
]);

export interface TextProps extends RNTextProps {
  ref?: Ref<RNText>;
  variant?: Variant;
  muted?: boolean;
}

export function Text({ variant = "body", muted = false, style, ...rest }: TextProps) {
  const theme = useTheme();
  const scale = TypeScale[variant];
  const isDisplay = DISPLAY_VARIANTS.has(variant);

  return (
    <RNText
      style={[
        {
          fontSize: scale.size,
          lineHeight: scale.size * scale.lineHeight,
          fontFamily: isDisplay ? Fonts?.display : Fonts?.body,
          // The display face is already semibold (see DISPLAY_FONT).
          fontWeight: isDisplay ? "normal" : "400",
          color: muted ? theme.textMuted : theme.text,
        },
        style,
      ]}
      // Korean wraps between words on iOS, not mid word; no effect on text
      // without Hangul (spec 0051 AC-11). Before rest, so a caller can override.
      lineBreakStrategyIOS="hangul-word"
      {...rest}
    />
  );
}
