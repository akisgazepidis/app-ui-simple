"""Quality classes and size per product, from the EU marketing standards (Reg. (EU) 2023/2429, Annex I Part B).

Rule decided by the owner: for every product follow the EU standard; where the EU has none, the Greek one;
where neither exists, the product is listed for the owner to decide. Only products that have a specific EU
standard are here. Every other product keeps the old A/B/C grade until decided.

`check` says how well the entry was verified:
  "primary": the classes and the size rule were read in the standard itself (see `source`).
  "listed":  the product is in the EU list of specific standards, but its size rule is still to be read.
Entries with check="listed" have size_kind=None: no size is asked until the rule is verified.
"""

EU_REGULATION = "https://eur-lex.europa.eu/eli/reg_del/2023/2429/oj/eng"
ANNEX = "https://webgate.ec.europa.eu/reqs2/public/v2/requirement/auxi/eu/32023R2429_mktfrveg_annex_1b_{}.pdf"

CLASSES = ("EXTRA", "CLASS_I", "CLASS_II")
# Old A/B/C grade kept in step, so every screen that still reads it keeps working.
LEGACY_GRADE = {"EXTRA": "GRADE_A", "CLASS_I": "GRADE_B", "CLASS_II": "GRADE_C"}

_LISTED = {"check": "listed", "size_kind": None, "source": EU_REGULATION}

STANDARDS: dict[str, dict] = {
    "Μήλα": {
        "check": "primary", "source": ANNEX.format("apples"),
        "size_kind": "diameter_mm_or_weight_g",
        "size_note": "Ελάχιστο 60 mm ή 90 g (50 mm ή 70 g αν Brix ≥ 10,5)",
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
    # Citrus: the classes are in the standard; the minimum sizes are still to be read from the Annex.
    "Πορτοκάλια": {**_LISTED, "size_kind": None, "size_note": "Μέγεθος (mm) προς επιβεβαίωση"},
    "Λεμόνια": {**_LISTED, "size_note": "Μέγεθος (mm) προς επιβεβαίωση"},
    "Μανταρίνια": {**_LISTED, "size_note": "Μέγεθος (mm) προς επιβεβαίωση"},
    "Γκρέιπφρουτ": {**_LISTED, "size_note": "Μέγεθος (mm) προς επιβεβαίωση"},
    "Αχλάδια": dict(_LISTED),
    "Ροδάκινα": dict(_LISTED),
    "Νεκταρίνια": dict(_LISTED),
    "Φράουλες": dict(_LISTED),
    "Σταφύλια": dict(_LISTED),
    "Πιπεριές": dict(_LISTED),
    "Μαρούλι": dict(_LISTED),
}


def standard_for(product_name: str) -> dict | None:
    key = product_name.strip().casefold()
    for name, spec in STANDARDS.items():
        if name.casefold() == key:
            return {"product": name, "classes": list(CLASSES), **spec}
    return None
