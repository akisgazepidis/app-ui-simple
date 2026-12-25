export type UserRole = "FARMER" | "BUYER";

/** A person, or a cooperative / producer organisation selling its members' produce. */
export type SellerType = "FARMER" | "COOPERATIVE";

/** Product certifications, declared by the seller. */
export type Certification =
  | "ORGANIC"
  | "IN_CONVERSION"
  | "PDO"
  | "PGI"
  | "GLOBALGAP"
  | "AGRO2";

export interface User {
  id: number;
  seller_type?: SellerType;
  /** The seller declared their own sorter; required to list a harvest. */
  has_sorter?: boolean;
  email: string;
  full_name: string;
  phone?: string | null;
  birth_date?: string | null;
  role: UserRole;
  farmer_enabled: boolean;
  business_name?: string | null;
  vat_number?: string | null;
  region?: string | null;
  avatar_url?: string | null;
  onboarding_completed: boolean;
  created_at: string;
  delivery_address?: string | null;
  delivery_city?: string | null;
  delivery_postal_code?: string | null;
}

export interface Product {
  id: number;
  farm_id: number;
  name: string;
  variety?: string | null;
  description?: string | null;
  created_at: string;
  certifications?: Certification[];
}

export interface Farm {
  id: number;
  owner_id: number;
  name: string;
  region: string;
  municipality?: string | null;
  altitude_m?: number | null;
  /** Size in στρέμματα. */
  area_stremmata?: number | null;
  certifications?: string | null;
  hub_name?: string | null;
  created_at: string;
  products?: Product[];
}

export interface FarmerProfile {
  id: number;
  full_name: string;
  region?: string | null;
  avatar_url?: string | null;
  cover_url?: string | null;
  farms: Farm[];
  /** Mean of the buyers' 1-5 star ratings; null until someone rates. */
  rating_average?: number | null;
  rating_count?: number;
  /** Checked against the tax registry: shows the "verified" badge. */
  is_verified?: boolean;
  seller_type?: SellerType;
}

export interface CatalogSearchItem {
  farmer_id: number;
  farmer_verified?: boolean;
  farmer_seller_type?: SellerType;
  farmer_name: string;
  farmer_avatar_url?: string | null;
  farmer_cover_url?: string | null;
  farmer_rating_average?: number | null;
  farmer_rating_count?: number;
  farm_id: number;
  farm_name: string;
  region: string;
  municipality?: string | null;
  altitude_m?: number | null;
  product_id?: number | null;
  product_name: string;
  product_certifications?: Certification[];
}

export interface Batch {
  id: number;
  farm_id: number;
  farm_name?: string | null;
  /** The farm's area: the seller takes the order to its courier. */
  farm_region?: string | null;
  farmer_id?: number | null;
  farmer_verified?: boolean;
  farmer_seller_type?: SellerType;
  product_name: string;
  variety?: string | null;
  quality_grade?: string | null;
  quality_class?: string | null;
  size_label?: string | null;
  packaging_type?: string | null;
  harvest_date?: string | null;
  total_quantity_kg: number;
  remaining_quantity_kg: number;
  /** The harvest this category belongs to (none on older harvests of one category). */
  harvest_id?: number | null;
  starting_price_per_kg: number;
  status: string;
  /** Lot number within its harvest season, per farm and product. */
  lot_number?: number | null;
  /** "2026" or "2026-27"; none for products harvested all year. */
  season_label?: string | null;
  product_certifications?: Certification[];
}

export type OrderStatus =
  | "ESCROW_LOCKED"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "DISPUTED"
  | "COMPLETED"
  | "CANCELLED";

export type ShipmentStatus =
  | "PENDING_DROPOFF"
  | "DROPPED_OFF"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "ACCEPTED"
  | "REJECTED"
  | "OUTBID"
  | "CANCELLED";

// Decimal fields arrive from the API as strings (e.g. "225.00").
export interface Order {
  id: number;
  batch_id: number;
  buyer_id: number;
  quantity_kg: number | string;
  unit_price_per_kg: number | string;
  subtotal_amount: number | string;
  shipping_amount: number | string;
  total_amount: number | string;
  status: OrderStatus;
  created_at: string;
}

export interface BuyerOrder extends Order {
  product_name: string;
  variety?: string | null;
  /** The category bought: EU class (or the old grade) and size. */
  quality_class?: string | null;
  quality_grade?: string | null;
  size_label?: string | null;
  lot_number?: number | null;
  harvest_date?: string | null;
  /** Kilos weighed at pickup; ordered_quantity_kg is set when the weighing lowered the order. */
  pickup_weight_kg?: number | string | null;
  ordered_quantity_kg?: number | string | null;
  /** Extra kilos above the order that the courier handed back to the seller. */
  returned_kg?: number | string | null;
  farm_id: number;
  farm_name: string;
  shipment_status?: ShipmentStatus | null;
  tracking_token?: string | null;
  /** The buyer's 1-5 star rating of the farmer for this order. */
  my_rating?: number | null;
  /** Delivered without the buyer's scan: completes by itself at this time,
   * unless the buyer reports a problem first. */
  auto_complete_at?: string | null;
  /** While the seller has not handed it to the courier: by when (11:00 the next day). */
  dropoff_deadline?: string | null;
  /** Set when a complaint was settled: what went back to the buyer. */
  refund_amount?: string | null;
  dispute_reason?: string | null;
  /** The buyer reported a problem but its photo has not arrived yet: they can send it again. */
  has_dispute_photo?: boolean;
}

export type VerificationStatus = "UNVERIFIED" | "PENDING_REVIEW" | "VERIFIED";

/** The farmer's verification and, while unverified, how much more they can sell. */
export interface VerificationInfo {
  status: VerificationStatus;
  seller_type?: SellerType;
  verified_at?: string | null;
  vat_number?: string | null;
  registered_name?: string | null;
  activities: { code: string; description: string; primary: boolean }[];
  note?: string | null;
  sales_total: string;
  sales_limit?: string | null;
  sales_remaining?: string | null;
}

export interface FarmerSale extends BuyerOrder {
  buyer_name: string;
  buyer_business_name?: string | null;
  /** What the courier's QR opens; only while the order waits for pickup. */
  pickup_url?: string | null;
  /** Where the farmer takes the order: the courier of the farm's area. */
  courier_name?: string | null;
  courier_phone?: string | null;
  courier_address?: string | null;
}

/** One buyer's rating of a farmer, as everyone sees it. */
export interface Review {
  id: number;
  stars: number;
  comment?: string | null;
  /** Business name, or first name and initial. */
  buyer_label: string;
  product_name?: string | null;
  created_at: string;
  /** The farmer's answer (once, final). */
  reply?: string | null;
  replied_at?: string | null;
}

export interface FarmerReviews {
  farmer_id: number;
  rating_average?: number | null;
  rating_count: number;
  star_counts: Record<string, number>;
  reviews: Review[];
}
