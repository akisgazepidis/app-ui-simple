import React from "react";
import { Image, StyleProp, StyleSheet, TextStyle } from "react-native";
import { Text } from "./FixedText";
import { getProductEmoji } from "../data/earthProductIcons";
import { PRODUCT_IMAGES } from "../data/productImages";
import type { EarthCategory } from "../data/earthProductCategories";

type Props = {
  name: string;
  /** The emoji text style; its fontSize sets the picture size. */
  style?: StyleProp<TextStyle>;
  category?: EarthCategory | null;
};

/** A product's picture, or its emoji when there is no picture yet. */
export function ProductIcon({ name, style, category }: Props) {
  const source = PRODUCT_IMAGES[name.trim()];
  if (!source) {
    return <Text style={style}>{getProductEmoji(name, category)}</Text>;
  }

  const flat = StyleSheet.flatten(style) ?? {};
  const fontSize = flat.fontSize ?? 24;
  const side = Math.round(fontSize * 1.2);
  const lineHeight = flat.lineHeight ?? side;
  const extra = Math.max(0, (lineHeight - side) / 2);

  return (
    <Image
      source={source}
      accessibilityLabel={name}
      resizeMode="contain"
      style={{
        width: side,
        height: side,
        marginTop: (flat.marginTop as number | undefined ?? 0) + extra,
        marginBottom: (flat.marginBottom as number | undefined ?? 0) + extra,
        marginLeft: flat.marginLeft,
        marginRight: flat.marginRight,
        alignSelf: flat.alignSelf,
      }}
    />
  );
}
