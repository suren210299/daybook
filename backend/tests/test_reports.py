from decimal import Decimal

from app.reports import summarise, to_csv


def expense(amount, category="Groceries", day="2026-12-01", note=""):
    return {"spent_on": day, "amount": Decimal(amount), "category": category, "note": note}


def test_totals_are_exact_and_sorted():
    s = summarise([expense("0.10"), expense("0.20"), expense("5", "Fun", "2026-12-02")], Decimal("5"))
    assert s["total"] == Decimal("5.30")
    assert s["left"] == Decimal("-0.30")
    assert s["by_day"] == {"2026-12-01": Decimal("0.30"), "2026-12-02": Decimal("5")}
    assert [c["category"] for c in s["by_category"]] == ["Fun", "Groceries"]


def test_empty_month_without_budget():
    s = summarise([], None)
    assert s["total"] == 0 and s["left"] is None


def test_csv_neutralises_formulas():
    text = to_csv([expense("3.5", note="=1+1")], "USD")
    assert "'=1+1,3.50,USD" in text
