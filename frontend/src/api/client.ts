import type { Analytics, DailyWatchResponse, Dashboard, JournalSignal, LotteryTrackerDetail, LotteryTrackerList, PaperPosition, PaperPositionsResponse, ParlayCandidate, ParlayResponse, ScannerControlResponse, SignalAlertsResponse } from '../types';
const API = import.meta.env.VITE_API_URL ?? '/api';
async function request<T>(path:string):Promise<T> { const response=await fetch(`${API}${path}`); if(!response.ok) throw new Error(`${path} returned ${response.status}`); return response.json() as Promise<T>; }
async function send<T>(path:string,body:unknown):Promise<T> { const response=await fetch(`${API}${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); if(!response.ok){const detail=await response.json().catch(()=>({detail:`request returned ${response.status}`})) as {detail?:string};throw new Error(detail.detail??`request returned ${response.status}`)}return response.json() as Promise<T> }
async function remove<T>(path:string):Promise<T> { const response=await fetch(`${API}${path}`,{method:'DELETE'});if(!response.ok)throw new Error(`${path} returned ${response.status}`);return response.json() as Promise<T> }
export const getDashboard=()=>request<Dashboard>('/dashboard');
export const getForwardPaperAccount=(page=1,accountKey?:string,tradeView:'INCLUDED'|'EXCLUDED'|'ALL'='INCLUDED')=>request<import('../types').ForwardAccount|import('../types').PendingPaperAccount>(`/forward-paper-account?page=${page}${accountKey?`&account_key=${encodeURIComponent(accountKey)}`:''}${tradeView==='INCLUDED'?'':`&trade_view=${tradeView}`}`);
export const getLottoPaperTrial=(page=1,accountKey?:string,view='ENTERED')=>request<import('../types').LottoTrialResponse>(`/lotto-paper-trials?page=${page}${accountKey?`&account_key=${encodeURIComponent(accountKey)}`:''}&view=${view}`);
export const getJournal=()=>request<JournalSignal[]>('/journal');
export const getAnalytics=()=>request<Analytics>('/analytics');
export const getParlays=()=>request<ParlayResponse>('/parlays');
export const setScannerControl=(action:'HOLD'|'RESUME')=>send<ScannerControlResponse>('/scanner-control',{action});
export const getDailyWatch=()=>request<DailyWatchResponse>('/daily-watch');
export const addDailyWatch=(symbol:string)=>send<DailyWatchResponse>('/daily-watch',{symbol});
export const removeDailyWatch=(symbol:string)=>remove<DailyWatchResponse>(`/daily-watch/${encodeURIComponent(symbol)}`);
export const getPaperPositions=()=>request<PaperPositionsResponse>('/paper-positions');
export const getSignalAlerts=(afterId=0)=>request<SignalAlertsResponse>(`/signal-alerts?after_id=${afterId}`);
export const getLotteryTrackers=(tradingDate?:string)=>request<LotteryTrackerList>(`/lottery-trackers${tradingDate?`?trading_date=${encodeURIComponent(tradingDate)}&limit=200`:'?limit=200'}`);
export const getLotteryTracker=(id:string)=>request<LotteryTrackerDetail>(`/lottery-trackers/${encodeURIComponent(id)}`);
export const paperEnter=(candidate:ParlayCandidate,providerMode:string)=>{
  if(!candidate.contract||candidate.underlying_price===null||candidate.underlying_trigger===null||candidate.underlying_invalidation===null||candidate.first_underlying_target===null||candidate.stretch_underlying_target===null||candidate.first_option_target===null||candidate.stretch_option_target===null)throw new Error('Candidate trade plan is incomplete');
  return send<PaperPosition>('/paper-positions',{symbol:candidate.symbol,option_symbol:candidate.contract.option_symbol,direction:candidate.direction,strategy_mode:candidate.strategy_mode,strategy_version:candidate.strategy_version,expiration:candidate.contract.expiration,strike:candidate.contract.strike,quantity:1,option_ask:candidate.contract.ask,underlying_entry_price:candidate.underlying_price,underlying_trigger:candidate.underlying_trigger,underlying_invalidation:candidate.underlying_invalidation,first_underlying_target:candidate.first_underlying_target,stretch_underlying_target:candidate.stretch_underlying_target,first_option_target:candidate.first_option_target,stretch_option_target:candidate.stretch_option_target,score:candidate.score,score_label:candidate.score_label,reasons:candidate.reasons,signal_status:candidate.signal_status,provider_mode:providerMode,entry_timestamp:new Date().toISOString(),paper_only:true});
};
export const exitPaperPosition=(id:number,reason:string)=>send<PaperPosition>(`/paper-positions/${id}/exit`,{reason,paper_only:true});
export const getPerformance=(strategyMode:'ONE_MIN_0DTE'|'STRUCTURED_INTRADAY'='ONE_MIN_0DTE',options:{page?:number;pageSize?:number;view?:'ALL'|'OPEN'|'COMPLETED'|'EXCLUDED';paperStartingCash?:number;commissionPerContract?:number;additionalFeesPerContract?:number;extraSlippagePerSide?:number}={})=>{
  const params=new URLSearchParams({strategy_mode:strategyMode,page:String(options.page??1),page_size:String(options.pageSize??25),view:options.view??'ALL',paper_starting_cash:String(options.paperStartingCash??2000),commission_per_contract:String(options.commissionPerContract??1),additional_fees_per_contract:String(options.additionalFeesPerContract??1),extra_slippage_per_side:String(options.extraSlippagePerSide??.01)});
  return request<import('../types').PerformanceResponse>(`/performance?${params.toString()}`);
};
export const getBacktests=()=>request<import('../types').BacktestRun[]>('/backtests');
export const getRetestResearch=(page=1,view:'accounts'|'opportunities'='accounts')=>request<import('../components/RetestResearch').RetestResponse>(`/retest-research?page=${page}&view=${view}`);
export const startBacktest=(start:string,end:string,tickers:string[])=>send<import('../types').BacktestRun>('/backtests',{start,end,tickers});

export const getDebitSpreadAccount=(page=1)=>request<import('../types').DebitSpreadAccountData>(`/debit-spread-account?page=${page}`);
export const getEntryCapReview=(page=1)=>request<import('../components/EntryCapReview').EntryCapReviewData>(`/entry-cap-review?page=${page}`);
export const getSkippedLab=(account:string)=>request<import('../components/SkippedPlaysLab').LabResponse>(
  `/lotto-skipped-lab?account_key=${encodeURIComponent(account)}`);
