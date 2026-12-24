import enum
from datetime import date, datetime
from decimal import Decimal
from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class UserRole(str, enum.Enum):
    FARMER = "FARMER"
    BUYER = "BUYER"


class PackagingType(str, enum.Enum):
    CARTON = "CARTON"   # Χαρτοκιβώτιο: no longer offered (decision 24/12), kept for old rows
    CRATE = "CRATE"     # Τελάρο
    SACK = "SACK"       # Σάκος


class QualityGrade(str, enum.Enum):
    GRADE_A = "GRADE_A"
    GRADE_B = "GRADE_B"
    GRADE_C = "GRADE_C"


class BatchStatus(str, enum.Enum):
    OPEN = "OPEN"
    SOLD_OUT = "SOLD_OUT"
    CLOSED = "CLOSED"


class BidStatus(str, enum.Enum):
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"


class OrderStatus(str, enum.Enum):
    ESCROW_LOCKED = "ESCROW_LOCKED"
    IN_TRANSIT = "IN_TRANSIT"
    DELIVERED = "DELIVERED"
    DISPUTED = "DISPUTED"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class ShipmentStatus(str, enum.Enum):
    PENDING_DROPOFF = "PENDING_DROPOFF"
    DROPPED_OFF = "DROPPED_OFF"
    OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY"
    DELIVERED = "DELIVERED"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    OUTBID = "OUTBID"
    CANCELLED = "CANCELLED"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    birth_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    role: Mapped[UserRole] = mapped_column(Enum(UserRole), nullable=False)
    farmer_enabled: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )
    business_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    vat_number: Mapped[str | None] = mapped_column(String(50), nullable=True)
    region: Mapped[str | None] = mapped_column(String(100), nullable=True)
    onboarding_completed: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Tokens issued before this time no longer work (set when the password changes).
    tokens_valid_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    farms: Mapped[list["Farm"]] = relationship(back_populates="owner")
    bids: Mapped[list["Bid"]] = relationship(back_populates="buyer")
    orders: Mapped[list["Order"]] = relationship(back_populates="buyer")
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    cover_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Saved delivery details, offered again at the next purchase.
    delivery_address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    delivery_city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    delivery_postal_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Farmer verification against the tax registry (see app/verification.py):
    # UNVERIFIED, PENDING_REVIEW (the platform checks it by hand) or VERIFIED.
    verification_status: Mapped[str] = mapped_column(
        String(20), default="UNVERIFIED", server_default="UNVERIFIED", nullable=False
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # What the registry said: the registered name and activity codes (ΚΑΔ, JSON).
    verification_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    verification_kads: Mapped[str | None] = mapped_column(Text, nullable=True)
    verification_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Who sells: FARMER (a person) or COOPERATIVE (a cooperative or producer
    # organisation, a legal entity selling its members' produce).
    seller_type: Mapped[str] = mapped_column(
        String(20), default="FARMER", server_default="FARMER", nullable=False
    )
    # Phase 1: the seller sorts the harvest with their own sorter before listing it.
    # Their declaration only (no proof); without it no new harvest can be listed.
    has_sorter: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )

    @property
    def is_verified(self) -> bool:
        return self.verification_status == "VERIFIED"

    @property
    def is_cooperative(self) -> bool:
        return self.seller_type == "COOPERATIVE"

    @property
    def seller_name(self) -> str:
        """The name buyers see: a cooperative's επωνυμία, else the person's name."""
        if self.is_cooperative and self.business_name:
            return self.business_name
        return self.full_name


class Hub(Base):
    """A collection centre (κέντρο συλλογής): a cooperative or a carrier's warehouse.

    A user who is the operator of a hub can record weights and grades. This is not a
    separate login role, so the same cooperative can also sell as a FARMER user.
    """

    __tablename__ = "hubs"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    kind: Mapped[str] = mapped_column(String(30), nullable=False, default="COOPERATIVE")  # or CARRIER_WAREHOUSE
    region: Mapped[str] = mapped_column(String(100), nullable=False)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DeliveryArea(Base):
    """A delivery area the buyer picks, mapped by hand to a distance zone per hub (assumption)."""

    __tablename__ = "delivery_areas"
    __table_args__ = (UniqueConstraint("hub_id", "name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    hub_id: Mapped[int] = mapped_column(ForeignKey("hubs.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    distance_zone: Mapped[str] = mapped_column(String(1), nullable=False)  # A ≤200 km, B 200–500, C >500
    road_km: Mapped[int | None] = mapped_column(Integer, nullable=True)


class ShippingRate(Base):
    """Per-kg freight by distance zone, tiered: first_kg_price up to the weight break, then extra_kg_price."""

    __tablename__ = "shipping_rates"

    distance_zone: Mapped[str] = mapped_column(String(1), primary_key=True)
    first_kg_price: Mapped[Decimal] = mapped_column(Numeric(8, 4), nullable=False)
    extra_kg_price: Mapped[Decimal] = mapped_column(Numeric(8, 4), nullable=False)


class AppSetting(Base):
    """Numbers the business may change without a release (limits, radius). Values are text."""

    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(String(255), nullable=False)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)


class Farm(Base):
    __tablename__ = "farms"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    region: Mapped[str] = mapped_column(String(100), nullable=False)
    municipality: Mapped[str | None] = mapped_column(String(100), nullable=True)
    altitude_m: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Size in στρέμματα (1 στρέμμα = 1.000 m²), the unit farmers and ΟΣΔΕ use.
    area_stremmata: Mapped[Decimal | None] = mapped_column(Numeric(10, 1), nullable=True)
    certifications: Mapped[str | None] = mapped_column(Text, nullable=True)
    hub_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Where the farm is (phase 1: GPS, corrected by hand) and the collection centre it delivers to.
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    hub_id: Mapped[int | None] = mapped_column(ForeignKey("hubs.id"), nullable=True)
    # A cooperative can hold farms of growers who have no profile in the app: their name, as information only.
    grower_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    owner: Mapped["User"] = relationship(back_populates="farms")
    products: Mapped[list["Product"]] = relationship(back_populates="farm", cascade="all, delete-orphan")
    batches: Mapped[list["HarvestBatch"]] = relationship(back_populates="farm")


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(primary_key=True)
    farm_id: Mapped[int] = mapped_column(ForeignKey("farms.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    variety: Mapped[str | None] = mapped_column(String(100), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Codes from schemas.CERTIFICATIONS, declared by the seller (not checked yet).
    certifications: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False, default=list, server_default="{}"
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    farm: Mapped["Farm"] = relationship(back_populates="products")
    batches: Mapped[list["HarvestBatch"]] = relationship(back_populates="product")


class Harvest(Base):
    """One harvest, listed after the seller's own sorting. Each category of it (size and
    class, with its kilos and price) is a HarvestBatch, so stock and orders stay per category."""
    __tablename__ = "harvests"

    id: Mapped[int] = mapped_column(primary_key=True)
    farm_id: Mapped[int] = mapped_column(ForeignKey("farms.id"), nullable=False)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"), nullable=True)
    product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    variety: Mapped[str | None] = mapped_column(String(100), nullable=True)
    harvest_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    categories: Mapped[list["HarvestBatch"]] = relationship(
        back_populates="harvest", order_by="HarvestBatch.id"
    )


class HarvestBatch(Base):
    __tablename__ = "harvest_batches"

    id: Mapped[int] = mapped_column(primary_key=True)
    farm_id: Mapped[int] = mapped_column(ForeignKey("farms.id"), nullable=False)
    # The harvest this category belongs to; older batches have none (a harvest of one category).
    harvest_id: Mapped[int | None] = mapped_column(ForeignKey("harvests.id"), nullable=True, index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"), nullable=True)
    product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    variety: Mapped[str | None] = mapped_column(String(100), nullable=True)
    quality_grade: Mapped[QualityGrade] = mapped_column(Enum(QualityGrade), default=QualityGrade.GRADE_A)
    # EU class (EXTRA, CLASS_I, CLASS_II) for products with an EU standard; size as the standard states it.
    quality_class: Mapped[str | None] = mapped_column(String(20), nullable=True)
    size_label: Mapped[str | None] = mapped_column(String(50), nullable=True)
    packaging_type: Mapped[PackagingType] = mapped_column(Enum(PackagingType), nullable=False)
    total_quantity_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    remaining_quantity_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    # No longer used (decision 24/12: the platform minimum per centre is the only minimum).
    min_order_kg: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    starting_price_per_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    harvest_date: Mapped[date] = mapped_column(Date, nullable=False)
    # Lot number within its harvest season, per farm and product
    # (see app/harvest_seasons.py).
    lot_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    season_key: Mapped[str | None] = mapped_column(String(20), nullable=True)
    season_label: Mapped[str | None] = mapped_column(String(20), nullable=True)
    status: Mapped[BatchStatus] = mapped_column(Enum(BatchStatus), default=BatchStatus.OPEN, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    farm: Mapped["Farm"] = relationship(back_populates="batches")
    harvest: Mapped["Harvest | None"] = relationship(back_populates="categories")
    product: Mapped["Product | None"] = relationship(back_populates="batches")
    bids: Mapped[list["Bid"]] = relationship(back_populates="batch")
    orders: Mapped[list["Order"]] = relationship(back_populates="batch")

    # Shown with the lot so the buyer's cart can group lots by farmer.
    @property
    def farm_name(self) -> str | None:
        return self.farm.name if self.farm else None

    @property
    def farmer_id(self) -> int | None:
        return self.farm.owner_id if self.farm else None

    @property
    def farmer_verified(self) -> bool:
        return bool(self.farm and self.farm.owner and self.farm.owner.is_verified)

    @property
    def farmer_seller_type(self) -> str:
        return self.farm.owner.seller_type if self.farm and self.farm.owner else "FARMER"

    @property
    def product_certifications(self) -> list[str]:
        return list(self.product.certifications or []) if self.product else []


class Bid(Base):
    __tablename__ = "bids"

    id: Mapped[int] = mapped_column(primary_key=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("harvest_batches.id"), nullable=False)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    quantity_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    offered_price_per_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[BidStatus] = mapped_column(Enum(BidStatus), default=BidStatus.PENDING, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    batch: Mapped["HarvestBatch"] = relationship(back_populates="bids")
    buyer: Mapped["User"] = relationship(back_populates="bids")


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("harvest_batches.id"), nullable=False)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    bid_id: Mapped[int | None] = mapped_column(ForeignKey("bids.id"), nullable=True)
    quantity_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    unit_price_per_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    subtotal_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    commission_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    shipping_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[OrderStatus] = mapped_column(Enum(OrderStatus), default=OrderStatus.ESCROW_LOCKED, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Where the courier delivers, as given at purchase (older orders have none).
    delivery_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    delivery_phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    delivery_address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    delivery_city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    delivery_postal_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    delivery_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    delivery_area_id: Mapped[int | None] = mapped_column(ForeignKey("delivery_areas.id"), nullable=True)
    # What the buyer ordered, kept when the weighing at pickup lowered quantity_kg (decision 24/12).
    ordered_quantity_kg: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)

    batch: Mapped["HarvestBatch"] = relationship(back_populates="orders")
    buyer: Mapped["User"] = relationship(back_populates="orders")
    shipment: Mapped["Shipment | None"] = relationship(back_populates="order", uselist=False)


class Courier(Base):
    """A courier: signs in to the courier web pages only, never to the app."""

    __tablename__ = "couriers"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    # The area this courier picks up from (same value as Farm.region, e.g.
    # "Κορινθία"); orders from farms there are assigned to them.
    region: Mapped[str | None] = mapped_column(String(100), index=True, nullable=True)
    # Where farmers bring their orders: the farmer hands them over here.
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FarmerRating(Base):
    """A buyer's 1-5 star rating of the farmer, one per order."""

    __tablename__ = "farmer_ratings"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), unique=True, nullable=False)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    stars: Mapped[int] = mapped_column(Integer, nullable=False)
    # An optional short comment with the stars; like them, it is final.
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The farmer may answer once; the answer is final too.
    reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Shipment(Base):
    __tablename__ = "shipments"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), unique=True, nullable=False)
    tracking_token: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    # Secret codes for the hand-over: the farmer shows the pickup code to the
    # courier; the courier shows the delivery code to the buyer. Lots bought
    # together from one farmer travel as one parcel: their shipments share
    # both codes, so one scan moves them all.
    pickup_code: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    delivery_code: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    # The courier of the farm's area (set when the order is placed), or,
    # where the area has none, whoever picked it up.
    courier_id: Mapped[int | None] = mapped_column(ForeignKey("couriers.id"), index=True, nullable=True)
    status: Mapped[ShipmentStatus] = mapped_column(
        Enum(ShipmentStatus), default=ShipmentStatus.PENDING_DROPOFF, nullable=False
    )
    dropoff_photo_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    dropoff_scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Kilos the courier weighed at pickup (equal to the order when they tapped «Το βάρος συμφωνεί»).
    pickup_weight_kg: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    # Extra kilos above the order that the courier took out and handed back to the seller.
    returned_kg: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    delivery_photo_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    delivery_scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dispute_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    dispute_photo_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # The courier handed it over but the buyer did not scan: the order then
    # completes by itself a few days later, unless the buyer reports a problem.
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    order: Mapped["Order"] = relationship(back_populates="shipment")

    @property
    def has_dispute_photo(self) -> bool:
        return self.dispute_photo_key is not None


class PushToken(Base):
    """An Expo push token of one of the user's phones (a user can have several)."""

    __tablename__ = "push_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class PasswordReset(Base):
    """A one-time code, sent by email, that lets the user choose a new password."""

    __tablename__ = "password_resets"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    code_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AuthFailure(Base):
    """One failed or limited attempt (sign-in, sign-up, reset request), kept
    for a day so repeated tries from the same email or address can be slowed."""

    __tablename__ = "auth_failures"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(320), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True, nullable=False
    )
