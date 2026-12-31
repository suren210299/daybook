"""Totals and CSV export. Plain functions, no network, easy to test."""
import csv
import io
from collections import defaultdict
from decimal import Decimal


def summarise(expenses: list[dict], budget) -> dict:
    by_day: dict = defaultdict(Decimal)
    by_category: dict = defaultdict(Decimal)
    for e in expenses:
        amount = Decimal(str(e["amount"]))
        by_day[e["spent_on"]] += amount
        by_category[e["category"]] += amount
    total = sum(by_day.values(), Decimal(0))
    return {
        "total": total,
        "by_day": dict(by_day),
        "by_category": [
            {"category": name, "total": value}
            for name, value in sorted(by_category.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        "budget": budget,
        "left": None if budget is None else Decimal(str(budget)) - total,
    }


def _safe(text: str) -> str:
    """Stop spreadsheets from running a note such as '=HYPERLINK(...)' as a formula."""
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def to_csv(expenses: list[dict], currency: str) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Date", "Category", "Note", "Amount", "Currency"])
    for e in expenses:
        amount = f"{Decimal(str(e['amount'])):.2f}"
        writer.writerow([e["spent_on"], _safe(e["category"]), _safe(e["note"]), amount, currency])
    return "\ufeff" + out.getvalue()  # the mark lets Excel read accents correctly
