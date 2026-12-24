import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type {
  Certification,
  Batch,
  BuyerOrder,
  FarmerSale,
  Order,
  Product,
  User,
  VerificationInfo,
  FarmerReviews,
  Review,
} from "../types";
import { File as ExpoFile } from "expo-file-system";

const TOKEN_KEY = "auth_token";

// Άλλαξέ το με το τοπικό IP του Mac σου (π.χ. http://192.168.1.50:8000) όταν τρέχεις σε κινητό / iOS simulator
/** Where the courier delivers an order. */
export interface DeliveryDetails {
  name: string;
  phone: string;
  address: string;
  city: string;
  postal_code: string;
  notes?: string | null;
  /** The delivery area the buyer picked; it sets the freight zone. */
  delivery_area_id?: number | null;
}

export interface ProductStandard {
  product: string;
  classes: string[];
  size_kind: string | null;
  size_note?: string;
  /** The ranges the seller chooses the size from (empty: no size is asked). */
  size_ranges: string[];
  /** Classes the standard lets go without a declared size (mixed sizes). */
  unsized_classes: string[];
  check: "primary" | "secondary" | "listed";
  source: string;
}

export interface DeliveryArea {
  id: number;
  hub_id: number;
  name: string;
  distance_zone: string;
}

export const API_BASE_URL = "http://192.168.1.85:8000";

// The sign-in token lives in the Keychain (iOS) / Keystore (Android), not in
// plain app storage. The web build has no secure store and keeps AsyncStorage.
const secureStoreAvailable = Platform.OS !== "web";

export async function setToken(token: string) {
  if (secureStoreAvailable) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } else {
    await AsyncStorage.setItem(TOKEN_KEY, token);
  }
}

export async function getToken(): Promise<string | null> {
  if (!secureStoreAvailable) return AsyncStorage.getItem(TOKEN_KEY);

  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (token) return token;

  // Older versions kept it in AsyncStorage: move it over once.
  const legacy = await AsyncStorage.getItem(TOKEN_KEY);
  if (legacy) {
    await SecureStore.setItemAsync(TOKEN_KEY, legacy);
    await AsyncStorage.removeItem(TOKEN_KEY);
  }
  return legacy;
}

export async function clearToken() {
  if (secureStoreAvailable) await SecureStore.deleteItemAsync(TOKEN_KEY);
  await AsyncStorage.removeItem(TOKEN_KEY);
}

/** The server's message for a failed request: FastAPI's "detail", not the raw JSON. */
async function serverError(res: Response, fallback: string): Promise<Error> {
  const body = await res.text();
  try {
    const detail = JSON.parse(body)?.detail;
    if (typeof detail === "string") return new Error(detail);
    if (Array.isArray(detail) && typeof detail[0]?.msg === "string") return new Error(detail[0].msg);
  } catch {
    // not JSON: fall through
  }
  return new Error(body || `${fallback} (${res.status})`);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    throw await serverError(res, "Request failed");
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  async login(email: string, password: string) {
    const token = await getToken();
    void token;
    const form = new URLSearchParams();
    form.append("username", email);
    form.append("password", password);

    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });

    if (!res.ok) {
      // 429: too many tries; the server says how long to wait.
      const detail = res.status === 429 ? await res.json().then((b) => b?.detail, () => null) : null;
      throw new Error(typeof detail === "string" ? detail : "Λάθος email ή κωδικός");
    }

    const data = await res.json();
    await setToken(data.access_token);
    return data;
  },

  updateFarm(
    farmId: number,
    payload: {
      name?: string;
      region?: string;
      municipality?: string | null;
      altitude_m?: number | null;
      area_stremmata?: number | null;
      certifications?: string | null;
      hub_name?: string | null;
    }
  ) {
    return request<any>(`/farms/${farmId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  async register(payload: {
    email: string;
    password: string;
    full_name: string;
    phone?: string;
    birth_date?: string;
    business_name?: string;
    region?: string;
  }) {
    const data = await request<{ access_token: string; user: any }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await setToken(data.access_token);
    return data;
  },

  /** Fees added to every order (shipping, service fee), as the server charges them. */
  getPricing(areaId?: number, kg?: number) {
    const query =
      areaId != null && kg != null ? `?area_id=${areaId}&kg=${kg}` : "";
    return request<{ shipping_amount: string; commission_amount: string; min_freight_amount?: string }>(
      `/pricing${query}`
    );
  },

  /** What the cart's purchase will charge for this area (same calculation as the purchase). */
  quotePricing(areaId: number, items: { batch_id: number; quantity_kg: number }[]) {
    return request<{ shipping_amount: string; commission_amount: string; min_freight_amount?: string }>(
      "/pricing/quote",
      { method: "POST", body: JSON.stringify({ area_id: areaId, items }) }
    );
  },

  /** Suggested price per kg for each quality of each product (shown as a hint in the new harvest). */
  getDefaultPrices() {
    return request<Record<string, Record<string, string>>>("/default-prices");
  },

  /** Products that follow an EU marketing standard: classes, size rule and source. */
  getProductStandards() {
    return request<ProductStandard[]>("/product-standards");
  },

  /** The areas a buyer can pick; the freight zone comes from the area. */
  getDeliveryAreas() {
    return request<DeliveryArea[]>("/delivery-areas");
  },

  /** Buy directly from a harvest. The purchase is final. */
  /** The whole cart at once: every lot is bought, or none is. */
  getVerification: () => request<VerificationInfo>("/profile/me/verification"),

  /** Checks the ΑΦΜ in ΑΑΔΕ's registry: verified, or waiting for a manual check. */
  verifyMe: (vatNumber: string, businessName?: string) =>
    request<VerificationInfo>("/profile/me/verification", {
      method: "POST",
      body: JSON.stringify({ vat_number: vatNumber, business_name: businessName || undefined }),
    }),

  /** The buyer reports a problem with an order (stops it completing by itself). */
  reportProblem: (trackingToken: string, reason: string) =>
    request<unknown>(`/shipments/${encodeURIComponent(trackingToken)}/dispute`, {
      method: "POST",
      body: JSON.stringify({ dispute_reason: reason }),
    }),

  /** Signs out every other device; this one gets a fresh token. */
  changePassword: async (currentPassword: string, newPassword: string) => {
    const data = await request<{ access_token: string; user: User }>("/profile/me/password", {
      method: "POST",
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    await setToken(data.access_token);
  },

  /** Emails a 6-digit code (the answer is the same if there is no such account). */
  requestPasswordReset: async (email: string) => {
    await request<void>("/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },

  /** A right code sets the new password and signs the user in. */
  confirmPasswordReset: async (email: string, code: string, newPassword: string) => {
    const data = await request<{ access_token: string; user: User }>(
      "/auth/password-reset/confirm",
      { method: "POST", body: JSON.stringify({ email, code, new_password: newPassword }) }
    );
    await setToken(data.access_token);
    return data;
  },

  deleteAccount: async (password: string) => {
    await request<void>("/profile/me/delete", {
      method: "POST",
      body: JSON.stringify({ password }),
    });
  },

  /** This phone gets the signed-in user's notifications. */
  registerPushToken: async (token: string) => {
    await request<void>("/profile/me/push-tokens", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  },

  removePushToken: async (token: string) => {
    await request<void>("/profile/me/push-tokens/remove", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  },

  checkoutCart: async (payload: {
    items: { batch_id: number; quantity_kg: number }[];
    delivery: DeliveryDetails;
  }) => {
    return request<Order[]>("/orders/checkout", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getMyOrders: async () => {
    return request<BuyerOrder[]>("/buyers/me/orders");
  },

  /** Rate the farmer of a delivered order (1-5). Final: cannot be changed. */
  rateOrder: async (orderId: number, stars: number, comment?: string) => {
    return request<{ order_id: number; stars: number }>(
      `/orders/${orderId}/rating`,
      {
        method: "POST",
        body: JSON.stringify({ stars, comment: comment?.trim() || null }),
      }
    );
  },

  getFarmerReviews: (farmerId: number) =>
    request<FarmerReviews>(`/farmers/${farmerId}/reviews`),

  /** The farmer answers a review, once. */
  replyToReview: (reviewId: number, reply: string) =>
    request<Review>(`/reviews/${reviewId}/reply`, {
      method: "POST",
      body: JSON.stringify({ reply }),
    }),

  /** The buyer scanned the courier's delivery QR: completes the order. */
  confirmDelivery: async (code: string) => {
    return request<{ order_id: number; status: string }>("/deliveries/confirm", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
  },

  getMySales: async () => {
    return request<FarmerSale[]>("/farmers/me/sales");
  },

  getMe() {
    return request<any>("/profile/me");
  },

  async uploadAvatar(file: { uri: string; name: string; type: string }) {
    const token = await getToken();
    const formData = new FormData();

    // React Native fetch χρειάζεται αυτό το αντικείμενο αρχείου.
    formData.append("file", new ExpoFile(file.uri));

    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`${API_BASE_URL}/profile/me/avatar`, {
      method: "POST",
      headers,
      body: formData,
    });

    if (!res.ok) {
      throw await serverError(res, "Upload failed");
    }

    return (await res.json()) as { avatar_url: string };
  },

  async uploadCover(file: { uri: string; name: string; type: string }) {
    const token = await getToken();
    const formData = new FormData();

    formData.append("file", new ExpoFile(file.uri));

    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`${API_BASE_URL}/profile/me/cover`, {
      method: "POST",
      headers,
      body: formData,
    });

    if (!res.ok) {
      throw await serverError(res, "Cover upload failed");
    }

    return (await res.json()) as { cover_url: string };
  },

  /** The buyer's photo of a reported problem (sent after the report). */
  async uploadDisputePhoto(trackingToken: string, uri: string) {
    const token = await getToken();
    const formData = new FormData();
    formData.append("file", new ExpoFile(uri));
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE_URL}/shipments/${encodeURIComponent(trackingToken)}/dispute-photo`, {
      method: "POST",
      headers,
      body: formData,
    });
    if (!res.ok) throw await serverError(res, "Photo upload failed");
    return res.json();
  },

  updateMe(payload: Record<string, any>) {
    return request<any>("/profile/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  createFarm(payload: {
    name: string;
    region: string;
    municipality?: string;
    altitude_m?: number | null;
    area_stremmata?: number | null;
    certifications?: string;
    hub_name?: string;
    latitude?: number;
    longitude?: number;
    grower_name?: string;
  }) {
    return request<any>("/farms", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateFarmProduct: async (
    farmId: number,
    productId: number,
    payload: {
      variety?: string | null;
      description?: string | null;
      certifications?: Certification[];
    }
  ) => {
    return request<Product>(`/farms/${farmId}/products/${productId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  async deleteFarmProduct(farmId: number, productId: number) {
      const token = await getToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch(`${API_BASE_URL}/farms/${farmId}/products/${productId}`, {
        method: "DELETE",
        headers,
      });

      if (!res.ok) {
        throw await serverError(res, "Request failed");
      }
    },

  addFarmProductsBulk(
      farmId: number,
      products: {
        name: string;
        description?: string;
        variety?: string | null;
      }[]
    ) {
    return request<any>(`/farms/${farmId}/products/bulk`, {
      method: "POST",
      body: JSON.stringify(products),
    });
  },

  getFarmerProfile(farmerId: number) {
    return request<any>(`/farmers/${farmerId}`);
  },

  searchCatalog(params: {
    q?: string;
    region?: string;
    min_altitude_m?: number;
    max_altitude_m?: number;
  }) {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.region) search.set("region", params.region);
    if (params.min_altitude_m !== undefined) search.set("min_altitude_m", String(params.min_altitude_m));
    if (params.max_altitude_m !== undefined) search.set("max_altitude_m", String(params.max_altitude_m));
    const qs = search.toString();
    return request<any[]>(`/catalog${qs ? `?${qs}` : ""}`);
  },

  getBatches: async (params?: { q?: string; region?: string }) => {
    const query = new URLSearchParams();
    if (params?.q) query.append("q", params.q);
    if (params?.region) query.append("region", params.region);
    const qs = query.toString() ? `?${query.toString()}` : "";
    return request<Batch[]>(`/batches${qs}`);
  },

  getBatch: async (batchId: number) => {
    return request<Batch>(`/batches/${batchId}`);
  },

  getHarvest: async (harvestId: number) =>
    request<{ id: number; categories: Batch[] }>(`/harvests/${harvestId}`),

  /** A sorted harvest with one or more categories; each is sold as its own stock. */
  createHarvest: async (payload: {
    farm_id: number;
    product_id?: number | null;
    product_name: string;
    variety?: string | null;
    packaging_type: "CRATE" | "SACK";
    harvest_date: string;
    categories: {
      /** For products with an EU standard: EXTRA, CLASS_I or CLASS_II. */
      quality_class?: string;
      /** For products without classes. */
      quality_grade?: "GRADE_A" | "GRADE_B" | "GRADE_C";
      size_label?: string | null;
      total_quantity_kg: number;
      price_per_kg: number;
    }[];
  }) => {
    return request<{ id: number; categories: Batch[] }>("/harvests", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateBatch: async (batchId: number, payload: Partial<{
    variety: string | null; quality_grade: "GRADE_A" | "GRADE_B" | "GRADE_C";
    packaging_type: "CRATE" | "SACK"; total_quantity_kg: number;
    starting_price_per_kg: number; harvest_date: string;
  }>) => request<Batch>(`/batches/${batchId}`, { method: "PATCH", body: JSON.stringify(payload) }),

  async deleteBatch(batchId: number) {
  const token = await getToken();
  const headers: Record<string, string> = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}/batches/${batchId}`, {
    method: "DELETE",
    headers,
  });

  if (!res.ok) {
    throw await serverError(res, "Request failed");
  }
},

};