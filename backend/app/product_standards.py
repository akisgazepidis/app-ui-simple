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

EU_REGULATION = "https://eur-lex.europa.eu/eli/reg_del/2023/2429/oj/eng"
ANNEX = "https://webgate.ec.europa.eu/reqs2/public/v2/requirement/auxi/eu/32023R2429_mktfrveg_annex_1b_{}.pdf"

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
    "Γκρέιπφρουτ": {**_LISTED, "size_note": "Κανόνας μεγέθους προς επιβεβαίωση"},
}


def standard_for(product_name: str) -> dict | None:
    key = product_name.strip().casefold()
    for name, spec in STANDARDS.items():
        if name.casefold() == key:
            return {"product": name, "classes": list(CLASSES), **spec}  # `classes` in spec overrides
    return None
