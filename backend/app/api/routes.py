from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.db.models import (BacktestRun, DailyWatchSymbol, LotteryTracker, ParlayPaperPosition,
                           ScannerRuntime, Signal, SignalAlert,
                           SignalPerformance, TradeOutcome)
from app.db.session import get_db
from app.market_data.factory import get_provider
from app.schemas.market import (DashboardOut, DailyWatchCreate,
                                DailyWatchResponse, ParlayResponse,
                                ScannerControlRequest, ScannerControlResponse,
                                ScannerHealth, SignalAlertOut,
                                SignalAlertsResponse)
from app.schemas.lottery_tracker import (LotteryCashTrackerOut,
                                         LotteryTrackerDetailOut,
                                         LotteryTrackerListOut,
                                         LotteryTrackerPointOut,
                                         LotterySessionSummaryOut,
                                         LotteryTrackerSummaryOut)
from app.schemas.paper_positions import (PaperPositionCreate, PaperPositionExit,
                                         PaperPositionOut, PaperPositionsResponse)
from app.services.market_calendar import market_session, next_market_open
from app.services.lottery_tracker import (lottery_cash_tracker, lottery_session_summary,
                                          serialize_point, serialize_tracker, tracker_points)
from app.services.setup_engine import levels_for, lottery_candidates, structured_setups
from app.services.paper_positions import (create_position, market_mark,
                                          cached_position,
                                          expire_if_past_expiration,
                                          refresh_position, serialize)
from app.services.backtest import run_backtest
from app.services.cost_model import (DEFAULT_ROUND_TRIP_COMMISSION, DEFAULT_ROUND_TRIP_FEES,
                                     DEFAULT_SLIPPAGE_PER_SHARE)
from app.services.option_research import option_path_research
from app.services.evidence_health import collection_evidence
from app.services.shadow_audit import shadow_evidence_audit
from app.services.expanded_account import KEY as FORWARD_ACCOUNT_KEY, account_summary
from app.services.lotto_trials import lotto_trial_summary
from app.services.skipped_lotto import skipped_lab
from app.services.performance import (analytics_exclusion_reason, automated_origin,
                                      deduplicate_positions,
                                      execution_cost_analysis, link_paper_position,
                                      market_movement_data, metrics, measurement_integrity,
                                      option_shadow_results,
                                      paper_portfolio_results, performance_chart_data,
                                      research_breakdowns)
from app.services.signal_engine import (ENGINE_KEY, cached_candidates,
                                        latest_scan, mark_lifecycle_entered,
                                        run_signal_scan)

router = APIRouter()


@router.get("/retest-research")
def retest_research(page: int = 1, view: str = "accounts", db: Session = Depends(get_db)):
    from app.services.retest_report import summary
    try:
        result = summary(db, page=page, view=view)
        return result
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/debit-spread-account")
def debit_spread_account(page: int = 1, db: Session = Depends(get_db)):
    from app.services.debit_spread_account import summary
    return summary(db, page=page)


@router.get('/entry-cap-review')
def entry_cap_review(page: int = 1, db: Session = Depends(get_db)):
    from app.services.entry_cap_review import summary
    return summary(db, page=page)


@router.get("/forward-paper-account")
def forward_paper_account(page: int = 1, account_key: str = FORWARD_ACCOUNT_KEY,
                          trade_view: str = 'INCLUDED', db: Session = Depends(get_db)):
    try:
        return account_summary(db, page=page, account_key=account_key, trade_view=trade_view)
    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error

def _trading_date() -> date:
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo("America/New_York")).date()

def _daily_watch_symbols(db: Session) -> list[str]:
    return list(db.scalars(select(DailyWatchSymbol.symbol).where(
        DailyWatchSymbol.trading_date == _trading_date()).order_by(DailyWatchSymbol.id)).all())


def _runtime_duration_ms(runtime: ScannerRuntime | None) -> int | None:
    if runtime is None or runtime.last_scan_started_at is None:
        return None
    started = runtime.last_scan_started_at
    started = started if started.tzinfo else started.replace(tzinfo=timezone.utc)
    completed = runtime.last_scan_completed_at
    if completed is not None:
        completed = completed if completed.tzinfo else completed.replace(tzinfo=timezone.utc)
    heartbeat = runtime.heartbeat_at
    heartbeat = heartbeat if heartbeat.tzinfo else heartbeat.replace(tzinfo=timezone.utc)
    ended = completed if completed is not None and completed >= started else heartbeat
    return max(0, round((ended - started).total_seconds() * 1000))

@router.get("/daily-watch", response_model=DailyWatchResponse)
def daily_watch(db: Session = Depends(get_db)):
    symbols = _daily_watch_symbols(db)
    limit = get_settings().parlay_flex_limit
    return DailyWatchResponse(trading_date=_trading_date(), symbols=symbols,
                              slots_used=len(symbols), slot_limit=limit)

@router.post("/daily-watch", response_model=DailyWatchResponse, status_code=201)
def daily_watch_add(payload: DailyWatchCreate, db: Session = Depends(get_db)):
    symbol = payload.symbol.strip().upper()
    settings = get_settings()
    if not symbol or len(symbol) > 12 or not symbol.replace(".", "").replace("-", "").isalnum():
        raise HTTPException(status_code=422, detail="Enter a valid ticker symbol")
    symbols = _daily_watch_symbols(db)
    if symbol in settings.parlay_symbol_list:
        raise HTTPException(status_code=409, detail=f"{symbol} is already in the permanent universe")
    if symbol not in symbols:
        if len(symbols) >= settings.parlay_flex_limit:
            raise HTTPException(status_code=409, detail="Both Watch Today slots are already in use")
        provider = get_provider()
        try:
            if not provider.quotes([symbol]):
                raise ValueError
        except (KeyError, TypeError, ValueError):
            raise HTTPException(status_code=422, detail=f"{symbol} was not recognized by the market-data provider")
        db.add(DailyWatchSymbol(trading_date=_trading_date(), symbol=symbol,
                                created_at=datetime.now(timezone.utc)))
        db.commit()
        symbols = _daily_watch_symbols(db)
    return DailyWatchResponse(trading_date=_trading_date(), symbols=symbols,
                              slots_used=len(symbols), slot_limit=settings.parlay_flex_limit)

@router.delete("/daily-watch/{symbol}", response_model=DailyWatchResponse)
def daily_watch_remove(symbol: str, db: Session = Depends(get_db)):
    row = db.scalar(select(DailyWatchSymbol).where(
        DailyWatchSymbol.trading_date == _trading_date(), DailyWatchSymbol.symbol == symbol.upper()))
    if row is not None:
        db.delete(row); db.commit()
    symbols = _daily_watch_symbols(db); limit = get_settings().parlay_flex_limit
    return DailyWatchResponse(trading_date=_trading_date(), symbols=symbols,
                              slots_used=len(symbols), slot_limit=limit)


@router.post("/paper-positions", response_model=PaperPositionOut, status_code=201)
def paper_position_create(payload: PaperPositionCreate, db: Session = Depends(get_db)):
    try:
        position = create_position(db, payload, get_provider())
    except ValueError as exc:
        raise HTTPException(status_code=409 if "already exists" in str(exc) else 422, detail=str(exc)) from exc
    link_paper_position(db, position)
    mark_lifecycle_entered(db, position)
    return serialize(position, option_price=position.entry_option_price,
                     underlying_price=position.entry_underlying_price,
                     freshness="entry_snapshot")


@router.get("/paper-positions", response_model=PaperPositionsResponse)
def paper_positions(refresh: bool = False, db: Session = Depends(get_db)):
    rows = db.scalars(select(ParlayPaperPosition).order_by(ParlayPaperPosition.opened_at.desc()).limit(50)).all()
    provider = get_provider() if refresh else None
    output = []
    for row in rows:
        expire_if_past_expiration(db, row)
        output.append(refresh_position(db, row, provider) if provider is not None and row.lifecycle_status == "ACTIVE"
                      else cached_position(row))
    return PaperPositionsResponse(positions=output)


@router.post("/paper-positions/{position_id}/exit", response_model=PaperPositionOut)
def paper_position_exit(position_id: int, payload: PaperPositionExit, db: Session = Depends(get_db)):
    position = db.get(ParlayPaperPosition, position_id)
    if position is None:
        raise HTTPException(status_code=404, detail="Paper position not found")
    if expire_if_past_expiration(db, position):
        raise HTTPException(status_code=409, detail="Expired paper positions cannot be exited")
    if position.lifecycle_status == "CLOSED":
        raise HTTPException(status_code=409, detail="Paper position is already closed")
    option_price, underlying_price, freshness = market_mark(position, get_provider())
    if option_price is None:
        raise HTTPException(status_code=409, detail="No current defensible paper exit price is available")
    position.exit_option_price = option_price
    position.exit_underlying_price = underlying_price
    position.exit_reason = payload.reason
    position.closed_at = datetime.now(timezone.utc)
    position.lifecycle_status = "CLOSED"
    position.data_freshness = freshness
    db.commit()
    db.refresh(position)
    return serialize(position)

@router.get("/parlays", response_model=ParlayResponse)
def parlays(db: Session = Depends(get_db)):
    settings = get_settings()
    provider = get_provider()
    universe = list(dict.fromkeys(settings.parlay_symbol_list + _daily_watch_symbols(db)))
    scan = latest_scan(db)
    runtime = db.get(ScannerRuntime, ENGINE_KEY)
    now = datetime.now(timezone.utc)
    session = market_session(now)
    if (scan is None or scan.universe != universe) and session == "regular" and not (
        runtime and runtime.operator_hold
    ):
        scan = run_signal_scan(db, provider, universe, force=True)
    candidates = cached_candidates(scan, db) if scan is not None else []
    runtime = db.get(ScannerRuntime, ENGINE_KEY)
    status = provider.status()
    return ParlayResponse(
        provider_status=status,
        universe=universe,
        candidates=candidates,
        scanner_health=ScannerHealth(
            candidate_count=len(candidates),
            unavailable_candidate_count=sum(candidate.signal_status == "UNAVAILABLE" for candidate in candidates),
            provider_status=status.status,
            engine_status=runtime.status if runtime else "starting",
            heartbeat_at=runtime.heartbeat_at if runtime else None,
            last_scan_started_at=runtime.last_scan_started_at if runtime else None,
            last_completed_scan_at=runtime.last_scan_completed_at if runtime else None,
            last_successful_completion_at=runtime.last_scan_completed_at if runtime else None,
            evaluation_candle_at=runtime.last_evaluation_candle_at if runtime else None,
            next_evaluation_at=runtime.next_evaluation_at if runtime else None,
            last_error=runtime.last_error if runtime else None,
            last_failure=runtime.last_error if runtime else None,
            runtime_duration_ms=_runtime_duration_ms(runtime),
            api_budget=provider.budget_status() if hasattr(provider, "budget_status") else {},
            data_quality=(provider.data_quality_status()
                          if hasattr(provider, "data_quality_status") else {}),
            operator_hold=runtime.operator_hold if runtime else False,
            control_updated_at=runtime.control_updated_at if runtime else None,
            market_session=session,
            collection_evidence=collection_evidence(db, now, runtime),
            next_market_open_at=next_market_open(now) if session != "regular" else None,
        ),
    )


@router.post("/scanner-control", response_model=ScannerControlResponse)
def scanner_control(payload: ScannerControlRequest, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    runtime = db.get(ScannerRuntime, ENGINE_KEY)
    if runtime is None:
        runtime = ScannerRuntime(key=ENGINE_KEY, status="starting", heartbeat_at=now)
        db.add(runtime)
    session = market_session(now)
    runtime.operator_hold = payload.action == "HOLD"
    runtime.control_updated_at = now
    runtime.heartbeat_at = now
    runtime.last_error = None
    if runtime.operator_hold:
        runtime.status = "held_by_operator"
        runtime.next_evaluation_at = None
        message = "Scanner held. Dashboard and saved research remain available."
    elif session == "regular":
        runtime.status = "resume_pending"
        message = "Scanner enabled. The next scheduled market-minute scan will run automatically."
    else:
        runtime.status = "idle_market_closed"
        runtime.next_evaluation_at = next_market_open(now).astimezone(timezone.utc)
        message = "Scanner enabled and waiting for the next regular market session."
    db.commit()
    db.refresh(runtime)
    return ScannerControlResponse(
        operator_hold=runtime.operator_hold,
        engine_status=runtime.status,
        market_session=session,
        next_market_open_at=next_market_open(now) if session != "regular" else None,
        control_updated_at=runtime.control_updated_at,
        message=message,
    )


@router.get("/signal-alerts", response_model=SignalAlertsResponse)
def signal_alerts(after_id: int = 0, limit: int = 50, db: Session = Depends(get_db)):
    bounded_limit = max(1, min(limit, 200))
    rows = list(db.scalars(select(SignalAlert).where(SignalAlert.id > max(0, after_id))
        .order_by(SignalAlert.id.desc()).limit(bounded_limit)).all())
    alerts = [SignalAlertOut.model_validate({column.name: getattr(row, column.name)
        for column in row.__table__.columns}) for row in reversed(rows)]
    return SignalAlertsResponse(alerts=alerts, latest_id=max((row.id for row in rows), default=after_id))


@router.get("/lottery-trackers", response_model=LotteryTrackerListOut)
def lottery_trackers(trading_date: date | None = None, limit: int = 50,
                     db: Session = Depends(get_db)):
    selected_date = trading_date or db.scalar(select(func.max(LotteryTracker.trading_date)).where(LotteryTracker.right == "call")) or _trading_date()
    bounded_limit = max(1, min(limit, 200))
    rows = list(db.scalars(select(LotteryTracker).where(
        LotteryTracker.trading_date == selected_date,
        LotteryTracker.right == "call",
    ).order_by(LotteryTracker.first_seen_at.desc())).all())
    serialized = [serialize_tracker(row, tracker_points(db, row.id)) for row in rows]
    all_rows = list(db.scalars(select(LotteryTracker).where(LotteryTracker.right == "call").order_by(
        LotteryTracker.first_seen_at, LotteryTracker.option_symbol)).all())
    all_serialized = [serialize_tracker(row, tracker_points(db, row.id)) for row in all_rows]
    available_dates = list(db.scalars(select(LotteryTracker.trading_date).where(LotteryTracker.right == "call").distinct()
                                      .order_by(LotteryTracker.trading_date.desc())).all())
    return LotteryTrackerListOut(
        trading_date=selected_date,
        available_dates=available_dates,
        summary=LotterySessionSummaryOut.model_validate(
            lottery_session_summary(serialized)
        ),
        trackers=[LotteryTrackerSummaryOut.model_validate(row)
                  for row in serialized[:bounded_limit]],
        cash_tracker=LotteryCashTrackerOut.model_validate(lottery_cash_tracker(all_serialized)),
    )


@router.get("/lotto-skipped-lab")
def lotto_skipped_lab(account_key: str, db: Session = Depends(get_db)):
    try:
        return skipped_lab(db, account_key)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error


@router.get("/lotto-paper-trials")
def lotto_paper_trials(account_key: str | None = None, page: int = 1, view: str = "ALL", db: Session = Depends(get_db)):
    try:
        return lotto_trial_summary(db, account_key, page, view=view)
    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error


@router.get("/lottery-trackers/{tracker_id}", response_model=LotteryTrackerDetailOut)
def lottery_tracker_detail(tracker_id: str, db: Session = Depends(get_db)):
    row = db.get(LotteryTracker, tracker_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Lottery tracker not found")
    points = tracker_points(db, row.id)
    return LotteryTrackerDetailOut(
        tracker=LotteryTrackerSummaryOut.model_validate(serialize_tracker(row, points)),
        points=[LotteryTrackerPointOut.model_validate(serialize_point(point)) for point in points],
    )


def _ledger(row: SignalPerformance, paper_position: ParlayPaperPosition | None = None,
            option_shadow: dict | None = None) -> dict:
    payload = {column.name: getattr(row, column.name) for column in row.__table__.columns}
    for key in ("triggered_at", "exit_at", "created_at", "updated_at", "last_evaluated_at"):
        value = payload.get(key)
        if isinstance(value, datetime) and value.tzinfo is None:
            payload[key] = value.replace(tzinfo=timezone.utc)
    risk = abs(row.entry_price - row.stop_price)
    risk_pct = risk / row.entry_price * 100 if row.entry_price else 0
    if payload.get("result_return_pct") is None and row.exit_price is not None and row.entry_price:
        signed = row.exit_price - row.entry_price if row.direction == "CALL" else row.entry_price - row.exit_price
        payload["result_return_pct"] = round(signed / row.entry_price * 100, 4)
    if (paper_position is not None and paper_position.lifecycle_status == "CLOSED" and
            paper_position.exit_option_price is not None and paper_position.entry_option_price):
        payload["result_return_pct"] = round(
            (paper_position.exit_option_price - paper_position.entry_option_price)
            / paper_position.entry_option_price * 100, 4)
        payload["return_basis"] = "PAPER_OPTION"
        payload["paper_entry_option_price"] = paper_position.entry_option_price
        payload["paper_exit_option_price"] = paper_position.exit_option_price
    else:
        payload["return_basis"] = "UNDERLYING"
        payload["paper_entry_option_price"] = None
        payload["paper_exit_option_price"] = None
    payload["initial_risk_points"] = round(risk, 4)
    payload["initial_risk_pct"] = round(risk_pct, 4)
    payload["mfe_return_pct"] = round(row.mfe_r * risk_pct, 4)
    payload["mae_return_pct"] = round(row.mae_r * risk_pct, 4)
    exclusion = analytics_exclusion_reason(row)
    payload["analytics_eligible"] = exclusion is None
    payload["analytics_exclusion_reason"] = exclusion
    payload["automated_option_shadow"] = option_shadow
    return payload


@router.get("/performance")
def performance(source: str = "LIVE", ticker: str | None = None, direction: str | None = None,
                setup_type: str | None = None, strategy_mode: str = "ONE_MIN_0DTE",
                exit_reason: str | None = None, user_entered: bool = False,
                start: date | None = None, end: date | None = None, min_score: float | None = None,
                max_score: float | None = None, deduplicate: bool = True, view: str = "ALL",
                page: int = 1, page_size: int = 25, paper_starting_cash: float | None = None,
                commission_per_contract: float = DEFAULT_ROUND_TRIP_COMMISSION,
                additional_fees_per_contract: float = DEFAULT_ROUND_TRIP_FEES,
                extra_slippage_per_side: float = DEFAULT_SLIPPAGE_PER_SHARE,
                db: Session = Depends(get_db)):
    if paper_starting_cash is not None and not 50 <= paper_starting_cash <= 1_000_000:
        raise HTTPException(status_code=422, detail="Paper starting cash must be between $50 and $1,000,000")
    for label, value, maximum in (
        ("Commission per contract", commission_per_contract, 100),
        ("Additional fees per contract", additional_fees_per_contract, 100),
        ("Extra slippage per side", extra_slippage_per_side, 5),
    ):
        if not 0 <= value <= maximum:
            raise HTTPException(status_code=422, detail=f"{label} must be between 0 and {maximum}")
    query = select(SignalPerformance).order_by(
        SignalPerformance.triggered_at.asc(), SignalPerformance.signal_id.asc())
    for condition in (SignalPerformance.source == source if source != "ALL" else None,
        SignalPerformance.ticker == ticker.upper() if ticker else None,
        SignalPerformance.direction == direction.upper() if direction else None,
        SignalPerformance.setup_type == setup_type if setup_type else None,
        SignalPerformance.strategy_mode == strategy_mode if strategy_mode != "ALL" else None,
        SignalPerformance.exit_reason == exit_reason if exit_reason else None,
        or_(SignalPerformance.user_entered.is_(True), SignalPerformance.paper_position_id.is_not(None))
        if user_entered else None,
        SignalPerformance.backend_status == "BUY",
        SignalPerformance.trading_date >= start if start else None, SignalPerformance.trading_date <= end if end else None,
        SignalPerformance.score >= min_score if min_score is not None else None,
        SignalPerformance.score <= max_score if max_score is not None else None):
        if condition is not None: query = query.where(condition)
    raw_rows = list(db.scalars(query).all())
    if not user_entered:
        raw_rows = [row for row in raw_rows if automated_origin(row)]
    rows = deduplicate_positions(raw_rows) if deduplicate else raw_rows
    paper_ids = {row.paper_position_id for row in rows if row.paper_position_id is not None}
    paper_positions = ({position.id: position for position in db.scalars(
        select(ParlayPaperPosition).where(ParlayPaperPosition.id.in_(paper_ids))).all()}
        if paper_ids else {})
    option_shadow_metrics, option_shadows = option_shadow_results(db, rows)
    option_shadow_metrics["evidence_audit"] = shadow_evidence_audit(db, rows, option_shadows)
    selected_view = view.upper()
    if selected_view not in {"ALL", "OPEN", "COMPLETED", "EXCLUDED"}:
        raise HTTPException(status_code=422, detail="View must be ALL, OPEN, COMPLETED, or EXCLUDED")
    if selected_view == "OPEN":
        visible_rows = [row for row in rows if row.exit_reason == "OPEN"]
    elif selected_view == "COMPLETED":
        visible_rows = [row for row in rows if row.exit_reason != "OPEN"]
    elif selected_view == "EXCLUDED":
        visible_rows = [row for row in rows if analytics_exclusion_reason(row) is not None]
    else:
        visible_rows = rows
    newest_first = list(reversed(visible_rows))
    bounded_page_size = max(5, min(page_size, 100))
    total_items = len(newest_first)
    total_pages = max(1, (total_items+bounded_page_size-1)//bounded_page_size)
    bounded_page = min(max(1, page), total_pages)
    page_start = (bounded_page-1)*bounded_page_size
    page_rows = newest_first[page_start:page_start+bounded_page_size]
    return {"metrics": metrics(rows), "raw_metrics": metrics(raw_rows),
        "measurement_integrity": measurement_integrity(rows),
        "selection_integrity": {
            "basis": "AUTOMATED_ORIGIN_INCLUDING_JOURNAL_LINKS" if not user_entered else "MANUAL_JOURNAL",
            "legacy_linked_rows_included": sum(bool(row.user_entered) for row in rows) if not user_entered else 0,
            "historical_records_changed": False,
        },
        "option_path_research": option_path_research(
            db, rows, fixed_cost=commission_per_contract+additional_fees_per_contract),
        "option_shadow_metrics": option_shadow_metrics,
        "execution_cost_analysis": execution_cost_analysis(
            rows, option_shadows, commission_per_contract,
            additional_fees_per_contract, extra_slippage_per_side),
        "paper_money_tracker": paper_portfolio_results(
            db, rows, paper_starting_cash if paper_starting_cash is not None
            else get_settings().paper_money_starting_cash),
        "research_breakdowns": research_breakdowns(rows, option_shadows),
        "chart_data": performance_chart_data(rows, option_shadows),
        "market_movement": market_movement_data(rows),
        "pagination": {"page": bounded_page, "page_size": bounded_page_size,
                       "total_items": total_items, "total_pages": total_pages},
        "signals": [
            _ledger(
                row,
                paper_positions.get(row.paper_position_id)
                if user_entered and row.paper_position_id is not None
                else None,
                option_shadows.get(row.signal_id),
            )
            for row in page_rows
        ],
        "scope": {"source": source, "strategy_mode": strategy_mode,
                  "user_entered": user_entered, "deduplication": (
                      "FIRST_BUY_PER_TICKER_DAY" if deduplicate else "NONE")},
        "timezone": "America/New_York", "underlying_only": not user_entered, "paper_only": True}


@router.get("/backtests")
def backtests(db: Session = Depends(get_db)):
    runs = db.scalars(select(BacktestRun).order_by(BacktestRun.started_at.desc()).limit(30)).all()
    return [{column.name: getattr(run, column.name) for column in run.__table__.columns} for run in runs]


@router.post("/backtests", status_code=201)
def backtest_create(payload: dict, db: Session = Depends(get_db)):
    settings = get_settings()
    try:
        start, end = date.fromisoformat(payload["start"]), date.fromisoformat(payload["end"])
        tickers = [str(value).upper() for value in payload.get("tickers", settings.parlay_symbol_list)
                   if str(value).upper() in settings.parlay_symbol_list]
        if not tickers or start > end: raise ValueError("Invalid date range or ticker selection")
        run = run_backtest(db, get_provider(), start, end, tickers)
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=409 if "already running" in str(exc) else 422, detail=str(exc)) from exc
    return {column.name: getattr(run, column.name) for column in run.__table__.columns}

@router.get("/health")
def health(): return {"status":"ok","paper_only": True}


@router.get('/readiness')
def readiness(db: Session = Depends(get_db)):
    from app.services.readiness import snapshot
    return snapshot(db,get_provider())

@router.get("/dashboard", response_model=DashboardOut)
def dashboard():
    settings=get_settings(); provider=get_provider(); symbols=settings.symbol_list
    status=provider.status(); session=market_session(datetime.now(timezone.utc))
    if session != "regular" and status.mode != "mock":
        return DashboardOut(provider_status=status, quotes=[], market_session=session,
            volatility_proxy=None, levels={}, directional_bias={},
            news_warning="Market closed. Live provider requests are paused until the regular session.",
            normal_setups=[], lottery_setups=[], no_trade=True,
            paper_account={"mode":"PAPER ONLY", "equity": settings.paper_account_size,
                           "kill_switch": False,
                           "structured_risk_percent": settings.structured_risk_percent,
                           "lottery_daily_limit": 40})
    quotes=provider.quotes(symbols)
    levels={}; bias={}; setups=[]; lottos=[]
    for q in quotes:
        try: candles=provider.candles(q.symbol,"1m")
        except (KeyError, TypeError, ValueError): candles=[]
        if len(candles) < 12: continue
        try:
            from app.services.contracts import annotate_chain
            # The dashboard is a read view, not another market-data engine. Only use
            # option chains already warmed by the scanner so opening a browser cannot
            # stall scans or create a burst of upstream requests.
            current_expiration = q.timestamp.astimezone(q.timestamp.tzinfo).date()
            raw_chain = (provider.cached_option_chain(q.symbol, current_expiration) or []
                         if hasattr(provider, "cached_option_chain")
                         else provider.option_chain(q.symbol))
            chain=annotate_chain(raw_chain,q.symbol,provider.status().latest_timestamp)
        except (KeyError, TypeError, ValueError): chain=[]
        levels[q.symbol]=levels_for(candles)
        bias[q.symbol]="bullish" if candles[-1].close > levels[q.symbol]["vwap"] else "neutral"
        setups += structured_setups(q.symbol,candles,q,chain,status)
        lottos += lottery_candidates(q.symbol,candles,q,chain,status)
    return DashboardOut(provider_status=status, quotes=quotes, market_session=session, volatility_proxy=14.2, levels=levels, directional_bias=bias, news_warning="Economic calendar adapter unavailable in Phase 1; no events fabricated.", normal_setups=setups, lottery_setups=sorted(lottos, key=lambda x: x.setup_score, reverse=True)[:3], no_trade=(not setups and not lottos), paper_account={"mode":"PAPER ONLY", "equity": settings.paper_account_size, "kill_switch": False, "structured_risk_percent": settings.structured_risk_percent, "lottery_daily_limit": 40})

@router.get("/candles/{symbol}")
def candles(symbol: str, timeframe: str="1m"):
    settings = get_settings()
    symbol = symbol.upper()
    if symbol not in settings.symbol_list:
        raise HTTPException(status_code=404, detail="Symbol is not configured")
    if timeframe not in {"1m", "5m"}:
        raise HTTPException(status_code=422, detail="Timeframe must be 1m or 5m")
    return get_provider().candles(symbol, timeframe)

@router.get("/journal")
def journal(db: Session = Depends(get_db)):
    signals = db.scalars(select(Signal).order_by(Signal.generated_at.desc())).all()
    return [{"id": signal.id, "symbol": signal.symbol, "signal_type": signal.signal_type,
             "status": signal.status, "generated_at": signal.generated_at,
             "payload": signal.payload} for signal in signals]

@router.get("/analytics")
def analytics(db: Session = Depends(get_db)):
    outcomes = db.scalars(select(TradeOutcome)).all()
    returns = [float(row.payload.get("return_pct", 0)) for row in outcomes]
    winners = [value for value in returns if value > 0]
    losers = [value for value in returns if value < 0]
    sample_size = len(returns)
    gross_profit = sum(winners)
    gross_loss = abs(sum(losers))
    return {
        "minimum_sample_size": 30,
        "sample_size": sample_size,
        "statistically_promising": sample_size >= 30,
        "win_rate": round(len(winners) / sample_size * 100, 1) if sample_size else 0,
        "profit_factor": round(gross_profit / gross_loss, 2) if gross_loss else None,
        "average_winner": round(gross_profit / len(winners), 1) if winners else 0,
        "average_loser": round(sum(losers) / len(losers), 1) if losers else 0,
        "expectancy": round(sum(returns) / sample_size, 1) if sample_size else 0,
        "message": "Seeded paper results are illustrative, not statistically promising."
    }
