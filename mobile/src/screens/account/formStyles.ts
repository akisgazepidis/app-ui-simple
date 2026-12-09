import { StyleSheet } from "react-native";
import { uiTheme } from "../../theme/uiTheme";

/** Shared look of the account screens' forms (same inputs as the login). */
export const formStyles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  section: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.muted,
    textTransform: "uppercase",
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.muted,
    marginBottom: -6,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    color: uiTheme.colors.muted,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: uiTheme.colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  inputReadOnly: {
    color: uiTheme.colors.muted,
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  grow: {
    flex: 1,
  },
  postal: {
    width: 110,
  },
  primaryBtn: {
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 14,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 8,
  },
  dangerBtn: {
    backgroundColor: "#b91c1c",
    paddingVertical: 14,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 8,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
  linkBtn: {
    alignItems: "center",
    paddingVertical: 8,
  },
  linkText: {
    color: uiTheme.colors.primary,
    fontWeight: "600",
    fontSize: 14,
  },
});

/** The server's error text, without the JSON wrapping FastAPI puts around it. */
export function errorText(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : "";
  try {
    const detail = JSON.parse(raw)?.detail;
    if (typeof detail === "string") return detail;
  } catch {
    // not JSON: use as is
  }
  return raw || fallback;
}
