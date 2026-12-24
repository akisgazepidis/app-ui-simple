"""Quality classes and size per product, from the EU marketing standards (Reg. (EU) 2023/2429, Annex I Part B).

Rule decided by the owner: for every product follow the EU standard; where the EU has none, the Greek one;
where neither exists, the product is listed for the owner to decide. Only products that have a specific EU
standard are here. Every other product keeps the old A/B/C grade until decided.

`check` says how well the entry was verified:
  "primary": the classes and the size rule were read in the standard itself (see `source`).
  "secondary": the rule was read in a consolidated copy of the standard, not in the official annex PDF.
  "listed":  the product is in the EU list of specific standards, but its rule is still to be read.
Entries with check="listed" have size_kind=None: no size is asked until the rule is verified.
"""

# International standards (UNECE FFV, Codex) are the third choice after the EU and Greek ones; the owner approved
# using them where they exist (they match the EU ones). Entries with "level": "unece" were read in the UNECE text.
UNECE_FFV = "https://unece.org/sites/default/files/2023-12/{}.pdf"  # some files sit in 2024-03 (fixed per entry)

EU_REGULATION = "https://eur-lex.europa.eu/eli/reg_del/2023/2429/oj/eng"
ANNEX = "https://webgate.ec.europa.eu/reqs2/public/v2/requirement/auxi/eu/32023R2429_mktfrveg_annex_1b_{}.pdf"

from app.size_ranges import size_ranges_for

CLASSES = ("EXTRA", "CLASS_I", "CLASS_II")
# Old A/B/C grade kept in step, so every screen that still reads it keeps working.
LEGACY_GRADE = {"EXTRA": "GRADE_A", "CLASS_I": "GRADE_B", "CLASS_II": "GRADE_C"}

_LISTED = {"check": "listed", "size_kind": None, "source": EU_REGULATION}
# The consolidated citrus text (same Annex I Part 2 content) hosted by an Irish paying agency; the official
# annex PDF for citrus could not be fetched, so the minimum sizes below are to be matched against the Official Journal.
CITRUS_SOURCE = "https://www.ruralpayments.org/media/resources/Marketing---EU-Standard---Citrus-fruit.pdf"

STANDARDS: dict[str, dict] = {
    "Μήλα": {
        "check": "primary", "source": ANNEX.format("apples"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_note": "Ελάχιστο 60 mm ή 90 g (50 mm ή 70 g αν Brix ≥ 10,5)",
    },
    "Αχλάδια": {
        "check": "primary", "source": ANNEX.format("pears"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_note": "Ελάχιστο: μεγαλόκαρπες 60/55/55 mm ή 130/110/110 g (Έξτρα/Ι/ΙΙ), άλλες ποικιλίες 55/50/45 mm ή 110/100/75 g· οι θερινές εξαιρούνται",
    },
    "Ροδάκινα": {
        "check": "primary", "source": ANNEX.format("peaches"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_note": "Ελάχιστο: Έξτρα 56 mm ή 85 g, Ι και ΙΙ 51 mm ή 65 g· κωδικοί μεγέθους D έως AAAA",
    },
    "Νεκταρίνια": {
        "check": "primary", "source": ANNEX.format("peaches"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_note": "Ελάχιστο: Έξτρα 56 mm ή 85 g, Ι και ΙΙ 51 mm ή 65 g· κωδικοί μεγέθους D έως AAAA",
    },
    "Φράουλες": {
        "check": "primary", "source": ANNEX.format("strawberries"),
        "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος: Έξτρα 25 mm, Ι και ΙΙ 18 mm",
    },
    "Σταφύλια": {
        "check": "primary", "source": ANNEX.format("grapes"),
        "size_kind": "bunch_weight_g",
        "size_note": "Βάρος τσαμπιού: ελάχιστο 75 g για Έξτρα και Ι (καμία απαίτηση για ΙΙ)",
    },
    "Πιπεριές": {
        "check": "primary", "source": ANNEX.format("sweet_peppers"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_note": "Διάμετρος ή βάρος, χωρίς ελάχιστο· μόνο όριο διαφοράς μεγέθους στη συσκευασία",
    },
    "Ντομάτες": {
        "check": "primary", "source": ANNEX.format("tomatoes"),
        "size_kind": "diameter_mm",
        "size_codes": {"0": "≤20", "1": ">20–25", "2": ">25–30", "3": ">30–35", "4": ">35–40", "5": ">40–47",
                       "6": ">47–57", "7": ">57–67", "8": ">67–82", "9": ">82–102", "10": ">102"},
        "size_note": "Διάμετρος ή κωδικός μεγέθους 0–10, χωρίς ελάχιστο",
    },
    "Ακτινίδια": {
        "check": "primary", "source": ANNEX.format("kiwis"),
        "size_kind": "weight_g",
        "size_note": "Ελάχιστο βάρος: Έξτρα 90 g, Κατηγορία Ι 70 g, Κατηγορία ΙΙ 65 g",
    },
    # Lettuce and endives have only TWO classes (I and II); size is the weight of one unit, no minimum.
    "Μαρούλι": {
        "check": "primary", "source": ANNEX.format("lettuces"),
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": "unit_weight_g",
        "size_note": "Βάρος τεμαχίου, χωρίς ελάχιστο· μόνο όριο διαφοράς μεγέθους στη συσκευασία",
    },
    # Citrus: three classes, size by equatorial diameter. Minimums from the consolidated text (see CITRUS_SOURCE).
    "Πορτοκάλια": {
        "check": "secondary", "source": CITRUS_SOURCE, "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος 53 mm",
    },
    "Λεμόνια": {
        "check": "secondary", "source": CITRUS_SOURCE, "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος 45 mm",
    },
    "Μανταρίνια": {
        "check": "secondary", "source": CITRUS_SOURCE, "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος 45 mm (κλημεντίνες 35 mm)",
    },
    # Grapefruit is named in the 2023 citrus standard but is not in the consolidated text that was read.
    # --- UNECE standards (read in the standard's own text, 2023 editions) ---
    "Αγγούρια": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV15_Cucumbers_2023_e"),
        "size_kind": "weight_g_or_length_diameter",
        "size_note": "Βάρος ή μήκος και διάμετρος, χωρίς ελάχιστο· διαφορά βάρους στη συσκευασία έως 150 g (μικρότερο ≥ 400 g) ή 100 g (180–400 g), διαφορά μήκους έως 5 cm",
    },
    "Κρεμμύδια": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV-25_Onions_2023_e"),
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": "diameter_mm",
        "size_note": "Μέγιστη διάμετρος στον ισημερινό, ελάχιστη 10 mm· διαφορά στη συσκευασία έως 15 mm (μικρότερο < 40 mm), 20 mm (40–55 mm), 30 mm (≥ 55 mm)",
    },
    # The potato standard has NO quality classes (only minimum requirements and sizes): the old A/B/C grade stays.
    "Πατάτες": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV52_EarlyandWarePotatoes_2023_e"),
        "classes": [],
        "size_kind": "mesh_mm",
        "size_note": "Τετράγωνο κόσκινο: ελάχιστο 28×28 mm (πρώιμες), 35×35 mm (κανονικές), 30×30 mm (μακρόστενες)· μέγιστο 80×80 mm (75×75 για μακρόστενες)",
    },
    "Καρπούζια": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV37_Watermelons_2023_e"),
        "size_kind": "unit_weight_kg",
        "size_note": "Βάρος τεμαχίου, χωρίς ελάχιστο· διαφορά στη συσκευασία έως 2 kg (3,5 kg αν το ελαφρύτερο ξεπερνά τα 6 kg)· ελάχιστο 8° Brix",
    },
    # Melons have only TWO classes (I and II).
    "Πεπόνια": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV-23_Melons_2023_e").replace("2023-12", "2024-03"),
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": "weight_g_or_diameter_cm",
        "size_note": "Ελάχιστο: Charentais, Galia, Ogen 250 g ή 7,5 cm· άλλα 300 g ή 8 cm· ελάχιστο 8° Brix (10° για Charentais)",
    },
    "Ρόδια": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV-64_Pomegranates_2023_e"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_codes": {"A": "≥81 mm ή ≥501 g", "B": "71–80 mm ή 401–500 g", "C": "61–70 mm ή 301–400 g",
                       "D": "51–60 mm ή 201–300 g", "E": "40–50 mm ή ≤200 g"},
        "size_note": "Διάμετρος, βάρος ή κωδικός μεγέθους A–E (προαιρετικό για την Κατηγορία ΙΙ)",
    },
    "Σκόρδα": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV-18_Garlic_2023_e").replace("2023-12", "2024-03"),
        "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος: Έξτρα 45 mm, Ι και ΙΙ 30 mm· διαφορά στη συσκευασία έως 15 mm (μικρότερο < 40 mm) ή 20 mm",
    },
    "Καρότα": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV10_Carrots_2023_e"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_note": "Ελάχιστο: πρώιμα/μικρόριζα 10 mm ή 8 g, κανονικά 20 mm ή 50 g· μέγιστο για Έξτρα 40–45 mm ή 150–200 g· διαφορά στη συσκευασία έως 20 mm ή 150 g (Έξτρα), 30 mm ή 200 g (Ι)",
    },
    "Κολοκυθάκια": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV-41_Courgettes_2024_e").replace("2023-12", "2025-02"),
        "size_kind": "length_cm_or_weight_g",
        "size_note": "Ελάχιστο 7 cm μήκος ή 50 g· ομοιομορφία υποχρεωτική στις Έξτρα και Ι (διαφορά έως 7 cm / 14 cm ή 50 g / 100 g)",
    },
    "Μελιτζάνες": {
        "check": "primary", "level": "unece", "source": UNECE_FFV.format("FFV-05_Aubergines_2023_e").replace("2023-12", "2024-03"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_note": "Διάμετρος, βάρος ή αριθμός τεμαχίων, χωρίς ελάχιστο· διαφορά στη συσκευασία έως 20 mm (επιμήκεις) ή 25 mm (στρογγυλές)",
    },
    # In-shell walnuts (UNECE DDP-01, 2025): sizing mandatory for Extra and I, optional for II.
    "Καρύδια": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2025-11/DDP-01-InshellWalnuts_2025_E_4_0.pdf",
        "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος 26 mm (Έξτρα και Ι), 24 mm (ΙΙ)· ομοιομορφία έως 2 mm διαφορά",
    },
    "Κεράσια": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2023-12/FFV-13_Cherries_2023_e.pdf",
        "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος: Έξτρα 22 mm (Picota 20 mm), Ι και ΙΙ 17 mm",
    },
    "Βερίκοκα": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2023-12/FFV02_Apricots_2023_e.pdf",
        "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος 30 mm· διαφορά στη συσκευασία έως 5 mm (Έξτρα) ή 10 mm (Ι, ΙΙ)",
    },
    "Δαμάσκηνα": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2024-03/FFV-29_Plums_2023_e.pdf",
        "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος (Έξτρα και Ι / ΙΙ): μεγαλόκαρπες 35/30 mm, άλλες 28/25 mm, μιραμπέλ και damsons 20/17 mm· διαφορά στην Έξτρα έως 10 mm",
    },
    "Σύκα": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2023-12/FFV17FreshFigs_2023_e.pdf",
        "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος 40 mm (ή αριθμός τεμαχίων)· διαφορά στη συσκευασία έως 5 mm (σε σειρές) ή 10 mm (χύμα)",
    },
    "Κάστανα": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2023-12/FFV-39_Sweet_Chestnuts_2023_e.pdf",
        "size_kind": "diameter_mm_or_count_per_kg",
        "size_note": "Ελάχιστο: 125 τεμάχια ανά kg ή διάμετρος 20 mm",
    },
    "Κουνουπίδι": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2023-12/FFV11_Cauliflowers_2023_e.pdf",
        "size_kind": "diameter_mm",
        "size_note": "Μέγιστη διάμετρος κεφαλής, χωρίς ελάχιστο· διαφορά στη συσκευασία έως 4 cm",
    },
    # Leeks have only TWO classes (I and II).
    "Πράσα": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2024-03/FFV-21_Leeks_2023_e.pdf",
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": "diameter_mm",
        "size_note": "Διάμετρος στη μέση του λευκού μέρους, χωρίς ελάχιστο· ο μεγαλύτερος έως διπλάσιος του μικρότερου στη δέσμη",
    },
    # Headed cabbages, broccoli, peas and leafy vegetables have only TWO classes (I and II).
    "Λάχανο": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2025-02/FFV-09_Headed_cabbages_2024_e.pdf",
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": "unit_weight_kg",
        "size_note": "Βάρος κεφαλής· ο βαρύτερος έως διπλάσιος του ελαφρύτερου στη συσκευασία (ή διαφορά έως 1 kg αν ο βαρύτερος ≤ 2 kg)· καμία κεφαλή κάτω από 300 g (πρώιμα) ή 400 g",
    },
    "Μπρόκολο": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2023-12/FFV-48_Broccoli_2023_e.pdf",
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": "diameter_mm",
        "size_note": "Διάμετρος κεφαλής (ελάχιστο 6 cm) ή του κεντρικού μίσχου (ελάχιστο 8 mm)· ύψος έως 20 cm· διαφορά στη συσκευασία έως 4 ή 8 cm (κεφαλή) ή 20 mm (μίσχος)",
    },
    "Αρακάς": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2025-11/FFV_27_Peas_2025_E.pdf",
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": None,
        "size_note": "Το πρότυπο δεν έχει απαίτηση μεγέθους",
    },
    "Σπανάκι": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2024-12/FFV-58_Leafy-vegetables_2024_e.pdf",
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": None,
        "size_note": "Το πρότυπο φυλλωδών λαχανικών δεν έχει απαίτηση μεγέθους",
    },
    "Ρόκα": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2024-12/FFV-58_Leafy-vegetables_2024_e.pdf",
        "classes": ["CLASS_I", "CLASS_II"],
        "size_kind": None,
        "size_note": "Το πρότυπο φυλλωδών λαχανικών δεν έχει απαίτηση μεγέθους",
    },
    # Nuts in the shell (the app takes only in-shell nuts): three classes.
    "Φουντούκια": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2025-12/DDP-03-Inshellhazelnuts_2025_E.pdf",
        "size_kind": "diameter_mm",
        "size_note": "Ελάχιστη διάμετρος 12 mm· υποχρεωτικό μέγεθος για Έξτρα και Ι, προαιρετικό για ΙΙ· διαφορά έως 3 mm",
    },
    "Αμύγδαλα": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2025-07/DDP-18_Inshell_almonds_2024_e.pdf",
        "size_kind": "count_per_kg",
        "size_note": "Το μέγεθος είναι προαιρετικό· αν δηλωθεί, με αριθμό τεμαχίων ανά 1.000 g· δηλώνεται και ο τύπος κελύφους (μαλακό/ημίσκληρο ή σκληρό)",
    },
    "Φιστίκια": {
        "check": "primary", "level": "unece", "source": "https://unece.org/sites/default/files/2026-12/DDP-09%20Pistachio%20nuts_ECE%20CTCS%20WP.7%202026%2012%20ENG.pdf",
        "size_kind": "count_per_100g",
        "size_note": "Αριθμός τεμαχίων ανά 100 g (π.χ. <71, 71–85, 85–99, 99–113, >113) ή κόσκινο· υποχρεωτικό για Έξτρα και Ι",
    },
    "Γκρέιπφρουτ": {**_LISTED, "size_note": "Κανόνας μεγέθους προς επιβεβαίωση"},
    # Table olives have no EU or UNECE standard: the International Olive Council trade standard applies
    # (decision 24/12). Categories Extra, First, Second; size by number of fruits per kg (section 2.5).
    "Ελιές": {
        "check": "primary", "level": "ioc",
        "source": "https://www.internationaloliveoil.org/wp-content/uploads/2019/11/COI-OT-NC1-2004-Eng.pdf",
        "size_kind": "count_per_kg",
        "size_note": "Αριθμός καρπών ανά κιλό (πρότυπο IOC)· λιγότεροι καρποί = μεγαλύτερη ελιά",
    },
}


def standard_for(product_name: str) -> dict | None:
    key = product_name.strip().casefold()
    for name, spec in STANDARDS.items():
        if name.casefold() == key:
            # `classes` in spec overrides; the size ranges come from app/size_ranges.py.
            return {"product": name, "classes": list(CLASSES), **spec, **size_ranges_for(name)}
    return None
