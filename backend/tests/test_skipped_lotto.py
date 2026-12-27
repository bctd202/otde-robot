from datetime import timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, select, func
from sqlalchemy.orm import Session

from app.db.models import LottoTrialEvent, LottoTrialPosition, LottoTrialAccount
from app.db.session import Base
from app.services.lotto_trials import activate_multi_trials, advance_lotto_trials, multi_key
from app.services.skipped_lotto import replay, skipped_lab
from tests.test_multi_lotto_trials import NOW, candidate
from tests.test_lotto_trials import quote


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        activate_multi_trials(session, now=NOW)
        yield session
    engine.dispose()


def path(db, values):
    points = []
    marks = [NOW]
    for i, bid in enumerate(values, 1):
        at = NOW + timedelta(minutes=i)
        marks.append(at)
        if bid is not None:
            points.append(SimpleNamespace(provider="tastytrade", data_mode="live", bid=bid, ask=bid+.02,
                bid_timestamp=at, ask_timestamp=at, received_at=at, receipt_evidence=None))
    policy = db.get(LottoTrialAccount, multi_key("fixed5")).policy
    return replay(dict(decision_at=NOW.isoformat()), marks, points, policy, NOW+timedelta(days=1))


def test_later_fills_and_independent_triggers(db):
    result = path(db, [.18, .50, .28, .24, 1.20, 1.10])
    assert result["premium"] == 2100
    assert result["trail40"]["net"] == 0
    assert result["fixed5"]["net"] == 8600
    assert result["fixed5"]["at"] == NOW+timedelta(minutes=6)


def test_missing_evidence_never_becomes_profit(db):
    assert path(db, [None, None, .18])["status"] == "No fresh entry"
    assert path(db, [.99])["status"] == "Above cap"
    assert path(db, [.01])["status"] == "Spread rejected"
    result = path(db, [.18, 1.20, None, None, None, .70])
    assert result["fixed5"]["status"] == "Unknown exit"
    assert result["fixed5"]["net"] is None


def test_skip_lab_keeps_ticker_limit_and_never_books_paper_cash(db):
    original = candidate(db)
    alternative = candidate(db, "SPY2")
    alternative.symbol = "SPY"
    alternative.setup_score = 60
    for i, bid in enumerate([.18, .18, 1.20, .90]):
        at = NOW + timedelta(minutes=i)
        for row in (original, alternative):
            quote(db, row, at, bid=bid, ask=bid+.02)
        advance_lotto_trials(db, now=at)
    db.commit()
    count = db.scalar(select(func.count()).select_from(LottoTrialEvent))
    for rule in ("fixed5", "trail40"):
        key = multi_key(rule)
        row, = skipped_lab(db, key)["rows"]
        assert row["id"] == alternative.id and row["timing"] == "Same scan"
        assert row["fixed5"]["net"] == 6600
        assert row["picked"]["fixed5"]["contract"] == original.option_symbol
        assert db.scalar(select(LottoTrialPosition.status).where(
            LottoTrialPosition.account_key == key, LottoTrialPosition.tracker_id == alternative.id)) == "SKIPPED"
    assert db.scalar(select(func.count()).select_from(LottoTrialEvent)) == count
    assert not (db.new or db.dirty or db.deleted)
