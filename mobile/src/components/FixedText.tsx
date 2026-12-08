import React from "react";
import { Text as RNText, TextInput as RNTextInput } from "react-native";

/**
 * How far the phone's text-size setting (Settings → Display & Brightness →
 * Text Size / Accessibility larger text) may enlarge the app's text.
 * People who need bigger text get it, but capped so cards and the nav bar
 * keep their layout. Smaller-than-default settings are still respected.
 */
export const MAX_FONT_SCALE = 1.2;

/** Text and TextInput with capped font scaling. Import these instead of the react-native ones. */
export function Text(props: React.ComponentProps<typeof RNText>) {
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />;
}

export function TextInput(props: React.ComponentProps<typeof RNTextInput>) {
  return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />;
}
