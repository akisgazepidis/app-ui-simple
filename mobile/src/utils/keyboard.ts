type Scrollable = { scrollTo: (options: { y: number; animated?: boolean }) => void };
type Measurable = {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void
  ) => void;
};

/** Props that make a vertical ScrollView move focused inputs above the keyboard. */
export const KEYBOARD_SCROLL_PROPS = {
  automaticallyAdjustKeyboardInsets: true,
  keyboardShouldPersistTaps: "handled",
  keyboardDismissMode: "interactive",
} as const;

/**
 * Scrolls so the given view sits near the top of the screen. Used for search
 * boxes that open a list underneath: the keyboard would otherwise cover the list.
 */
export function revealViewInScroll(
  scroll: Scrollable | null,
  currentScrollY: number,
  view: Measurable | null,
  topMargin = 120
) {
  if (!scroll || !view) return;
  setTimeout(() => {
    view.measureInWindow((_x, pageY) => {
      const delta = pageY - topMargin;
      if (delta <= 0) return;
      scroll.scrollTo({ y: currentScrollY + delta, animated: true });
    });
  }, 150);
}
