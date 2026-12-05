set -e

FARMER_TOKEN=$(curl -s -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=farmer2@example.com&password=Password123!" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

BUYER_TOKEN=$(curl -s -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=buyer2@example.com&password=Password123!" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

echo "Farmer token len: ${#FARMER_TOKEN}"
echo "Buyer token len:  ${#BUYER_TOKEN}"

FARM_ID=$(curl -s -f -X POST http://localhost:8000/farms \
  -H "Authorization: Bearer $FARMER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Peloponnese Grove","region":"Peloponnese"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")

echo "FARM_ID=$FARM_ID"

BATCH_ID=$(curl -s -f -X POST http://localhost:8000/batches \
  -H "Authorization: Bearer $FARMER_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"farm_id\":$FARM_ID,\"product_name\":\"Olives\",\"packaging_type\":\"CRATE\",\"total_quantity_kg\":1000,\"min_order_kg\":100,\"starting_price_per_kg\":2.50,\"harvest_date\":\"2026-11-15\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")

echo "BATCH_ID=$BATCH_ID"

curl -s -f -X POST "http://localhost:8000/batches/${BATCH_ID}/bids" \
  -H "Authorization: Bearer $BUYER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"quantity_kg":200,"offered_price_per_kg":2.80}'
echo ""

curl -s -f "http://localhost:8000/batches/${BATCH_ID}"
echo ""