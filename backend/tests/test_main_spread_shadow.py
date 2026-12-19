from datetime import datetime, timezone
from types import SimpleNamespace

from app.services.main_spread_shadow import summary


def test_prospective_impact_preserves_pending_and_ignores_older_entry_exits():
    at = datetime.now(timezone.utc)
    def row(kind, pid, bid=None, ask=None, pnl=0):
        return kind, pid, "SPY", "contract", at, bid, ask, pnl

    events = [row("EXIT", 1, pnl=200), row("ENTRY", 2, .95, 1.05),
              row("ENTRY", 3, .96, 1.04), row("ENTRY", 4, .47, .53),
              row("ENTRY", 5, .47, .53), row("ENTRY", 6, .47, .53),
              row("EXIT", 2, pnl=-700), row("EXIT", 3, pnl=200),
              row("EXIT", 4, pnl=300), row("MANUAL_WRITE_OFF", 6, pnl=-500)]
    result = summary(SimpleNamespace(execute=lambda stmt: events))
    assert result["entries"] == 5
    assert [r["id"] for r in result["flagged"]] == [6, 5, 4, 2]
    assert [r["status"] for r in result["flagged"]] == ["Manual write-off", "Pending", "Closed", "Closed"]
    assert (result["saved_cents"], result["missed_cents"]) == (700, 300)


def test_unknown_closed_spread_is_counted_on_eastern_exit_day():
    at = datetime(2026, 12, 19, 0, 10, tzinfo=timezone.utc)
    rows = [(kind, 2, "SPY", "contract", at, None, None, 800) for kind in ("ENTRY", "EXIT")]
    assert summary(SimpleNamespace(execute=lambda stmt: rows))["unknown_closes"] == {"2026-12-18": 1}
