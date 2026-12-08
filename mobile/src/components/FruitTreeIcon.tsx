import React from "react";
import { StyleSheet, View } from "react-native";

const LEAF = "#15803d";
const LEAF_LIGHT = "#22a04b";
const TRUNK = "#8b5a2b";
const FRUIT = "#ef4444";
// Width of each trunk slice, top to bottom: wide where it meets the crown
// and at the roots, narrow in the middle, so both sides curve inwards.
// Many thin, heavily overlapping slices keep the edge smooth.
const TRUNK_SLICES = 16;
const TRUNK_WIDTHS = Array.from({ length: TRUNK_SLICES }, (_, i) => {
  const t = i / (TRUNK_SLICES - 1);
  return 4.5 + 4 * (2 * t - 1) ** 2;
});

interface FruitTreeIconProps {
  /** Overall width/height of the icon in points. */
  size?: number;
}

/**
 * Small drawn fruit tree: thick trunk, round leafy crown and red fruits.
 * Built from plain views so it needs no icon font or SVG library.
 */
export default function FruitTreeIcon({ size = 28 }: FruitTreeIconProps) {
  const u = size / 28; // design grid is 28 wide × 38 tall

  const circle = (
    left: number,
    top: number,
    diameter: number,
    color: string
  ) => ({
    position: "absolute" as const,
    left: left * u,
    top: top * u,
    width: diameter * u,
    height: diameter * u,
    borderRadius: (diameter * u) / 2,
    backgroundColor: color,
  });

  return (
    <View style={{ width: size, height: 38 * u }}>
      {/* trunk that curves inwards on both sides */}
      {TRUNK_WIDTHS.map((width, i) => (
        <View
          key={i}
          style={[
            styles.abs,
            {
              left: (14 - width / 2) * u,
              top: (15 + i * 1.3) * u,
              width: width * u,
              height: 2.6 * u,
              borderRadius: 0.8 * u,
              backgroundColor: TRUNK,
            },
          ]}
        />
      ))}
      <View
        style={[
          styles.abs,
          {
            left: 7.5 * u,
            top: 34.5 * u,
            width: 13 * u,
            height: 3.5 * u,
            borderRadius: 2 * u,
            backgroundColor: TRUNK,
          },
        ]}
      />

      {/* leafy crown: a few overlapping blobs, wider than tall */}
      <View style={circle(0, 7, 13, LEAF)} />
      <View style={circle(15, 7, 13, LEAF)} />
      <View style={circle(3, 1, 12, LEAF)} />
      <View style={circle(13, 0, 12, LEAF)} />
      <View style={circle(5, 6, 18, LEAF)} />
      <View style={circle(6, 3, 9, LEAF_LIGHT)} />

      {/* fruits */}
      <View style={circle(2.5, 10, 4.5, FRUIT)} />
      <View style={circle(12, 4, 4.5, FRUIT)} />
      <View style={circle(20.5, 9.5, 4.5, FRUIT)} />
      <View style={circle(9, 14.5, 4.5, FRUIT)} />
      <View style={circle(17.5, 15.5, 4, FRUIT)} />
    </View>
  );
}

const styles = StyleSheet.create({
  abs: {
    position: "absolute",
  },
});
