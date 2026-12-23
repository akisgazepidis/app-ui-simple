# Farm-to-Business B2B πλατφόρμα

Εφαρμογή όπου επαγγελματίες αγοραστές (εστιατόρια, delicatessen, βιολογικά καταστήματα, μεταποιητές) αγοράζουν αγροτικά προϊόντα απευθείας από παραγωγούς και συνεταιρισμούς. Τα χρήματα δεσμεύονται μέχρι την παράδοση, και ο courier της περιοχής μεταφέρει το δέμα από το κτήμα στον αγοραστή.

Το repo έχει τρία μέρη:

| Φάκελος | Τι είναι |
|---|---|
| `mobile/` | Εφαρμογή iOS/Android (Expo, React Native, TypeScript) για παραγωγούς και αγοραστές |
| `backend/` | API (FastAPI, Python) και οι σελίδες web των courier |
| `design/` | Εικονίδια προϊόντων και κατηγοριών: τα prompts και το script που τα επεξεργάζεται |

Ένας λογαριασμός μπορεί να είναι ταυτόχρονα αγοραστής και πωλητής. Οι courier δεν χρησιμοποιούν την εφαρμογή: δουλεύουν από τον browser του κινητού τους.

---

## Τεχνολογίες

| Κομμάτι | Εργαλεία |
|---|---|
| Εφαρμογή | Expo SDK 58, React Native 0.88, React 19, TypeScript 6, React Navigation 7 (native stack + tabs) |
| Λειτουργίες κινητού | `expo-camera` (σκανάρισμα QR), `expo-image-picker` (φωτογραφίες), `expo-notifications` (push), `expo-secure-store` (token στο Keychain/Keystore), `react-native-qrcode-svg` |
| API | FastAPI, Uvicorn, Pydantic 2, SQLAlchemy 2, Python 3.11, Poetry |
| Βάση | PostgreSQL (container `farm_b2b_db`) |
| Φωτογραφίες | SeaweedFS με S3 API (container `farm_b2b_s3`), μέσω `boto3` |
| Ασφάλεια | JWT (`python-jose`), bcrypt (`passlib`), όριο προσπαθειών στη βάση |
| Εξωτερικές υπηρεσίες | ΑΑΔΕ RgWsPublic2 (επαλήθευση ΑΦΜ), Expo Push Service, SMTP για email |
| Τοπικό περιβάλλον | Docker Compose, Expo Go ή iOS Simulator |
| Εικονίδια | Gemini για τις εικόνες, Pillow για αφαίρεση φόντου και μέγεθος |

---

## Εκκίνηση στο Mac

### 1. Μυστικά και ρυθμίσεις

Όλα τα μυστικά βρίσκονται στο αρχείο `.env` στη ρίζα του repo. Το αρχείο δεν μπαίνει ποτέ στο git. Για πρώτη φορά:

```bash
cp .env.example .env
chmod 600 .env
```

Μετά συμπλήρωσε τις τιμές. Το `.env.example` εξηγεί κάθε μεταβλητή:

| Μεταβλητή | Τι κάνει |
|---|---|
| `APP_ENV` | `development` ή `production`. Στο production ο server αρνείται να ξεκινήσει με αδύναμο `JWT_SECRET_KEY` και κρύβει το `/docs` |
| `JWT_SECRET_KEY` | Κλειδί για τα tokens της εφαρμογής, τουλάχιστον 32 χαρακτήρες |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Στοιχεία της βάσης |
| `SEAWEEDFS_ACCESS_KEY`, `SEAWEEDFS_SECRET_KEY` | Πρόσβαση του backend στο S3 των φωτογραφιών |
| `PUBLIC_API_BASE_URL` | Η διεύθυνση του API όπως τη βλέπουν τα κινητά, π.χ. `http://192.168.1.85:8000`. Χρησιμοποιείται στα links των QR και των φωτογραφιών |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Αποστολή email. Χωρίς `SMTP_HOST` τα email γράφονται μόνο στο log του server |
| `AADE_USERNAME`, `AADE_PASSWORD`, `AADE_CALLER_AFM` | Κωδικοί για την υπηρεσία μητρώου της ΑΑΔΕ. Χωρίς αυτούς απαντάει μια προσομοίωση |
| `UNVERIFIED_SALES_LIMIT` | Όριο πωλήσεων σε € για ανεπαλήθευτους πωλητές (προεπιλογή 2000) |
| `AUTO_COMPLETE_DAYS` | Μέρες μετά την παράδοση για αυτόματη ολοκλήρωση της παραγγελίας (προεπιλογή 3) |
| `COURIER_COOKIE_SECURE` | `true` όταν οι σελίδες των courier σερβίρονται με HTTPS |

### 2. Backend, βάση και φωτογραφίες

Άνοιξε πρώτα το Docker Desktop και μετά τρέξε:

```bash
docker compose up -d
```

| Container | Port | Τι είναι |
|---|---|---|
| `farm_b2b_api` | `8000` | Το API, με `--reload`: οι αλλαγές στον κώδικα φορτώνουν μόνες τους |
| `farm_b2b_db` | `127.0.0.1:5432` | PostgreSQL, κλειστή προς το δίκτυο |
| `farm_b2b_s3` | `127.0.0.1:9000` (S3), `127.0.0.1:9001` | SeaweedFS. Το `seaweedfs/start.sh` ορίζει τα κλειδιά πρόσβασης από το `.env` |

Έλεγχος: το `http://localhost:8000/health` απαντά, και το `http://localhost:8000/docs` δείχνει όλο το API (μόνο σε development).

> Στο Docker Desktop, στα Settings → General, τσέκαρε το «Start Docker Desktop when you sign in», για να ξεκινάει μόνο του μετά από επανεκκίνηση του Mac.

### 3. Εφαρμογή

```bash
cd mobile
npm install
npx expo start
```

- **iOS Simulator:** πάτα `i` στο terminal. Με `Shift + i` διαλέγεις μοντέλο κινητού. Μπορούν να τρέχουν δύο Simulator μαζί από τον ίδιο server.
- **Πραγματικό κινητό:** εγκατάσταση του Expo Go, σύνδεση στο ίδιο Wi-Fi με το Mac, και σκανάρισμα του QR του terminal (iPhone: κάμερα, Android: Expo Go).
- **Μετά από αλλαγή:** πάτα `r` για reload.

Η διεύθυνση του API είναι γραμμένη στο `mobile/src/api/client.ts` (`API_BASE_URL`). Αν αλλάξει η IP του Mac, πρέπει να αλλάξει και εκεί και στο `PUBLIC_API_BASE_URL`.

Τα push notifications δεν δουλεύουν στο Expo Go. Θέλουν development build (`eas build --profile development`).

---

## Λειτουργίες

### Λογαριασμός

- Εγγραφή και σύνδεση με email και κωδικό. Τα tokens μένουν στο Keychain/Keystore του κινητού.
- Αλλαγή κωδικού. Η αλλαγή, η επαναφορά και η διαγραφή ακυρώνουν όλα τα παλιά tokens.
- Επαναφορά κωδικού με κωδικό που έρχεται στο email.
- Διαγραφή λογαριασμού. Οι παραγγελίες μένουν ως αρχείο πωλήσεων, αλλά όνομα, email, τηλέφωνο, ΑΦΜ, διευθύνσεις, φωτογραφίες και push tokens σβήνονται. Οι ανοιχτές σοδειές κλείνουν.
- Στοιχεία επιχείρησης και διεύθυνση παράδοσης.
- Ελληνικά και αγγλικά. Όλα τα κείμενα βρίσκονται στο `mobile/src/i18n/LanguageContext.tsx`.
- Ρυθμίσεις, εναλλαγή αγοραστή/πωλητή και οδηγός εκκίνησης (`WelcomeTourScreen`).

### Πωλητής: παραγωγός ή συνεταιρισμός

- **Τύπος πωλητή:** «Παραγωγός» ή «Συνεταιρισμός». Ο συνεταιρισμός εμφανίζεται με την επωνυμία του και με σήμα «Συνεταιρισμός». Τα κτήματα των μελών του μπαίνουν κάτω από το δικό του προφίλ. Ο τύπος κλειδώνει μετά την επαλήθευση.
- **Εγγραφή πωλητή** (`FarmerOnboardingScreen`): τύπος, πρώτο κτήμα και προϊόντα.
- **Κτήματα:**
  - όνομα;
  - περιφερειακή ενότητα (74);
  - δήμος (328, Καλλικράτης με τις αλλαγές του Κλεισθένη), από λίστα που φιλτράρεται ανάλογα με την ενότητα;
  - υψόμετρο σε μέτρα;
  - έκταση σε στρέμματα.
- **Προϊόντα κτήματος:** από σταθερή λίστα (`mobile/src/data/earthProducts.ts`), με ποικιλία, περιγραφή και πιστοποιήσεις.
- **Πιστοποιήσεις ανά προϊόν:** Βιολογικό, Σε μετάβαση, ΠΟΠ, ΠΓΕ, GLOBALG.A.P., AGRO 2. Είναι δήλωση του πωλητή, χωρίς έλεγχο. Το «Βιολογικό» και το «Σε μετάβαση» δεν μπαίνουν μαζί.
- **Σοδειές (παρτίδες):**
  - προϊόν, ποικιλία, ποιότητα A/B/C, συσκευασία (χαρτοκιβώτιο, τελάρο, σάκος);
  - συνολικά kg, ελάχιστη παραγγελία, τιμή/kg, ημερομηνία συγκομιδής.

  Κάθε σοδειά παίρνει αριθμό παρτίδας ανά σεζόν, π.χ. «Παρτίδα 2 · 2026-27» (`backend/app/harvest_seasons.py`).
- **Προφίλ:** φωτογραφία, εξώφυλλο, κτήματα, προϊόντα, μέση αξιολόγηση και σήματα.
- **Πωλήσεις:** λίστα παραγγελιών και QR παραλαβής για τον courier.

### Επαλήθευση και όριο πωλήσεων

- Ο πωλητής πουλάει χωρίς έλεγχο μέχρι **2.000 €** συνολικά (`UNVERIFIED_SALES_LIMIT`).
- Με τον ΑΦΜ του γίνεται έλεγχος στο μητρώο της ΑΑΔΕ (`backend/app/aade.py`, `verification.py`):
  - **Παραγωγός:** ενεργός ΑΦΜ, αγροτικός ΚΑΔ και όνομα ίδιο με το προφίλ.
  - **Συνεταιρισμός:** νομικό πρόσωπο με μορφή συνεταιρισμού ή ομάδας/οργάνωσης παραγωγών, αγροτικός ή εμπορικός ΚΑΔ αγροτικών προϊόντων, και επωνυμία ίδια με αυτή που δηλώνει.
- Αν όλα ταιριάζουν, ο πωλητής γίνεται «Επαληθευμένος»: παίρνει σήμα και το όριο φεύγει.
- Αν κάτι δεν ταιριάζει, η αίτηση μένει «Σε έλεγχο» μέχρι να την εγκρίνει κάποιος με το `scripts/verification_admin.py` (δες [Διαχείριση](#διαχείριση)).
- **Προσομοίωση:** χωρίς κωδικούς ΑΑΔΕ απαντάει μια προσομοίωση. Κάθε έγκυρος ΑΦΜ περνάει, ένας ΑΦΜ που ξεκινά από 8 δεν έχει αγροτικό ΚΑΔ, και ένας ΑΦΜ που ξεκινά από 9 είναι ανενεργός. **Πριν το launch πρέπει να μπουν οι πραγματικοί κωδικοί.**

### Αγοραστής

- **Αρχική:** αναζήτηση, κατηγορίες, προτάσεις και αγαπημένοι παραγωγοί.
- **Κατηγορίες:** Φρούτα & καρποί, Λαχανικά, Ξηροί καρποί, Όσπρια, Δημητριακά, Αρωματικά, Βότανα, Μανιτάρια, Σπόροι & άλλα (`mobile/src/data/earthProductCategories.ts`).
- **Αναζήτηση:**
  - τι ψάχνει: προϊόν, παραγωγό, επωνυμία συνεταιρισμού, κτήμα, περιοχή, δήμο;
  - ιστορικό αναζητήσεων;
  - φίλτρο «Μόνο βιολογικά».
- **Κάρτες σοδειάς:** τιμή, ποιότητα, ημερομηνία, διαθέσιμα kg, πιστοποιήσεις, σήμα επαληθευμένου και συνεταιρισμού.
- **Προφίλ παραγωγού:** κτήματα με τοποθεσία («Δ. Αγρινίου, Αιτωλοακαρνανία»), υψόμετρο, έκταση, προϊόντα και αξιολογήσεις.
- **Αγορά:** «Αγορά τώρα» για μία σοδειά, ή καλάθι με σοδειές από πολλούς παραγωγούς και μία πληρωμή (`/orders/checkout`).
- **Παραγγελίες:** κατάσταση αποστολής, σκανάρισμα QR παράδοσης, αναφορά προβλήματος, αξιολόγηση.

### Παραγγελία από την αρχή ως το τέλος

| Βήμα | Ποιος | Τι γίνεται | Κατάσταση |
|---|---|---|---|
| 1 | Αγοραστής | Πληρώνει (σήμερα προσομοίωση, χωρίς πραγματικά χρήματα). Τα kg αφαιρούνται από τη σοδειά | `ESCROW_LOCKED` |
| 2 | Παραγωγός | Πάει το δέμα στον courier της περιοχής του και του δείχνει το QR παραλαβής από την εφαρμογή | |
| 3 | Courier | Σκανάρει το QR με την κάμερα (`/c/<κωδικός>`) και πατάει «Παρέλαβα» | `IN_TRANSIT` |
| 4 | Courier | Παραδίδει και δείχνει το QR παράδοσης από τη σελίδα «Οι μεταφορές μου» | |
| 5 | Αγοραστής | Σκανάρει το QR παράδοσης μέσα στην εφαρμογή | `COMPLETED` |
| 5α | Σύστημα | Αν ο courier πατήσει «Παραδόθηκε» χωρίς σκανάρισμα, η παραγγελία ολοκληρώνεται μόνη της μετά από `AUTO_COMPLETE_DAYS` μέρες (`backend/app/autocomplete.py`) | `DELIVERED` → `COMPLETED` |
| 5β | Αγοραστής | Αναφέρει πρόβλημα πριν την ολοκλήρωση. Η αυτόματη ολοκλήρωση σταματά | `DISPUTED` |
| 6 | Αγοραστής | Βάζει 1–5 αστέρια και σχόλιο. Ο πωλητής μπορεί να απαντήσει μία φορά | |

- **Μεταφορικά:** σταθερά 50 € ανά δέμα, δηλαδή ανά πωλητή σε κάθε παραγγελία.
- **Προμήθεια:** 0% (`DEFAULT_SHIPPING_AMOUNT` και `DEFAULT_COMMISSION_AMOUNT` στο `backend/app/main.py`). Η εφαρμογή διαβάζει τις τιμές από το `/pricing`, οπότε αλλάζουν χωρίς νέα έκδοση.
- **Ειδοποιήσεις:** ο πωλητής παίρνει push για κάθε νέα παραγγελία (`backend/app/push.py`).

### Courier

Οι courier δουλεύουν από τον browser του κινητού τους, χωρίς εφαρμογή (`backend/app/courier.py`).

| Σελίδα | Τι κάνει |
|---|---|
| `/courier/login` | Σύνδεση με email και κωδικό |
| `/courier` | «Οι μεταφορές μου»: τα δέματα που έχει παραλάβει, με τα στοιχεία του παραλήπτη |
| `/courier/shipments/<id>` | Ένα δέμα, με το QR παράδοσης και το κουμπί «Παραδόθηκε» |
| `/c/<κωδικός>` | Η σελίδα παραλαβής που ανοίγει όταν σκανάρει το QR του παραγωγού |

- **Λογαριασμοί:** τους φτιάχνει μόνο ο διαχειριστής, με το `scripts/courier_admin.py`. Ένας courier αντιστοιχεί σε κάθε περιφερειακή ενότητα.
- **Σύνδεση:** η συνεδρία κρατιέται σε HttpOnly cookie, με δικό της κλειδί, ξεχωριστό από τα tokens της εφαρμογής.

### Ασφάλεια

- **Κωδικοί:** αποθηκεύονται με bcrypt, έως 128 χαρακτήρες.
- **Όριο προσπαθειών,** σε παράθυρο 15 λεπτών (`backend/app/ratelimit.py`). Το μέτρημα κρατιέται στη βάση:
  - σύνδεση: 5 ανά email και 30 ανά IP;
  - εγγραφή: 10 ανά IP;
  - επαναφορά κωδικού: 10 ανά IP;
  - έλεγχος τρέχοντος κωδικού: 5 ανά χρήστη.
- **Tokens:** ακυρώνονται όταν αλλάζει ο κωδικός (`users.tokens_valid_after`).
- **Βάση και S3:** ανοίγουν μόνο στο `127.0.0.1`. Το S3 θέλει κλειδιά.
- **Production:** δεν ξεκινά με αδύναμο κλειδί και δεν δείχνει το `/docs`.

---

## Διαχείριση

Δεν υπάρχει ακόμα πίνακας διαχείρισης. Η διαχείριση γίνεται με scripts μέσα στο container:

```bash
# Courier
docker exec -it farm_b2b_api python scripts/courier_admin.py list
docker exec -it farm_b2b_api python scripts/courier_admin.py create --name "Όνομα" --email x@example.com --phone 69... --area Αιτωλοακαρνανία
docker exec -it farm_b2b_api python scripts/courier_admin.py reset-password --email x@example.com
docker exec -it farm_b2b_api python scripts/courier_admin.py deactivate --email x@example.com
docker exec -it farm_b2b_api python scripts/courier_admin.py seed-test-areas    # ένας δοκιμαστικός courier ανά περιοχή
docker exec -it farm_b2b_api python scripts/courier_admin.py assign-pending     # δίνει τα δέματα που περιμένουν στον courier της περιοχής

# Επαληθεύσεις «Σε έλεγχο»
docker exec -it farm_b2b_api python scripts/verification_admin.py list
docker exec -it farm_b2b_api python scripts/verification_admin.py approve --email x@example.com
docker exec -it farm_b2b_api python scripts/verification_admin.py reject --email x@example.com --reason "..."
docker exec -it farm_b2b_api python scripts/verification_admin.py unverify --email x@example.com
```

Οι κωδικοί που βγάζουν το `create` και το `reset-password` εμφανίζονται μία φορά και δεν αποθηκεύονται πουθενά.

Οι προβληματικές παραγγελίες (`DISPUTED`) δεν λύνονται ακόμα από πουθενά.

---

## Αλλαγές στη βάση

Το `create_all` φτιάχνει μόνο **νέους πίνακες**. Μια νέα στήλη σε υπάρχοντα πίνακα θέλει `ALTER TABLE` με το χέρι:

```bash
docker exec farm_b2b_db psql -U <POSTGRES_USER> -d <POSTGRES_DB> -c "ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...;"
```

Όσα έχουν γίνει μέχρι τώρα:
- `users.tokens_valid_after`;
- `users.seller_type`;
- `farms.area_stremmata`;
- `products.certifications`;
- `backend/scripts/001_add_shipment_status_accepted.sql`.

Πριν το ανέβασμα σε server πρέπει να μπει κανονικό σύστημα migrations, π.χ. Alembic.

---

## Εικονίδια προϊόντων και κατηγοριών

1. Το prompt κάθε προϊόντος ή κατηγορίας βρίσκεται στο `design/product-icons/PROMPTS.md`. Η εικόνα βγαίνει από το Gemini, σε στυλ Apple iOS emoji, με λευκό φόντο.
2. Η εικόνα αποθηκεύεται στο **`design/product-icons/`**, με το όνομα αρχείου του `README.md` εκεί (π.χ. `portokalia.jpeg`, `kategoria_lachanika.jpeg`).
3. Μετά τρέχει το script:

   ```bash
   .venv/bin/python design/product-icons/process_icons.py
   ```

   Το script κάνει τα εξής:
   - αφαιρεί το λευκό φόντο;
   - κεντράρει την εικόνα και τη φέρνει σε 256×256 PNG;
   - τη σώζει στο `mobile/assets/products/` ή στο `mobile/assets/categories/`;
   - ξαναγράφει τα `mobile/src/data/productImages.ts` και `categoryImages.ts`.
4. Όσα προϊόντα ή κατηγορίες δεν έχουν εικόνα δείχνουν emoji.

Οι αρχικές εικόνες (`.jpeg`) δεν μπαίνουν στο git.

---

## Έλεγχοι πριν από κάθε αλλαγή

```bash
cd mobile
npx tsc --noEmit                 # τύποι
npx expo lint <αρχεία>           # lint
curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:8081/index.bundle?platform=ios&dev=true&minify=false"   # χτίζεται η εφαρμογή; (200)
```

Backend:

```bash
poetry run pytest backend/tests   # θέλει το API να τρέχει στο localhost:8000
```

Τα tests του `backend/tests/` καλούν το API που τρέχει και γράφουν πραγματικά δεδομένα. Για γρήγορους ελέγχους χωρίς ίχνη στη βάση, χρησιμοποίησε `TestClient` μέσα σε transaction που ακυρώνεται στο τέλος (`Session(bind=conn, join_transaction_mode="create_savepoint")` και `app.dependency_overrides[get_db]`).

---

## Δομή κώδικα

```
backend/app/
  main.py            API: λογαριασμός, κτήματα, προϊόντα, σοδειές, κατάλογος, παραγγελίες, αποστολές, αξιολογήσεις
  models.py          Πίνακες (SQLAlchemy)
  schemas.py         Μορφή αιτημάτων/απαντήσεων (Pydantic), λίστα πιστοποιήσεων
  auth.py            JWT, κωδικοί, ακύρωση tokens
  account.py         Αλλαγή/επαναφορά κωδικού, διαγραφή λογαριασμού
  verification.py    Επαλήθευση ΑΦΜ και όριο πωλήσεων
  aade.py            Κλήση στο μητρώο της ΑΑΔΕ (ή προσομοίωση)
  courier.py         Σελίδες web των courier
  autocomplete.py    Αυτόματη ολοκλήρωση παραγγελιών
  harvest_seasons.py Σεζόν και αριθμοί παρτίδας
  reviews.py         Αξιολογήσεις και απαντήσεις πωλητή
  push.py            Push notifications μέσω Expo
  mailer.py          Email μέσω SMTP (ή στο log)
  ratelimit.py       Όριο προσπαθειών
  greece_areas.py    Οι περιοχές (μία ανά courier)
backend/scripts/     courier_admin.py, verification_admin.py, SQL αλλαγές

mobile/
  App.tsx            Πλοήγηση (stack) και οθόνες
  src/api/client.ts  Όλες οι κλήσεις στο API, token στο SecureStore
  src/screens/       buyer/, farmer/, account/, onboarding/, shared/
  src/components/    Κοινά κομμάτια: σήματα, QR, modals, dropdowns
  src/data/          Κατηγορίες, προϊόντα, ποικιλίες, περιοχές, δήμοι, πιστοποιήσεις, εικονίδια
  src/i18n/          Κείμενα ελληνικά/αγγλικά
  src/cart/          Καλάθι
  src/navigation/    Κάτω μπάρα (tabs)
  src/theme/         Χρώματα και στρογγυλέματα
```

Στο `mobile/` χρησιμοποίησε πάντα τα `Text` και `TextInput` από το `src/components/FixedText.tsx`. Περιορίζουν τη μεγέθυνση κειμένου του κινητού στο 1,2×, ώστε να μη χαλάει η διάταξη.

---

## Τι μένει πριν το launch

| Θέμα | Κατάσταση |
|---|---|
| Ανέβασμα σε server με HTTPS, backups, migrations, builds μέσω EAS | Δεν έχει γίνει. Τώρα όλα τρέχουν μόνο στο Mac και στο τοπικό Wi-Fi |
| Πραγματικές πληρωμές (πρόταση: Viva με IRIS) | Δεν έχει γίνει. Η «δέσμευση» είναι μόνο κατάσταση της παραγγελίας |
| Κωδικοί ΑΑΔΕ | Θέλουν πρώτα έναρξη επιχείρησης |
| Πίνακας διαχείρισης (επαληθεύσεις, προβλήματα παραγγελιών, courier, χρήστες) | Δεν έχει γίνει. Υπάρχουν μόνο τα scripts |
| Ακυρώσεις παραγγελιών με επιστροφή των kg στη σοδειά | Δεν έχει γίνει |
| Μεταφορικά ανά kg και προμήθεια 8% | Σήμερα 50 € σταθερά και 0% |
| SMTP, domain, όροι χρήσης και πολιτική απορρήτου | Δεν έχει γίνει |
| Καταγραφή σφαλμάτων (Sentry) | Δεν έχει γίνει |
| Φωτογραφία πιστοποιητικού για το «Βιολογικό» | Ιδέα, δεν έχει γίνει |
