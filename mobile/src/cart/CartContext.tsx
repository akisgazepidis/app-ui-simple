import { buyableKg } from "../utils/purchaseRules";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Batch } from "../types";

/** One lot in the cart, with what the cart screen shows about it. */
export interface CartItem {
  batchId: number;
  productName: string;
  variety?: string | null;
  lotNumber?: number | null;
  harvestDate?: string | null;
  /** The category bought: EU class (or grade) and size. */
  qualityClass?: string | null;
  qualityGrade?: string | null;
  sizeLabel?: string | null;
  farmId: number;
  farmName?: string | null;
  /** The farm's area: freight runs from its courier. */
  farmRegion?: string | null;
  farmerId?: number | null;
  pricePerKg: number;
  quantityKg: number;
  remainingKg: number;
  /** False once the lot is sold out or closed. */
  available: boolean;
}

interface CartValue {
  items: CartItem[];
  /** True when the lot was already in the cart (its quantity was replaced). */
  addItem: (batch: Batch, quantityKg: number) => boolean;
  setQuantity: (batchId: number, quantityKg: number) => void;
  removeItem: (batchId: number) => void;
  clear: () => void;
  /** Update prices and stock from fresh lots. */
  refresh: (batches: Batch[]) => void;
}

const CartContext = createContext<CartValue | null>(null);

const storageKey = (userId: number) => `cart:${userId}`;

export function cartItemFromBatch(batch: Batch, quantityKg: number): CartItem {
  return {
    batchId: batch.id,
    productName: batch.product_name,
    variety: batch.variety,
    lotNumber: batch.lot_number,
    harvestDate: batch.harvest_date,
    qualityClass: batch.quality_class,
    qualityGrade: batch.quality_grade,
    sizeLabel: batch.size_label,
    farmId: batch.farm_id,
    farmName: batch.farm_name,
    farmRegion: batch.farm_region,
    farmerId: batch.farmer_id,
    pricePerKg: Number(batch.starting_price_per_kg),
    quantityKg,
    remainingKg: buyableKg(batch),
    available: batch.status === "OPEN" && buyableKg(batch) > 0,
  };
}

/** The signed-in user's cart, kept on the phone between visits. */
export function CartProvider({
  userId,
  children,
}: {
  userId: number | null;
  children: React.ReactNode;
}) {
  const [items, setItems] = useState<CartItem[]>([]);
  // The user whose cart `items` holds, so a late load never lands on another user.
  const loadedFor = useRef<number | null>(null);

  useEffect(() => {
    loadedFor.current = null;
    let cancelled = false;
    const load = userId
      ? AsyncStorage.getItem(storageKey(userId)).then((raw) => (raw ? JSON.parse(raw) : []))
      : Promise.resolve([]);
    load
      .catch(() => [])
      .then((saved: CartItem[]) => {
        if (cancelled) return;
        loadedFor.current = userId;
        setItems(Array.isArray(saved) ? saved : []);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || loadedFor.current !== userId) return;
    AsyncStorage.setItem(storageKey(userId), JSON.stringify(items)).catch(() => {});
  }, [items, userId]);

  const addItem = useCallback(
    (batch: Batch, quantityKg: number) => {
      const existed = items.some((item) => item.batchId === batch.id);
      const next = cartItemFromBatch(batch, quantityKg);
      setItems((current) =>
        current.some((item) => item.batchId === batch.id)
          ? current.map((item) => (item.batchId === batch.id ? next : item))
          : [...current, next]
      );
      return existed;
    },
    [items]
  );

  const setQuantity = useCallback((batchId: number, quantityKg: number) => {
    setItems((current) =>
      current.map((item) => (item.batchId === batchId ? { ...item, quantityKg } : item))
    );
  }, []);

  const removeItem = useCallback((batchId: number) => {
    setItems((current) => current.filter((item) => item.batchId !== batchId));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const refresh = useCallback((batches: Batch[]) => {
    const byId = new Map(batches.map((batch) => [batch.id, batch]));
    setItems((current) =>
      current.map((item) => {
        const batch = byId.get(item.batchId);
        return batch ? cartItemFromBatch(batch, item.quantityKg) : item;
      })
    );
  }, []);

  const value = useMemo(
    () => ({ items, addItem, setQuantity, removeItem, clear, refresh }),
    [items, addItem, setQuantity, removeItem, clear, refresh]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}
