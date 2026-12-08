import os
from io import BytesIO

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from PIL import Image, ImageOps, UnidentifiedImageError
from fastapi import File, UploadFile

from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, HTTPException, status, Response
from fastapi.security import OAuth2PasswordRequestForm
from loguru import logger
from sqlalchemy.orm import Session, selectinload
from decimal import Decimal, ROUND_HALF_UP
import uuid
from datetime import datetime, timezone

from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.db import Base, engine, get_db
from app.models import (
    User,
    BatchStatus,
    Bid, BidStatus,
    Farm,
    HarvestBatch,
    Product,
    UserRole,
    Shipment, ShipmentStatus,
    Order, OrderStatus,
)
from sqlalchemy import select
from app.schemas import (
    ProfileUpdate,
    TokenResponse,
    UserRegister,
    UserResponse,
    BatchCreate,
    BatchResponse,
    BatchUpdate,
    BidCreate,
    BidResponse,
    FarmCreate,
    FarmResponse,
    FarmerProfileResponse,
    ProductCreate,
    ProductResponse,
    ProductUpdate,
    CatalogSearchItem,
    ShipmentDisputeRequest,
    ShipmentResponse,
    ShipmentStatusUpdate,
    BidResponse,
    BuyerBidResponse,
    IncomingBidResponse,
    FarmUpdate,
    CoverPhotoResponse,
    OrderCreate,
    OrderResponse,
    BuyerOrderResponse,
    FarmerSaleResponse,
)

MAX_AVATAR_UPLOAD_BYTES = 5 * 1024 * 1024
ALLOWED_AVATAR_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
}
ALLOWED_AVATAR_FORMATS = {"JPEG", "PNG", "WEBP"}
AVATAR_BUCKET = os.getenv("SEAWEEDFS_AVATAR_BUCKET", "farmer-avatars")


def _get_avatar_s3_client():
    endpoint = os.getenv("SEAWEEDFS_ENDPOINT")
    access_key = os.getenv("SEAWEEDFS_ACCESS_KEY")
    secret_key = os.getenv("SEAWEEDFS_SECRET_KEY")

    if not endpoint or not access_key or not secret_key:
        raise HTTPException(
            status_code=503,
            detail="Avatar storage is not configured",
        )

    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="us-east-1",
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
        ),
    )


def _ensure_avatar_bucket(s3) -> None:
    try:
        s3.head_bucket(Bucket=AVATAR_BUCKET)
    except ClientError as err:
        code = err.response.get("Error", {}).get("Code")
        if code not in {"404", "NoSuchBucket", "NotFound"}:
            raise

        try:
            s3.create_bucket(Bucket=AVATAR_BUCKET)
        except ClientError as create_err:
            create_code = create_err.response.get("Error", {}).get("Code")
            if create_code not in {"BucketAlreadyExists", "BucketAlreadyOwnedByYou"}:
                raise


def _normalize_avatar(data: bytes) -> bytes:
    try:
        with Image.open(BytesIO(data)) as original:
            if original.format not in ALLOWED_AVATAR_FORMATS:
                raise HTTPException(
                    status_code=415,
                    detail="Upload a JPEG, PNG, or WebP image",
                )

            image = ImageOps.exif_transpose(original)

            if "A" in image.getbands():
                rgba = image.convert("RGBA")
                background = Image.new("RGB", rgba.size, "white")
                background.paste(rgba, mask=rgba.getchannel("A"))
                image = background
            else:
                image = image.convert("RGB")

            image = ImageOps.fit(
                image,
                (512, 512),
                method=Image.Resampling.LANCZOS,
            )

            output = BytesIO()
            image.save(output, format="JPEG", quality=82, optimize=True)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as err:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid image",
        ) from err

MAX_COVER_UPLOAD_BYTES = 10 * 1024 * 1024


def _normalize_cover(data: bytes) -> bytes:
    try:
        with Image.open(BytesIO(data)) as original:
            if original.format not in ALLOWED_AVATAR_FORMATS:
                raise HTTPException(
                    status_code=415,
                    detail="Upload a JPEG, PNG, or WebP image",
                )

            image = ImageOps.exif_transpose(original)

            if "A" in image.getbands():
                rgba = image.convert("RGBA")
                background = Image.new("RGB", rgba.size, "white")
                background.paste(rgba, mask=rgba.getchannel("A"))
                image = background
            else:
                image = image.convert("RGB")

            image = ImageOps.fit(
                image,
                (1200, 1000),
                method=Image.Resampling.LANCZOS,
            )

            output = BytesIO()
            image.save(output, format="JPEG", quality=82, optimize=True)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as err:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid image",
        ) from err
    
def _authorize_shipment_access(db: Session, order: Order, current_user: User) -> None:
    if order.buyer_id == current_user.id:
        return

    farm_owner_id = db.execute(
        select(Farm.owner_id)
        .join(HarvestBatch, HarvestBatch.farm_id == Farm.id)
        .where(HarvestBatch.id == order.batch_id)
    ).scalar_one_or_none()

    if farm_owner_id == current_user.id:
        return

    raise HTTPException(status_code=403, detail="Not authorized for this shipment")

@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("Creating database tables if not present...")
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title="Farm-to-Business MVP API", lifespan=lifespan)


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "farm-b2b-mvp"}


@app.post("/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )

    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        phone=payload.phone,
        birth_date=payload.birth_date,
        role=UserRole.BUYER,
        business_name=payload.business_name,
        vat_number=payload.vat_number,
        region=payload.region,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@app.post("/auth/login", response_model=TokenResponse)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.email == form_data.username.lower()).first()
    if not user or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@app.get("/profile/me", response_model=UserResponse)
def get_my_profile(current_user: User = Depends(get_current_user)):
    return current_user


@app.patch("/profile/me", response_model=UserResponse)
def update_my_profile(
    payload: ProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(current_user, field, value)

    db.commit()
    db.refresh(current_user)
    return current_user


@app.post("/profile/me/avatar", response_model=UserResponse)
def upload_my_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.farmer_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Farmer capabilities are required to upload an avatar",
        )

    if file.content_type not in ALLOWED_AVATAR_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a JPEG, PNG, or WebP image",
        )

    data = file.file.read(MAX_AVATAR_UPLOAD_BYTES + 1)
    if len(data) > MAX_AVATAR_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Avatar image must be 5 MB or smaller",
        )

    jpeg_data = _normalize_avatar(data)
    object_key = f"avatars/{current_user.id}/avatar.jpg"
    s3 = _get_avatar_s3_client()

    try:
        _ensure_avatar_bucket(s3)
        s3.put_object(
            Bucket=AVATAR_BUCKET,
            Key=object_key,
            Body=jpeg_data,
            ContentType="image/jpeg",
        )
    except ClientError as err:
        logger.exception("Could not upload farmer avatar")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not store avatar image",
        ) from err

    public_api_base_url = os.getenv("PUBLIC_API_BASE_URL")
    if not public_api_base_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Public API URL is not configured",
        )

    current_user.avatar_url = (
        f"{public_api_base_url.rstrip('/')}/avatars/{current_user.id}"
        f"?v={uuid.uuid4().hex}"
    )
    db.commit()
    db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@app.get("/avatars/{farmer_id}")
def get_farmer_avatar(
    farmer_id: int,
    db: Session = Depends(get_db),
):
    farmer = db.get(User, farmer_id)
    if not farmer or not farmer.farmer_enabled or not farmer.avatar_url:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Avatar not found",
        )

    s3 = _get_avatar_s3_client()
    object_key = f"avatars/{farmer_id}/avatar.jpg"

    try:
        result = s3.get_object(Bucket=AVATAR_BUCKET, Key=object_key)
        image_data = result["Body"].read()
    except ClientError as err:
        code = err.response.get("Error", {}).get("Code")
        if code in {"404", "NoSuchKey", "NotFound"}:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Avatar not found",
            ) from err

        logger.exception("Could not read farmer avatar")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not read avatar image",
        ) from err

    return Response(
        content=image_data,
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.post("/profile/me/cover", response_model=CoverPhotoResponse)
def upload_my_cover(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.farmer_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Farmer capabilities are required to upload a cover photo",
        )

    if file.content_type not in ALLOWED_AVATAR_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a JPEG, PNG, or WebP image",
        )

    data = file.file.read(MAX_COVER_UPLOAD_BYTES + 1)
    if len(data) > MAX_COVER_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Cover image must be 10 MB or smaller",
        )

    public_api_base_url = os.getenv("PUBLIC_API_BASE_URL")
    if not public_api_base_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Public API URL is not configured",
        )

    jpeg_data = _normalize_cover(data)
    object_key = f"covers/{current_user.id}/cover.jpg"
    s3 = _get_avatar_s3_client()

    try:
        _ensure_avatar_bucket(s3)
        s3.put_object(
            Bucket=AVATAR_BUCKET,
            Key=object_key,
            Body=jpeg_data,
            ContentType="image/jpeg",
        )
    except ClientError as err:
        logger.exception("Could not upload farmer cover image")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not store cover image",
        ) from err

    current_user.cover_url = (
        f"{public_api_base_url.rstrip('/')}/farmer-covers/{current_user.id}"
        f"?v={uuid.uuid4().hex}"
    )
    db.commit()
    db.refresh(current_user)
    return CoverPhotoResponse(cover_url=current_user.cover_url)


@app.get("/farmer-covers/{farmer_id}")
def get_farmer_cover(
    farmer_id: int,
    db: Session = Depends(get_db),
):
    farmer = db.get(User, farmer_id)
    if not farmer or not farmer.farmer_enabled or not farmer.cover_url:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Cover image not found",
        )

    s3 = _get_avatar_s3_client()
    object_key = f"covers/{farmer_id}/cover.jpg"

    try:
        result = s3.get_object(Bucket=AVATAR_BUCKET, Key=object_key)
        image_data = result["Body"].read()
    except ClientError as err:
        code = err.response.get("Error", {}).get("Code")
        if code in {"404", "NoSuchKey", "NotFound"}:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Cover image not found",
            ) from err

        logger.exception("Could not read farmer cover image")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not read cover image",
        ) from err

    return Response(
        content=image_data,
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.post("/farms", response_model=FarmResponse, status_code=status.HTTP_201_CREATED)
def create_farm(
    payload: FarmCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    farm = Farm(owner_id=current_user.id, **payload.model_dump())
    db.add(farm)

    # Η επιτυχής δημιουργία της πρώτης φάρμας ενεργοποιεί τις farmer δυνατότητες.
    current_user.farmer_enabled = True

    db.commit()
    db.refresh(farm)
    return farm


@app.post("/batches", response_model=BatchResponse, status_code=status.HTTP_201_CREATED)
def create_batch(
    payload: BatchCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can create batches")
    farm = db.get(Farm, payload.farm_id)
    if not farm or farm.owner_id != current_user.id:
        raise HTTPException(status_code=404, detail="Farm not found or not owned by user")
    if payload.min_order_kg > payload.total_quantity_kg:
        raise HTTPException(status_code=400, detail="min_order_kg cannot exceed total_quantity_kg")

    batch = HarvestBatch(
        **payload.model_dump(),
        remaining_quantity_kg=payload.total_quantity_kg,
        status=BatchStatus.OPEN,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return batch


@app.get("/batches/{batch_id}", response_model=BatchResponse)
def get_batch(batch_id: int, db: Session = Depends(get_db)):
    batch = db.get(HarvestBatch, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    return batch


@app.patch("/batches/{batch_id}", response_model=BatchResponse)
def update_batch(batch_id: int, payload: BatchUpdate, db: Session = Depends(get_db),
                 current_user: User = Depends(get_current_user)):
    batch = db.execute(select(HarvestBatch).where(HarvestBatch.id == batch_id)
                       .with_for_update()).scalar_one_or_none()
    if not batch:
        raise HTTPException(404, "Batch not found")
    farm = db.get(Farm, batch.farm_id)
    if not farm or farm.owner_id != current_user.id:
        raise HTTPException(403, "Not authorized to update this batch")

    updates = payload.model_dump(exclude_unset=True)

    if "total_quantity_kg" in updates:
        sold = batch.total_quantity_kg - batch.remaining_quantity_kg
        new_total = updates["total_quantity_kg"]
        if new_total < sold:
            raise HTTPException(400, f"Total cannot be less than already sold ({sold} kg)")
        batch.remaining_quantity_kg = new_total - sold
        if batch.remaining_quantity_kg == 0:
            batch.status = BatchStatus.SOLD_OUT
        elif batch.status == BatchStatus.SOLD_OUT:
            batch.status = BatchStatus.OPEN

    for field, value in updates.items():
        setattr(batch, field, value)

    if batch.min_order_kg > batch.total_quantity_kg:
        raise HTTPException(400, "min_order_kg cannot exceed total_quantity_kg")

    db.commit()
    db.refresh(batch)
    return batch


@app.post("/batches/{batch_id}/bids", response_model=BidResponse, status_code=status.HTTP_201_CREATED)
def place_bid(
    batch_id: int,
    payload: BidCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    try:
        batch = db.execute(
            select(HarvestBatch).where(HarvestBatch.id == batch_id).with_for_update()
        ).scalar_one_or_none()


        if not batch:
            raise HTTPException(status_code=404, detail="Batch not found")

        is_owner = db.execute(
            select(Farm.id).where(
                Farm.id == batch.farm_id,
                Farm.owner_id == current_user.id,
            )
        ).scalar_one_or_none()

        if is_owner:
            raise HTTPException(status_code=403, detail="You cannot bid on your own batch")
        if batch.status != BatchStatus.OPEN:
            raise HTTPException(status_code=400, detail="Batch is not open for bidding")
        # if payload.offered_price_per_kg < batch.starting_price_per_kg:
        #     raise HTTPException(status_code=400, detail="Offer below starting price")
        if payload.quantity_kg < batch.min_order_kg:
            raise HTTPException(status_code=400, detail="Quantity below minimum order")
        if payload.quantity_kg > batch.remaining_quantity_kg:
            raise HTTPException(status_code=400, detail="Insufficient remaining batch quantity")


        batch.remaining_quantity_kg -= payload.quantity_kg
        if batch.remaining_quantity_kg == Decimal("0.00"):
            batch.status = BatchStatus.SOLD_OUT

        bid = Bid(
            batch_id=batch.id,
            buyer_id=current_user.id,
            quantity_kg=payload.quantity_kg,
            offered_price_per_kg=batch.starting_price_per_kg,
        )
        db.add(bid)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.refresh(bid)
    return bid


TWO_PLACES = Decimal("0.01")
DEFAULT_COMMISSION_AMOUNT = Decimal("0.00")
DEFAULT_SHIPPING_AMOUNT = Decimal("25.00")


def money(val: Decimal) -> Decimal:
    return val.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


@app.post("/bids/{bid_id}/accept", response_model=BidResponse)
def accept_bid(
    bid_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        bid = db.execute(
            select(Bid).where(Bid.id == bid_id).with_for_update()
        ).scalar_one_or_none()
        if not bid:
            raise HTTPException(status_code=404, detail="Bid not found")

        batch = db.execute(
            select(HarvestBatch).where(HarvestBatch.id == bid.batch_id).with_for_update()
        ).scalar_one_or_none()
        if not batch:
            raise HTTPException(status_code=404, detail="Batch not found")

        is_owner = db.execute(
            select(Farm.id).where(Farm.id == batch.farm_id, Farm.owner_id == current_user.id)
        ).scalar_one_or_none()
        if not is_owner:
            raise HTTPException(status_code=403, detail="Only batch owner can accept bids")
        if bid.status != BidStatus.PENDING:
            raise HTTPException(status_code=400, detail="Only PENDING bids can be accepted")
        
        subtotal_amount = money(bid.quantity_kg * bid.offered_price_per_kg)
        commission_amount = money(DEFAULT_COMMISSION_AMOUNT)
        shipping_amount = money(DEFAULT_SHIPPING_AMOUNT)
        total_amount = money(subtotal_amount + commission_amount + shipping_amount)

        bid.status = BidStatus.ACCEPTED

        order = Order(
            batch_id=batch.id,
            buyer_id=bid.buyer_id,
            bid_id=bid.id,
            quantity_kg=bid.quantity_kg,
            unit_price_per_kg=bid.offered_price_per_kg,
            subtotal_amount=subtotal_amount,
            commission_amount=commission_amount,
            shipping_amount=shipping_amount,
            total_amount=total_amount,
            status=OrderStatus.ESCROW_LOCKED,
        )
        db.add(order)
        db.flush()

        shipment = Shipment(
            order_id=order.id,
            tracking_token=f"SHP-{uuid.uuid4().hex[:12].upper()}",
            status=ShipmentStatus.PENDING_DROPOFF,
        )
        db.add(shipment)

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.refresh(bid)
    return bid


@app.post("/bids/{bid_id}/reject", response_model=BidResponse)
def reject_bid(
    bid_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        bid = db.execute(
            select(Bid).where(Bid.id == bid_id).with_for_update()
        ).scalar_one_or_none()
        if not bid:
            raise HTTPException(status_code=404, detail="Bid not found")

        batch = db.execute(
            select(HarvestBatch).where(HarvestBatch.id == bid.batch_id).with_for_update()
        ).scalar_one_or_none()
        if not batch:
            raise HTTPException(status_code=404, detail="Batch not found")

        is_owner = db.execute(
            select(Farm.id).where(Farm.id == batch.farm_id, Farm.owner_id == current_user.id)
        ).scalar_one_or_none()
        if not is_owner:
            raise HTTPException(status_code=403, detail="Only batch owner can reject bids")
        if bid.status != BidStatus.PENDING:
            raise HTTPException(status_code=400, detail="Only PENDING bids can be rejected")

        bid.status = BidStatus.REJECTED
        batch.remaining_quantity_kg += bid.quantity_kg
        if batch.status == BatchStatus.SOLD_OUT and batch.remaining_quantity_kg > Decimal("0.00"):
            batch.status = BatchStatus.OPEN

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.refresh(bid)
    return bid


@app.post("/bids/{bid_id}/cancel", response_model=BidResponse)
def cancel_bid(
    bid_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        bid = db.execute(
            select(Bid).where(Bid.id == bid_id).with_for_update()
        ).scalar_one_or_none()
        if not bid:
            raise HTTPException(status_code=404, detail="Bid not found")

        batch = db.execute(
            select(HarvestBatch).where(HarvestBatch.id == bid.batch_id).with_for_update()
        ).scalar_one_or_none()
        if not batch:
            raise HTTPException(status_code=404, detail="Batch not found")

        if bid.buyer_id != current_user.id:
            raise HTTPException(status_code=403, detail="Only the bidder can cancel this bid")
        if bid.status != BidStatus.PENDING:
            raise HTTPException(status_code=400, detail="Only PENDING bids can be cancelled")

        bid.status = BidStatus.CANCELLED
        batch.remaining_quantity_kg += bid.quantity_kg
        if batch.status == BatchStatus.SOLD_OUT and batch.remaining_quantity_kg > Decimal("0.00"):
            batch.status = BatchStatus.OPEN

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.refresh(bid)
    return bid





# --- Direct purchases --------------------------------------------------------
# A buyer's purchase is final: it reserves stock and creates the order and its
# shipment in one step, with no approval from the farmer.

@app.post("/batches/{batch_id}/orders", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    batch_id: int,
    payload: OrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        batch = db.execute(
            select(HarvestBatch).where(HarvestBatch.id == batch_id).with_for_update()
        ).scalar_one_or_none()
        if not batch:
            raise HTTPException(status_code=404, detail="Batch not found")

        is_owner = db.execute(
            select(Farm.id).where(Farm.id == batch.farm_id, Farm.owner_id == current_user.id)
        ).scalar_one_or_none()
        if is_owner:
            raise HTTPException(status_code=403, detail="You cannot buy from your own batch")
        if batch.status != BatchStatus.OPEN:
            raise HTTPException(status_code=400, detail="Batch is not available for purchase")
        if payload.quantity_kg > batch.remaining_quantity_kg:
            raise HTTPException(status_code=400, detail="Insufficient remaining batch quantity")
        if batch.remaining_quantity_kg < batch.min_order_kg:
            # A leftover smaller than the minimum order can only be bought whole,
            # otherwise it could never be sold.
            if payload.quantity_kg != batch.remaining_quantity_kg:
                raise HTTPException(
                    status_code=400,
                    detail=f"Only the whole remaining quantity ({batch.remaining_quantity_kg} kg) can be bought",
                )
        elif payload.quantity_kg < batch.min_order_kg:
            raise HTTPException(status_code=400, detail="Quantity below minimum order")

        batch.remaining_quantity_kg -= payload.quantity_kg
        if batch.remaining_quantity_kg == Decimal("0.00"):
            batch.status = BatchStatus.SOLD_OUT

        unit_price = batch.starting_price_per_kg
        subtotal_amount = money(payload.quantity_kg * unit_price)
        commission_amount = money(DEFAULT_COMMISSION_AMOUNT)
        shipping_amount = money(DEFAULT_SHIPPING_AMOUNT)

        order = Order(
            batch_id=batch.id,
            buyer_id=current_user.id,
            bid_id=None,
            quantity_kg=payload.quantity_kg,
            unit_price_per_kg=unit_price,
            subtotal_amount=subtotal_amount,
            commission_amount=commission_amount,
            shipping_amount=shipping_amount,
            total_amount=money(subtotal_amount + commission_amount + shipping_amount),
            status=OrderStatus.ESCROW_LOCKED,
        )
        db.add(order)
        db.flush()

        db.add(
            Shipment(
                order_id=order.id,
                tracking_token=f"SHP-{uuid.uuid4().hex[:12].upper()}",
                status=ShipmentStatus.PENDING_DROPOFF,
            )
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.refresh(order)
    return order


def _order_list_item(order: Order, batch: HarvestBatch, farm: Farm, shipment: Shipment | None) -> dict:
    return {
        "id": order.id,
        "batch_id": order.batch_id,
        "buyer_id": order.buyer_id,
        "quantity_kg": order.quantity_kg,
        "unit_price_per_kg": order.unit_price_per_kg,
        "subtotal_amount": order.subtotal_amount,
        "shipping_amount": order.shipping_amount,
        "total_amount": order.total_amount,
        "status": order.status,
        "created_at": order.created_at,
        "product_name": batch.product_name,
        "variety": batch.variety,
        "farm_id": farm.id,
        "farm_name": farm.name,
        "shipment_status": shipment.status if shipment else None,
        "tracking_token": shipment.tracking_token if shipment else None,
    }


@app.get("/buyers/me/orders", response_model=list[BuyerOrderResponse])
def list_my_orders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = db.execute(
        select(Order, HarvestBatch, Farm, Shipment)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .outerjoin(Shipment, Shipment.order_id == Order.id)
        .where(Order.buyer_id == current_user.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
    ).all()

    return [_order_list_item(order, batch, farm, shipment) for order, batch, farm, shipment in rows]


@app.get("/farmers/me/sales", response_model=list[FarmerSaleResponse])
def list_my_sales(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can view sales")

    rows = db.execute(
        select(Order, HarvestBatch, Farm, Shipment, User)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .join(User, User.id == Order.buyer_id)
        .outerjoin(Shipment, Shipment.order_id == Order.id)
        .where(Farm.owner_id == current_user.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
    ).all()

    return [
        {
            **_order_list_item(order, batch, farm, shipment),
            "buyer_name": buyer.full_name,
            "buyer_business_name": buyer.business_name,
        }
        for order, batch, farm, shipment, buyer in rows
    ]


ALLOWED_SHIPMENT_TRANSITIONS: dict[ShipmentStatus, set[ShipmentStatus]] = {
    ShipmentStatus.PENDING_DROPOFF: {ShipmentStatus.DROPPED_OFF},
    ShipmentStatus.DROPPED_OFF: {ShipmentStatus.OUT_FOR_DELIVERY},
    ShipmentStatus.OUT_FOR_DELIVERY: {ShipmentStatus.DELIVERED},
    ShipmentStatus.DELIVERED: {ShipmentStatus.ACCEPTED},
ShipmentStatus.ACCEPTED: set(),
}


@app.post("/shipments/{tracking_token}/status", response_model=ShipmentResponse)
def update_shipment_status(
    tracking_token: str,
    payload: ShipmentStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        shipment = db.execute(
            select(Shipment).where(Shipment.tracking_token == tracking_token).with_for_update()
        ).scalar_one_or_none()
        if not shipment:
            raise HTTPException(status_code=404, detail="Shipment not found")

        order = db.execute(
            select(Order).where(Order.id == shipment.order_id).with_for_update()
        ).scalar_one_or_none()
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")

        _authorize_shipment_access(db, order, current_user)

        if order.status == OrderStatus.DISPUTED:
            raise HTTPException(status_code=400, detail="Cannot advance disputed order shipment")

        if payload.status == ShipmentStatus.ACCEPTED and current_user.id != order.buyer_id:
            raise HTTPException(status_code=403, detail="Only buyer can accept delivered shipment")

        if payload.status not in ALLOWED_SHIPMENT_TRANSITIONS[shipment.status]:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid transition from {shipment.status.value} to {payload.status.value}",
            )

        now = datetime.now(timezone.utc)
        shipment.status = payload.status

        if payload.status == ShipmentStatus.DROPPED_OFF:
            shipment.dropoff_scanned_at = now
            if payload.dropoff_photo_url is not None:
                shipment.dropoff_photo_url = payload.dropoff_photo_url
            if order.status == OrderStatus.ESCROW_LOCKED:
                order.status = OrderStatus.IN_TRANSIT

        elif payload.status == ShipmentStatus.DELIVERED:
            shipment.delivery_scanned_at = now
            if payload.delivery_photo_url is not None:
                shipment.delivery_photo_url = payload.delivery_photo_url
            if order.status == OrderStatus.IN_TRANSIT:
                order.status = OrderStatus.DELIVERED

        elif payload.status == ShipmentStatus.ACCEPTED:
            if order.status == OrderStatus.DELIVERED:
                order.status = OrderStatus.COMPLETED

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.refresh(shipment)
    return shipment


@app.post("/shipments/{tracking_token}/dispute", response_model=ShipmentResponse)
def dispute_shipment(
    tracking_token: str,
    payload: ShipmentDisputeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not payload.dispute_reason.strip():
        raise HTTPException(status_code=400, detail="Dispute reason cannot be empty")

    try:
        shipment = db.execute(
            select(Shipment).where(Shipment.tracking_token == tracking_token).with_for_update()
        ).scalar_one_or_none()
        if not shipment:
            raise HTTPException(status_code=404, detail="Shipment not found")

        order = db.execute(
            select(Order).where(Order.id == shipment.order_id).with_for_update()
        ).scalar_one_or_none()
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")

        _authorize_shipment_access(db, order, current_user)

        if order.status in {OrderStatus.COMPLETED, OrderStatus.CANCELLED, OrderStatus.DELIVERED} or shipment.status == ShipmentStatus.DELIVERED:
            raise HTTPException(status_code=400, detail="Cannot dispute delivered, completed, or cancelled shipment")

        if order.status == OrderStatus.DISPUTED or shipment.dispute_reason:
            raise HTTPException(status_code=400, detail="Order is already disputed")

        shipment.dispute_reason = payload.dispute_reason.strip()
        order.status = OrderStatus.DISPUTED
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.refresh(shipment)
    return shipment

@app.post("/farms/{farm_id}/products", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
def create_farm_product(
    farm_id: int,
    payload: ProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can add products")

    farm = db.get(Farm, farm_id)
    if not farm or farm.owner_id != current_user.id:
        raise HTTPException(status_code=404, detail="Farm not found or not owned by user")

    product = Product(farm_id=farm.id, **payload.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


@app.post("/farms/{farm_id}/products/bulk", response_model=list[ProductResponse], status_code=status.HTTP_201_CREATED)
def create_farm_products_bulk(
    farm_id: int,
    payload: list[ProductCreate],
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can add products")

    farm = db.get(Farm, farm_id)
    if not farm or farm.owner_id != current_user.id:
        raise HTTPException(status_code=404, detail="Farm not found or not owned by user")

    products = [Product(farm_id=farm.id, **item.model_dump()) for item in payload]
    db.add_all(products)
    db.commit()
    for p in products:
        db.refresh(p)
    return products


@app.get("/farmers/{farmer_id}", response_model=FarmerProfileResponse)
def get_farmer_profile(farmer_id: int, db: Session = Depends(get_db)):
    farmer = (
        db.execute(
            select(User)
            .options(selectinload(User.farms).selectinload(Farm.products))
            .where(User.id == farmer_id, User.farmer_enabled.is_(True))
        )
        .scalar_one_or_none()
    )
    if not farmer:
        raise HTTPException(status_code=404, detail="Farmer not found")
    return farmer


@app.get("/catalog", response_model=list[CatalogSearchItem])
def search_catalog(
    q: str | None = None,
    region: str | None = None,
    min_altitude_m: int | None = None,
    max_altitude_m: int | None = None,
    db: Session = Depends(get_db),
):
    stmt = (
        select(Product, Farm, User)
        .join(Farm, Product.farm_id == Farm.id)
        .join(User, Farm.owner_id == User.id)
        .where(User.farmer_enabled.is_(True))
    )

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            (Product.name.ilike(pattern))
            | (Farm.name.ilike(pattern))
            | (Farm.region.ilike(pattern))
            | (User.full_name.ilike(pattern))
        )

    if region and region.strip():
        stmt = stmt.where(Farm.region.ilike(f"%{region.strip()}%"))

    if min_altitude_m is not None:
        stmt = stmt.where(Farm.altitude_m >= min_altitude_m)

    if max_altitude_m is not None:
        stmt = stmt.where(Farm.altitude_m <= max_altitude_m)

    rows = db.execute(stmt).all()
    return [
        CatalogSearchItem(
            farmer_id=user.id,
            farmer_name=user.full_name,
            farmer_avatar_url=user.avatar_url,
            farmer_cover_url=user.cover_url,
            farm_id=farm.id,
            farm_name=farm.name,
            region=farm.region,
            municipality=farm.municipality,
            altitude_m=farm.altitude_m,
            product_id=product.id,
            product_name=product.name,
        )
        for product, farm, user in rows
    ]

@app.delete("/farms/{farm_id}/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_farm_product(
    farm_id: int,
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can delete products")

    farm = db.get(Farm, farm_id)
    if not farm or farm.owner_id != current_user.id:
        raise HTTPException(status_code=404, detail="Farm not found or not owned by user")

    product = db.execute(
        select(Product).where(Product.id == product_id, Product.farm_id == farm.id)
    ).scalar_one_or_none()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    db.delete(product)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.patch("/farms/{farm_id}/products/{product_id}", response_model=ProductResponse)
def update_farm_product(
    farm_id: int,
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can update products")

    farm = db.get(Farm, farm_id)
    if not farm or farm.owner_id != current_user.id:
        raise HTTPException(status_code=404, detail="Farm not found or not owned by user")

    product = db.execute(
        select(Product).where(Product.id == product_id, Product.farm_id == farm.id)
    ).scalar_one_or_none()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        # Store empty strings as NULL so "clearing" a field works.
        if isinstance(value, str):
            value = value.strip() or None
        setattr(product, field, value)

    db.commit()
    db.refresh(product)
    return product

@app.get("/batches", response_model=list[BatchResponse])
def list_batches(
    q: str | None = None,
    region: str | None = None,
    db: Session = Depends(get_db),
):
    stmt = select(HarvestBatch).join(Farm, HarvestBatch.farm_id == Farm.id)

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            (HarvestBatch.product_name.ilike(pattern))
            | (HarvestBatch.variety.ilike(pattern))
            | (Farm.name.ilike(pattern))
            | (Farm.region.ilike(pattern))
        )

    if region and region.strip():
        stmt = stmt.where(Farm.region.ilike(f"%{region.strip()}%"))

    stmt = stmt.order_by(HarvestBatch.created_at.desc(), HarvestBatch.id.desc())
    return db.execute(stmt).scalars().all()

@app.get("/buyers/me/bids", response_model=list[BuyerBidResponse])
def list_my_bids(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    rows = db.execute(
        select(Bid, HarvestBatch, Farm)
        .join(HarvestBatch, HarvestBatch.id == Bid.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .where(Bid.buyer_id == current_user.id)
        .order_by(Bid.created_at.desc(), Bid.id.desc())
    ).all()

    return [
        {
            "id": bid.id,
            "batch_id": bid.batch_id,
            "buyer_id": bid.buyer_id,
            "quantity_kg": bid.quantity_kg,
            "offered_price_per_kg": bid.offered_price_per_kg,
            "status": bid.status,
            "created_at": bid.created_at,
            "product_name": batch.product_name,
            "variety": batch.variety,
            "farm_id": batch.farm_id,
            "farm_name": farm.name,
            "batch_status": batch.status,
            "remaining_quantity_kg": batch.remaining_quantity_kg,
        }
        for bid, batch, farm in rows
    ]

@app.get("/farmers/me/bids", response_model=list[IncomingBidResponse])
def list_incoming_bids(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(
            status_code=403,
            detail="Only farmers can view incoming bids",
        )

    rows = db.execute(
        select(Bid, HarvestBatch, Farm, User)
        .join(HarvestBatch, HarvestBatch.id == Bid.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .join(User, User.id == Bid.buyer_id)
        .where(Farm.owner_id == current_user.id)
        .order_by(Bid.created_at.desc(), Bid.id.desc())
    ).all()

    return [
        {
            "id": bid.id,
            "batch_id": bid.batch_id,
            "buyer_id": bid.buyer_id,
            "buyer_name": buyer.full_name,
            "buyer_business_name": buyer.business_name,
            "quantity_kg": bid.quantity_kg,
            "offered_price_per_kg": bid.offered_price_per_kg,
            "status": bid.status,
            "created_at": bid.created_at,
            "product_name": batch.product_name,
            "variety": batch.variety,
            "farm_id": batch.farm_id,
            "farm_name": farm.name,
            "batch_status": batch.status,
            "remaining_quantity_kg": batch.remaining_quantity_kg,
        }
        for bid, batch, farm, buyer in rows
    ]

@app.patch("/farms/{farm_id}", response_model=FarmResponse)
def update_farm(
    farm_id: int,
    payload: FarmUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can update farms")

    farm = db.get(Farm, farm_id)
    if not farm:
        raise HTTPException(status_code=404, detail="Farm not found")
    if farm.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to update this farm")

    updates = payload.model_dump(exclude_unset=True)

    for field in ("name", "region"):
        if field in updates:
            value = updates[field]
            if value is None or not value.strip():
                raise HTTPException(status_code=422, detail=f"{field} cannot be empty")
            updates[field] = value.strip()

    for field, value in updates.items():
        setattr(farm, field, value)

    db.commit()
    db.refresh(farm)
    return farm

@app.delete("/batches/{batch_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_batch(
    batch_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can delete batches")

    batch = db.execute(
        select(HarvestBatch)
        .where(HarvestBatch.id == batch_id)
        .with_for_update()
    ).scalar_one_or_none()

    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    is_owner = db.execute(
        select(Farm.id).where(
            Farm.id == batch.farm_id,
            Farm.owner_id == current_user.id,
        )
    ).scalar_one_or_none()

    if not is_owner:
        raise HTTPException(status_code=403, detail="Not authorized to delete this batch")

    has_order = db.execute(
        select(Order.id).where(Order.batch_id == batch.id).limit(1)
    ).scalar_one_or_none()

    if has_order:
        raise HTTPException(
            status_code=409,
            detail="Cannot delete a batch that has an order",
        )

    try:
        bids = db.execute(
            select(Bid).where(Bid.batch_id == batch.id)
        ).scalars().all()

        for bid in bids:
            db.delete(bid)

        db.delete(batch)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return Response(status_code=status.HTTP_204_NO_CONTENT)