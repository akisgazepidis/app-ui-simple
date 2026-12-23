"""baseline: the schema as it was on 2026-12-23 (before the phase 1 changes)

Revision ID: 0001
Revises: 
Create Date: 2026-12-23 17:06:48.141754
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('auth_failures',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('key', sa.String(length=320), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_auth_failures_created_at'), 'auth_failures', ['created_at'], unique=False)
    op.create_index(op.f('ix_auth_failures_key'), 'auth_failures', ['key'], unique=False)
    op.create_table('couriers',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('email', sa.String(length=255), nullable=False),
    sa.Column('password_hash', sa.String(length=255), nullable=False),
    sa.Column('full_name', sa.String(length=255), nullable=False),
    sa.Column('phone', sa.String(length=50), nullable=True),
    sa.Column('region', sa.String(length=100), nullable=True),
    sa.Column('address', sa.String(length=255), nullable=True),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_couriers_email'), 'couriers', ['email'], unique=True)
    op.create_index(op.f('ix_couriers_region'), 'couriers', ['region'], unique=False)
    op.create_table('users',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('email', sa.String(length=255), nullable=False),
    sa.Column('password_hash', sa.String(length=255), nullable=False),
    sa.Column('full_name', sa.String(length=255), nullable=False),
    sa.Column('phone', sa.String(length=50), nullable=True),
    sa.Column('birth_date', sa.Date(), nullable=True),
    sa.Column('role', sa.Enum('FARMER', 'BUYER', name='userrole'), nullable=False),
    sa.Column('farmer_enabled', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('business_name', sa.String(length=255), nullable=True),
    sa.Column('vat_number', sa.String(length=50), nullable=True),
    sa.Column('region', sa.String(length=100), nullable=True),
    sa.Column('onboarding_completed', sa.Boolean(), nullable=False),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('tokens_valid_after', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('avatar_url', sa.Text(), nullable=True),
    sa.Column('cover_url', sa.Text(), nullable=True),
    sa.Column('delivery_address', sa.String(length=255), nullable=True),
    sa.Column('delivery_city', sa.String(length=120), nullable=True),
    sa.Column('delivery_postal_code', sa.String(length=20), nullable=True),
    sa.Column('verification_status', sa.String(length=20), server_default='UNVERIFIED', nullable=False),
    sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('verification_name', sa.String(length=255), nullable=True),
    sa.Column('verification_kads', sa.Text(), nullable=True),
    sa.Column('verification_note', sa.Text(), nullable=True),
    sa.Column('seller_type', sa.String(length=20), server_default='FARMER', nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_users_email'), 'users', ['email'], unique=True)
    op.create_table('farms',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('owner_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=255), nullable=False),
    sa.Column('region', sa.String(length=100), nullable=False),
    sa.Column('municipality', sa.String(length=100), nullable=True),
    sa.Column('altitude_m', sa.Integer(), nullable=True),
    sa.Column('area_stremmata', sa.Numeric(precision=10, scale=1), nullable=True),
    sa.Column('certifications', sa.Text(), nullable=True),
    sa.Column('hub_name', sa.String(length=255), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['owner_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('password_resets',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('code_hash', sa.String(length=255), nullable=False),
    sa.Column('attempts', sa.Integer(), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('used_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_password_resets_user_id'), 'password_resets', ['user_id'], unique=False)
    op.create_table('push_tokens',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('token', sa.String(length=255), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('token')
    )
    op.create_index(op.f('ix_push_tokens_user_id'), 'push_tokens', ['user_id'], unique=False)
    op.create_table('products',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=255), nullable=False),
    sa.Column('variety', sa.String(length=100), nullable=True),
    sa.Column('description', sa.Text(), nullable=True),
    sa.Column('certifications', postgresql.ARRAY(sa.String(length=20)), server_default='{}', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('harvest_batches',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('product_id', sa.Integer(), nullable=True),
    sa.Column('product_name', sa.String(length=255), nullable=False),
    sa.Column('variety', sa.String(length=100), nullable=True),
    sa.Column('quality_grade', sa.Enum('GRADE_A', 'GRADE_B', 'GRADE_C', name='qualitygrade'), nullable=False),
    sa.Column('packaging_type', sa.Enum('CARTON', 'CRATE', 'SACK', name='packagingtype'), nullable=False),
    sa.Column('total_quantity_kg', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('remaining_quantity_kg', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('min_order_kg', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('starting_price_per_kg', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('harvest_date', sa.Date(), nullable=False),
    sa.Column('lot_number', sa.Integer(), nullable=True),
    sa.Column('season_key', sa.String(length=20), nullable=True),
    sa.Column('season_label', sa.String(length=20), nullable=True),
    sa.Column('status', sa.Enum('OPEN', 'SOLD_OUT', 'CLOSED', name='batchstatus'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['product_id'], ['products.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('bids',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('buyer_id', sa.Integer(), nullable=False),
    sa.Column('quantity_kg', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('offered_price_per_kg', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('status', sa.Enum('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', name='bidstatus'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['batch_id'], ['harvest_batches.id'], ),
    sa.ForeignKeyConstraint(['buyer_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('orders',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('buyer_id', sa.Integer(), nullable=False),
    sa.Column('bid_id', sa.Integer(), nullable=True),
    sa.Column('quantity_kg', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('unit_price_per_kg', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('subtotal_amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('commission_amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('shipping_amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('total_amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('status', sa.Enum('ESCROW_LOCKED', 'IN_TRANSIT', 'DELIVERED', 'DISPUTED', 'COMPLETED', 'CANCELLED', name='orderstatus'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('delivery_name', sa.String(length=255), nullable=True),
    sa.Column('delivery_phone', sa.String(length=50), nullable=True),
    sa.Column('delivery_address', sa.String(length=255), nullable=True),
    sa.Column('delivery_city', sa.String(length=120), nullable=True),
    sa.Column('delivery_postal_code', sa.String(length=20), nullable=True),
    sa.Column('delivery_notes', sa.Text(), nullable=True),
    sa.ForeignKeyConstraint(['batch_id'], ['harvest_batches.id'], ),
    sa.ForeignKeyConstraint(['bid_id'], ['bids.id'], ),
    sa.ForeignKeyConstraint(['buyer_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('farmer_ratings',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('order_id', sa.Integer(), nullable=False),
    sa.Column('farmer_id', sa.Integer(), nullable=False),
    sa.Column('buyer_id', sa.Integer(), nullable=False),
    sa.Column('stars', sa.Integer(), nullable=False),
    sa.Column('comment', sa.Text(), nullable=True),
    sa.Column('reply', sa.Text(), nullable=True),
    sa.Column('replied_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['buyer_id'], ['users.id'], ),
    sa.ForeignKeyConstraint(['farmer_id'], ['users.id'], ),
    sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('order_id')
    )
    op.create_index(op.f('ix_farmer_ratings_farmer_id'), 'farmer_ratings', ['farmer_id'], unique=False)
    op.create_table('shipments',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('order_id', sa.Integer(), nullable=False),
    sa.Column('tracking_token', sa.String(length=128), nullable=False),
    sa.Column('pickup_code', sa.String(length=64), nullable=True),
    sa.Column('delivery_code', sa.String(length=64), nullable=True),
    sa.Column('courier_id', sa.Integer(), nullable=True),
    sa.Column('status', sa.Enum('PENDING_DROPOFF', 'DROPPED_OFF', 'OUT_FOR_DELIVERY', 'DELIVERED', 'ACCEPTED', 'REJECTED', 'OUTBID', 'CANCELLED', name='shipmentstatus'), nullable=False),
    sa.Column('dropoff_photo_url', sa.Text(), nullable=True),
    sa.Column('dropoff_scanned_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('delivery_photo_url', sa.Text(), nullable=True),
    sa.Column('delivery_scanned_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('dispute_reason', sa.Text(), nullable=True),
    sa.Column('delivered_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['courier_id'], ['couriers.id'], ),
    sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('order_id')
    )
    op.create_index(op.f('ix_shipments_courier_id'), 'shipments', ['courier_id'], unique=False)
    op.create_index(op.f('ix_shipments_delivery_code'), 'shipments', ['delivery_code'], unique=False)
    op.create_index(op.f('ix_shipments_pickup_code'), 'shipments', ['pickup_code'], unique=False)
    op.create_index(op.f('ix_shipments_tracking_token'), 'shipments', ['tracking_token'], unique=True)


def downgrade() -> None:
    op.drop_index(op.f('ix_shipments_tracking_token'), table_name='shipments')
    op.drop_index(op.f('ix_shipments_pickup_code'), table_name='shipments')
    op.drop_index(op.f('ix_shipments_delivery_code'), table_name='shipments')
    op.drop_index(op.f('ix_shipments_courier_id'), table_name='shipments')
    op.drop_table('shipments')
    op.drop_index(op.f('ix_farmer_ratings_farmer_id'), table_name='farmer_ratings')
    op.drop_table('farmer_ratings')
    op.drop_table('orders')
    op.drop_table('bids')
    op.drop_table('harvest_batches')
    op.drop_table('products')
    op.drop_index(op.f('ix_push_tokens_user_id'), table_name='push_tokens')
    op.drop_table('push_tokens')
    op.drop_index(op.f('ix_password_resets_user_id'), table_name='password_resets')
    op.drop_table('password_resets')
    op.drop_table('farms')
    op.drop_index(op.f('ix_users_email'), table_name='users')
    op.drop_table('users')
    op.drop_index(op.f('ix_couriers_region'), table_name='couriers')
    op.drop_index(op.f('ix_couriers_email'), table_name='couriers')
    op.drop_table('couriers')
    op.drop_index(op.f('ix_auth_failures_key'), table_name='auth_failures')
    op.drop_index(op.f('ix_auth_failures_created_at'), table_name='auth_failures')
    op.drop_table('auth_failures')
    for name in ("batchstatus", "bidstatus", "orderstatus", "packagingtype",
                 "qualitygrade", "shipmentstatus", "userrole"):
        op.execute(f"DROP TYPE IF EXISTS {name}")
