import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Modal, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Text } from "./FixedText";
import { INTRO_BG } from "./IntroSplash";
import { useLanguage } from "../i18n/LanguageContext";

/**
 * Shown over the whole screen right after a purchase, in place of the old "done" box:
 * a cart full of produce rolls in from the left, speeds up and races off to the right.
 * Same style as the sign-in intro (IntroSplash). A tap skips it.
 */

const CART_SIZE = 170;
// Produce piled in the basket: [emoji, centre x, top, size, tilt] in the cart icon box.
// The thin cart's basket spans about x 42-148 and y 42-96 of the 170 box.
const LOAD: [string, number, number, number, string][] = [
  ["🍉", 64, 52, 38, "-12deg"],
  ["🍊", 98, 54, 34, "10deg"],
  ["🍇", 130, 52, 34, "-6deg"],
  ["🥦", 56, 28, 32, "8deg"],
  ["🍎", 86, 30, 32, "-10deg"],
  ["🥕", 114, 26, 32, "25deg"],
  ["🍋", 140, 32, 28, "15deg"],
  ["🍅", 72, 6, 30, "0deg"],
  ["🍑", 102, 4, 28, "-18deg"],
  ["🌽", 128, 6, 28, "30deg"],
];
const LINES = 7;
// Long enough to follow with the eye.
const ENTER_MS = 1500;
const HOLD_MS = 900;
const RACE_MS = 1900;
const END_MS = 500;

type Props = {
  /** null hides it. */
  total: number | null;
  onFinish: () => void;
};

const CART_COLOR = "#2f7d32";

/** The cart drawn with thin lines (the icon fonts only come with thick ones). */
function ThinCart() {
  const line = { fill: "none", stroke: CART_COLOR, strokeWidth: 14, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <Svg width={CART_SIZE} height={CART_SIZE} viewBox="0 0 512 512" style={styles.cartIcon}>
      <Path d="M48 80h64l48 272h256" {...line} />
      <Path d="M160 288h249.44a8 8 0 007.85-6.43l28.8-144a8 8 0 00-7.85-9.57H128" {...line} />
      <Circle cx={176} cy={416} r={20} {...line} />
      <Circle cx={400} cy={416} r={20} {...line} />
    </Svg>
  );
}

export default function PurchaseSuccess({ total, onFinish }: Props) {
  const { width, height } = useWindowDimensions();
  const { t } = useLanguage();
  const visible = total != null;

  const enter = useRef(new Animated.Value(0)).current; // 0 → 1: rolls in to the middle
  const race = useRef(new Animated.Value(0)).current; // 0 → 1: speeds off to the right
  const bump = useRef(new Animated.Value(0)).current; // rattle of the wheels
  const title = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current; // the sign-in intro's light in the middle
  const doneRef = useRef(false);

  const lines = useMemo(
    () =>
      Array.from({ length: LINES }, (_, i) => ({
        top: CART_SIZE * (0.12 + (i / (LINES - 1)) * 0.6),
        length: 50 + ((i * 37) % 70),
        offset: (i * 23) % 40,
      })),
    [],
  );

  useEffect(() => {
    if (!visible) return;
    doneRef.current = false;
    enter.setValue(0);
    race.setValue(0);
    title.setValue(0);
    glow.setValue(0);

    const rattle = Animated.loop(
      Animated.sequence([
        Animated.timing(bump, { toValue: 1, duration: 90, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(bump, { toValue: 0, duration: 90, easing: Easing.linear, useNativeDriver: true }),
      ]),
    );
    rattle.start();

    const anim = Animated.sequence([
      Animated.parallel([
        Animated.timing(enter, { toValue: 1, duration: ENTER_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(title, { toValue: 1, duration: 600, delay: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
      Animated.delay(HOLD_MS),
      // Accelerates: slow at first, then gone.
      Animated.timing(race, { toValue: 1, duration: RACE_MS, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.delay(END_MS),
    ]);
    anim.start(({ finished }) => {
      if (finished) finish();
    });
    return () => {
      anim.stop();
      rattle.stop();
    };
  }, [visible]);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onFinish();
  };

  if (!visible) return null;

  const glowSize = Math.min(width, height) * 0.9;

  const start = -width / 2 - CART_SIZE;
  const end = width / 2 + CART_SIZE * 1.5;
  const translateX = Animated.add(
    enter.interpolate({ inputRange: [0, 1], outputRange: [start, 0] }),
    race.interpolate({ inputRange: [0, 1], outputRange: [0, end] }),
  );
  // Leans back as it takes off.
  const rotate = race.interpolate({ inputRange: [0, 0.3, 1], outputRange: ["0deg", "-7deg", "-4deg"] });
  const translateY = bump.interpolate({ inputRange: [0, 1], outputRange: [0, -3] });
  const linesOpacity = Animated.add(
    enter.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 0.35, 0] }),
    race.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.9, 1] }),
  );

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={finish}>
      <Pressable style={styles.root} onPress={finish} accessibilityRole="button" accessibilityLabel={t("purchaseDone")}>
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
        <Animated.View
          style={[
            styles.titleBox,
            { top: height * 0.2, opacity: title, transform: [{ translateY: title.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] },
          ]}
        >
          <Text style={styles.title}>{t("purchaseDone")}</Text>
          {total != null ? <Text style={styles.total}>{total.toFixed(2)} €</Text> : null}
          <Text style={styles.subtitle}>{t("purchaseDoneHint")}</Text>
        </Animated.View>

        <Animated.View style={[styles.cart, { transform: [{ translateX }, { translateY }, { rotate }] }]}>
          {/* Speed lines trail behind the cart. */}
          <Animated.View style={[styles.lines, { opacity: linesOpacity }]}>
            {lines.map((line, i) => (
              <View
                key={i}
                style={[styles.line, { top: line.top, width: line.length, right: 6 + line.offset }]}
              />
            ))}
          </Animated.View>
          {LOAD.map(([emoji, x, y, size, tilt], i) => (
            <Text
              key={i}
              style={[styles.produce, { left: x - size / 2, top: y, fontSize: size, lineHeight: size * 1.2, transform: [{ rotate: tilt }] }]}
            >
              {emoji}
            </Text>
          ))}
          <ThinCart />
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: INTRO_BG,
    alignItems: "center",
    justifyContent: "center",
  },
  glow: {
    position: "absolute",
    backgroundColor: "#FFFBEA",
  },
  titleBox: {
    position: "absolute",
    left: 24,
    right: 24,
    alignItems: "center",
    gap: 6,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: "#1f2a1c",
    textAlign: "center",
  },
  total: {
    fontSize: 22,
    fontWeight: "700",
    color: "#2f7d32",
  },
  subtitle: {
    fontSize: 15,
    color: "#4b5a45",
    textAlign: "center",
  },
  cart: {
    width: CART_SIZE,
    height: CART_SIZE,
    marginTop: 60,
  },
  cartIcon: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  produce: {
    position: "absolute",
    textAlign: "center",
  },
  lines: {
    position: "absolute",
    right: CART_SIZE,
    top: 0,
    width: 160,
    height: CART_SIZE,
  },
  line: {
    position: "absolute",
    height: 3,
    borderRadius: 2,
    backgroundColor: "#8bbf6a",
  },
});
