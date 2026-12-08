import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "./FixedText";
import * as SplashScreen from "expo-splash-screen";

const FRUITS = ["🍓", "🍊", "🍋", "🍏", "🍎", "🍇", "🍒", "🍑", "🍉", "🍐", "🥝", "🍌", "🫐", "🥭", "🍍"];
const PARTICLE_COUNT = 26;
const BURST_MS = 2600;
const HOLD_MS = 500;
const FADE_MS = 600;

export const INTRO_BG = "#E4F3CF";

type Particle = {
  emoji: string;
  dx: number;
  dy: number;
  delay: number;
  endScale: number;
  spin: string;
};

// Deterministic pseudo-random so the burst looks the same on every launch.
function seeded(i: number) {
  const x = Math.sin(i * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

type Props = { onFinish: () => void };

export default function IntroSplash({ onFinish }: Props) {
  const { width, height } = useWindowDimensions();
  const reach = Math.hypot(width, height) * 0.62;

  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: PARTICLE_COUNT }, (_, i) => {
        const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (seeded(i) - 0.5) * 0.5;
        const dist = reach * (0.55 + seeded(i + 100) * 0.5);
        return {
          emoji: FRUITS[i % FRUITS.length],
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist,
          delay: Math.floor(seeded(i + 200) * 700),
          endScale: 1.6 + seeded(i + 300) * 1.6,
          spin: `${Math.round((seeded(i + 400) - 0.5) * 220)}deg`,
        };
      }),
    [reach],
  );

  const progress = useRef(particles.map(() => new Animated.Value(0))).current;
  const glow = useRef(new Animated.Value(0)).current;
  const overlay = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});

    const burst = Animated.parallel([
      Animated.timing(glow, {
        toValue: 1,
        duration: 900,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      ...progress.map((p, i) =>
        Animated.timing(p, {
          toValue: 1,
          duration: BURST_MS - particles[i].delay,
          delay: particles[i].delay,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ),
    ]);

    const anim = Animated.sequence([
      burst,
      Animated.delay(HOLD_MS),
      Animated.timing(overlay, {
        toValue: 0,
        duration: FADE_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    anim.start(({ finished }) => {
      if (finished) onFinish();
    });
    return () => anim.stop();
  }, []);

  const glowSize = Math.min(width, height) * 0.9;

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.root, { opacity: overlay }]}
    >
      <Animated.View
        style={[
          styles.glow,
          {
            width: glowSize,
            height: glowSize,
            borderRadius: glowSize / 2,
            opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.75] }),
            transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
          },
        ]}
      />
      <View style={styles.center}>
        {particles.map((p, i) => {
          const t = progress[i];
          return (
            <Animated.View
              key={i}
              style={[
                styles.particle,
                {
                  opacity: t.interpolate({ inputRange: [0, 0.12, 0.8, 1], outputRange: [0, 1, 1, 0.85] }),
                  transform: [
                    { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
                    { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, p.dy] }) },
                    { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.15, p.endScale] }) },
                    { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", p.spin] }) },
                  ],
                },
              ]}
            >
              <Text style={styles.emoji}>{p.emoji}</Text>
            </Animated.View>
          );
        })}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: INTRO_BG,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    elevation: 1000,
  },
  glow: {
    position: "absolute",
    backgroundColor: "#FFFBEA",
  },
  center: {
    width: 0,
    height: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  particle: {
    position: "absolute",
    width: 60,
    height: 60,
    alignItems: "center",
    justifyContent: "center",
  },
  emoji: {
    fontSize: 40,
    lineHeight: 48,
  },
});
