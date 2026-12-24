import os
from io import BytesIO

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from PIL import Image, ImageOps, UnidentifiedImageError
from fastapi import File, UploadFile

import asyncio
from contextlib import asynccontextmanager
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, Request, status, Response
from fastapi.security import OAuth2PasswordRequestForm
from loguru import logger
from sqlalchemy.orm import Session, selectinload
from decimal import Decimal, ROUND_HALF_UP
import uuid
from datetime import datetime, timedelta, timezone

from app.harvest_seasons import assign_lot, season_for
from app.default_prices import all_default_prices
from app.shipping import get_area, min_freight, tiered_freight
from app.geo import get_float_setting, nearest_hub_within_radius
from app.hidden_products import is_hidden_product
from app.product_standards import CLASSES, LEGACY_GRADE, STANDARDS, standard_for
from app.courier import DELIVERY_QR_PREFIX, new_shipment_code, pickup_url, router as courier_router
from app.auth import IS_PRODUCTION, create_access_token, get_current_user, hash_password, verify_password
from app import ratelimit
from app.db import Base, engine, get_db
from app.models import (
    User,
    Courier,
    BatchStatus,
    Bid,
    DeliveryArea,
    Farm,
    Harvest,
    HarvestBatch,
    Product,
    UserRole,
    Shipment, ShipmentStatus,
    Order, OrderStatus,
    FarmerRating,
    PushToken,
)
from app.push import new_order_messages, notify_farmers_of_orders
from app.account import router as account_router
from app.verification import check_sales_cap, router as verification_router
from app.reviews import router as reviews_router
from app.autocomplete import auto_complete_at, run_auto_complete_forever
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from app.schemas import (
    ShippingQuoteRequest,
    ProfileUpdate,
    TokenResponse,
    UserRegister,
    UserResponse,
    BatchCreate,
    HarvestCreate,
    HarvestCategoryIn,
    HarvestResponse,
    BatchResponse,
    BatchUpdate,
    FarmCreate,
    FarmResponse,
    FarmerProfileResponse,
    ProductCreate,
    ProductResponse,
    ProductUpdate,
    CatalogSearchItem,
    ShipmentDisputeRequest,
    ShipmentResponse,
    DeliveryConfirm,
    FarmUpdate,
    CoverPhotoResponse,
    PricingResponse,
    OrderCreate,
    CartCheckout,
    PushTokenIn,
    DeliveryDetails,
    OrderResponse,
    BuyerOrderResponse,
    FarmerSaleResponse,
    RatingCreate,
    RatingResponse,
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
    # The schema is managed by migrations: run `python -m app.migrate` first.
    auto_complete = asyncio.create_task(run_auto_complete_forever())
    yield
    auto_complete.cancel()


app = FastAPI(
    title="Farm-to-Business MVP API",
    lifespan=lifespan,
    # The interactive docs list every endpoint: only while developing.
    docs_url=None if IS_PRODUCTION else "/docs",
    redoc_url=None if IS_PRODUCTION else "/redoc",
    openapi_url=None if IS_PRODUCTION else "/openapi.json",
)
app.include_router(courier_router)
app.include_router(account_router)
app.include_router(verification_router)
app.include_router(reviews_router)


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "farm-b2b-mvp"}


@app.post("/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, request: Request, db: Session = Depends(get_db)):
    ip_key = f"register-ip:{ratelimit.client_ip(request)}"
    ratelimit.ensure_allowed(db, {ip_key: ratelimit.REGISTER_PER_IP})
    ratelimit.record(db, ip_key)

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
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    email = form_data.username.strip().lower()
    email_key = f"login-email:{email}"
    ip_key = f"login-ip:{ratelimit.client_ip(request)}"
    ratelimit.ensure_allowed(
        db, {email_key: ratelimit.LOGIN_PER_EMAIL, ip_key: ratelimit.LOGIN_PER_IP}
    )

    user = db.query(User).filter(User.email == email).first()
    if not user or not user.is_active or not verify_password(form_data.password, user.password_hash):
        ratelimit.record(db, email_key, ip_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Λάθος email ή κωδικός.",
        )

    ratelimit.clear(db, email_key)
    db.commit()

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
    if "full_name" in updates and not (updates["full_name"] or "").strip():
        raise HTTPException(status_code=422, detail="Το ονοματεπώνυμο δεν μπορεί να είναι κενό.")
    if "seller_type" in updates:
        if updates["seller_type"] is None:
            del updates["seller_type"]
        elif updates["seller_type"] != current_user.seller_type and current_user.verification_status != "UNVERIFIED":
            # The verification was made for one kind of seller.
            raise HTTPException(
                status_code=409,
                detail="Ο τύπος πωλητή δεν αλλάζει μετά την επαλήθευση. Επικοινώνησε μαζί μας.",
            )
    if "has_sorter" in updates and updates["has_sorter"] is None:
        del updates["has_sorter"]
    for field, value in updates.items():
        setattr(current_user, field, value)

    db.commit()
    db.refresh(current_user)
    return current_user


@app.post("/profile/me/push-tokens", status_code=status.HTTP_204_NO_CONTENT)
def register_push_token(
    payload: PushTokenIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """This phone should get the user's notifications. A phone belongs to the
    last user who signed in on it."""
    token = payload.token.strip()
    existing = db.scalar(select(PushToken).where(PushToken.token == token))
    if existing is None:
        db.add(PushToken(user_id=current_user.id, token=token))
    elif existing.user_id != current_user.id:
        existing.user_id = current_user.id
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/profile/me/push-tokens/remove", status_code=status.HTTP_204_NO_CONTENT)
def remove_push_token(
    payload: PushTokenIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """On sign-out: this phone stops getting the user's notifications."""
    db.execute(
        PushToken.__table__.delete().where(
            PushToken.token == payload.token.strip(),
            PushToken.user_id == current_user.id,
        )
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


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


def _resolve_quality(payload) -> dict:
    """Quality fields of a new harvest. With an EU standard: a class is required and the old grade follows.
    Without one: the old A/B/C grade, as before, and no class or size."""
    standard = standard_for(payload.product_name)
    if standard is None:
        if payload.quality_grade is None:
            raise HTTPException(status_code=422, detail="quality_grade is required")
        return {"quality_class": None, "size_label": None}
    if not standard["classes"]:
        # A standard without classes (e.g. potatoes): size only; the quality stays the old A/B/C grade.
        if payload.quality_grade is None:
            raise HTTPException(status_code=422, detail="quality_grade is required")
        if payload.size_label and standard["size_kind"] is None:
            raise HTTPException(status_code=422, detail="No size is asked for this product yet")
        return {"quality_class": None, "size_label": payload.size_label or None}
    quality_class = payload.quality_class
    if quality_class is None and payload.quality_grade is not None:
        # An older app version sends only the A/B/C grade: A, B, C become Extra, I, II.
        quality_class = {v: k for k, v in LEGACY_GRADE.items()}[payload.quality_grade.value]
        if quality_class not in standard["classes"]:
            quality_class = standard["classes"][0]  # lettuce has no Extra: A becomes Class I
        payload = payload.model_copy(update={"quality_class": quality_class})
    if payload.quality_class not in standard["classes"]:
        raise HTTPException(
            status_code=422, detail=f"quality_class must be one of {', '.join(standard['classes'])}"
        )
    if payload.size_label and standard["size_kind"] is None:
        raise HTTPException(status_code=422, detail="No size is asked for this product yet")
    return {
        "quality_class": payload.quality_class,
        "size_label": payload.size_label or None,
        "quality_grade": LEGACY_GRADE[payload.quality_class],
    }


@app.get("/default-prices")
def list_default_prices():
    """Suggested price per kg for each quality of each product (proposal 24/12, size not counted).
    The new harvest shows it as a hint; the seller sets the real price."""
    return all_default_prices()


@app.get("/product-standards")
def list_product_standards():
    """Products that follow an EU marketing standard, with their classes and size rule."""
    return [standard_for(name) for name in STANDARDS]


def _refuse_hidden_product(name: str) -> None:
    """Products of the categories hidden in phase 1 cannot be added (even by old app versions)."""
    if is_hidden_product(name):
        raise HTTPException(status_code=400, detail="This product is not available yet")


def _assign_hub(db: Session, farm: Farm) -> None:
    """With a location, link the farm to the nearest hub within the radius (None if too far)."""
    if farm.latitude is None or farm.longitude is None:
        farm.hub_id = None
        return
    hub = nearest_hub_within_radius(db, farm.latitude, farm.longitude)
    farm.hub_id = hub.id if hub else None


@app.post("/farms", response_model=FarmResponse, status_code=status.HTTP_201_CREATED)
def create_farm(
    payload: FarmCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    farm = Farm(owner_id=current_user.id, **payload.model_dump())
    _assign_hub(db, farm)
    db.add(farm)

    # Η επιτυχής δημιουργία της πρώτης φάρμας ενεργοποιεί τις farmer δυνατότητες.
    current_user.farmer_enabled = True

    db.commit()
    db.refresh(farm)
    return farm


def _farm_for_new_harvest(db: Session, user: User, farm_id: int, product_name: str) -> Farm:
    """Checks shared by every new harvest; returns the farm, locked so two harvests
    added at once can't get the same lot number."""
    if not user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Only farmers can create batches")
    if not user.has_sorter:
        # Phase 1: harvests are listed after the seller's own sorting, with real kilos.
        raise HTTPException(
            status_code=409,
            detail="Για να βάλεις σοδειά πρέπει να δηλώσεις ότι έχεις δικό σου διαλογέα "
                   "(Ρυθμίσεις → Προσωπικά στοιχεία).",
        )
    farm = db.execute(select(Farm).where(Farm.id == farm_id).with_for_update()).scalar_one_or_none()
    if not farm or farm.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Farm not found or not owned by user")
    _refuse_hidden_product(product_name)
    if farm.latitude is not None and farm.hub_id is None:
        raise HTTPException(status_code=400, detail="Farm is outside the collection centre radius")
    return farm


@app.post("/batches", response_model=BatchResponse, status_code=status.HTTP_201_CREATED)
def create_batch(
    payload: BatchCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """A harvest of one category (older app versions). It follows the same rules as /harvests:
    it joins the harvest of that product, variety and date, or adds to its same category."""
    quality = _resolve_quality(payload)
    harvest = _save_harvest(
        db,
        current_user,
        HarvestCreate(
            farm_id=payload.farm_id,
            product_id=payload.product_id,
            product_name=payload.product_name,
            variety=payload.variety,
            packaging_type=payload.packaging_type,
            harvest_date=payload.harvest_date,
            categories=[HarvestCategoryIn(
                quality_grade=payload.quality_grade,
                quality_class=payload.quality_class,
                size_label=payload.size_label,
                total_quantity_kg=payload.total_quantity_kg,
                price_per_kg=payload.starting_price_per_kg,
            )],
        ),
        check_sizes=False,  # older apps never sent a size range
    )
    grade = quality.get("quality_grade") or payload.quality_grade
    key = _category_key(quality["quality_class"], grade, quality["size_label"])
    return next(b for b in harvest.categories
                if _category_key(b.quality_class, b.quality_grade, b.size_label) == key)


def _check_size_range(product_name: str, quality: dict) -> None:
    """A new harvest's size is one of the product's ranges; none only where the standard allows it."""
    standard = standard_for(product_name)
    if not standard or not standard["size_ranges"]:
        return
    label = quality["size_label"]
    if label is None:
        if quality["quality_class"] not in standard["unsized_classes"]:
            raise HTTPException(status_code=422, detail="Διάλεξε μέγεθος για κάθε κατηγορία.")
    elif label not in standard["size_ranges"]:
        raise HTTPException(
            status_code=422,
            detail=f"Το μέγεθος πρέπει να είναι ένα από: {', '.join(standard['size_ranges'])}",
        )


# Best quality first: a lower quality may not cost more than a better one of the same size.
QUALITY_RANK = {"EXTRA": 0, "CLASS_I": 1, "CLASS_II": 2, "GRADE_A": 0, "GRADE_B": 1, "GRADE_C": 2}
QUALITY_NAMES = {
    "EXTRA": "Έξτρα", "CLASS_I": "Κατηγορία Ι", "CLASS_II": "Κατηγορία ΙΙ",
    "GRADE_A": "Ποιότητα A", "GRADE_B": "Ποιότητα B", "GRADE_C": "Ποιότητα C",
}


def _check_price_order(categories: list[tuple[str | None, str | None, Decimal]]) -> None:
    """Each item is (quality, size_label, price). Within the same size, a lower quality
    cannot have a higher price per kg than a better one."""
    for quality, size, price in categories:
        for other_q, other_size, other_price in categories:
            if quality not in QUALITY_RANK or other_q not in QUALITY_RANK:
                continue
            if (size or "").lower() != (other_size or "").lower():
                continue
            if QUALITY_RANK[quality] > QUALITY_RANK[other_q] and price > other_price:
                shown = (size or "").replace(" /100 g", " καρποί/100 g").replace(" /kg", " καρποί/kg")
                where = f" {shown}" if size else ""
                raise HTTPException(
                    status_code=422,
                    detail=f"Η {QUALITY_NAMES[quality]}{where} δεν μπορεί να είναι ακριβότερη "
                           f"από την {QUALITY_NAMES[other_q]}{where}.",
                )


def _batch_quality(batch) -> str | None:
    return batch.quality_class or batch.quality_grade


def _clean_variety(value: str | None) -> str | None:
    return (value or "").strip() or None


def _same_day_harvest(db: Session, farm_id: int, product_name: str, variety: str | None,
                      harvest_date, exclude: int | None = None) -> Harvest | None:
    """Decision 24/12: one harvest per product (and variety) per harvest date."""
    stmt = select(Harvest).where(
        Harvest.farm_id == farm_id,
        Harvest.product_name == product_name,
        func.coalesce(Harvest.variety, "") == (variety or ""),
        Harvest.harvest_date == harvest_date,
    )
    if exclude is not None:
        stmt = stmt.where(Harvest.id != exclude)
    return db.execute(stmt.with_for_update()).scalars().first()


def _category_key(quality_class, grade, size_label) -> tuple:
    return (quality_class, grade, (size_label or "").lower())


@app.post("/harvests", response_model=HarvestResponse, status_code=status.HTTP_201_CREATED)
def create_harvest(
    payload: HarvestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """A sorted harvest with its categories: each has its own size, class, kilos and price,
    and is sold as its own stock. All categories share the harvest's lot number.
    One harvest per product and variety per date (decision 24/12): saving again for the same
    date adds to that harvest; a category it already has gets the new kilos added and the new price."""
    return _save_harvest(db, current_user, payload)


def _save_harvest(db: Session, current_user: User, payload: HarvestCreate, check_sizes: bool = True) -> Harvest:
    product_name = payload.product_name.strip()
    variety = _clean_variety(payload.variety)
    _farm_for_new_harvest(db, current_user, payload.farm_id, product_name)

    harvest = _same_day_harvest(db, payload.farm_id, product_name, variety, payload.harvest_date)
    existing: list[HarvestBatch] = list(harvest.categories) if harvest else []
    if harvest is None:
        harvest = Harvest(
            farm_id=payload.farm_id,
            product_id=payload.product_id,
            product_name=product_name,
            variety=variety,
            harvest_date=payload.harvest_date,
        )
        db.add(harvest)

    seen: set[tuple] = set()
    first: HarvestBatch | None = existing[0] if existing else None
    for category in payload.categories:
        as_batch = BatchCreate(
            farm_id=payload.farm_id,
            product_id=payload.product_id,
            product_name=product_name,
            variety=variety,
            quality_grade=category.quality_grade,
            quality_class=category.quality_class,
            size_label=category.size_label,
            packaging_type=payload.packaging_type,
            total_quantity_kg=category.total_quantity_kg,
            starting_price_per_kg=category.price_per_kg,
            harvest_date=payload.harvest_date,
        )
        quality = _resolve_quality(as_batch)
        if check_sizes:
            _check_size_range(product_name, quality)
        grade = quality.get("quality_grade") or category.quality_grade
        key = _category_key(quality["quality_class"], grade, quality["size_label"])
        if key in seen:
            raise HTTPException(status_code=422, detail="Η ίδια κατηγορία (κλάση και μέγεθος) δόθηκε δύο φορές.")
        seen.add(key)

        same = next((b for b in existing
                     if _category_key(b.quality_class, b.quality_grade, b.size_label) == key), None)
        if same is not None:
            same.total_quantity_kg += category.total_quantity_kg
            same.remaining_quantity_kg += category.total_quantity_kg
            same.starting_price_per_kg = category.price_per_kg
            same.packaging_type = payload.packaging_type
            if same.status == BatchStatus.SOLD_OUT:
                same.status = BatchStatus.OPEN
            continue

        batch = HarvestBatch(
            **{**as_batch.model_dump(exclude={"min_order_kg"}), **quality},
            remaining_quantity_kg=category.total_quantity_kg,
            status=BatchStatus.OPEN,
        )
        batch.harvest = harvest
        if first is None:
            assign_lot(db, batch)
            first = batch
        else:
            batch.season_key, batch.season_label = first.season_key, first.season_label
            batch.lot_number = first.lot_number
        db.add(batch)
        existing.append(batch)

    _check_price_order([
        (_batch_quality(b), b.size_label, b.starting_price_per_kg) for b in existing
    ])
    db.commit()
    db.refresh(harvest)
    return harvest


@app.get("/harvests/{harvest_id}", response_model=HarvestResponse)
def get_harvest(harvest_id: int, db: Session = Depends(get_db)):
    harvest = db.get(Harvest, harvest_id)
    if not harvest:
        raise HTTPException(status_code=404, detail="Harvest not found")
    return harvest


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
            raise HTTPException(400, f"Τα κιλά δεν μπορούν να είναι λιγότερα από όσα έχουν ήδη πουληθεί ({sold.normalize():f} kg).")
        batch.remaining_quantity_kg = new_total - sold
        if batch.remaining_quantity_kg == 0:
            batch.status = BatchStatus.SOLD_OUT
        elif batch.status == BatchStatus.SOLD_OUT:
            batch.status = BatchStatus.OPEN

    if "variety" in updates:
        updates["variety"] = _clean_variety(updates["variety"])
    harvest = db.get(Harvest, batch.harvest_id) if batch.harvest_id is not None else None
    siblings: list[HarvestBatch] = []
    if harvest is not None and ("variety" in updates or "harvest_date" in updates):
        new_variety = updates.get("variety", harvest.variety)
        new_date = updates.get("harvest_date", harvest.harvest_date)
        if (new_variety, new_date) != (harvest.variety, harvest.harvest_date):
            # Variety and date belong to the whole harvest; another harvest may not have them already.
            if _same_day_harvest(db, harvest.farm_id, harvest.product_name, new_variety, new_date, exclude=harvest.id):
                raise HTTPException(409, f"Υπάρχει ήδη σοδειά {harvest.product_name} με συγκομιδή "
                                         f"{new_date:%d/%m/%Y}. Πρόσθεσε τις κατηγορίες εκεί.")
            harvest.variety, harvest.harvest_date = new_variety, new_date
            siblings = [b for b in harvest.categories if b.id != batch.id]
            for sibling in siblings:
                sibling.variety, sibling.harvest_date = new_variety, new_date

    old_product, old_date = batch.product_name, batch.harvest_date
    for field, value in updates.items():
        setattr(batch, field, value)

    # A new quality may not repeat another category of the same harvest.
    if "quality_grade" in updates and harvest is not None:
        key = _category_key(batch.quality_class, batch.quality_grade, batch.size_label)
        if any(_category_key(b.quality_class, b.quality_grade, b.size_label) == key
               for b in harvest.categories if b.id != batch.id):
            raise HTTPException(409, "Αυτή η σοδειά έχει ήδη κατηγορία με αυτή την ποιότητα και μέγεθος.")

    # A new price must keep the order of the harvest's other categories.
    if "starting_price_per_kg" in updates and batch.harvest_id is not None:
        siblings = db.execute(select(HarvestBatch).where(HarvestBatch.harvest_id == batch.harvest_id)).scalars()
        _check_price_order([
            (_batch_quality(b), b.size_label, b.starting_price_per_kg) for b in siblings
        ])

    # A new product or date may move the harvest to another season.
    if batch.product_name != old_product or batch.harvest_date != old_date:
        batch.product_name = batch.product_name.strip()
        old_key = batch.season_key
        new_season = season_for(batch.product_name, batch.harvest_date)
        if batch.product_name != old_product or not new_season or new_season[0] != old_key:
            assign_lot(db, batch)
            for sibling in siblings:
                sibling.season_key, sibling.season_label = batch.season_key, batch.season_label
                sibling.lot_number = batch.lot_number

    db.commit()
    db.refresh(batch)
    return batch


TWO_PLACES = Decimal("0.01")
DEFAULT_COMMISSION_AMOUNT = Decimal("0.00")
# Flat shipping fee for every order for now; the app reads it from /pricing
# so it can later depend on distance or weight without an app update.
DEFAULT_SHIPPING_AMOUNT = Decimal("50.00")


def money(val: Decimal) -> Decimal:
    return val.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


@app.get("/delivery-areas")
def list_delivery_areas(
    hub_id: int | None = None,
    batch_ids: list[int] | None = Query(default=None),
    db: Session = Depends(get_db),
):
    """The areas a buyer can pick (zone is shown for transparency; prices come from /pricing).
    With batch_ids (the cart): only the areas every collection centre of the cart serves."""
    stmt = select(DeliveryArea).order_by(DeliveryArea.id)
    if hub_id is not None:
        stmt = stmt.where(DeliveryArea.hub_id == hub_id)
    areas = list(db.execute(stmt).scalars())
    if batch_ids:
        hubs = {
            hub
            for hub in db.execute(
                select(Farm.hub_id).join(HarvestBatch, HarvestBatch.farm_id == Farm.id)
                .where(HarvestBatch.id.in_(batch_ids))
            ).scalars()
            if hub is not None
        }
        if hubs:
            names_by_hub = {
                hub: {a.name for a in areas if a.hub_id == hub} for hub in hubs
            }
            served = set.intersection(*names_by_hub.values())
            first_hub = min(hubs)
            areas = [a for a in areas if a.hub_id == first_hub and a.name in served]
    return [
        {"id": a.id, "hub_id": a.hub_id, "name": a.name, "distance_zone": a.distance_zone}
        for a in areas
    ]


@app.get("/pricing", response_model=PricingResponse)
def get_pricing(area_id: int | None = None, kg: Decimal | None = None, db: Session = Depends(get_db)):
    """Fees the app shows before a purchase (same values the order will use).
    With area_id and kg, shipping is the tiered per-kg freight for that area."""
    shipping = DEFAULT_SHIPPING_AMOUNT
    if area_id is not None and kg is not None:
        area = get_area(db, area_id)
        if area is None:
            raise HTTPException(status_code=404, detail="Unknown delivery area")
        shipping = tiered_freight(db, area.distance_zone, kg)
    return PricingResponse(
        shipping_amount=money(shipping),
        commission_amount=money(DEFAULT_COMMISSION_AMOUNT),
        min_freight_amount=min_freight(db),
    )


@app.post("/pricing/quote", response_model=PricingResponse)
def quote_pricing(payload: ShippingQuoteRequest, db: Session = Depends(get_db)):
    """What the cart's purchase will charge for the picked area: freight per collection centre
    (same function as the purchase) and the fee per parcel (one per farmer)."""
    ids = [line.batch_id for line in payload.items]
    found = {
        batch.id: (batch, farm)
        for batch, farm in db.execute(
            select(HarvestBatch, Farm).join(Farm, Farm.id == HarvestBatch.farm_id).where(HarvestBatch.id.in_(ids))
        ).all()
    }
    if len(found) != len(set(ids)):
        raise HTTPException(status_code=404, detail="Κάποιο προϊόν του καλαθιού δεν υπάρχει πια.")

    def fail(code: int, _batch, message: str):
        raise HTTPException(status_code=code, detail=message)

    lines = [_Line(line.batch_id, line.quantity_kg) for line in payload.items]
    # The cart shows the same limits the purchase checks (30 kg per centre, 5 t at most).
    _check_order_limits(db, lines, found, fail)
    hub_freight, _area = _freight_by_hub(db, lines, found, payload.area_id, fail)
    parcels = len({found[line.batch_id][1].owner_id for line in lines})
    return PricingResponse(
        shipping_amount=money(sum(hub_freight.values(), Decimal("0"))),
        commission_amount=money(DEFAULT_COMMISSION_AMOUNT * parcels),
        min_freight_amount=min_freight(db),
    )


# --- Direct purchases --------------------------------------------------------
# A buyer's purchase is final: it reserves stock and creates the order and its
# shipment in one step, with no approval from the farmer.

class _Line:
    def __init__(self, batch_id: int, quantity_kg: Decimal):
        self.batch_id = batch_id
        self.quantity_kg = quantity_kg


def _clean_delivery(delivery: DeliveryDetails) -> DeliveryDetails:
    cleaned = delivery.model_copy(
        update={
            field: value.strip()
            for field, value in delivery.model_dump().items()
            if isinstance(value, str)
        }
    )
    for field in ("notes", "city", "postal_code"):
        if getattr(cleaned, field) == "":
            setattr(cleaned, field, None)
    return cleaned


def _courier_for_farm(db: Session, farm: Farm) -> int | None:
    """The active courier covering the farm's area, if there is one."""
    if not farm.region:
        return None
    return db.execute(
        select(Courier.id)
        .where(Courier.region == farm.region.strip(), Courier.is_active.is_(True))
        .order_by(Courier.id)
        .limit(1)
    ).scalar_one_or_none()


def _check_order_limits(db: Session, lines, found, fail) -> None:
    """Phase 1 limits from app_settings (assumptions): at least 30 kg per collection centre,
    all products together (a single product may be less), and at most 5 t per order.
    The 100 kg minimum above 500 km waits for the delivery area (commit 7)."""
    min_kg = Decimal(str(get_float_setting(db, "min_order_kg_per_hub", 30.0)))
    max_kg = Decimal(str(get_float_setting(db, "max_order_kg", 5000.0)))
    per_hub: dict[int | None, Decimal] = {}
    for line in lines:
        _, farm = found[line.batch_id]
        per_hub[farm.hub_id] = per_hub.get(farm.hub_id, Decimal("0")) + line.quantity_kg
    for total in per_hub.values():
        if total < min_kg:
            fail(400, None, f"Η ελάχιστη παραγγελία είναι {min_kg.normalize():f} kg ανά κέντρο συλλογής, "
                            f"όλα τα προϊόντα μαζί.")
    if sum(per_hub.values()) > max_kg:
        fail(400, None, f"Η μέγιστη παραγγελία είναι {max_kg.normalize():f} kg.")


def _freight_by_hub(db: Session, lines, found, area_id: int | None, fail):
    """With a delivery area: tiered freight per collection centre, plus the 100 kg minimum for zone C.
    Returns ({hub_id: freight}, area), or ({}, None) when the old flat fee applies.
    The checkout's quote (/pricing/quote) uses the same function, so it shows what is charged."""
    if area_id is None:
        return {}, None
    area = get_area(db, area_id)
    if area is None:
        fail(400, None, "Η περιοχή παράδοσης δεν υπάρχει.")
    kg_by_hub: dict[int | None, Decimal] = {}
    for line in lines:
        _, farm = found[line.batch_id]
        kg_by_hub[farm.hub_id] = kg_by_hub.get(farm.hub_id, Decimal("0")) + line.quantity_kg
    far_min = Decimal(str(get_float_setting(db, "min_order_kg_far", 100.0)))
    result: dict[int | None, Decimal] = {}
    for hub_id, kg in kg_by_hub.items():
        if hub_id is None or area.hub_id == hub_id:
            # A farm with no collection centre yet (old data) is charged by the zone of the picked area.
            hub_area = area
        else:
            hub_area = db.execute(
                select(DeliveryArea).where(DeliveryArea.hub_id == hub_id, DeliveryArea.name == area.name)
            ).scalar_one_or_none()
        if hub_area is None:
            fail(400, None, "Αυτή η περιοχή δεν εξυπηρετείται από το κέντρο συλλογής των προϊόντων.")
        if hub_area.distance_zone == "C" and kg < far_min:
            fail(400, None, f"Για αυτή την περιοχή το ελάχιστο είναι {far_min.normalize():f} kg ανά κέντρο συλλογής.")
        try:
            result[hub_id] = tiered_freight(db, hub_area.distance_zone, kg)
        except ValueError:
            # Plan 24/12 item 5: a zone without a rate is a clear message, not a server error.
            fail(400, None, f"Δεν έχει οριστεί ακόμα τιμή μεταφοράς για την περιοχή «{hub_area.name}». "
                            f"Διάλεξε άλλη περιοχή ή δοκίμασε αργότερα.")
    return result, area


def _place_orders(
    db: Session, buyer: User, lines: list[_Line], delivery: DeliveryDetails, many: bool
) -> list[Order]:
    """Buy every line at once, or nothing. Lots from the same farmer become one
    parcel: one shipment code pair, and the shipping fee is charged once."""
    if len({line.batch_id for line in lines}) != len(lines):
        raise HTTPException(status_code=400, detail="The same lot is in the cart twice")

    # Lock the lots in id order so two carts can't wait on each other.
    batch_ids = sorted(line.batch_id for line in lines)
    rows = db.execute(
        select(HarvestBatch, Farm)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .where(HarvestBatch.id.in_(batch_ids))
        .order_by(HarvestBatch.id)
        .with_for_update(of=HarvestBatch)
    ).all()
    found = {batch.id: (batch, farm) for batch, farm in rows}

    def fail(code: int, batch: HarvestBatch | None, message: str):
        # In a cart, say which product the problem is with.
        prefix = f"{batch.product_name}: " if many and batch else ""
        raise HTTPException(status_code=code, detail=prefix + message)

    for line in lines:
        if line.batch_id not in found:
            fail(404, None, "Batch not found")
        batch, farm = found[line.batch_id]
        if farm.owner_id == buyer.id:
            fail(403, batch, "You cannot buy from your own batch")
        if batch.status != BatchStatus.OPEN:
            fail(400, batch, "Batch is not available for purchase")
        if line.quantity_kg > batch.remaining_quantity_kg:
            fail(400, batch, "Insufficient remaining batch quantity")

    _check_order_limits(db, lines, found, fail)

    # Unverified farmers can sell up to a cap (app/verification.py).
    per_farmer: dict[int, tuple[str, Decimal]] = {}
    for line in lines:
        batch, farm = found[line.batch_id]
        name, amount = per_farmer.get(farm.owner_id, (farm.name, Decimal("0")))
        per_farmer[farm.owner_id] = (name, amount + money(line.quantity_kg * batch.starting_price_per_kg))
    check_sales_cap(db, per_farmer)

    delivery = _clean_delivery(delivery)
    hub_freight, area = _freight_by_hub(db, lines, found, delivery.delivery_area_id, fail)
    freight_charged: set[int | None] = set()
    parcels: dict[int, tuple[str, str, int | None]] = {}
    orders: list[Order] = []
    shipments: list[tuple[Order, tuple[str, str, int | None]]] = []

    for line in lines:
        batch, farm = found[line.batch_id]
        batch.remaining_quantity_kg -= line.quantity_kg
        if batch.remaining_quantity_kg == Decimal("0.00"):
            batch.status = BatchStatus.SOLD_OUT

        first_in_parcel = farm.owner_id not in parcels
        if first_in_parcel:
            parcels[farm.owner_id] = (
                new_shipment_code(),
                new_shipment_code(),
                _courier_for_farm(db, farm),
            )

        unit_price = batch.starting_price_per_kg
        subtotal_amount = money(line.quantity_kg * unit_price)
        # The parcel's fees sit on its first order; the others carry none.
        commission_amount = money(DEFAULT_COMMISSION_AMOUNT if first_in_parcel else Decimal("0"))
        if area is None:
            shipping_amount = money(DEFAULT_SHIPPING_AMOUNT if first_in_parcel else Decimal("0"))
        elif farm.hub_id not in freight_charged:
            freight_charged.add(farm.hub_id)
            shipping_amount = money(hub_freight[farm.hub_id])
        else:
            shipping_amount = money(Decimal("0"))

        order = Order(
            batch_id=batch.id,
            buyer_id=buyer.id,
            bid_id=None,
            quantity_kg=line.quantity_kg,
            unit_price_per_kg=unit_price,
            subtotal_amount=subtotal_amount,
            commission_amount=commission_amount,
            shipping_amount=shipping_amount,
            total_amount=money(subtotal_amount + commission_amount + shipping_amount),
            status=OrderStatus.ESCROW_LOCKED,
            delivery_name=delivery.name,
            delivery_phone=delivery.phone,
            delivery_address=delivery.address,
            # Without a city in the form, the picked area names where it goes.
            delivery_city=delivery.city or (area.name if area else None),
            delivery_postal_code=delivery.postal_code,
            delivery_notes=delivery.notes,
            delivery_area_id=area.id if area else None,
        )
        db.add(order)
        orders.append(order)
        shipments.append((order, parcels[farm.owner_id]))

    # Remember the details for the next purchase.
    buyer.phone = delivery.phone
    buyer.delivery_address = delivery.address
    if delivery.city:
        buyer.delivery_city = delivery.city
    if delivery.postal_code:
        buyer.delivery_postal_code = delivery.postal_code
    db.flush()

    for order, (pickup_code, delivery_code, courier_id) in shipments:
        db.add(
            Shipment(
                order_id=order.id,
                tracking_token=f"SHP-{uuid.uuid4().hex[:12].upper()}",
                pickup_code=pickup_code,
                delivery_code=delivery_code,
                courier_id=courier_id,
                status=ShipmentStatus.PENDING_DROPOFF,
            )
        )
    return orders


@app.post("/batches/{batch_id}/orders", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    batch_id: int,
    payload: OrderCreate,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """"Buy now": a single lot."""
    try:
        [order] = _place_orders(
            db, current_user, [_Line(batch_id, payload.quantity_kg)], payload.delivery, many=False
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(order)
    background.add_task(notify_farmers_of_orders, new_order_messages([order]))
    return order


@app.post("/orders/checkout", response_model=list[OrderResponse], status_code=status.HTTP_201_CREATED)
def checkout_cart(
    payload: CartCheckout,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """The buyer's cart: every lot is bought, or none is."""
    try:
        orders = _place_orders(
            db,
            current_user,
            [_Line(item.batch_id, item.quantity_kg) for item in payload.items],
            payload.delivery,
            many=True,
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    for order in orders:
        db.refresh(order)
    # The farmers hear about it right away, after the buyer has the answer.
    background.add_task(notify_farmers_of_orders, new_order_messages(orders))
    return orders


def _order_list_item(
    order: Order,
    batch: HarvestBatch,
    farm: Farm,
    shipment: Shipment | None,
    rating: FarmerRating | None = None,
) -> dict:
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
        "quality_class": batch.quality_class,
        "quality_grade": batch.quality_grade,
        "size_label": batch.size_label,
        "lot_number": batch.lot_number,
        "harvest_date": batch.harvest_date,
        "pickup_weight_kg": shipment.pickup_weight_kg if shipment else None,
        "ordered_quantity_kg": order.ordered_quantity_kg,
        "returned_kg": shipment.returned_kg if shipment else None,
        "farm_id": farm.id,
        "farm_name": farm.name,
        "shipment_status": shipment.status if shipment else None,
        "tracking_token": shipment.tracking_token if shipment else None,
        "my_rating": rating.stars if rating else None,
        "auto_complete_at": auto_complete_at(shipment, order),
        "dispute_reason": shipment.dispute_reason if shipment else None,
        "has_dispute_photo": bool(shipment and shipment.dispute_photo_key),
    }


@app.get("/buyers/me/orders", response_model=list[BuyerOrderResponse])
def list_my_orders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = db.execute(
        select(Order, HarvestBatch, Farm, Shipment, FarmerRating)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .outerjoin(Shipment, Shipment.order_id == Order.id)
        .outerjoin(FarmerRating, FarmerRating.order_id == Order.id)
        .where(Order.buyer_id == current_user.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
    ).all()

    return [
        _order_list_item(order, batch, farm, shipment, rating)
        for order, batch, farm, shipment, rating in rows
    ]


RATEABLE_ORDER_STATUSES = {OrderStatus.DELIVERED, OrderStatus.COMPLETED}


@app.post("/orders/{order_id}/rating", response_model=RatingResponse, status_code=status.HTTP_201_CREATED)
def rate_order(
    order_id: int,
    payload: RatingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """The buyer rates the farmer once the order has arrived. A rating is final."""
    row = db.execute(
        select(Order, Farm)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .where(Order.id == order_id)
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Order not found")

    order, farm = row
    if order.buyer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the buyer can rate this order")
    if order.status not in RATEABLE_ORDER_STATUSES:
        raise HTTPException(status_code=400, detail="You can rate an order once it has been delivered")

    existing = db.execute(
        select(FarmerRating.id).where(FarmerRating.order_id == order.id)
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="This order has already been rated")

    rating = FarmerRating(
        order_id=order.id,
        farmer_id=farm.owner_id,
        buyer_id=current_user.id,
        stars=payload.stars,
        comment=(payload.comment or "").strip() or None,
    )
    db.add(rating)
    try:
        db.commit()
    except IntegrityError:
        # Two taps at once: the unique order_id keeps only the first.
        db.rollback()
        raise HTTPException(status_code=409, detail="This order has already been rated")
    return {"order_id": order.id, "stars": rating.stars}


@app.get("/farmers/me/sales", response_model=list[FarmerSaleResponse])
def list_my_sales(
    request: Request,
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

    courier_ids = {shipment.courier_id for *_, shipment, _ in rows if shipment and shipment.courier_id}
    couriers = {
        c.id: c for c in db.execute(select(Courier).where(Courier.id.in_(courier_ids or {0}))).scalars()
    }

    def courier_of(shipment: Shipment | None) -> Courier | None:
        return couriers.get(shipment.courier_id) if shipment and shipment.courier_id else None

    return [
        {
            **_order_list_item(order, batch, farm, shipment),
            "courier_name": courier_of(shipment).full_name if courier_of(shipment) else None,
            "courier_phone": courier_of(shipment).phone if courier_of(shipment) else None,
            "courier_address": courier_of(shipment).address if courier_of(shipment) else None,
            "buyer_name": buyer.full_name,
            "buyer_business_name": buyer.business_name,
            "pickup_url": (
                pickup_url(request, shipment.pickup_code)
                if shipment
                and shipment.pickup_code
                and shipment.status == ShipmentStatus.PENDING_DROPOFF
                and order.status == OrderStatus.ESCROW_LOCKED
                else None
            ),
        }
        for order, batch, farm, shipment, buyer in rows
    ]


@app.post("/deliveries/confirm", response_model=ShipmentResponse)
def confirm_delivery(
    payload: DeliveryConfirm,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """The buyer scans the courier's delivery QR: the order is complete."""
    code = payload.code.strip()
    if code.startswith(DELIVERY_QR_PREFIX):
        code = code[len(DELIVERY_QR_PREFIX):]

    try:
        rows = db.execute(
            select(Shipment, Order)
            .join(Order, Order.id == Shipment.order_id)
            .where(Shipment.delivery_code == code, Order.buyer_id == current_user.id)
            .order_by(Shipment.id)
            .with_for_update()
        ).all()

        # Someone else's code looks exactly like a wrong one.
        if not rows:
            raise HTTPException(status_code=404, detail="This code does not match any of your orders")

        # One parcel can hold several lots from the same farmer: complete them all.
        open_rows = [
            (shipment, order)
            for shipment, order in rows
            if order.status not in {OrderStatus.DISPUTED, OrderStatus.CANCELLED}
        ]
        if not open_rows:
            raise HTTPException(status_code=400, detail="This order cannot be completed")
        if all(shipment.status == ShipmentStatus.ACCEPTED for shipment, _ in open_rows):
            raise HTTPException(status_code=400, detail="This order is already complete")
        if any(shipment.status == ShipmentStatus.PENDING_DROPOFF for shipment, _ in open_rows):
            raise HTTPException(status_code=400, detail="The courier has not picked up this order yet")

        now = datetime.now(timezone.utc)
        for shipment, order in open_rows:
            if shipment.status != ShipmentStatus.ACCEPTED:
                shipment.status = ShipmentStatus.ACCEPTED
                shipment.delivery_scanned_at = now
                order.status = OrderStatus.COMPLETED
        shipment = open_rows[0][0]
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
        raise HTTPException(status_code=400, detail="Γράψε ποιο είναι το πρόβλημα.")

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

        # A problem can be reported until the order is complete: on the way, or
        # delivered without a scan (that stops it completing by itself).
        if order.status in {OrderStatus.COMPLETED, OrderStatus.CANCELLED} or shipment.status == ShipmentStatus.ACCEPTED:
            raise HTTPException(status_code=400, detail="Η παραγγελία έχει ολοκληρωθεί· δεν μπορεί να αναφερθεί πρόβλημα.")

        if order.status == OrderStatus.DISPUTED or shipment.dispute_reason:
            raise HTTPException(status_code=400, detail="Έχεις ήδη αναφέρει πρόβλημα για αυτή την παραγγελία.")

        # Decided in phase 1: the problem must be reported within 24 hours of delivery (setting; 0 = no limit).
        window = get_float_setting(db, "problem_window_hours", 0)
        delivered = shipment.delivered_at or shipment.delivery_scanned_at
        if window > 0 and delivered and datetime.now(timezone.utc) > delivered + timedelta(hours=window):
            raise HTTPException(status_code=400, detail=f"Το πρόβλημα δηλώνεται μέσα σε {int(window)} ώρες από την παράδοση.")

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

PROBLEM_PHOTO_BUCKET = os.getenv("SEAWEEDFS_PROBLEM_BUCKET", "problem-photos")


@app.post("/shipments/{tracking_token}/dispute-photo", response_model=ShipmentResponse)
def upload_dispute_photo(
    tracking_token: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """The buyer's photo of the problem, sent after the report."""
    shipment = db.execute(select(Shipment).where(Shipment.tracking_token == tracking_token).with_for_update()).scalar_one_or_none()
    if not shipment:
        raise HTTPException(404, "Shipment not found")
    order = db.get(Order, shipment.order_id)
    if not order or order.buyer_id != current_user.id:
        raise HTTPException(404, "Shipment not found")
    if not shipment.dispute_reason:
        raise HTTPException(400, "Γράψε πρώτα ποιο είναι το πρόβλημα.")
    if file.content_type not in ALLOWED_AVATAR_CONTENT_TYPES:
        raise HTTPException(415, "Η φωτογραφία πρέπει να είναι JPEG, PNG ή WebP.")
    data = file.file.read(MAX_COVER_UPLOAD_BYTES + 1)
    if len(data) > MAX_COVER_UPLOAD_BYTES:
        raise HTTPException(413, "Η φωτογραφία πρέπει να είναι έως 10 MB.")
    jpeg = _normalize_cover(data)
    key = f"problems/{shipment.id}/{uuid.uuid4().hex}.jpg"
    s3 = _get_avatar_s3_client()
    try:
        try:
            s3.head_bucket(Bucket=PROBLEM_PHOTO_BUCKET)
        except ClientError:
            s3.create_bucket(Bucket=PROBLEM_PHOTO_BUCKET)
        s3.put_object(Bucket=PROBLEM_PHOTO_BUCKET, Key=key, Body=jpeg, ContentType="image/jpeg")
    except ClientError as err:
        logger.exception("Could not store the problem photo")
        raise HTTPException(502, "Η φωτογραφία δεν αποθηκεύτηκε. Δοκίμασε ξανά.") from err
    shipment.dispute_photo_key = key
    db.commit()
    db.refresh(shipment)
    return shipment


@app.get("/shipments/{tracking_token}/dispute-photo")
def get_dispute_photo(
    tracking_token: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    shipment = db.execute(select(Shipment).where(Shipment.tracking_token == tracking_token)).scalar_one_or_none()
    order = db.get(Order, shipment.order_id) if shipment else None
    if not shipment or not order or not shipment.dispute_photo_key:
        raise HTTPException(404, "Photo not found")
    _authorize_shipment_access(db, order, current_user)
    s3 = _get_avatar_s3_client()
    try:
        obj = s3.get_object(Bucket=PROBLEM_PHOTO_BUCKET, Key=shipment.dispute_photo_key)
    except ClientError as err:
        raise HTTPException(404, "Photo not found") from err
    return Response(content=obj["Body"].read(), media_type="image/jpeg")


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

    _refuse_hidden_product(payload.name)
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

    for item in payload:
        _refuse_hidden_product(item.name)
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

    average, count = db.execute(
        select(func.avg(FarmerRating.stars), func.count(FarmerRating.id))
        .where(FarmerRating.farmer_id == farmer_id)
    ).one()

    return FarmerProfileResponse.model_validate(farmer).model_copy(
        update={
            "rating_average": round(float(average), 2) if average is not None else None,
            "rating_count": count,
            "is_verified": farmer.is_verified,
            "full_name": farmer.seller_name,
        }
    )


@app.get("/catalog", response_model=list[CatalogSearchItem])
def search_catalog(
    q: str | None = None,
    region: str | None = None,
    min_altitude_m: int | None = None,
    max_altitude_m: int | None = None,
    certification: str | None = None,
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
            | (User.business_name.ilike(pattern))
        )

    if region and region.strip():
        stmt = stmt.where(Farm.region.ilike(f"%{region.strip()}%"))

    if min_altitude_m is not None:
        stmt = stmt.where(Farm.altitude_m >= min_altitude_m)

    if max_altitude_m is not None:
        stmt = stmt.where(Farm.altitude_m <= max_altitude_m)

    if certification:
        stmt = stmt.where(Product.certifications.any(certification))

    rows = db.execute(stmt).all()
    return [
        CatalogSearchItem(
            farmer_id=user.id,
            farmer_verified=user.is_verified,
            farmer_seller_type=user.seller_type,
            farmer_name=user.seller_name,
            farmer_avatar_url=user.avatar_url,
            farmer_cover_url=user.cover_url,
            farm_id=farm.id,
            farm_name=farm.name,
            region=farm.region,
            municipality=farm.municipality,
            altitude_m=farm.altitude_m,
            product_id=product.id,
            product_name=product.name,
            product_certifications=list(product.certifications or []),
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
    if "certifications" in updates and updates["certifications"] is None:
        updates["certifications"] = []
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
    if "latitude" in updates or "longitude" in updates:
        _assign_hub(db, farm)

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