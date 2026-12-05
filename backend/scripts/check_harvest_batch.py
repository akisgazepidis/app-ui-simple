import inspect
from backend.app import main  # άλλαξε το module name αν το FastAPI app είναι αλλού, π.χ. backend.main

print([attr for attr in dir(main) if "Batch" in attr or "Farm" in attr or "Bid" in attr])