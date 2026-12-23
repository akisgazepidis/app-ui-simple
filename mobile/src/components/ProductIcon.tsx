import React from "react";
import {
  Image,
  ImageSourcePropType,
  StyleProp,
  StyleSheet,
  TextStyle,
} from "react-native";
import { Text } from "./FixedText";
import { getCategoryEmoji, getProductEmoji } from "../data/earthProductIcons";
import { PRODUCT_IMAGES } from "../data/productImages";
import { CATEGORY_IMAGES } from "../data/categoryImages";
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
  return <IconPicture source={source} label={name} style={style} />;
}

/** A category's tile picture, or its emoji when there is no picture yet. */
export function CategoryIcon({
  category,
  style,
}: {
  category: EarthCategory;
  /** The emoji text style; its fontSize sets the picture size. */
  style?: StyleProp<TextStyle>;
}) {
  const source = CATEGORY_IMAGES[category];
  if (!source) {
    return <Text style={style}>{getCategoryEmoji(category)}</Text>;
  }
  return <IconPicture source={source} label={category} style={style} />;
}

/** The picture sized like the emoji it replaces, so layouts don't move. */
function IconPicture({
  source,
  label,
  style,
}: {
  source: ImageSourcePropType;
  label: string;
  style?: StyleProp<TextStyle>;
}) {
  const flat = StyleSheet.flatten(style) ?? {};
  const fontSize = flat.fontSize ?? 24;
  const side = Math.round(fontSize * 1.2);
  const lineHeight = flat.lineHeight ?? side;
  const extra = Math.max(0, (lineHeight - side) / 2);

  return (
    <Image
      source={source}
      accessibilityLabel={label}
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
