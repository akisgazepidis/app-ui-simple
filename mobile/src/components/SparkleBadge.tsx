import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { Text } from "./FixedText";

// Positions of the little stars around the icon, and when each one twinkles.
const STARS = [
  { top: -12, right: -16, size: 20, delay: 0 },
  { top: 12, left: -18, size: 16, delay: 300 },
  { top: -14, left: -6, size: 13, delay: 600 },
  { top: 16, right: -16, size: 13, delay: 900 },
];

/**
 * Wraps a tab icon with twinkling ✨ and a soft pulse, to show the tab is new.
 */
export default function SparkleBadge({ children }: { children: React.ReactNode }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const twinkles = useRef(STARS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 700,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    const twinkleLoops = twinkles.map((value, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(STARS[index].delay),
          Animated.timing(value, {
            toValue: 1,
            duration: 450,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0,
            duration: 450,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(1050 - STARS[index].delay),
        ])
      )
    );

    pulseLoop.start();
    twinkleLoops.forEach((loop) => loop.start());
    return () => {
      pulseLoop.stop();
      twinkleLoops.forEach((loop) => loop.stop());
    };
  }, [pulse, twinkles]);

  return (
    <View>
      <Animated.View
        style={{
          transform: [
            { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) },
          ],
        }}
      >
        {children}
      </Animated.View>

      {STARS.map((star, index) => {
        const { delay: _delay, size, ...position } = star;
        return (
          <Animated.View
            key={index}
            pointerEvents="none"
            style={[
              styles.star,
              position,
              {
                opacity: twinkles[index].interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.3, 1],
                }),
                transform: [
                  {
                    scale: twinkles[index].interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.6, 1.25],
                    }),
                  },
                  {
                    rotate: twinkles[index].interpolate({
                      inputRange: [0, 1],
                      outputRange: ["-20deg", "20deg"],
                    }),
                  },
                ],
              },
            ]}
          >
            <Text style={{ fontSize: size, lineHeight: size + 4 }}>✨</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  star: {
    position: "absolute",
  },
});
