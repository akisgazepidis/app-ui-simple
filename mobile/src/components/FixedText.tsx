import React from "react";
import { Text as RNText, TextInput as RNTextInput } from "react-native";

/**
 * Text and TextInput that ignore the phone's text-size setting
 * (Settings → Display & Brightness → Text Size), so the app looks the
 * same on every device. Import these instead of the react-native ones.
 */
export function Text(props: React.ComponentProps<typeof RNText>) {
  return <RNText allowFontScaling={false} {...props} />;
}

export function TextInput(props: React.ComponentProps<typeof RNTextInput>) {
  return <RNTextInput allowFontScaling={false} {...props} />;
}
