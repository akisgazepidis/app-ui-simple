import React, { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./FixedText";
import StarRating from "./StarRating";
import { useLanguage } from "../i18n/LanguageContext";
import { ProductIcon } from "./ProductIcon";
import type { BuyerOrder } from "../types";
import { uiTheme } from "../theme/uiTheme";

interface RatingModalProps {
  order: BuyerOrder | null;
  /** Stars already picked, e.g. tapped on the order card. */
  initialStars?: number;
  /** Shown right after the buyer scanned the delivery. */
  justDelivered?: boolean;
  onClose: () => void;
  /** Saves the rating and optional comment; both are final. */
  onSubmit: (order: BuyerOrder, stars: number, comment: string) => Promise<void>;
}

/** Centered pop-up asking the buyer to rate the producer, once. */
export default function RatingModal({
  order,
  initialStars = 0,
  justDelivered = false,
  onClose,
  onSubmit,
}: RatingModalProps) {
  const { t } = useLanguage();
  const [stars, setStars] = useState(initialStars);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (order) {
      setStars(initialStars);
      setComment("");
      setSaving(false);
    }
  }, [order, initialStars]);

  const handleSubmit = async () => {
    if (!order || !stars) return;
    setSaving(true);
    try {
      await onSubmit(order, stars, comment.trim());
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={!!order}
      transparent
      animationType="fade"
      onRequestClose={saving ? undefined : onClose}
    >
      <View style={styles.backdrop}>
        {order ? (
          <View style={styles.card}>
            {justDelivered ? (
              <View style={styles.deliveredChip}>
                <Text style={styles.deliveredText}>✓ {t("deliveryDoneChip")}</Text>
              </View>
            ) : null}
            <ProductIcon name={order.product_name} style={styles.emoji} />
            <Text style={styles.title}>{t("ratePopupTitle")}</Text>
            <Text style={styles.subtitle}>
              {order.product_name} • {order.farm_name}
            </Text>

            <StarRating
              value={stars}
              size={42}
              emptyColor={uiTheme.colors.outline}
              onRate={setStars}
              disabled={saving}
              style={styles.stars}
            />

            <TextInput
              style={styles.comment}
              value={comment}
              onChangeText={setComment}
              placeholder={t("ratingCommentPlaceholder")}
              placeholderTextColor={uiTheme.colors.muted}
              multiline
              maxLength={300}
              editable={!saving}
            />
            <Text style={styles.counter}>{comment.length}/300</Text>

            <Text style={styles.note}>{t("ratingIsFinal")}</Text>

            <Pressable
              style={[styles.submitBtn, (!stars || saving) && styles.submitDisabled]}
              onPress={() => void handleSubmit()}
              disabled={!stars || saving}
              accessibilityRole="button"
            >
              {saving ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.submitText}>{t("submitRating")}</Text>
              )}
            </Pressable>

            <Pressable
              onPress={onClose}
              disabled={saving}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.later}>{t("rateLater")}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: uiTheme.colors.surface,
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    alignItems: "center",
  },
  deliveredChip: {
    backgroundColor: "#dcfce7",
    borderRadius: uiTheme.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 12,
  },
  deliveredText: {
    color: "#15803d",
    fontSize: 13,
    fontWeight: "700",
  },
  emoji: {
    fontSize: 48,
  },
  title: {
    marginTop: 8,
    fontSize: 20,
    fontWeight: "700",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  subtitle: {
    marginTop: 4,
    fontSize: 14,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  stars: {
    marginTop: 20,
    gap: 8,
  },
  comment: {
    marginTop: 18,
    alignSelf: "stretch",
    minHeight: 72,
    maxHeight: 120,
    textAlignVertical: "top",
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.background,
  },
  counter: {
    alignSelf: "flex-end",
    marginTop: 4,
    fontSize: 11,
    color: uiTheme.colors.muted,
  },
  note: {
    marginTop: 10,
    fontSize: 12,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  submitBtn: {
    marginTop: 18,
    alignSelf: "stretch",
    backgroundColor: uiTheme.colors.primary,
    borderRadius: uiTheme.radius.pill,
    paddingVertical: 14,
    alignItems: "center",
  },
  submitDisabled: {
    opacity: 0.45,
  },
  submitText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
  later: {
    marginTop: 14,
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
});
