from datetime import timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.models import ForwardPaperEvent, ForwardPaperEquitySnapshot
from app.services.loser_shadow import ACCOUNT, START, summary

POLICY = dict(required_provider="tastytrade", quote_age_seconds=60, minimum_latency_seconds=1,
              exit_deadline_seconds=180, opening_commission_cents=100, closing_commission_cents=0,
              fee_allowance_per_side_cents=50, slippage_premium_cents=1)


def quote(at, bid):
    stamp = at.isoformat()
    return dict(observed_at=stamp, received_at=stamp, bid_at=stamp, ask_at=stamp, bid=bid, ask=bid+.02,
                option_symbol="ABC", provider="tastytrade", data_mode="live", receipt_basis="REST_RESPONSE_RECEIVED_V1")


def event(db, kind, seconds, pid=1, pnl=0, **extra):
    db.add(ForwardPaperEvent(account_key=ACCOUNT, event_key=f"{kind}-{pid}", kind=kind,
        occurred_at=START+timedelta(seconds=seconds), settled_cents=-5250, unsettled_cents=0, fee_cents=0,
        realized_cents=pnl, detail=dict(position_id=pid, ticker="A", option_symbol="ABC", contract_multiplier=100,
                                      strategy_mode=extra.pop("mode", "ONE_MIN_0DTE"), **extra)))


def snap(db, seconds, bid, **extra):
    at = START + timedelta(seconds=seconds)
    value = {**quote(at, bid), **extra}
    db.add(ForwardPaperEquitySnapshot(account_key=ACCOUNT, observed_at=at, trading_date=at.date(),
        cash_cents=100, unpriced_positions=0, detail={"positions": [dict(id=1, status="OPEN", valuation=value)]}))


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    for table in (ForwardPaperEvent, ForwardPaperEquitySnapshot):
        table.__table__.create(engine)
    with Session(engine) as session:
        event(session, "ENTRY", 0)
        yield session


def result(db, seconds=3000):
    return summary(db, POLICY, START+timedelta(seconds=seconds))["trades"]


def test_forward_only_independent_net_exit(db):
    event(db, "ENTRY", -1, 2)
    event(db, "ENTRY", 1, 3, mode="STRUCTURED_INTRADAY")
    snap(db, 1799, .90)
    snap(db, 1800, .50)
    snap(db, 1810, .90, bid_at=(START+timedelta(seconds=1800)).isoformat())
    snap(db, 1820, .99, option_symbol="OTHER")
    snap(db, 1830, .99, received_at=START.isoformat())
    snap(db, 1860, .42)
    snap(db, 1900, .80)
    event(db, "EXIT_REQUEST", 2100)
    event(db, "EXIT", 2200, pnl=-4000)
    db.commit()
    pending, = result(db, 1900)
    assert pending["shadow_cents"] == -1200 and "difference_cents" not in pending
    trade, = result(db)
    assert trade["difference_cents"] == 2800 and trade["check_cents"] == -400
    assert result(db) == [trade] and not (db.new or db.dirty or db.deleted)


@pytest.mark.parametrize("check", [.54, .60])
def test_keep_breakeven_and_profits_even_if_later_losing(db, check):
    snap(db, 1800, check)
    snap(db, 1860, .15)
    event(db, "EXIT", 2400, pnl=-3000)
    trade, = result(db)
    assert trade["status"] == "Kept" and trade["difference_cents"] == 0


def test_existing_exit_precedes_check(db):
    event(db, "EXIT_REQUEST", 1799)
    event(db, "EXIT", 1850, pnl=500)
    assert result(db)[0]["status"] == "Normal exit"


@pytest.mark.parametrize("second", [None, 1981])
def test_missing_or_late_quotes_are_incomplete(db, second):
    if second:
        snap(db, 1800, .30)
        snap(db, second, .18)
    snap(db, 2100, .40)
    event(db, "EXIT", 2300, pnl=-4000)
    trade, = result(db)
    assert trade["status"].startswith("Missing") and "difference_cents" not in trade


def test_normal_exit_quote_can_fill_shadow_when_requested_later(db):
    snap(db, 1800, .30)
    event(db, "EXIT_REQUEST", 1810)
    event(db, "EXIT", 1860, pnl=-3400, exit_quote=quote(START+timedelta(seconds=1860), .20))
    assert result(db)[0]["difference_cents"] == 0
