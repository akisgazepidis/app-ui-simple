from backend.app import main  # άλλαξε σε backend.main αν χρειάζεται
for r in main.routes:
    path = getattr(r, "path", "")
    methods = sorted(getattr(r, "methods", []) or [])
    if "bid" in path or "batch" in path:
        print(f"{','.join(methods):15} {path}")