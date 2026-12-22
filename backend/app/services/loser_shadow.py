"""Prospective one-minute exit comparison. Only read immutable paper evidence."""
from datetime import datetime, timedelta, timezone
import math

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db.models import ForwardPaperEvent, ForwardPaperEquitySnapshot
from app.services.cost_model import exit_premium_cents, from_policy
from app.services.main_spread_shadow import ACCOUNT
from app.services.option_research import utc

START = datetime(2026, 12, 23, 14, 30, tzinfo=timezone.utc)
HOLD = timedelta(minutes=30)
CHECK_WINDOW = timedelta(minutes=2)


def _bid(quote, symbol, observed, earliest, policy):
    if (not quote or quote.get("option_symbol") != symbol or not symbol
            or quote.get("provider") != policy["required_provider"] or quote.get("data_mode") != "live"
            or quote.get("receipt_basis") != "REST_RESPONSE_RECEIVED_V1"):
        return None
    try:
        # Repeated valuations in later snapshots cannot become fresh observations.
        if utc(datetime.fromisoformat(quote["observed_at"])) != observed:
            return None
        floor = max(earliest, observed - timedelta(seconds=policy["quote_age_seconds"]))
        for key in ("received_at", "bid_at", "ask_at"):
            if not floor <= utc(datetime.fromisoformat(quote[key])) <= observed:
                return None
        bid, ask = quote["bid"], quote["ask"]
        if math.isfinite(bid) and math.isfinite(ask) and 0 <= bid <= ask and ask > 0:
            return bid
    except (KeyError, TypeError, ValueError):
        return None
    return None


def _evaluate(row, observations, policy, now):
    due = row["at"] + HOLD
    requested = row["requested_at"] or row["outcome_at"]
    if requested and requested <= due:
        return "Normal exit"
    if now < due:
        return "Waiting for 30 min"
    costs = from_policy(policy)
    decision = None
    deadline = due + CHECK_WINDOW
    earliest = row["at"]
    for observed, quote in observations:
        if observed > deadline:
            break
        if decision is None and requested and observed >= requested:
            return "Normal exit"
        bid = _bid(quote, row["symbol"], observed, earliest, policy)
        if bid is None:
            continue
        pnl = exit_premium_cents(bid, costs, row["multiplier"]) - costs.closing_cost_cents - row["debit"]
        if decision is None:
            row["checked_at"] = decision = observed
            row["check_cents"] = pnl
            if pnl >= 0:
                return "Kept"
            earliest = decision + timedelta(seconds=policy["minimum_latency_seconds"])
            deadline = decision + timedelta(seconds=policy["exit_deadline_seconds"])
        else:
            row.update(shadow_cents=pnl, shadow_at=observed)
            return "Early exit"
    if decision is None and requested and requested <= deadline:
        return "Normal exit"
    if now > deadline or row["outcome_at"]:
        return "Missing exit quote" if decision else "Missing 30 min quote"
    return "Awaiting later quote" if decision else "Waiting for check"


def summary(db: Session, policy: dict, now: datetime) -> dict:
    result: dict = {"started_at": START, "trades": []}
    if now < START:
        return result
    event = ForwardPaperEvent
    detail = event.detail
    entries: dict[int, dict] = {}
    events = db.execute(select(
        event.kind, event.occurred_at, detail["position_id"].as_integer(), detail["strategy_mode"].as_string(),
        detail["ticker"].as_string(), detail["option_symbol"].as_string(), detail["contract_multiplier"].as_integer(),
        event.settled_cents, event.realized_cents, detail["exit_quote"],
    ).where(event.account_key == ACCOUNT, event.occurred_at.between(START, now),
            event.kind.in_(("ENTRY", "EXIT_REQUEST", "EXIT", "MANUAL_WRITE_OFF", "QUOTE_GAP", "SESSION_END_UNRESOLVED")))
        .order_by(event.id))
    for kind, at, pid, mode, ticker, symbol, multiplier, cash, pnl, quote in events:
        if kind == "ENTRY" and mode == "ONE_MIN_0DTE":
            entries[pid] = dict(id=pid, ticker=ticker, symbol=symbol, at=utc(at), debit=-cash, multiplier=multiplier,
                                requested_at=None, outcome_at=None, actual_cents=None, outcome="Open")
        elif pid in entries:
            row = entries[pid]
            if kind == "EXIT_REQUEST":
                row["requested_at"] = utc(at)
            elif kind == "EXIT":
                row.update(outcome_at=utc(at), actual_cents=pnl, outcome="Closed", exit_quote=quote)
            elif kind in ("MANUAL_WRITE_OFF", "QUOTE_GAP", "SESSION_END_UNRESOLVED"):
                row["outcome"] = "Manual write-off" if kind == "MANUAL_WRITE_OFF" else "Unknown exit"

    # Indexed windows avoid loading the whole valuation history on each dashboard poll.
    snapshot = ForwardPaperEquitySnapshot
    paths: dict[int, list] = {pid: [] for pid in entries}
    windows = []
    for row in entries.values():
        due = row["at"] + HOLD
        if due <= now and (not row["requested_at"] or row["requested_at"] > due):
            end = due + CHECK_WINDOW + timedelta(seconds=policy["exit_deadline_seconds"])
            windows.append(snapshot.observed_at.between(due, min(end, now)))
    for offset in range(0, len(windows), 50):
        snapshots = db.execute(select(snapshot.observed_at, snapshot.detail).where(
            snapshot.account_key == ACCOUNT, or_(*windows[offset:offset+50])))
        for at, data in snapshots:
            for position in data["positions"]:
                pid = position["id"]
                if pid in entries and position["status"] == "OPEN" and utc(at) >= entries[pid]["at"] + HOLD:
                    paths[pid].append((utc(at), position.get("valuation")))
    for pid, row in entries.items():
        # A normal fill removes the position from that scan's snapshot.
        if row.get("exit_quote"):
            paths[pid].append((row["outcome_at"], row.pop("exit_quote")))
        row["status"] = _evaluate(row, sorted(paths[pid], key=lambda item: item[0]), policy, now)
        if row["actual_cents"] is not None and row["status"] in ("Normal exit", "Kept", "Early exit"):
            row["difference_cents"] = row.get("shadow_cents", row["actual_cents"]) - row["actual_cents"]
        result["trades"].append(row)
    return result
