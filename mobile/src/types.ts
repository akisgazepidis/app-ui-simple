export type UserRole = "FARMER" | "BUYER";

export interface User {
  id: number;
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
}

export interface Product {
  id: number;
  farm_id: number;
  name: string;
  variety?: string | null;
  description?: string | null;
  created_at: string;
}

export interface Farm {
  id: number;
  owner_id: number;
  name: string;
  region: string;
  municipality?: string | null;
  altitude_m?: number | null;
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
}

export interface CatalogSearchItem {
  farmer_id: number;
  farmer_name: string;
  farmer_avatar_url?: string | null;
  farmer_cover_url?: string | null;
  farm_id: number;
  farm_name: string;
  region: string;
  municipality?: string | null;
  altitude_m?: number | null;
  product_id?: number | null;
  product_name: string;
}

export interface Batch {
  id: number;
  farm_id: number;
  product_name: string;
  variety?: string | null;
  quality_grade?: string | null;
  packaging_type?: string | null;
  harvest_date?: string | null;
  total_quantity_kg: number;
  remaining_quantity_kg: number;
  min_order_kg: number;
  starting_price_per_kg: number;
  status: string;
}

export interface BidCreate {
  quantity_kg: number;
  // offered_price_per_kg: number;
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
  farm_id: number;
  farm_name: string;
  shipment_status?: ShipmentStatus | null;
  tracking_token?: string | null;
}

export interface FarmerSale extends BuyerOrder {
  buyer_name: string;
  buyer_business_name?: string | null;
}

export interface BuyerBid {
  id: number;
  batch_id: number;
  buyer_id: number;
  quantity_kg: number;
  offered_price_per_kg: number;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";
  created_at: string;
  product_name: string;
  variety?: string | null;
  farm_id: number;
  farm_name: string;
  batch_status: "OPEN" | "SOLD_OUT" | "CLOSED";
  remaining_quantity_kg: number;
}

export interface IncomingBid {
  id: number;
  batch_id: number;
  buyer_id: number;
  buyer_name: string;
  buyer_business_name?: string | null;
  quantity_kg: number;
  offered_price_per_kg: number;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";
  created_at: string;
  product_name: string;
  variety?: string | null;
  farm_id: number;
  farm_name: string;
  batch_status: "OPEN" | "SOLD_OUT" | "CLOSED";
  remaining_quantity_kg: number;
}