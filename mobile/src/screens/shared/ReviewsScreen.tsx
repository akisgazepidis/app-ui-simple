import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "../../components/FixedText";
import StarRating from "../../components/StarRating";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { FarmerReviews, Review } from "../../types";
import { formatDate } from "../../utils/date";
import { uiTheme } from "../../theme/uiTheme";

type Props = {
  farmerId: number;
  /** The signed-in user: when it is the farmer, they can answer each review once. */
  currentUserId: number | null;
};

function serverMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : "";
  try {
    const detail = JSON.parse(raw)?.detail;
    if (typeof detail === "string") return detail;
  } catch {
    // not JSON
  }
  return raw || fallback;
}

/** A farmer's reviews: stars, comments and the farmer's answers. Read only,
 * except that the farmer can answer a review once. */
export default function ReviewsScreen({ farmerId, currentUserId }: Props) {
  const { t } = useLanguage();
  const [data, setData] = useState<FarmerReviews | null>(null);
  const isFarmer = currentUserId === farmerId;

  useEffect(() => {
    let alive = true;
    api
      .getFarmerReviews(farmerId)
      .then((fresh) => {
        if (alive) setData(fresh);
      })
      .catch((err) => Alert.alert(t("error"), serverMessage(err, t("error"))));
    return () => {
      alive = false;
    };
  }, [farmerId, t]);

  const replaced = (review: Review) =>
    setData((current) =>
      current
        ? { ...current, reviews: current.reviews.map((r) => (r.id === review.id ? review : r)) }
        : current
    );

  if (!data) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={uiTheme.colors.primary} />
      </View>
    );
  }

  const max = Math.max(1, ...Object.values(data.star_counts));

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={data.reviews}
      keyExtractor={(review) => String(review.id)}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      ListHeaderComponent={
        <View style={styles.summary}>
          <View style={styles.summaryLeft}>
            <Text style={styles.average}>
              {data.rating_average != null ? data.rating_average.toFixed(1) : "–"}
            </Text>
            <StarRating value={data.rating_average ?? 0} size={16} emptyColor={uiTheme.colors.outline} />
            <Text style={styles.count}>
              {t("reviewsCount").replace("{count}", String(data.rating_count))}
            </Text>
          </View>
          <View style={styles.bars}>
            {[5, 4, 3, 2, 1].map((stars) => {
              const n = data.star_counts[String(stars)] ?? 0;
              return (
                <View key={stars} style={styles.barRow}>
                  <Text style={styles.barLabel}>{stars}</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${(n / max) * 100}%` }]} />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      }
      ListEmptyComponent={<Text style={styles.empty}>{t("noRatingsYet")}</Text>}
      renderItem={({ item }) => (
        <ReviewCard review={item} canReply={isFarmer && !item.reply} onReplied={replaced} />
      )}
    />
  );
}

function ReviewCard({
  review,
  canReply,
  onReplied,
}: {
  review: Review;
  canReply: boolean;
  onReplied: (review: Review) => void;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const send = () =>
    Alert.alert(t("replyConfirmTitle"), t("replyConfirmBody"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("replySend"),
        onPress: async () => {
          setSending(true);
          try {
            onReplied(await api.replyToReview(review.id, text.trim()));
            setOpen(false);
          } catch (err) {
            Alert.alert(t("error"), serverMessage(err, t("error")));
          } finally {
            setSending(false);
          }
        },
      },
    ]);

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <StarRating value={review.stars} size={15} emptyColor={uiTheme.colors.outline} />
        <Text style={styles.date}>{formatDate(review.created_at)}</Text>
      </View>
      <Text style={styles.who}>
        {review.buyer_label}
        {review.product_name ? ` · ${review.product_name}` : ""}
      </Text>
      {review.comment ? <Text style={styles.comment}>{review.comment}</Text> : null}

      {review.reply ? (
        <View style={styles.reply}>
          <Text style={styles.replyLabel}>{t("farmerReply")}</Text>
          <Text style={styles.replyText}>{review.reply}</Text>
        </View>
      ) : null}

      {canReply && !open ? (
        <Pressable onPress={() => setOpen(true)} hitSlop={6} accessibilityRole="button">
          <Text style={styles.replyLink}>{t("replyToReview")}</Text>
        </Pressable>
      ) : null}

      {canReply && open ? (
        <View style={styles.replyForm}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder={t("replyPlaceholder")}
            placeholderTextColor={uiTheme.colors.muted}
            multiline
            maxLength={300}
            autoFocus
          />
          <View style={styles.formActions}>
            <Pressable onPress={() => setOpen(false)} disabled={sending} hitSlop={6}>
              <Text style={styles.cancel}>{t("cancel")}</Text>
            </Pressable>
            <Pressable
              style={[styles.sendBtn, (!text.trim() || sending) && styles.disabled]}
              onPress={send}
              disabled={!text.trim() || sending}
            >
              {sending ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.sendText}>{t("replySend")}</Text>
              )}
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  summary: {
    flexDirection: "row",
    gap: 20,
    padding: 16,
    marginBottom: 4,
    borderRadius: uiTheme.radius.card,
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  summaryLeft: {
    alignItems: "center",
    gap: 4,
  },
  average: {
    fontSize: 36,
    fontWeight: "800",
    color: uiTheme.colors.text,
  },
  count: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  bars: {
    flex: 1,
    justifyContent: "center",
    gap: 5,
  },
  barRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  barLabel: {
    width: 10,
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  barTrack: {
    flex: 1,
    height: 7,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: uiTheme.colors.outline,
  },
  barFill: {
    height: "100%",
    borderRadius: 4,
    backgroundColor: "#f59e0b",
  },
  empty: {
    marginTop: 24,
    textAlign: "center",
    color: uiTheme.colors.muted,
  },
  card: {
    gap: 6,
    padding: 14,
    borderRadius: uiTheme.radius.card,
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  date: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  who: {
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  comment: {
    fontSize: 15,
    lineHeight: 21,
    color: uiTheme.colors.text,
  },
  reply: {
    marginTop: 4,
    gap: 2,
    paddingLeft: 12,
    borderLeftWidth: 3,
    borderLeftColor: uiTheme.colors.primary,
  },
  replyLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  replyText: {
    fontSize: 14,
    lineHeight: 20,
    color: uiTheme.colors.text,
  },
  replyLink: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  replyForm: {
    marginTop: 4,
    gap: 8,
  },
  input: {
    minHeight: 70,
    textAlignVertical: "top",
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    padding: 10,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  formActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 16,
  },
  cancel: {
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  sendBtn: {
    minWidth: 96,
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.primary,
  },
  sendText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.5,
  },
});
