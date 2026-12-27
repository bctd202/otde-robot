"""Read-only opportunity replays. Use the selected trial's scan clock and saved quotes."""
from bisect import bisect_right
from collections import OrderedDict, defaultdict
from datetime import datetime, timedelta, timezone
from threading import Lock

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import LotteryQuoteSnapshot, LottoTrialAccount, LottoTrialEvent, LottoTrialPosition
from app.services.lotto_trials import RULES, cents, multi_key, verified_point
from app.services.market_calendar import NY, market_close
from app.services.option_research import utc

# Completed paths are immutable. A new scan for a day changes its cache key.
_cache: OrderedDict[tuple, dict] = OrderedDict()
_lock = Lock()


def _exit(path, entry, premium, opening_bid, policy, close, as_of, trail):
    threshold = premium / 10000
    peak = opening_bid
    requested = None
    reason = ""
    deadline = close
    for now, point in path:
        if now >= close or now > deadline:
            break
        if requested:
            fill = verified_point(point, now, after=requested + timedelta(seconds=1))
            if fill:
                sale = max(0, cents(fill.bid * 100) - policy["slippage_cents"])
                net = sale - premium - policy["entry_fee_cents"] - policy["exit_fee_cents"]
                return dict(status=reason, requested=requested, at=now, net=net)
            continue
        reason = "Session close" if now >= close - timedelta(minutes=5) else ""
        mark = verified_point(point, now, after=entry)
        if mark:
            peak = max(peak, mark.bid)
            if trail:
                if peak >= threshold * policy["trail_activation_multiple"] and mark.bid <= peak * (1 - policy["trail_fraction"]):
                    reason = "Trail"
            elif mark.bid >= threshold * policy["target_multiple"]:
                reason = "5×"
        if reason:
            requested = now
            deadline = now + timedelta(seconds=policy["exit_deadline_seconds"])
    return dict(status="Unknown exit" if as_of >= close or as_of > deadline else "Pending",
                requested=requested, net=None)


def replay(detail, marks, points, policy, as_of):
    decision = utc(datetime.fromisoformat(detail["decision_at"]))
    day = decision.astimezone(NY).date()
    close = datetime.combine(day, market_close(day), NY)
    cutoff = close - timedelta(minutes=15)
    deadline = decision + timedelta(seconds=policy["entry_deadline_seconds"])
    if decision >= cutoff:
        return {"status": "Late entry"}
    if detail.get("reason") in ("Not corrected-session live Tastytrade evidence",
                                "Discovery is too old; no catch-up entries after a restart"):
        return {"status": "Ineligible evidence"}

    # The newest received snapshot wins, even when stale. Never search backwards for a better bid.
    times = [utc(point.received_at) for point in points]

    def latest(now):
        index = bisect_right(times, now) - 1
        return points[index] if index >= 0 else None

    for i in range(bisect_right(marks, decision), len(marks)):
        now = marks[i]
        if now > deadline or now >= cutoff:
            break
        quote = verified_point(latest(now), now, after=decision + timedelta(seconds=1))
        if not quote:
            continue
        if quote.bid <= 0 or (quote.ask - quote.bid) / quote.ask * 100 > 30:
            return {"status": "Spread rejected"}
        if quote.ask > policy["max_contract_premium_cents"] / 10000:
            return {"status": "Above cap"}
        premium = cents(quote.ask * 100) + policy["slippage_cents"]
        path = [(at, latest(at)) for at in marks[i+1:]]
        return dict(status="Entered", entry=now, premium=premium, legacy=quote.receipt_evidence is None,
                    fixed5=_exit(path, now, premium, quote.bid, policy, close, as_of, False),
                    trail40=_exit(path, now, premium, quote.bid, policy, close, as_of, True))
    return {"status": "No fresh entry" if as_of > deadline or as_of >= cutoff else "Awaiting entry"}


def _path_result(db, account, position, marks, as_of):
    day = position.detail["date"]
    completed = day < as_of.astimezone(NY).date().isoformat()
    key = (db.get_bind(), account.key, position.tracker_id, marks[-1] if marks else None)
    if completed:
        with _lock:
            if key in _cache:
                return _cache[key]
    s = LotteryQuoteSnapshot
    points = db.execute(select(s.received_at, s.bid_timestamp, s.ask_timestamp, s.bid, s.ask,
                               s.provider, s.data_mode, s.receipt_evidence)
                        .where(s.tracker_id == position.tracker_id, s.received_at.is_not(None))
                        .order_by(s.received_at, s.id)).all()
    result = replay(position.detail, marks, points, account.policy, as_of)
    if completed:
        with _lock:
            _cache[key] = result
            if len(_cache) > 5000:
                _cache.popitem(last=False)
    return result


def skipped_lab(db: Session, account_key: str) -> dict:
    keys = {multi_key(rule): rule for rule in RULES}
    if account_key not in keys:
        raise LookupError("Choose a multi-position lotto account")
    account = db.get(LottoTrialAccount, account_key)
    if not account:
        raise LookupError("Lotto account unavailable")
    as_of = datetime.now(timezone.utc)
    marks: dict[str, list] = defaultdict(list)
    for at in db.scalars(select(LottoTrialEvent.at).where(
            LottoTrialEvent.account_key == account_key, LottoTrialEvent.kind == "MARK")
            .order_by(LottoTrialEvent.at)):
        marks[utc(at).astimezone(NY).date().isoformat()].append(utc(at))
    positions = db.scalars(select(LottoTrialPosition).where(
        LottoTrialPosition.account_key.in_(keys)).order_by(LottoTrialPosition.id.desc())).all()
    picks = {}
    for position in positions:
        detail = position.detail
        if detail.get("entry_at"):
            picks[detail["date"], detail["symbol"], keys[position.account_key]] = dict(
                contract=detail["option_symbol"], decision=detail["decision_at"], net=detail.get("net_pnl_cents"))
    rows = []
    for position in positions:
        if position.account_key != account_key or position.status != "SKIPPED":
            continue
        detail = position.detail
        day, ticker = detail["date"], detail["symbol"]
        picked = {rule: picks.get((day, ticker, rule)) for rule in RULES}
        original = picked[keys[account_key]]
        timing = "No fill" if not original else (
            "Same scan" if original["decision"] == detail["decision_at"] else
            "Later" if original["decision"] < detail["decision_at"] else "Earlier")
        rows.append(dict(id=position.tracker_id, date=day, ticker=ticker, contract=detail["option_symbol"],
                         side=detail["right"], decision=detail["decision_at"], reason=detail["reason"],
                         picked=picked, timing=timing,
                         **_path_result(db, account, position, marks[day], as_of)))
    return dict(account_key=account_key, processed_at=utc(account.processed_at), paper_only=True, rows=rows)
