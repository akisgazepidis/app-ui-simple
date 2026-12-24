import type { Batch } from "../types";
import type { TranslationKey } from "../i18n/LanguageContext";

// Must match the checks in the backend's create_order endpoint. The platform minimum
// (kilos per collection centre) is checked by the server for the whole cart.

type Stock = Pick<Batch, "remaining_quantity_kg">;

/** Kilograms a buyer can buy: all that is left (the seller lists after sorting). */
export function buyableKg(batch: Stock): number {
  return Number(batch.remaining_quantity_kg);
}

export type PurchaseQuantityError =
  | { kind: "invalid" }
  | { kind: "overStock"; availableKg: number };

/** Returns null when the quantity can be bought, otherwise why not. */
export function checkPurchaseQuantity(
  batch: Stock,
  quantity: number
): PurchaseQuantityError | null {
  const remaining = buyableKg(batch);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { kind: "invalid" };
  }
  if (quantity > remaining) {
    return { kind: "overStock", availableKg: remaining };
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
    case "overStock":
      return {
        title: t("insufficientStockTitle"),
        message: `${t("availableOnly")} ${error.availableKg} kg.`,
      };
  }
}
