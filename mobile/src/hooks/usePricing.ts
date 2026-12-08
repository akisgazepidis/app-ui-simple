import { useEffect, useState } from "react";
import { api } from "../api/client";

export interface Pricing {
  shippingAmount: number;
  commissionAmount: number;
}

// Used until the server answers (and if it can't be reached). Matches the
// backend's current flat fee so the shown total is never misleading.
const FALLBACK: Pricing = { shippingAmount: 50, commissionAmount: 0 };

let cached: Pricing | null = null;

/** Fees added on top of the products, as the server will charge them. */
export function usePricing(): Pricing {
  const [pricing, setPricing] = useState<Pricing>(cached ?? FALLBACK);

  useEffect(() => {
    let active = true;
    api
      .getPricing()
      .then((data) => {
        cached = {
          shippingAmount: Number(data.shipping_amount),
          commissionAmount: Number(data.commission_amount),
        };
        if (active) setPricing(cached);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return pricing;
}
