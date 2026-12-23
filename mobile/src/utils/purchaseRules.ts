import type { Batch } from "../types";
import type { TranslationKey } from "../i18n/LanguageContext";

// Must match the checks in the backend's create_order endpoint.

/**
 * True when what is left of a harvest is smaller than its minimum order.
 * Such a leftover can only be bought whole, or it could never be sold.
 */
type Stock = Pick<Batch, "remaining_quantity_kg" | "min_order_kg"> & {
  buyable_quantity_kg?: Batch["buyable_quantity_kg"];
};

/** Kilograms a buyer can buy: the visible share of the estimate, or all that is left on older answers. */
export function buyableKg(batch: Stock): number {
  const buyable = batch.buyable_quantity_kg;
  return buyable === undefined || buyable === null
    ? Number(batch.remaining_quantity_kg)
    : Number(buyable);
}

export function isLeftoverBatch(batch: Stock): boolean {
  return buyableKg(batch) < Number(batch.min_order_kg);
}

/** The quantity to pre-fill in the purchase form. */
export function defaultPurchaseQuantity(batch: Stock): number {
  return isLeftoverBatch(batch)
    ? buyableKg(batch)
    : Number(batch.min_order_kg);
}

export type PurchaseQuantityError =
  | { kind: "invalid" }
  | { kind: "belowMinimum"; minimumKg: number }
  | { kind: "overStock"; availableKg: number }
  | { kind: "leftoverMustBeWhole"; remainingKg: number };

/** Returns null when the quantity can be bought, otherwise why not. */
export function checkPurchaseQuantity(
  batch: Stock,
  quantity: number
): PurchaseQuantityError | null {
  const remaining = buyableKg(batch);
  const minimum = Number(batch.min_order_kg);

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { kind: "invalid" };
  }
  if (quantity > remaining) {
    return { kind: "overStock", availableKg: remaining };
  }
  if (remaining < minimum) {
    return quantity === remaining
      ? null
      : { kind: "leftoverMustBeWhole", remainingKg: remaining };
  }
  if (quantity < minimum) {
    return { kind: "belowMinimum", minimumKg: minimum };
  }
  return null;
}

/** Alert title and message for a quantity that cannot be bought. */
export function describePurchaseQuantityError(
  error: PurchaseQuantityError,
  t: (key: TranslationKey) => string
): { title: string; message: string } {
  switch (error.kind) {
    case "invalid":
      return { title: t("error"), message: t("invalidQuantity") };
    case "belowMinimum":
      return {
        title: t("minimumOrderTitle"),
        message: `${t("minimumOrderPrefix")} ${error.minimumKg} kg.`,
      };
    case "overStock":
      return {
        title: t("insufficientStockTitle"),
        message: `${t("availableOnly")} ${error.availableKg} kg.`,
      };
    case "leftoverMustBeWhole":
      return {
        title: t("leftoverTitle"),
        message: `${t("leftoverPrefix")} ${error.remainingKg} kg ${t("leftoverSuffix")}`,
      };
  }
}
