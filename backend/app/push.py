"""Push notifications to the users' phones, through Expo's push service.

The app registers each phone's Expo push token (POST /profile/me/push-tokens).
Sending runs after the response (FastAPI background task) and never fails the
request: a phone that cannot be reached only logs a warning. Tokens Expo
reports as no longer valid (app removed, notifications off) are deleted.
"""

import json
import urllib.request
from datetime import datetime, timezone
from decimal import Decimal

from loguru import logger
from sqlalchemy import delete, select

from app.db import SessionLocal
from app.dropoff import deadline_text, dropoff_deadline
from app.models import Order, PushToken

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
BATCH = 100  # Expo accepts at most 100 messages per request


def _post(messages: list[dict]) -> list[dict]:
    request = urllib.request.Request(
        EXPO_PUSH_URL,
        data=json.dumps(messages).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.loads(response.read().decode("utf-8")).get("data", [])


def send_to_users(user_ids: list[int], title: str, body: str, data: dict | None = None) -> None:
    """Send one notification to every phone of these users."""
    with SessionLocal() as db:
        tokens = db.scalars(select(PushToken.token).where(PushToken.user_id.in_(user_ids))).all()
        if not tokens:
            return

        stale: list[str] = []
        for start in range(0, len(tokens), BATCH):
            chunk = tokens[start : start + BATCH]
            messages = [
                {
                    "to": token,
                    "title": title,
                    "body": body,
                    "data": data or {},
                    "sound": "default",
                    "channelId": "orders",
                    "priority": "high",
                }
                for token in chunk
            ]
            try:
                tickets = _post(messages)
            except Exception as error:  # network, Expo down: the order stands anyway
                logger.warning("Push to {} phone(s) failed: {}", len(chunk), error)
                continue

            for token, ticket in zip(chunk, tickets):
                if ticket.get("status") == "error":
                    if (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
                        stale.append(token)
                    else:
                        logger.warning("Push to a phone failed: {}", ticket.get("message"))

        if stale:
            db.execute(delete(PushToken).where(PushToken.token.in_(stale)))
            db.commit()


def _kg(value: Decimal) -> str:
    return str(int(value)) if value == value.to_integral_value() else f"{value:.2f}"


def new_order_messages(orders: list[Order]) -> list[tuple[int, str, str, dict]]:
    """One message per farmer who sold something: (farmer id, title, body, data)."""
    by_farmer: dict[int, list[Order]] = {}
    for order in orders:
        farmer_id = order.batch.farmer_id
        if farmer_id is not None:
            by_farmer.setdefault(farmer_id, []).append(order)

    messages = []
    for farmer_id, farmer_orders in by_farmer.items():
        buyer = farmer_orders[0].buyer
        who = (buyer.business_name or buyer.full_name or "").strip()
        lines = ", ".join(
            f"{order.batch.product_name} {_kg(order.quantity_kg)} kg" for order in farmer_orders
        )
        title = "Νέα παραγγελία" if len(farmer_orders) == 1 else f"Νέα παραγγελία ({len(farmer_orders)} προϊόντα)"
        body = f"{who}: {lines}" if who else lines
        deadline = deadline_text(dropoff_deadline(farmer_orders[0].created_at or datetime.now(timezone.utc)))
        body += f". Πήγαινέ την στον μεταφορέα της περιοχής σου έως {deadline}, αλλιώς ακυρώνεται."
        messages.append((farmer_id, title, body, {"type": "new_order"}))
    return messages


def notify_farmers_of_orders(messages: list[tuple[int, str, str, dict]]) -> None:
    for farmer_id, title, body, data in messages:
        try:
            send_to_users([farmer_id], title, body, data)
        except Exception as error:
            logger.warning("Order notification to farmer {} failed: {}", farmer_id, error)
