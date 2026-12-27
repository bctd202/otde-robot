export interface ProviderStatus { provider:string; mode:string; status:string; delay_seconds:number; latest_timestamp:string; message:string }
export interface Quote { symbol:string; price:number; timestamp:string }
export interface Contract { option_symbol:string; bid:number; ask:number; volume:number; open_interest:number; delta:number|null; gamma:number|null; normalized_symbol?:string|null; provider?:string; data_mode?:string; verification_status?:string; verification_reason?:string; bid_timestamp?:string|null; ask_timestamp?:string|null; timestamp?:string; actionable?:boolean; expiration?:string; strike?:number; right?:string }
export interface Setup { symbol:string; name:string; direction:string; grade:string; score:number; entry_trigger:number; invalidation:number; target1:number; target2:number; reward_risk:number; contract:Contract|null; confluences:string[] }
export interface Lottery { symbol:string; option_symbol:string; normalized_symbol:string|null; provider:string; data_mode:string; verification_status:string; verification_reason:string; bid_timestamp:string; ask_timestamp:string; quote_timestamp:string; actionable:boolean; right:string; strike:number; expiration:string; bid:number; ask:number; midpoint:number; total_debit:number; spread_percent:number; delta:number|null; gamma:number|null; underlying_trigger:number; underlying_invalidation:number; break_even:number; estimated_2x_underlying:number; estimated_5x_underlying:number; estimated_10x_underlying:number; setup_score:number; explanation:string; worthless_reasons:string[] }
export interface LotteryTrackerSummary {
  path_evidence?:{basis:string;size_available:boolean;thresholds:{multiple:number;distinct_quotes:number;minutes_to_first:number|null;lowest_before_hit_percent:number|null;longest_observed_span_seconds:number}[]};
  id:string;trading_date:string;symbol:string;option_symbol:string;expiration:string;right:string;strike:number;
  status:'ACTIVE'|'CLOSED';first_seen_at:string;last_qualified_at:string;last_quote_at:string|null;closed_at:string|null;
  entry_ask:number;entry_bid:number;entry_cost:number;entry_underlying_price:number;setup_score:number;
  latest_bid:number|null;latest_ask:number|null;latest_sellable_value:number|null;latest_multiple:number|null;
  latest_return_percent:number|null;peak_bid:number;peak_sellable_value:number;peak_multiple:number;
  peak_return_percent:number;peak_bid_at:string|null;hit_2x_at:string|null;hit_5x_at:string|null;hit_10x_at:string|null;
  point_count:number;entry_wave_id:string;exit_scenarios:LotteryExitScenarios;currently_qualified:boolean;provider:string;data_mode:string;verification_status:string;
  verification_reason:string;actionable:boolean;max_quote_gap_minutes:number;collection_interrupted:boolean;
}
export interface LotteryExitScenario {
  target_multiple:number|null;target_hit:boolean;exit_reason:'TARGET_2X'|'TARGET_5X'|'SESSION_END'|'OPEN_MARK'|'NO_QUOTES';
  exit_at:string|null;exit_bid:number|null;exit_value:number|null;multiple:number|null;return_percent:number|null;
}
export interface LotteryExitScenarios {hold_to_last:LotteryExitScenario;take_2x:LotteryExitScenario;take_5x:LotteryExitScenario;limit_2x?:LotteryExitScenario;limit_5x?:LotteryExitScenario}
export interface LotteryRuleComparison {key:string;label:string;ending_value:number;pnl:number;return_percent:number|null}
export interface LotterySessionSummary {
  contract_count:number;entry_wave_count:number;total_entry_cost:number;hit_2x_count:number;hit_5x_count:number;
  hit_10x_count:number;best_observed_multiple:number;rule_comparisons:LotteryRuleComparison[];
  collection_health:{status:'COMPLETE'|'INTERRUPTED';interrupted_contracts:number;max_quote_gap_minutes:number;message:string};
}
export interface LotteryCashDaily {trading_date:string;entries:number;closed:number;skipped:number;daily_realized_pnl:number;cumulative_realized_pnl:number;cash:number;book_equity:number}
export interface LotteryCashPortfolio {key:string;label:string;starting_cash:number;daily_debit_cap:number;cash_available:number;book_equity:number;pnl:number;return_percent:number;maximum_drawdown:number;positions_taken:number;closed_positions:number;active_positions:number;unpriced_positions?:number;unpriced_cost?:number;skipped_insufficient_cash:number;skipped_daily_cap:number;wins:number;losses:number;daily:LotteryCashDaily[]}
export interface LotteryCashTracker {starting_cash:number;daily_debit_cap:number;quantity_per_entry:1;selection_rule:string;portfolios:LotteryCashPortfolio[];sensitivity_portfolios?:LotteryCashPortfolio[];accounting_note?:string;entry_basis:string;exit_basis:string;forward_only:true;historical_records_changed:false;paper_only:true}
export interface LotteryTrackerPoint {
  observed_at:string;quote_timestamp:string;bid_timestamp:string|null;ask_timestamp:string|null;
  bid:number;ask:number;midpoint:number;last:number;bid_value:number;ask_value:number;
  underlying_price:number|null;spread_percent:number;is_qualified:boolean;setup_score:number|null;
}
export interface LotteryTrackerList {
  trading_date:string;available_dates:string[];summary:LotterySessionSummary;trackers:LotteryTrackerSummary[];
  cash_tracker:LotteryCashTracker;entry_basis:string;performance_basis:string;accounting_note:string;paper_only:boolean;
}
export interface LotteryTrackerDetail {
  tracker:LotteryTrackerSummary;points:LotteryTrackerPoint[];entry_basis:string;performance_basis:string;paper_only:boolean;
}
export interface LiquidityLevels { previous_day_high:number|null; previous_day_low:number|null; opening_range_high:number; opening_range_low:number; session_high:number; session_low:number; vwap:number; equal_highs:number[]; equal_lows:number[] }
export interface Dashboard { provider_status:ProviderStatus; quotes:Quote[]; market_session:string; volatility_proxy:number|null; levels:Record<string,LiquidityLevels>; directional_bias:Record<string,string>; news_warning:string; normal_setups:Setup[]; lottery_setups:Lottery[]; no_trade:boolean; paper_account:Record<string,string|number|boolean> }
export interface JournalSignal { id:number; symbol:string; signal_type:string; status:string; generated_at:string; payload:Record<string,unknown> }
export interface Analytics { minimum_sample_size:number; sample_size:number; statistically_promising:boolean; win_rate:number; profit_factor:number|null; average_winner:number; average_loser:number; expectancy:number; message:string }
export type SignalStatus='BUY'|'WATCH'|'MISSED'|'PASS'|'UNAVAILABLE';
export type StrategyMode='ONE_MIN_0DTE'|'STRUCTURED_INTRADAY';
export type StrategyView='ALL'|StrategyMode;
export type ParlayDirection='call'|'put'|'none';
export type ScoreLabel='PLAY'|'WATCH CLOSELY'|'DEVELOPING'|'PASS';
export interface ParlayContract extends Contract { symbol:string; expiration:string; strike:number; right:string; last:number; iv:number|null; theta:number|null; vega:number|null; timestamp:string; bid_timestamp?:string|null; ask_timestamp?:string|null; provider?:string; data_mode?:string; verification_status?:string; verification_reason?:string; actionable?:boolean; normalized_symbol?:string|null }
export interface ParlayCandidate {
  ranking_position:number; symbol:string; rank:string; direction:ParlayDirection; signal_status:SignalStatus;
  score:number; score_label:ScoreLabel; underlying_price:number|null; contract:ParlayContract|null;
  contract_cost:number|null; midpoint:number|null; spread_percent:number|null; entry_low:number|null;
  entry_high:number|null; no_chase_price:number|null; underlying_trigger:number|null;
  underlying_invalidation:number|null; first_underlying_target:number|null; stretch_underlying_target:number|null;
  first_option_target:number|null; stretch_option_target:number|null; reasons:string[]; rejection_reasons:string[];
  unavailable_reason:string|null; primary_action:string; generated_at:string; data_freshness:string;
  contract_verification_status?:string; contract_verification_reason?:string|null; actionable?:boolean; demo_mode?:boolean;
  lifecycle_id?:string|null; lifecycle_status?:'WATCH'|'BUY'|'ENTERED'|'EXPIRED'|'MISSED'|'INVALIDATED'|null;
  first_seen_at?:string|null; triggered_at?:string|null; last_verified_at?:string|null; valid_until?:string|null;
  validity_reason?:string|null;
  strategy_mode:StrategyMode;strategy_version:string;timeframe_context:string;target_dte:string;
}
export interface ApiBudget {safety_limit:number|null;used_last_minute:number|null;remaining:number|null;provider_allowed:number|null;provider_used:number|null;provider_available:number|null;resets_at:string|null;paused:boolean}
export interface ScannerHealth { candidate_count:number;unavailable_candidate_count:number;provider_status:string;engine_status?:string;heartbeat_at?:string|null;last_completed_scan_at?:string|null;evaluation_candle_at?:string|null;next_evaluation_at?:string|null;last_error?:string|null;api_budget?:ApiBudget;data_quality?:{connected?:boolean;last_event_at?:string|null;last_error?:string|null;subscription_count?:number;configured_symbols?:number;symbols_with_candles?:number};operator_hold?:boolean;control_updated_at?:string|null;market_session?:string;next_market_open_at?:string|null;schedule_mode?:'REGULAR_MARKET_HOURS' }
export interface ScannerControlResponse {operator_hold:boolean;engine_status:string;market_session:string;next_market_open_at:string|null;control_updated_at:string;message:string;paper_only:true}
export interface ParlayResponse { provider_status:ProviderStatus; universe:string[]; candidates:ParlayCandidate[]; scanner_health:ScannerHealth; paper_only:boolean }
export interface SignalAlert {id:number;lifecycle_id:string|null;symbol:string;event_type:string;message:string;created_at:string;payload:Record<string,unknown>;acknowledged:boolean}
export interface SignalAlertsResponse {alerts:SignalAlert[];latest_id:number;paper_only:boolean}
export interface DailyWatchResponse { trading_date:string;symbols:string[];slots_used:number;slot_limit:number }
export type PaperDecision='HOLD'|'TAKE_PROFIT'|'EXIT'|'DATA_UNAVAILABLE'|'EXPIRED'|'CLOSED';
export interface PaperPosition {
  id:number; symbol:string; option_symbol:string; direction:'call'|'put'; expiration:string; strike:number;
  strategy_mode:StrategyMode;strategy_version:string;
  quantity:number; entry_option_price:number; entry_underlying_price:number; total_debit:number;
  underlying_trigger:number; underlying_invalidation:number; first_underlying_target:number;
  stretch_underlying_target:number; first_option_target:number; stretch_option_target:number;
  score:number; score_label:string; entry_reasons:string[]; provider_mode:string; opened_at:string;
  closed_at:string|null; exit_option_price:number|null; exit_underlying_price:number|null; exit_reason:string|null;
  lifecycle_status:'ACTIVE'|'EXPIRED'|'CLOSED'; expired_at:string|null; current_option_price:number|null; current_underlying_price:number|null;
  unrealized_pnl:number|null; realized_pnl:number|null; pnl_percent:number|null; decision_status:PaperDecision;
  data_freshness:string; next_action:string; last_marked_at:string|null; paper_only:boolean;
}
export interface PaperPositionsResponse { positions:PaperPosition[]; paper_only:boolean }
export interface PerformanceMetrics { total_triggered_signals:number;resolved_signals:number;open_signals:number;targets_hit:number;stops_hit:number;timed_exits:number;invalidated_missed:number;data_gap_signals:number;quality_exclusions:number;wins:number;losses:number;breakeven:number;win_rate:number;average_r:number;cumulative_r:number;profit_factor:number|null;average_win_r:number;average_loss_r:number;maximum_drawdown_r:number;exposure_ticker_days:number;exposure_minutes:number;average_duration:number;average_mfe:number;average_mae:number;average_return_pct?:number;cumulative_return_pct?:number;maximum_drawdown_pct?:number }
export interface AutomatedOptionShadow {
  status:'ACTIVE'|'EXIT_PENDING'|'CLOSED'|'OPTION_QUOTE_GAP';option_symbol:string;entry_ask:number;entry_bid:number|null;
  entry_quote_at:string|null;entry_cost_dollars:number;exit_reason:string|null;exit_bid:number|null;exit_ask:number|null;
  exit_quote_at:string|null;quote_lag_seconds:number|null;exit_value_dollars:number|null;pnl_dollars:number|null;
  return_percent:number|null;gap_reason:string|null;entry_basis:'ASK';exit_basis:'BID';contract_multiplier:number;
  fees_modeled:false;additional_slippage_modeled:false;paper_only:true;
}
export interface AutomatedOptionShadowMetrics {
  evidence_audit?:ShadowEvidenceAudit;
  selected_positions?:number;selected_quote_coverage_percent?:number;
  tracked_positions:number;closed_with_quote:number;quote_gaps:number;active_positions:number;exit_pending:number;
  untracked_selected_positions:number;quote_coverage_percent:number;wins:number;losses:number;cumulative_pnl_dollars:number;
  average_pnl_dollars:number;average_return_percent:number;entry_basis:string;exit_basis:string;forward_only:true;
  headline_metrics:false;fees_modeled:false;additional_slippage_modeled:false;paper_only:true;
}
export interface ShadowEvidenceAudit {
  quoted_trades:number;flagged_trades:number;best_entry_day:string|null;best_day_pnl_dollars:number|null;
  without_best_day_pnl_dollars:number|null;basis:string;historical_records_changed:false;
  daily:{date:string;pnl_dollars:number}[];
  flagged_examples:{signal_id:string;ticker:string;date:string;pnl_dollars:number;flags:string[];
    entry_quote_at:string|null;entry_observed_at:string;exit_quote_at:string|null;exit_observed_at:string;
    quote_lag_seconds:number|null}[];
}
export interface CollectionEvidence {
  scan_timing?:{measured_scans:number;window_scans:number;over_minute_scans:number;p95_seconds:number|null;
    latest_at:string|null;latest_phases_ms:Record<string,number>;basis:string};
  status:'CURRENT'|'STALE'|'CLOSED'|'HELD'|'WARMING_UP';has_coverage_gaps:boolean;basis:string;
  sessions:{date:string;expected_minutes:number;observed_minutes:number;missing_minutes:number;
    coverage_percent:number|null;complete_session:boolean;
    input_coverage?:{symbol:string;valid_minutes:number;expected_minutes:number}[];
    input_evidence_started_at?:string|null;input_basis?:string}[];
}
export interface ScannerHealth {collection_evidence?:CollectionEvidence}
export interface ExecutionScenarioMetrics {pnl_dollars:number;average_pnl_dollars:number;wins:number;losses:number;breakeven:number}
export interface ExecutionCostBreakdown {label:string;closed_with_quote:number;observed_pnl_dollars:number;net_pnl_dollars:number;stress_pnl_dollars:number}
export interface ExecutionCostAnalysis {
  matched_underlying_metrics?:PerformanceMetrics;
  closed_with_quote:number;observed:ExecutionScenarioMetrics;net_after_costs:ExecutionScenarioMetrics;
  stress:ExecutionScenarioMetrics;by_ticker:ExecutionCostBreakdown[];by_exit_reason:ExecutionCostBreakdown[];
  assumptions:{commission_per_contract_dollars:number;additional_fees_per_contract_dollars:number;
    extra_slippage_per_side_option_dollars:number;round_trip_fixed_cost_dollars:number;
    observed_fill_basis:string;stress_fill_basis:string};
  forward_only:true;historical_records_changed:false;paper_only:true;
}
export interface PaperMoneyDailyPoint {trading_date:string;entries:number;closed:number;skipped:number;daily_realized_pnl_dollars:number;cash_dollars:number;capital_at_cost_dollars:number;book_equity_dollars:number;cumulative_realized_pnl_dollars:number}
export interface PaperMoneyPortfolio {
  active_capital_at_cost_dollars?:number;unpriced_exit_cost_dollars?:number;
  equity_excluding_unpriced_exits_dollars?:number;liquidation_value_dollars?:number|null;
  key:'ALL'|'CORE';label:string;starting_cash_dollars:number;cash_available_dollars:number;
  capital_at_cost_dollars:number;book_equity_dollars:number;realized_pnl_dollars:number;return_percent:number;
  maximum_drawdown_dollars:number;maximum_drawdown_percent:number;total_entry_debits_dollars:number;
  positions_taken:number;closed_positions:number;active_positions:number;quote_gaps:number;exit_pending:number;
  skipped_insufficient_cash:number;wins:number;losses:number;daily:PaperMoneyDailyPoint[];
}
export interface PaperMoneyTracker {
  starting_cash_dollars:number;quantity_per_entry:1;portfolios:PaperMoneyPortfolio[];entry_basis:string;
  exit_basis:string;open_value_basis:string;fees_modeled:false;additional_slippage_modeled:false;
  forward_only:true;historical_records_changed:false;paper_only:true;
}
export interface OptionPathResearch {
  definition:{version:string;code_fingerprint:string;maximum_hold_minutes:number[];collection:string};
  observations:number;quoted_observations:number;gap_observations:number;observed_plays:number;
  fixed_cost_per_contract:number;additional_requests:number;note:string;
  scenarios:{maximum_hold_minutes:number;matched_plays:number;incomplete_plays:number;
    baseline_net_dollars:number;alternative_net_dollars:number;difference_dollars:number}[];
}
export interface ResearchCohort {key:'CORE'|'EXPERIMENTAL';label:string;tickers:string[];selected_plays:number;resolved_plays:number;total_r:number;average_r:number;win_rate:number;profit_factor:number|null;maximum_drawdown_r:number}
export interface OptionShadowBreakdown {label:string;closed_with_quote:number;wins:number;losses:number;pnl_dollars:number}
export interface ResearchBreakdowns {cohorts:ResearchCohort[];input_cohorts?:{label:string;selected_plays:number;resolved_plays:number;total_r:number}[];option_shadow_by_ticker:OptionShadowBreakdown[];option_shadow_by_exit_reason:OptionShadowBreakdown[];cohort_definition:string;historical_records_changed:false}
export interface PerformanceSignal { signal_id:string;source:'LIVE'|'BACKTEST'|'UNKNOWN'|'LEGACY';ticker:string;direction:'CALL'|'PUT';setup_type:string;strategy_mode:StrategyMode;strategy_version:string;trading_date:string;triggered_at:string;entry_price:number;stop_price:number;target_price:number;exit_at:string|null;exit_price:number|null;exit_reason:string;result_r:number|null;result_return_pct:number|null;return_basis?:'UNDERLYING'|'PAPER_OPTION';paper_entry_option_price?:number|null;paper_exit_option_price?:number|null;initial_risk_points:number;initial_risk_pct:number;mfe_return_pct:number;mae_return_pct:number;duration_minutes:number|null;score:number;mfe_r:number;mae_r:number;user_entered:boolean;analytics_eligible:boolean;analytics_exclusion_reason:string|null;option_snapshot:Record<string,unknown>|null;strategy_snapshot:Record<string,unknown>;condition_snapshot:Record<string,unknown>;conservative_same_candle:boolean;automated_option_shadow:AutomatedOptionShadow|null }
export interface PerformanceDailyPoint {trading_date:string;result_r:number;return_pct:number;cumulative_r:number;cumulative_return_pct:number;resolved:number;wins:number;losses:number;option_pnl_dollars:number;cumulative_option_pnl_dollars:number;option_closed:number}
export interface MarketMovementDailyPoint {trading_date:string;raw_move_pct:number;directional_move_pct:number;cumulative_raw_move_pct:number;cumulative_directional_move_pct:number;resolved:number}
export interface MarketMovementData {resolved_with_prices:number;average_directional_move_pct:number;positive_direction_rate:number;cumulative_directional_move_pct:number;net_raw_underlying_move_pct:number;average_raw_underlying_move_pct:number;daily:MarketMovementDailyPoint[]}
export interface PerformanceOutcomePoint {outcome:string;count:number}
export interface PerformanceChartData {daily:PerformanceDailyPoint[];outcomes:PerformanceOutcomePoint[]}
export interface Pagination {page:number;page_size:number;total_items:number;total_pages:number}
export interface PerformanceResponse {measurement_integrity?:{current_model:string;mixed_models:boolean;historical_records_changed:false;cohorts:{basis:string;label:string;selected_plays:number;resolved_plays:number;total_r:number}[]};option_path_research?:OptionPathResearch;selection_integrity?:{basis:string;legacy_linked_rows_included:number;historical_records_changed:false};metrics:PerformanceMetrics;raw_metrics:PerformanceMetrics;option_shadow_metrics:AutomatedOptionShadowMetrics;execution_cost_analysis:ExecutionCostAnalysis;paper_money_tracker:PaperMoneyTracker;research_breakdowns:ResearchBreakdowns;chart_data:PerformanceChartData;market_movement:MarketMovementData;pagination:Pagination;signals:PerformanceSignal[];scope:{source:string;strategy_mode:string;user_entered:boolean;deduplication:string};timezone:string;underlying_only:boolean;paper_only:boolean}
export interface BacktestRun {strategy_snapshot?:{evidence_mode?:string;result_model_version?:string;diagnostics?:{verified_buy_entries:number;underlying_only_entries:number;rejected_live_gate:number;input_gaps:number}};id:string;requested_start:string;requested_end:string;actual_start:string|null;actual_end:string|null;tickers:string[];status:string;warnings:string[];failures:Record<string,string>;started_at:string;completed_at:string|null}
export interface AccountEquityPoint {
  at:string;date:string;equity_cents:number|null;return_percent:number|null;unpriced_positions:number;
  manual_write_off_count?:number;basis?:string;
}

export interface WriteOffAdjustments {
  version:string;count:number;loss_cents:number;first_recorded_at:string|null;last_recorded_at:string|null;
  verified_exit_evidence:boolean|null;historical_snapshots_rewritten:false;
  adjustments:{event_id:number;at:string;position_id:number;option_symbol:string;loss_cents:number;assumed_proceeds_cents:0;approval_ref:string}[];
}

export interface MainResearchView {
  version:string;excluded_count:number;excluded_debit_cents:number;equity_cents:number|null;realized_cents:number;
  equity_history:NonNullable<ForwardAccount['equity_history']>;basis:'ADJUSTED_RESEARCH_VALUE_NOT_CASH';
  cash_ledger_changed:false;capacity_replayed:false;reason:string;included_manual_write_off_count:number;
}

export interface PaperAccountChoice {key:string;label:string;archived:boolean}
export interface PendingPaperAccount {
  status:'NOT_STARTED'|'SCHEDULED';paper_only:true;account_key?:string;accounts?:PaperAccountChoice[];
  scheduled_start?:string;starting_cash_cents?:number;
  activation_required?:boolean;
}
export interface ClosedTradeDay {date:string;net_cents:number;closed_trades:number}
export interface ForwardAccount {
  research_view?:MainResearchView|null;
  data_exclusions?:{version:string;state:string;excluded_count:number;excluded_debit_cents:number;reason:string;
    positions:{id:number;option_symbol:string;entry_debit_cents:number;entry_at:string;reason:string}[]};
  open_trades?:MoneyTrade[];recent_trades?:MoneyTrade[];
  write_off_adjustments?:WriteOffAdjustments;confirmed_realized_cents?:number;
  equity_basis?:string;complete_verified_account_return?:boolean;
  execution_boundaries?:{at:string;execution_version:string;reason:string}[];
  lifecycle_boundaries?:{at:string;lifecycle_version:string;reason:string}[];
  lifecycle_policy?:{version:string;ended_contracts_use_live_slots:boolean;missing_proceeds_are_zero:boolean};
  expired_unresolved_count?:number;expired_unresolved_debit_cents?:number;
  unresolved_expirations?:MoneyTrade[];
  status:'ACTIVE'|'ARCHIVED';paper_only:true;account_key:string;accounts?:PaperAccountChoice[];activated_at:string;as_of:string;processed_at:string;processing_stale:boolean;
  policy:{label?:string;starting_cash_cents:number;max_positions:number;max_entry_cents:number;slippage_premium_cents?:number;slippage_cents_per_share?:number;opening_commission_cents:number;closing_commission_cents:number;fee_allowance_per_side_cents:number;quote_age_seconds:number;entry_deadline_seconds:number;exit_deadline_seconds:number};
  settled_cents:number;unsettled_cents:number;available_cents:number;reserved_exit_fees_cents:number;
  realized_cents:number;charged_fees_cents:number;open_entry_fees_cents:number;
  known_liquidation_cents:number;unpriced_positions:number;unpriced_debit_cents:number;equity_cents:number|null;
  equity_history?:{baseline_cents:number;started_at:string|null;daily:AccountEquityPoint[];intraday:AccountEquityPoint[];basis:string};
  daily:{date:string;cash_cents:number;realized_cents:number}[];
  loser_shadow?:{
    started_at:string;
    trades:{
      id:number; ticker:string; symbol:string; at:string; outcome_at:string|null;
      outcome:'Open'|'Closed'|'Manual write-off'|'Unknown exit'; status:string;
      actual_cents:number|null; shadow_cents?:number; difference_cents?:number;
      checked_at?:string; check_cents?:number; shadow_at?:string;
    }[];
  };
  spread_shadow?:{
    started_at:string; entries:number; unknown:number; saved_cents:number; missed_cents:number;
    unknown_closes?:Record<string,number>;
    flagged:{outcome_at?:string;id:number;ticker:string;symbol:string;at:string;spread:number;status:string;pnl:number|null}[];
  };
  closed_trade_daily?:ClosedTradeDay[];
  positions:{id:number;status:string;option_symbol:string;entry_debit_cents?:number;reason?:string;settles_at?:string|null;exit_requested_at?:string}[];
  events:{id:number;kind:string;at:string;settled_cents:number;unsettled_cents:number;fee_cents:number;realized_cents:number;detail:{ticker?:string;reason?:string;[key:string]:unknown}}[];
  pagination:{page:number;pages:number;total:number;page_size:number};
  trades?:MoneyTrade[];
  trade_pagination?:{page:number;pages:number;total:number;view?:'INCLUDED'|'EXCLUDED'|'ALL'};
}

export interface MoneyTrade {
  id:number;status:string;option_symbol:string;entry_debit_cents?:number;
  expiration?:string;entry_dte?:number;lifecycle_label?:string|null;capacity_released?:boolean;
  net_proceeds_cents?:number|null;estimated_net_proceeds_cents?:number|null;
  net_pnl_cents?:number;entry_at?:string;exit_at?:string;exit_reason?:string;reason?:string;
  valuation?:{bid_at:string;[key:string]:unknown};
  manual_write_off?:{version:string;at:string;approval_ref:string;assumed_proceeds_cents:0;modeled_loss_cents:number;actual_exit_verified:false;reason:string;[key:string]:unknown};
  tracker_id?:string;[key:string]:unknown;
}

export interface LottoTrialChoice {key:string;label:string;scope:'combined'|'directional';generation?:'multi'|'single'|'directional'}
export interface LottoDirectionResult {
  right:'call'|'put';entered:number;closed:number;open:number;unpriced:number;pending:number;skipped:number;realized_cents:number;
}
export interface LottoTrialActive extends Pick<ForwardAccount,'account_key'|'as_of'|'processed_at'|'equity_cents'|'equity_history'> {
  status:'ACTIVE';accounts:LottoTrialChoice[];policy:{starting_cash_cents:number;[key:string]:unknown};
  slots_free?:number;slots_used?:number;slot_limit?:number;expired_unknown_count?:number;expired_debit_cents?:number;
  accepting_new_discoveries?:boolean;reserved_closing_costs_cents?:number;
  settled_cents:number;unsettled_cents:number;realized_cents:number;unpriced_positions:number;
  direction_breakdown:LottoDirectionResult[];
  trades:MoneyTrade[];pagination:{page:number;pages:number;total:number};
}
export type LottoTrialResponse=LottoTrialActive|{status:'SCHEDULED'|'NOT_STARTED';account_key:string;accounts:LottoTrialChoice[];scheduled_start:string|null;activation_required?:boolean};

export interface DebitSpreadAccountData {
  account_key:string; status:'NOT_ACTIVATED'|'ACTIVE'|'PAUSED'; enabled:boolean; paper_only:boolean;
  baseline_account:string; starting_cash_cents:number; activation_required?:boolean;
  activated_at?:string; processed_at?:string; as_of?:string;
  equity_cents?:number|null; available_cents?:number|null; settled_cents?:number; unsettled_cents?:number;
  realized_cents?:number; unknown_positions?:number; held_positions?:number; pending_positions?:number;
  opportunities?:number; skips?:number; page?:number; pages?:number;
  history?:{at:string;equity_cents:number|null;cash_cents:number;unknown:number}[];
  entry_quote_coverage?:{requested:number;quoted:number;filled:number};exit_quote_coverage?:{requested:number;quoted:number;filled:number};
  matched?:{entered_pairs:number;closed_priced_pairs:number;unresolved_pairs:number;complete:boolean;
    spread_closed_subset_pnl_cents:number;baseline_closed_subset_pnl_cents:number};
  positions?:{id:number;status:string;ticker:string;mode:string;reason?:string;entry_debit_cents?:number;net_pnl_cents?:number;
    long?:{normalized_option_symbol?:string};short?:{normalized_option_symbol?:string}}[];
}
