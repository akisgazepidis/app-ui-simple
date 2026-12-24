"""Size ranges the seller chooses from, per product (proposal 24/12, to be reviewed with the owner).

The EU standards set a minimum size and how much sizes may differ within one package; they do
not set the ranges themselves. These ranges start at the standard's minimum and are no wider than
its uniformity rule allows for the strictest class, so one list serves every class.
Each list is recorded in the Root2Table doc «ποιότητες ανά προϊόν», where the owner corrects it.

`unsized` lists the classes the standard lets go without a declared size (mixed sizes).
Products without an entry ask for no size.
"""

# Sizes counted in fruits end in " /kg" or " /100 g"; the app shows them under «Καρποί/kg» or «Καρποί/100 g».
SIZE_RANGES: dict[str, dict] = {
    # Table olives, IOC trade standard scale (fruits per kg); above 410 the standard steps by 50.
    "Ελιές": {
        "ranges": ["60–70 /kg", "71–80 /kg", "81–90 /kg", "91–100 /kg", "101–110 /kg", "111–120 /kg", "121–140 /kg", "141–160 /kg", "161–180 /kg", "181–200 /kg", "201–230 /kg", "231–260 /kg", "261–290 /kg", "291–320 /kg", "321–350 /kg", "351–380 /kg", "381–410 /kg", "411+ /kg"],
    },
    "Μήλα": {
        "ranges": ["60–65 mm", "65–70 mm", "70–75 mm", "75–80 mm", "80–85 mm", "85+ mm"],
        # Class II packed loose: no uniformity requirement.
        "unsized": ["CLASS_II"],
    },
    "Αχλάδια": {
        "ranges": ["45–50 mm", "50–55 mm", "55–60 mm", "60–65 mm", "65–70 mm", "70–75 mm", "75+ mm"],
        "unsized": ["CLASS_II"],
    },
    # Size codes of the standard (D to AAAA).
    "Ροδάκινα": {
        "ranges": ["D 51–56 mm", "C 56–61 mm", "B 61–67 mm", "A 67–73 mm", "AA 73–80 mm",
                   "AAA 80–90 mm", "AAAA 90+ mm"],
    },
    "Νεκταρίνια": {
        "ranges": ["D 51–56 mm", "C 56–61 mm", "B 61–67 mm", "A 67–73 mm", "AA 73–80 mm",
                   "AAA 80–90 mm", "AAAA 90+ mm"],
    },
    "Φράουλες": {"ranges": ["18–25 mm", "25–30 mm", "30–35 mm", "35+ mm"]},
    "Σταφύλια": {
        "ranges": ["75–200 g τσαμπί", "200–400 g τσαμπί", "400–600 g τσαμπί", "600+ g τσαμπί"],
        "unsized": ["CLASS_II"],
    },
    "Πιπεριές": {"ranges": ["40–50 mm", "50–60 mm", "60–70 mm", "70–80 mm", "80–90 mm", "90+ mm"]},
    "Ντομάτες": {
        "ranges": ["30–35 mm", "35–40 mm", "40–47 mm", "47–57 mm", "57–67 mm", "67–82 mm",
                   "82–102 mm", "102+ mm"],
    },
    "Ακτινίδια": {"ranges": ["65–80 g", "80–90 g", "90–100 g", "100–115 g", "115–130 g", "130+ g"]},
    "Μαρούλι": {"ranges": ["150–250 g", "250–400 g", "400–600 g", "600+ g"]},
    "Πορτοκάλια": {"ranges": ["53–60 mm", "60–67 mm", "67–73 mm", "73–80 mm", "80–87 mm", "87+ mm"]},
    "Λεμόνια": {"ranges": ["45–53 mm", "53–58 mm", "58–63 mm", "63–68 mm", "68+ mm"]},
    "Μανταρίνια": {
        "ranges": ["35–45 mm (κλημεντίνες)", "45–50 mm", "50–55 mm", "55–60 mm", "60–65 mm", "65+ mm"],
    },
    "Αγγούρια": {"ranges": ["180–280 g", "280–400 g", "400–550 g", "550+ g"]},
    "Κρεμμύδια": {"ranges": ["10–25 mm", "25–40 mm", "40–60 mm", "60–80 mm", "80+ mm"]},
    "Πατάτες": {
        "ranges": ["28–35 mm (πρώιμες)", "35–45 mm", "45–55 mm", "55–65 mm", "65–80 mm"],
    },
    "Καρπούζια": {"ranges": ["2–4 kg", "4–6 kg", "6–9,5 kg", "9,5–13 kg", "13+ kg"]},
    "Πεπόνια": {"ranges": ["250–700 g", "700–1.100 g", "1.100–1.500 g", "1.500–2.000 g", "2.000+ g"]},
    "Ρόδια": {
        "ranges": ["200–250 g", "250–300 g", "300–400 g", "400–500 g", "500+ g"],
        "unsized": ["CLASS_II"],
    },
    "Σκόρδα": {"ranges": ["30–40 mm", "40–50 mm", "50–60 mm", "60–70 mm", "70+ mm"]},
    "Καρότα": {"ranges": ["10–20 mm (πρώιμα)", "20–30 mm", "30–40 mm", "40–50 mm", "50+ mm"]},
    "Κολοκυθάκια": {"ranges": ["7–14 cm", "14–21 cm", "21–30 cm", "30+ cm"], "unsized": ["CLASS_II"]},
    "Μελιτζάνες": {"ranges": ["40–60 mm", "60–80 mm", "80–100 mm", "100+ mm"]},
    "Καρύδια": {
        "ranges": ["24–26 mm", "26–28 mm", "28–30 mm", "30–32 mm", "32–34 mm", "34+ mm"],
    },
    "Κεράσια": {
        "ranges": ["17–20 mm", "20–22 mm", "22–24 mm", "24–26 mm", "26–28 mm", "28–30 mm", "30+ mm"],
    },
    "Βερίκοκα": {"ranges": ["30–35 mm", "35–40 mm", "40–45 mm", "45–50 mm", "50+ mm"]},
    "Δαμάσκηνα": {
        "ranges": ["17–25 mm", "25–30 mm", "30–35 mm", "35–40 mm", "40–45 mm", "45+ mm"],
    },
    "Σύκα": {"ranges": ["40–45 mm", "45–50 mm", "50–55 mm", "55–60 mm", "60+ mm"]},
    "Κάστανα": {
        "ranges": ["έως 60 τεμ./kg", "60–80 τεμ./kg", "80–100 τεμ./kg", "100–125 τεμ./kg"],
    },
    "Κουνουπίδι": {"ranges": ["8–12 cm", "12–16 cm", "16–20 cm", "20+ cm"]},
    "Πράσα": {"ranges": ["10–20 mm", "20–40 mm", "40+ mm"]},
    "Λάχανο": {"ranges": ["0,4–1 kg", "1–2 kg", "2–4 kg", "4+ kg"]},
    "Μπρόκολο": {"ranges": ["6–10 cm", "10–14 cm", "14–18 cm", "18+ cm"]},
    "Φουντούκια": {"ranges": ["12–15 mm", "15–18 mm", "18–21 mm", "21+ mm"], "unsized": ["CLASS_II"]},
    "Αμύγδαλα": {
        "ranges": ["έως 180 /kg", "181–220 /kg", "221–260 /kg", "261+ /kg"],
        "unsized": ["EXTRA", "CLASS_I", "CLASS_II"],
    },
    "Φιστίκια": {
        "ranges": ["κάτω από 71 /100 g", "71–85 /100 g", "85–99 /100 g",
                   "99–113 /100 g", "πάνω από 113 /100 g"],
        "unsized": ["CLASS_II"],
    },
}


def size_ranges_for(product: str) -> dict:
    """{"size_ranges": [...], "unsized_classes": [...]} for a product (empty lists when no size is asked)."""
    entry = SIZE_RANGES.get(product, {})
    return {"size_ranges": list(entry.get("ranges", [])), "unsized_classes": list(entry.get("unsized", []))}
