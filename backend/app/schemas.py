from typing import Literal
from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from app.models import (
    BatchStatus,
    OrderStatus,
    PackagingType,
    QualityGrade,
    ShipmentStatus,
    UserRole,
)


class UserRegister(BaseModel):
    email: EmailStr
    # bcrypt reads at most 72 bytes; 128 characters keeps passphrases possible.
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=50)
    birth_date: date | None = None
    business_name: str | None = Field(default=None, max_length=255)
    vat_number: str | None = Field(default=None, max_length=50)
    region: str | None = Field(default=None, max_length=100)


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=50)
    birth_date: date | None = None
    business_name: str | None = Field(default=None, max_length=255)
    vat_number: str | None = Field(default=None, max_length=50)
    region: str | None = Field(default=None, max_length=100)
    # The photo is set only by uploading it (/profile/me/avatar), never as a link.
    onboarding_completed: bool | None = None
    seller_type: Literal["FARMER", "COOPERATIVE"] | None = None
    has_sorter: bool | None = None
    delivery_address: str | None = Field(default=None, max_length=255)
    delivery_city: str | None = Field(default=None, max_length=120)
    delivery_postal_code: str | None = Field(default=None, max_length=20)


class UserResponse(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    phone: str | None
    birth_date: date | None = None
    role: UserRole
    farmer_enabled: bool = False
    seller_type: str = "FARMER"
    has_sorter: bool = False
    business_name: str | None
    vat_number: str | None
    region: str | None
    avatar_url: str | None = None
    onboarding_completed: bool = False
    created_at: datetime
    delivery_address: str | None = None
    delivery_city: str | None = None
    delivery_postal_code: str | None = None

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# The certifications a product can carry, in the order they are shown.
CERTIFICATIONS = ("ORGANIC", "IN_CONVERSION", "PDO", "PGI", "GLOBALGAP", "AGRO2")
Certification = Literal["ORGANIC", "IN_CONVERSION", "PDO", "PGI", "GLOBALGAP", "AGRO2"]


def _clean_certifications(value: list[str] | None) -> list[str] | None:
    """Drops repeats, keeps the shown order, and refuses organic together with in-conversion."""
    if value is None:
        return None
    chosen = [code for code in CERTIFICATIONS if code in value]
    if "ORGANIC" in chosen and "IN_CONVERSION" in chosen:
        raise ValueError("Ένα προϊόν είναι ή βιολογικό ή σε μετάβαση, όχι και τα δύο.")
    return chosen


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    variety: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    certifications: list[Certification] = Field(default_factory=list, max_length=len(CERTIFICATIONS))

    @field_validator("certifications")
    @classmethod
    def _certifications(cls, value):
        return _clean_certifications(value)


class ProductUpdate(BaseModel):
    variety: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    certifications: list[Certification] | None = Field(default=None, max_length=len(CERTIFICATIONS))

    @field_validator("certifications")
    @classmethod
    def _certifications(cls, value):
        return _clean_certifications(value)


class ProductResponse(BaseModel):
    id: int
    farm_id: int
    name: str
    variety: str | None = None
    description: str | None = None
    certifications: list[str] = []
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FarmCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    region: str = Field(min_length=1, max_length=100)
    municipality: str | None = Field(default=None, max_length=100)
    altitude_m: int | None = Field(default=None, ge=-500, le=3000)
    area_stremmata: float | None = Field(default=None, gt=0, le=1_000_000)
    certifications: str | None = Field(default=None, max_length=1000)
    hub_name: str | None = Field(default=None, max_length=255)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    grower_name: str | None = Field(default=None, max_length=255)


class FarmResponse(BaseModel):
    id: int
    owner_id: int
    name: str
    region: str
    municipality: str | None
    altitude_m: int | None = None
    area_stremmata: float | None = None
    certifications: str | None
    hub_name: str | None
    latitude: float | None = None
    longitude: float | None = None
    grower_name: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FarmWithProductsResponse(FarmResponse):
    products: list[ProductResponse] = []


class FarmerProfileResponse(BaseModel):
    id: int
    full_name: str
    region: str | None = None
    avatar_url: str | None = None
    cover_url: str | None = None
    farms: list[FarmWithProductsResponse] = []
    rating_average: float | None = None
    rating_count: int = 0
    is_verified: bool = False
    seller_type: str = "FARMER"
    model_config = ConfigDict(from_attributes=True)


class CoverPhotoResponse(BaseModel):
    cover_url: str


class CatalogSearchItem(BaseModel):
    farmer_id: int
    farmer_verified: bool = False
    farmer_seller_type: str = "FARMER"
    farmer_name: str
    farmer_avatar_url: str | None = None
    farmer_cover_url: str | None = None
    # The farmer's star rating, shown on the farmer cards instead of the place.
    farmer_rating_average: float | None = None
    farmer_rating_count: int = 0
    farm_id: int
    farm_name: str
    region: str
    municipality: str | None = None
    altitude_m: int | None = None
    product_id: int | None = None
    product_name: str
    product_certifications: list[str] = []


def _no_carton(value):
    """Decision 24/12: the seller brings the harvest in crates or sacks, before any packing.
    An older app may still send a carton: it is taken as a crate."""
    return PackagingType.CRATE if value in (PackagingType.CARTON, "CARTON") else value


class BatchCreate(BaseModel):
    farm_id: int
    product_id: int | None = None
    product_name: str = Field(min_length=1, max_length=255)
    variety: str | None = Field(default=None, max_length=100)
    # Products with an EU standard use quality_class (EXTRA, CLASS_I, CLASS_II) and the old grade follows
    # from it; every other product still needs the old A/B/C grade.
    quality_grade: QualityGrade | None = None
    quality_class: str | None = Field(default=None, max_length=20)
    size_label: str | None = Field(default=None, max_length=50)
    packaging_type: PackagingType
    total_quantity_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    # Older app versions still send it; ignored (decision 24/12: no minimum per harvest).
    min_order_kg: Decimal | None = None
    starting_price_per_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    harvest_date: date

    _packaging = field_validator("packaging_type", mode="before")(_no_carton)


class HarvestCategoryIn(BaseModel):
    """One category of a sorted harvest: its quality (EU class, or the old A/B/C grade for
    products without classes), size, real kilos and price per kg."""
    quality_grade: QualityGrade | None = None
    quality_class: str | None = Field(default=None, max_length=20)
    size_label: str | None = Field(default=None, max_length=50)
    total_quantity_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    price_per_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)


class HarvestCreate(BaseModel):
    farm_id: int
    product_id: int | None = None
    product_name: str = Field(min_length=1, max_length=255)
    variety: str | None = Field(default=None, max_length=100)
    packaging_type: PackagingType
    harvest_date: date
    categories: list[HarvestCategoryIn] = Field(min_length=1, max_length=12)

    _packaging = field_validator("packaging_type", mode="before")(_no_carton)


class BatchUpdate(BaseModel):
    variety: str | None = Field(default=None, max_length=100)
    quality_grade: QualityGrade | None = None
    packaging_type: PackagingType | None = None
    total_quantity_kg: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    starting_price_per_kg: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    harvest_date: date | None = None

    _packaging = field_validator("packaging_type", mode="before")(_no_carton)


class BatchResponse(BaseModel):
    id: int
    farm_id: int
    # The harvest this category belongs to (none on older batches: a harvest of one category).
    harvest_id: int | None = None
    product_id: int | None = None
    product_name: str
    variety: str | None
    quality_grade: QualityGrade
    quality_class: str | None = None
    size_label: str | None = None
    packaging_type: PackagingType
    total_quantity_kg: Decimal
    remaining_quantity_kg: Decimal
    starting_price_per_kg: Decimal
    harvest_date: date
    status: BatchStatus
    created_at: datetime
    lot_number: int | None = None
    # "2026" or "2026-27"; none for products harvested all year.
    season_label: str | None = None
    farm_name: str | None = None
    farm_region: str | None = None
    farmer_id: int | None = None
    farmer_verified: bool = False
    farmer_seller_type: str = "FARMER"
    product_certifications: list[str] = []

    model_config = ConfigDict(from_attributes=True)


class HarvestResponse(BaseModel):
    id: int
    farm_id: int
    product_id: int | None = None
    product_name: str
    variety: str | None = None
    harvest_date: date
    categories: list[BatchResponse]

    model_config = ConfigDict(from_attributes=True)


class DeliveryConfirm(BaseModel):
    code: str = Field(min_length=8, max_length=200)


class RatingCreate(BaseModel):
    stars: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=300)


class RatingResponse(BaseModel):
    order_id: int
    stars: int


class ShipmentDisputeRequest(BaseModel):
    dispute_reason: str = Field(max_length=2000)


class ShipmentResponse(BaseModel):
    id: int
    order_id: int
    tracking_token: str
    status: ShipmentStatus
    dropoff_photo_url: str | None = None
    dropoff_scanned_at: datetime | None = None
    delivery_photo_url: str | None = None
    delivery_scanned_at: datetime | None = None
    dispute_reason: str | None = None
    has_dispute_photo: bool = False

    model_config = ConfigDict(from_attributes=True)

class PricingResponse(BaseModel):
    """Fees added on top of the product price, shown before a purchase."""

    shipping_amount: Decimal
    commission_amount: Decimal
    # Lowest freight per collection centre; the app shows it in the checkout.
    min_freight_amount: Decimal = Decimal("0")


class FarmUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    region: str | None = Field(default=None, min_length=1, max_length=100)
    municipality: str | None = Field(default=None, max_length=100)
    altitude_m: int | None = Field(default=None, ge=-500, le=3000)
    area_stremmata: float | None = Field(default=None, gt=0, le=1_000_000)
    certifications: str | None = Field(default=None, max_length=1000)
    hub_name: str | None = Field(default=None, max_length=255)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    grower_name: str | None = Field(default=None, max_length=255)

# --- Direct purchases (replace the offer/bid flow) ---------------------------

class DeliveryDetails(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    phone: str = Field(min_length=6, max_length=50)
    address: str = Field(min_length=3, max_length=255)
    # Decision 24/12: the form asks only name, address and phone; the city comes from the area.
    city: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=20)
    notes: str | None = Field(default=None, max_length=500)
    # The delivery area the buyer picked; sets the freight zone. Without it the old flat fee applies.
    delivery_area_id: int | None = None


class OrderCreate(BaseModel):
    quantity_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    delivery: DeliveryDetails


class CartLine(BaseModel):
    batch_id: int
    quantity_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)


class CartCheckout(BaseModel):
    """The whole cart, bought at once: one parcel (and one shipping fee) per farmer."""

    items: list[CartLine] = Field(min_length=1, max_length=50)
    delivery: DeliveryDetails


class ShippingQuoteRequest(BaseModel):
    """The cart's lines and delivery area: the checkout asks what the purchase will charge."""

    area_id: int
    items: list[CartLine] = Field(min_length=1, max_length=50)


class OrderResponse(BaseModel):
    id: int
    batch_id: int
    buyer_id: int
    quantity_kg: Decimal
    unit_price_per_kg: Decimal
    subtotal_amount: Decimal
    shipping_amount: Decimal
    total_amount: Decimal
    status: OrderStatus
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class OrderListItem(OrderResponse):
    """An order with the details both list screens need."""

    product_name: str
    variety: str | None = None
    # The category bought: EU class (or the old grade) and size.
    quality_class: str | None = None
    quality_grade: QualityGrade | None = None
    size_label: str | None = None
    harvest_date: date | None = None
    lot_number: int | None = None
    # Weighing at pickup: the kilos weighed, and what was ordered when the weighing lowered it.
    pickup_weight_kg: Decimal | None = None
    ordered_quantity_kg: Decimal | None = None
    returned_kg: Decimal | None = None
    farm_id: int
    farm_name: str
    shipment_status: ShipmentStatus | None = None
    tracking_token: str | None = None
    my_rating: int | None = None
    # The courier delivered without a scan: the order completes by itself then,
    # unless the buyer reports a problem first.
    auto_complete_at: datetime | None = None
    dispute_reason: str | None = None
    has_dispute_photo: bool = False
    # While the seller has not yet handed it to the courier: by when (11:00 the next day),
    # after which it is cancelled at no charge.
    dropoff_deadline: datetime | None = None
    refund_amount: Decimal | None = None


class BuyerOrderResponse(OrderListItem):
    pass


class FarmerSaleResponse(OrderListItem):
    buyer_name: str
    buyer_business_name: str | None = None
    # The link the courier's QR opens; only while the order awaits pickup.
    pickup_url: str | None = None
    # Where the farmer takes the order: the courier of the farm's area.
    courier_name: str | None = None
    courier_phone: str | None = None
    courier_address: str | None = None


class PushTokenIn(BaseModel):
    """The Expo push token of the phone the app runs on."""

    token: str = Field(min_length=10, max_length=255)


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8, max_length=128)


class AccountDelete(BaseModel):
    """The password again, so a phone left unlocked cannot delete the account."""

    password: str = Field(min_length=1, max_length=128)


class VerificationRequest(BaseModel):
    vat_number: str = Field(min_length=9, max_length=20)
    # A cooperative's registered name (επωνυμία); checked instead of the person's name.
    business_name: str | None = Field(default=None, max_length=255)


class VerificationActivity(BaseModel):
    code: str
    description: str
    primary: bool


class VerificationResponse(BaseModel):
    """The farmer's verification and, while unverified, how much more they can sell."""

    status: str  # UNVERIFIED, PENDING_REVIEW or VERIFIED
    seller_type: str = "FARMER"
    verified_at: datetime | None = None
    vat_number: str | None = None
    registered_name: str | None = None
    activities: list[VerificationActivity] = []
    note: str | None = None
    sales_total: Decimal
    sales_limit: Decimal | None = None
    sales_remaining: Decimal | None = None


class ReviewReplyIn(BaseModel):
    reply: str = Field(min_length=1, max_length=300)


class ReviewResponse(BaseModel):
    """One buyer's rating of a farmer, as everyone sees it."""

    id: int
    stars: int
    comment: str | None = None
    # A business name, or first name and initial: never the full name.
    buyer_label: str
    product_name: str | None = None
    created_at: datetime
    reply: str | None = None
    replied_at: datetime | None = None


class ReviewsResponse(BaseModel):
    farmer_id: int
    rating_average: float | None = None
    rating_count: int = 0
    # How many ratings have 5, 4, 3, 2 and 1 stars.
    star_counts: dict[int, int] = {}
    reviews: list[ReviewResponse] = []
