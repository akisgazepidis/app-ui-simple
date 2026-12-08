import React, { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "../../components/FixedText";
import { useLanguage, type TranslationKey } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";

type Slide = {
  emoji: string;
  title: TranslationKey;
  body: TranslationKey;
};

const SLIDES: Slide[] = [
  { emoji: "👋", title: "tourWelcomeTitle", body: "tourWelcomeBody" },
  { emoji: "🧺", title: "tourBuyTitle", body: "tourBuyBody" },
  { emoji: "🧑‍🌾", title: "tourFarmerTitle", body: "tourFarmerBody" },
];

interface WelcomeTourScreenProps {
  firstName: string;
  onDone: () => void;
}

/** Short 3-step intro shown once, right after a new account is created. */
export default function WelcomeTourScreen({
  firstName,
  onDone,
}: WelcomeTourScreenProps) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const isLast = index === SLIDES.length - 1;

  const goTo = (next: number) => {
    scrollRef.current?.scrollTo({ x: next * width, animated: true });
    setIndex(next);
  };

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + 8 },
      ]}
    >
      <View style={styles.topBar}>
        {!isLast ? (
          <Pressable onPress={onDone} hitSlop={12} accessibilityRole="button">
            <Text style={styles.skipText}>{t("tourSkip")}</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => {
          setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
        }}
      >
        {SLIDES.map((slide, slideIndex) => (
          <View key={slide.title} style={[styles.slide, { width }]}>
            <View style={styles.emojiCircle}>
              <Text style={styles.emoji}>{slide.emoji}</Text>
            </View>
            <Text style={styles.title}>
              {slideIndex === 0 && firstName
                ? `${t(slide.title)}, ${firstName}!`
                : t(slide.title)}
            </Text>
            <Text style={styles.body}>{t(slide.body)}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.dots}>
        {SLIDES.map((slide, dotIndex) => (
          <View
            key={slide.title}
            style={[styles.dot, dotIndex === index && styles.dotActive]}
          />
        ))}
      </View>

      <Pressable
        style={styles.nextBtn}
        onPress={() => (isLast ? onDone() : goTo(index + 1))}
        accessibilityRole="button"
      >
        <Text style={styles.nextText}>
          {t(isLast ? "tourStart" : "tourNext")}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  topBar: {
    height: 32,
    paddingHorizontal: 24,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  skipText: {
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  slide: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
    gap: 16,
  },
  emojiCircle: {
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emoji: {
    fontSize: 72,
    lineHeight: 86,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  body: {
    fontSize: 16,
    lineHeight: 23,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginBottom: 24,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: uiTheme.colors.outline,
  },
  dotActive: {
    width: 24,
    backgroundColor: uiTheme.colors.primary,
  },
  nextBtn: {
    marginHorizontal: 24,
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 16,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
  },
  nextText: {
    color: uiTheme.colors.surface,
    fontSize: 16,
    fontWeight: "700",
  },
});
