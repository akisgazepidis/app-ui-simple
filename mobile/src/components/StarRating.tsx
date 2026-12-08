import React from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export const STAR_COLOR = "#FBBF24";
const STARS = [1, 2, 3, 4, 5];

interface StarRatingProps {
  /** 0-5; halves are shown as a half star. */
  value: number;
  size?: number;
  color?: string;
  /** Colour of the empty stars. */
  emptyColor?: string;
  /** Makes the stars tappable: called with 1-5. */
  onRate?: (stars: number) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

function iconFor(star: number, value: number) {
  if (value >= star - 0.25) return "star" as const;
  if (value >= star - 0.75) return "star-half" as const;
  return "star-outline" as const;
}

export default function StarRating({
  value,
  size = 16,
  color = STAR_COLOR,
  emptyColor = color,
  onRate,
  disabled,
  style,
}: StarRatingProps) {
  return (
    <View style={[styles.row, style]}>
      {STARS.map((star) => {
        const icon = iconFor(star, value);
        const starIcon = (
          <Ionicons
            name={icon}
            size={size}
            color={icon === "star-outline" ? emptyColor : color}
          />
        );

        return onRate ? (
          <Pressable
            key={star}
            onPress={() => onRate(star)}
            disabled={disabled}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`${star}/5`}
          >
            {starIcon}
          </Pressable>
        ) : (
          <View key={star}>{starIcon}</View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
});
