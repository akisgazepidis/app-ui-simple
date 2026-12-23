"""Farmers' reviews: the buyers' stars and short comments, and the farmer's answer.

Anyone can read a farmer's reviews. Ratings are given in app/main.py
(rate_order) and are final. The farmer can answer each review once; the
answer is final as well. Buyers are shown by business name, or first name and
initial, never by full name.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import FarmerRating, HarvestBatch, Order, User
from app.schemas import ReviewReplyIn, ReviewResponse, ReviewsResponse

router = APIRouter()


def buyer_label(buyer: User | None) -> str:
    if buyer is None or not buyer.is_active:
        return "Αγοραστής"
    if buyer.business_name and buyer.business_name.strip():
        return buyer.business_name.strip()
    parts = buyer.full_name.split()
    if not parts:
        return "Αγοραστής"
    return parts[0] if len(parts) == 1 else f"{parts[0]} {parts[-1][0]}."


def _review(rating: FarmerRating, buyer: User | None, product_name: str | None) -> ReviewResponse:
    return ReviewResponse(
        id=rating.id,
        stars=rating.stars,
        comment=rating.comment,
        buyer_label=buyer_label(buyer),
        product_name=product_name,
        created_at=rating.created_at,
        reply=rating.reply,
        replied_at=rating.replied_at,
    )


@router.get("/farmers/{farmer_id}/reviews", response_model=ReviewsResponse)
def farmer_reviews(farmer_id: int, db: Session = Depends(get_db)):
    rows = db.execute(
        select(FarmerRating, User, HarvestBatch.product_name)
        .join(User, User.id == FarmerRating.buyer_id)
        .join(Order, Order.id == FarmerRating.order_id)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .where(FarmerRating.farmer_id == farmer_id)
        .order_by(FarmerRating.created_at.desc(), FarmerRating.id.desc())
        .limit(200)
    ).all()
    average, count = db.execute(
        select(func.avg(FarmerRating.stars), func.count(FarmerRating.id)).where(
            FarmerRating.farmer_id == farmer_id
        )
    ).one()
    counts = dict(
        db.execute(
            select(FarmerRating.stars, func.count(FarmerRating.id))
            .where(FarmerRating.farmer_id == farmer_id)
            .group_by(FarmerRating.stars)
        ).all()
    )
    return ReviewsResponse(
        farmer_id=farmer_id,
        rating_average=round(float(average), 2) if average is not None else None,
        rating_count=count,
        star_counts={stars: counts.get(stars, 0) for stars in (5, 4, 3, 2, 1)},
        reviews=[_review(rating, buyer, product) for rating, buyer, product in rows],
    )


@router.post("/reviews/{review_id}/reply", response_model=ReviewResponse)
def reply_to_review(
    review_id: int,
    payload: ReviewReplyIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rating = db.execute(
        select(FarmerRating).where(FarmerRating.id == review_id).with_for_update()
    ).scalar_one_or_none()
    if rating is None:
        raise HTTPException(status_code=404, detail="Η αξιολόγηση δεν βρέθηκε.")
    if rating.farmer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Μόνο ο παραγωγός μπορεί να απαντήσει.")
    if rating.reply:
        raise HTTPException(status_code=409, detail="Έχεις ήδη απαντήσει σε αυτή την αξιολόγηση.")
    text = payload.reply.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Γράψε την απάντησή σου.")

    rating.reply = text
    rating.replied_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(rating)
    buyer = db.get(User, rating.buyer_id)
    product = db.scalar(
        select(HarvestBatch.product_name)
        .join(Order, Order.batch_id == HarvestBatch.id)
        .where(Order.id == rating.order_id)
    )
    return _review(rating, buyer, product)
