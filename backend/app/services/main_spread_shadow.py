"""Read the prospective spread comparison from the main account's immutable events."""
from collections import Counter
from decimal import Decimal

from app.services.market_calendar import NY
from app.services.option_research import utc

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ForwardPaperEvent

# Frozen at activation by the Main Mac spread report. An older entry's later
# exit cannot join the cohort.
ACCOUNT = "tasty-capacity-ten-v1"
START_EVENT_ID = 1501
STARTED_AT = "2026-12-15T18:35:31.897Z"


def summary(db: Session) -> dict:
    event = ForwardPaperEvent
    detail = event.detail
    rows = db.execute(select(
        event.kind, detail["position_id"].as_integer(), detail["ticker"].as_string(),
        detail["option_symbol"].as_string(), event.occurred_at,
        detail["entry_quote"]["bid"].as_float(), detail["entry_quote"]["ask"].as_float(),
        event.realized_cents,
    ).where(event.account_key == ACCOUNT, event.id > START_EVENT_ID,
            event.kind.in_(("ENTRY", "EXIT", "MANUAL_WRITE_OFF"))).order_by(event.id))
    entries: dict[int, dict] = {}
    unknown_closes: Counter[str] = Counter()
    for kind, pid, ticker, symbol, at, bid, ask, pnl in rows:
        if kind == "ENTRY":
            spread = None
            if bid is not None and ask is not None and 0 < bid <= ask:
                b, a = Decimal(str(bid)), Decimal(str(ask))
                spread = 200 * (a-b) / (a+b)
            entries[pid] = dict(id=pid, ticker=ticker, symbol=symbol, at=at, spread=float(spread) if spread is not None else None,
                                flagged=spread is not None and spread >= 10, status="Pending", pnl=None)
        elif pid in entries:
            if kind == "EXIT" and entries[pid]["spread"] is None:
                unknown_closes[utc(at).astimezone(NY).date().isoformat()] += 1
            entries[pid].update(outcome_at=utc(at), status="Closed" if kind == "EXIT" else "Manual write-off", pnl=pnl)
    flagged = [row for row in reversed(list(entries.values())) if row["flagged"]]
    closed = [row["pnl"] for row in flagged if row["status"] == "Closed"]
    return dict(started_at=STARTED_AT, entries=len(entries), flagged=flagged,
                unknown_closes=dict(unknown_closes), unknown=sum(row["spread"] is None for row in entries.values()),
                saved_cents=-sum(min(pnl, 0) for pnl in closed),
                missed_cents=sum(max(pnl, 0) for pnl in closed))
