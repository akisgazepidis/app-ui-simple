from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from app.models import (
    BatchStatus,
    BidStatus,
    PackagingType,
    QualityGrade,
    ShipmentStatus,
    UserRole,
)


class UserRegister(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    full_name: str = Field(min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=50)
    business_name: str | None = Field(default=None, max_length=255)
    vat_number: str | None = Field(default=None, max_length=50)
    region: str | None = Field(default=None, max_length=100)
    avatar_url: str | None = None


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=50)
    business_name: str | None = Field(default=None, max_length=255)
    vat_number: str | None = Field(default=None, max_length=50)
    region: str | None = Field(default=None, max_length=100)
    avatar_url: str | None = None
    onboarding_completed: bool | None = None


class UserResponse(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    phone: str | None
    role: UserRole
    farmer_enabled: bool = False
    business_name: str | None
    vat_number: str | None
    region: str | None
    avatar_url: str | None = None
    onboarding_completed: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    variety: str | None = None
    description: str | None = None


class ProductResponse(BaseModel):
    id: int
    farm_id: int
    name: str
    variety: str | None = None
    description: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FarmCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    region: str = Field(min_length=1, max_length=100)
    municipality: str | None = Field(default=None, max_length=100)
    altitude_m: int | None = None
    certifications: str | None = None
    hub_name: str | None = Field(default=None, max_length=255)


class FarmResponse(BaseModel):
    id: int
    owner_id: int
    name: str
    region: str
    municipality: str | None
    altitude_m: int | None = None
    certifications: str | None
    hub_name: str | None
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
    model_config = ConfigDict(from_attributes=True)


class CoverPhotoResponse(BaseModel):
    cover_url: str


class CatalogSearchItem(BaseModel):
    farmer_id: int
    farmer_name: str
    farmer_avatar_url: str | None = None
    farm_id: int
    farm_name: str
    region: str
    municipality: str | None = None
    altitude_m: int | None = None
    product_id: int | None = None
    product_name: str


class BatchCreate(BaseModel):
    farm_id: int
    product_id: int | None = None
    product_name: str = Field(min_length=1, max_length=255)
    variety: str | None = Field(default=None, max_length=100)
    quality_grade: QualityGrade = QualityGrade.GRADE_A
    packaging_type: PackagingType
    total_quantity_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    min_order_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    starting_price_per_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    harvest_date: date


class BatchResponse(BaseModel):
    id: int
    farm_id: int
    product_id: int | None = None
    product_name: str
    variety: str | None
    quality_grade: QualityGrade
    packaging_type: PackagingType
    total_quantity_kg: Decimal
    remaining_quantity_kg: Decimal
    min_order_kg: Decimal
    starting_price_per_kg: Decimal
    harvest_date: date
    status: BatchStatus
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BidCreate(BaseModel):
    quantity_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    # offered_price_per_kg: Decimal = Field(gt=0, max_digits=10, decimal_places=2)


class BidResponse(BaseModel):
    id: int
    batch_id: int
    buyer_id: int
    quantity_kg: Decimal
    offered_price_per_kg: Decimal
    status: BidStatus
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ShipmentStatusUpdate(BaseModel):
    status: ShipmentStatus
    dropoff_photo_url: str | None = None
    delivery_photo_url: str | None = None


class ShipmentDisputeRequest(BaseModel):
    dispute_reason: str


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

    model_config = ConfigDict(from_attributes=True)

class BuyerBidResponse(BaseModel):
    id: int
    batch_id: int
    buyer_id: int
    quantity_kg: Decimal
    offered_price_per_kg: Decimal
    status: BidStatus
    created_at: datetime
    product_name: str
    variety: str | None
    farm_id: int
    farm_name: str
    batch_status: BatchStatus
    remaining_quantity_kg: Decimal

class IncomingBidResponse(BaseModel):
    id: int
    batch_id: int
    buyer_id: int
    buyer_name: str
    buyer_business_name: str | None = None
    quantity_kg: Decimal
    offered_price_per_kg: Decimal
    status: BidStatus
    created_at: datetime
    product_name: str
    variety: str | None
    farm_id: int
    farm_name: str
    batch_status: BatchStatus
    remaining_quantity_kg: Decimal

class FarmUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    region: str | None = Field(default=None, min_length=1, max_length=100)
    municipality: str | None = Field(default=None, max_length=100)
    altitude_m: int | None = None
    certifications: str | None = None
    hub_name: str | None = Field(default=None, max_length=255)