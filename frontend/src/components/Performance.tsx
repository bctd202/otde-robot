import {useEffect,useMemo,useState} from 'react';
import {getPerformance} from '../api/client';
import {formatEasternDateTime} from '../lib/dates';
import {OneMinuteRules,OptionResearchLab} from './OptionResearchLab';
import {ForwardPaperAccount} from './ForwardPaperAccount';
import {ShadowEvidenceChecks} from './EvidenceChecks';
import type {ExecutionCostAnalysis,OptionShadowBreakdown,PaperMoneyPortfolio,PerformanceDailyPoint,PerformanceResponse,PerformanceSignal,ResearchCohort} from '../types';

type OutcomeUnit='R'|'DIRECTIONAL'|'RAW';
type PerformanceStrategy='ONE_MIN_0DTE'|'STRUCTURED_INTRADAY';
type LedgerView='ALL'|'OPEN'|'COMPLETED'|'EXCLUDED';
type GraphPoint={trading_date:string;daily_value:number;cumulative_value:number;resolved:number};

const PAGE_SIZES=[10,25,50];
const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const strategyName=(mode:PerformanceStrategy)=>mode==='STRUCTURED_INTRADAY'?'Structured Intraday · 5–14 DTE':'1-Min · true 0DTE';
const shortDate=(value:string)=>new Date(`${value}T12:00:00`).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const humanize=(value:string)=>value.replaceAll('_',' ').replaceAll('-',' ');
const validResponse=(value:PerformanceResponse)=>Array.isArray(value?.signals)&&Array.isArray(value?.chart_data?.daily)&&Array.isArray(value?.market_movement?.daily)&&Array.isArray(value?.research_breakdowns?.cohorts)&&Array.isArray(value?.paper_money_tracker?.portfolios)&&Boolean(value?.execution_cost_analysis)&&Boolean(value?.pagination)&&Boolean(value?.metrics);

function signed(value:number,digits=2,suffix=''):string{
  return `${value>0?'+':''}${value.toFixed(digits)}${suffix}`;
}

function graphPoints(data:PerformanceResponse,unit:OutcomeUnit):GraphPoint[]{
  if(unit==='R')return data.chart_data.daily.map(point=>({trading_date:point.trading_date,daily_value:point.result_r,cumulative_value:point.cumulative_r,resolved:point.resolved}));
  return data.market_movement.daily.map(point=>({trading_date:point.trading_date,resolved:point.resolved,
    daily_value:unit==='DIRECTIONAL'?point.directional_move_pct:point.raw_move_pct,
    cumulative_value:unit==='DIRECTIONAL'?point.cumulative_directional_move_pct:point.cumulative_raw_move_pct}));
}

function playMove(row:PerformanceSignal,unit:OutcomeUnit):number|null{
  if(unit==='R')return row.result_r;
  if(row.exit_price==null||row.entry_price<=0)return null;
  const raw=(row.exit_price-row.entry_price)/row.entry_price*100;
  return unit==='DIRECTIONAL'&&row.direction==='PUT'?-raw:raw;
}

function EmptyGraph({children}:{children:string}){
  return <div className="graph-empty"><span>Graph begins with qualified results</span><p>{children}</p></div>;
}

function CumulativeChart({points,unit}:{points:GraphPoint[];unit:OutcomeUnit}){
  if(points.length===0)return <EmptyGraph>{unit==='R'?'No completed, analytics-eligible plays are available yet.':'No eligible resolved plays with saved entry and exit prices are available yet.'}</EmptyGraph>;
  const width=760,height=260,left=52,right=18,top=18,bottom=40;
  const values=points.map(point=>point.cumulative_value);
  let min=Math.min(0,...values),max=Math.max(0,...values);
  if(max===min){max+=1;min-=1}
  const x=(index:number)=>points.length===1?(left+width-right)/2:left+index*(width-left-right)/(points.length-1);
  const y=(value:number)=>top+(max-value)*(height-top-bottom)/(max-min);
  const line=values.map((value,index)=>`${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  const zeroY=y(0);
  const fill=`${left},${zeroY} ${line} ${x(points.length-1)},${zeroY}`;
  const axisDigits=max-min<8?1:0;
  const label=unit==='R'?'Strategy R':unit==='DIRECTIONAL'?'directional underlying move':'raw underlying move';
  return <svg className="performance-line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Cumulative ${label} by trading day`}>
    {[0,.25,.5,.75,1].map(level=>{const value=min+(max-min)*level;const lineY=y(value);return <g key={level}><line className="graph-grid" x1={left} x2={width-right} y1={lineY} y2={lineY}/><text className="graph-axis" x={left-7} y={lineY+4} textAnchor="end">{value.toFixed(axisDigits)}{unit==='R'?'R':'%'}</text></g>})}
    <line className="graph-zero" x1={left} x2={width-right} y1={zeroY} y2={zeroY}/>
    <polygon className="graph-area" points={fill}/><polyline className="graph-line" points={line}/>
    {points.map((point,index)=><circle className="graph-point" key={point.trading_date} cx={x(index)} cy={y(values[index])} r="4"><title>{`${shortDate(point.trading_date)} · ${signed(values[index],2,unit==='R'?'R':'%')}`}</title></circle>)}
    <text className="graph-axis" x={left} y={height-13}>{shortDate(points[0].trading_date)}</text>
    <text className="graph-axis" x={width-right} y={height-13} textAnchor="end">{shortDate(points[points.length-1].trading_date)}</text>
  </svg>;
}

function DailyBars({points,unit}:{points:GraphPoint[];unit:OutcomeUnit}){
  const visible=points.slice(-30);
  if(visible.length===0)return <EmptyGraph>{unit==='R'?'Daily bars appear after the first resolved play.':'Daily bars appear after the first priced, resolved play.'}</EmptyGraph>;
  const width=620,height=250,left=45,right=14,top=16,bottom=38;
  const values=visible.map(point=>point.daily_value);
  const extent=Math.max(1,Math.abs(Math.min(0,...values)),Math.abs(Math.max(0,...values)));
  const y=(value:number)=>top+(extent-value)*(height-top-bottom)/(extent*2);
  const zeroY=y(0),slot=(width-left-right)/visible.length,barWidth=Math.min(48,Math.max(4,slot*.62));
  const every=Math.max(1,Math.ceil(visible.length/6));
  const label=unit==='R'?'Strategy R':unit==='DIRECTIONAL'?'directional underlying move':'raw underlying move';
  return <svg className="performance-bar-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Daily ${label} results`}>
    <line className="graph-zero" x1={left} x2={width-right} y1={zeroY} y2={zeroY}/>
    {visible.map((point,index)=>{const value=values[index],barY=value>=0?y(value):zeroY,barHeight=Math.max(1,Math.abs(y(value)-zeroY));return <g key={point.trading_date}><rect className={value>=0?'daily-bar positive':'daily-bar negative'} x={left+index*slot+(slot-barWidth)/2} y={barY} width={barWidth} height={barHeight} rx="2"><title>{`${shortDate(point.trading_date)} · ${signed(value,2,unit==='R'?'R':'%')} · ${point.resolved} resolved`}</title></rect>{index%every===0&&<text className="graph-axis" x={left+index*slot+slot/2} y={height-14} textAnchor="middle">{shortDate(point.trading_date)}</text>}</g>})}
  </svg>;
}

function OutcomeGraph({data}:{data:PerformanceResponse['chart_data']['outcomes']}){
  if(data.length===0)return <EmptyGraph>Outcome counts will appear once plays enter the ledger.</EmptyGraph>;
  const total=data.reduce((sum,item)=>sum+item.count,0);
  return <div className="outcome-graph" role="img" aria-label="Play outcome distribution">
    <div className="outcome-stack">{data.map(item=><span className={`outcome-segment outcome-${item.outcome.toLowerCase()}`} style={{width:`${100*item.count/total}%`}} key={item.outcome} title={`${item.outcome}: ${item.count}`}/>)}</div>
    <div className="outcome-legend">{data.map(item=><div key={item.outcome}><i className={`outcome-${item.outcome.toLowerCase()}`}/><span>{item.outcome.replaceAll('_',' ')}</span><strong>{item.count}</strong></div>)}</div>
  </div>;
}

function OptionEquityChart({points}:{points:PerformanceDailyPoint[]}){
  const optionPoints=points.filter(point=>point.option_closed>0);
  if(optionPoints.length===0)return <EmptyGraph>The ask-to-bid option curve begins with the first post-update automated exit.</EmptyGraph>;
  const width=620,height=250,left=52,right=18,top=18,bottom=40;
  const values=optionPoints.map(point=>point.cumulative_option_pnl_dollars);
  let min=Math.min(0,...values),max=Math.max(0,...values);if(min===max){min-=10;max+=10}
  const x=(index:number)=>optionPoints.length===1?(left+width-right)/2:left+index*(width-left-right)/(optionPoints.length-1);
  const y=(value:number)=>top+(max-value)*(height-top-bottom)/(max-min);
  const line=values.map((value,index)=>`${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  return <svg className="performance-line-chart option-line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Cumulative automated option shadow profit and loss">
    <line className="graph-zero" x1={left} x2={width-right} y1={y(0)} y2={y(0)}/><polyline className="graph-line" points={line}/>
    {optionPoints.map((point,index)=><circle className="graph-point" key={point.trading_date} cx={x(index)} cy={y(values[index])} r="4"><title>{`${shortDate(point.trading_date)} · ${dollars.format(values[index])}`}</title></circle>)}
    <text className="graph-axis" x={left} y={height-13}>{shortDate(optionPoints[0].trading_date)}</text><text className="graph-axis" x={width-right} y={height-13} textAnchor="end">{shortDate(optionPoints[optionPoints.length-1].trading_date)}</text>
  </svg>;
}

function PaperMoneyChart({portfolios}:{portfolios:PaperMoneyPortfolio[]}){
  const dates=[...new Set(portfolios.flatMap(portfolio=>portfolio.daily.map(point=>point.trading_date)))].sort();
  if(dates.length===0)return <EmptyGraph>The cash account begins with the first verified automated option entry.</EmptyGraph>;
  const width=760,height=270,left=66,right=18,top=20,bottom=42;
  const series=portfolios.map(portfolio=>{
    const byDate=new Map(portfolio.daily.map(point=>[point.trading_date,point.book_equity_dollars]));
    let value=portfolio.starting_cash_dollars;
    return {portfolio,values:dates.map(day=>{value=byDate.get(day)??value;return value})};
  });
  const values=series.flatMap(item=>item.values);
  let min=Math.min(...values),max=Math.max(...values);const padding=Math.max(25,(max-min)*.12);
  min-=padding;max+=padding;
  const x=(index:number)=>dates.length===1?(left+width-right)/2:left+index*(width-left-right)/(dates.length-1);
  const y=(value:number)=>top+(max-value)*(height-top-bottom)/(max-min);
  return <div className="paper-money-chart-wrap"><svg className="performance-line-chart paper-money-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Paper account equity comparison">
    {[0,.5,1].map(level=>{const value=min+(max-min)*level;return <g key={level}><line className="graph-grid" x1={left} x2={width-right} y1={y(value)} y2={y(value)}/><text className="graph-axis" x={left-7} y={y(value)+4} textAnchor="end">{dollars.format(value)}</text></g>})}
    {series.map(({portfolio,values:lineValues})=><polyline className={`paper-equity-line paper-${portfolio.key.toLowerCase()}`} points={lineValues.map((value,index)=>`${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ')} key={portfolio.key}/>) }
    <text className="graph-axis" x={left} y={height-13}>{shortDate(dates[0])}</text><text className="graph-axis" x={width-right} y={height-13} textAnchor="end">{shortDate(dates[dates.length-1])}</text>
  </svg><div className="paper-chart-legend">{portfolios.map(portfolio=><span key={portfolio.key}><i className={`paper-${portfolio.key.toLowerCase()}`}/>{portfolio.label}</span>)}</div></div>;
}

function PaperMoneyPanel({data,onStartingCashChange,loading}:{data:PerformanceResponse;onStartingCashChange:(value:number)=>void;loading:boolean}){
  const tracker=data.paper_money_tracker;
  return <section className="paper-money-panel" aria-label="Paper money tracker"><header><div><span>HISTORICAL CASH REPLAY · NOT THE FORWARD ACCOUNT</span><h3>Historical what-if balance · before costs</h3></div><strong>{dollars.format(tracker.starting_cash_dollars)} replay start · {tracker.quantity_per_entry} contract each</strong></header>
    <div className="bankroll-control"><span>Starting bankroll</span><div>{[250,500,1000,2000,2500].map(value=><button type="button" className={tracker.starting_cash_dollars===value?'active':''} disabled={loading} onClick={()=>onStartingCashChange(value)} key={value}>{dollars.format(value)}</button>)}</div><label><span>Custom</span><b>$</b><input key={tracker.starting_cash_dollars} type="number" min="50" max="1000000" step="50" defaultValue={tracker.starting_cash_dollars} disabled={loading} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur()}} onBlur={event=>{const value=event.currentTarget.valueAsNumber;if(Number.isFinite(value)&&value>=50&&value<=1000000&&value!==tracker.starting_cash_dollars)onStartingCashChange(value)}} aria-label="Custom paper starting bankroll"/></label></div>
    <div className="paper-money-layout"><div><PaperMoneyChart portfolios={tracker.portfolios}/><small>Book equity curve: active and unpriced contracts carried at entry cost.</small></div><div className="paper-portfolio-grid">{tracker.portfolios.map(portfolio=><article key={portfolio.key}><header><span>{portfolio.key==='CORE'?'CONTROL PORTFOLIO':'FULL UNIVERSE'}</span><h4>{portfolio.label}</h4></header><strong>{dollars.format(portfolio.cash_available_dollars)}</strong><small>available cash</small><dl><div><dt>Realized P/L</dt><dd>{dollars.format(portfolio.realized_pnl_dollars)}</dd></div><div><dt>Realized return</dt><dd>{signed(portfolio.return_percent,2,'%')}</dd></div><div><dt>Book equity at cost</dt><dd>{dollars.format(portfolio.book_equity_dollars)}</dd></div><div><dt>Active debit</dt><dd>{portfolio.active_capital_at_cost_dollars==null?'—':dollars.format(portfolio.active_capital_at_cost_dollars)}</dd></div><div><dt>Unpriced exit exposure</dt><dd>{portfolio.unpriced_exit_cost_dollars==null?'—':dollars.format(portfolio.unpriced_exit_cost_dollars)}</dd></div><div><dt>If unpriced exits are worth $0</dt><dd>{portfolio.equity_excluding_unpriced_exits_dollars==null?'—':dollars.format(portfolio.equity_excluding_unpriced_exits_dollars)}</dd></div><div><dt>Book-equity drawdown</dt><dd>{dollars.format(portfolio.maximum_drawdown_dollars)}</dd></div><div><dt>Taken / closed</dt><dd>{portfolio.positions_taken} / {portfolio.closed_positions}</dd></div><div><dt>Skipped: cash</dt><dd>{portfolio.skipped_insufficient_cash}</dd></div><div><dt>Unpriced exits</dt><dd>{portfolio.quote_gaps+portfolio.exit_pending}</dd></div></dl></article>)}</div></div>
    <p><strong>Accounting boundary:</strong> Cash is debited at entry and credited when an exit quote was observed. Missing exit prices leave cash tied up. Book equity carries those contracts at entry cost; the $0 sensitivity shows their effect without inventing a fill. Active value, settlement restrictions, fees, and extra slippage are not modeled in this cash replay.</p>
  </section>;
}

function ResultBar({value,max,unit}:{value:number;max:number;unit:'R'|'DOLLARS'}){
  const width=max===0?0:Math.max(2,Math.abs(value)/max*100);
  return <div className="result-bar"><span className={value>=0?'positive':'negative'} style={{width:`${width}%`}}/><b>{unit==='R'?signed(value,2,'R'):dollars.format(value)}</b></div>;
}

function CohortComparison({cohorts}:{cohorts:ResearchCohort[]}){
  const maximum=Math.max(1,...cohorts.map(cohort=>Math.abs(cohort.total_r)));
  return <section className="research-breakdown" aria-label="Core and experimental cohort comparison"><header><div><span>UNIVERSE COHORTS</span><h3>Where the strategy R is coming from</h3></div><strong>Observation only</strong></header><div className="cohort-grid">{cohorts.map(cohort=><article key={cohort.key}><div><span>{cohort.key}</span><h4>{cohort.label}</h4><small>{cohort.tickers.length?cohort.tickers.join(' · '):'No tickers in this result set'}</small></div><ResultBar value={cohort.total_r} max={maximum} unit="R"/><dl><div><dt>Resolved</dt><dd>{cohort.resolved_plays}</dd></div><div><dt>Avg.</dt><dd>{signed(cohort.average_r,3,'R')}</dd></div><div><dt>Win rate</dt><dd>{cohort.win_rate}%</dd></div><div><dt>Profit factor</dt><dd>{cohort.profit_factor?.toFixed(2)??'N/A'}</dd></div></dl></article>)}</div><p>Core is SPY, QQQ, and IWM. Experimental contains every other configured ticker. This comparison does not remove tickers or alter prior plays.</p></section>;
}

function ExecutionEvidencePanel({data,onCommissionChange,onFeesChange,onSlippageChange,loading}:{data:PerformanceResponse;onCommissionChange:(value:number)=>void;onFeesChange:(value:number)=>void;onSlippageChange:(value:number)=>void;loading:boolean}){
  const analysis:ExecutionCostAnalysis=data.execution_cost_analysis;
  const assumptions=analysis.assumptions;
  const divergent=data.metrics.cumulative_r>0&&analysis.net_after_costs.pnl_dollars<0;
  const explanation=analysis.closed_with_quote===0?'The comparison begins after a verified option exit.':
    `The full underlying sample has ${signed(data.metrics.cumulative_r,2,'R')}. The ${analysis.closed_with_quote} priced option exits produced ${dollars.format(analysis.net_after_costs.pnl_dollars)} after selected costs.`;
  const scenarios=[
    {label:'Strategy signal',value:signed(data.metrics.cumulative_r,2,'R'),detail:`${data.metrics.resolved_signals} resolved underlying plays`,className:data.metrics.cumulative_r>=0?'positive-text':'negative-text'},
    {label:'Observed execution',value:dollars.format(analysis.observed.pnl_dollars),detail:'Saved entry ask → exit bid',className:analysis.observed.pnl_dollars>=0?'positive-text':'negative-text'},
    {label:'After fixed costs',value:dollars.format(analysis.net_after_costs.pnl_dollars),detail:`${dollars.format(assumptions.round_trip_fixed_cost_dollars)} per contract`,className:analysis.net_after_costs.pnl_dollars>=0?'positive-text':'negative-text'},
    {label:'Stress case',value:dollars.format(analysis.stress.pnl_dollars),detail:`${(assumptions.extra_slippage_per_side_option_dollars*100).toFixed(0)}¢ extra slippage each side`,className:analysis.stress.pnl_dollars>=0?'positive-text':'negative-text'},
  ];
  return <section className="execution-evidence" aria-label="Strategy and execution comparison"><header><div><span>SIGNAL QUALITY ≠ TRADABLE OUTCOME</span><h3>Does the underlying edge survive option execution?</h3></div><strong>{analysis.closed_with_quote} quoted exits</strong></header>
    <div className="execution-scenario-grid">{scenarios.map(item=><article key={item.label}><span>{item.label}</span><strong className={item.className}>{item.value}</strong><small>{item.detail}</small></article>)}</div>
    <p className={divergent?'execution-warning':''}>{explanation}</p>
    {analysis.matched_underlying_metrics&&<p>Matched underlying sample: {signed(analysis.matched_underlying_metrics.cumulative_r,2,'R')} across {analysis.matched_underlying_metrics.resolved_signals} eligible plays with option exit quotes.</p>}
    <div className="execution-assumptions"><strong>Cost assumptions</strong><label><span>Round-trip commission</span><b>$</b><input type="number" min="0" max="100" step=".05" value={assumptions.commission_per_contract_dollars} disabled={loading} onChange={event=>onCommissionChange(event.currentTarget.valueAsNumber)} aria-label="Commission per contract"/></label><label><span>Round-trip fee allowance</span><b>$</b><input type="number" min="0" max="100" step=".01" value={assumptions.additional_fees_per_contract_dollars} disabled={loading} onChange={event=>onFeesChange(event.currentTarget.valueAsNumber)} aria-label="Additional fees per contract"/></label><div className="slippage-control"><span>Extra slippage / side</span>{[0,.01,.02,.05].map(value=><button type="button" className={assumptions.extra_slippage_per_side_option_dollars===value?'active':''} disabled={loading} onClick={()=>onSlippageChange(value)} key={value}>{(value*100).toFixed(0)}¢</button>)}</div></div>
    <div className="execution-exit-grid"><div className="execution-exit-head"><span>Underlying exit</span><span>Quoted</span><span>Observed</span><span>Net</span><span>Stress</span></div>{analysis.by_exit_reason.map(row=><div className="execution-exit-row" key={row.label}><strong>{humanize(row.label)}</strong><span>{row.closed_with_quote}</span><span>{dollars.format(row.observed_pnl_dollars)}</span><span>{dollars.format(row.net_pnl_dollars)}</span><span>{dollars.format(row.stress_pnl_dollars)}</span></div>)}</div>
    <small className="execution-boundary">Observed execution already includes the displayed bid/ask spread. Cost and slippage scenarios are read-only overlays on immutable marks; they do not rewrite trades, R, or selection rules.</small>
  </section>;
}

function ShadowBreakdownGraph({title,rows}:{title:string;rows:OptionShadowBreakdown[]}){
  const maximum=Math.max(1,...rows.map(row=>Math.abs(row.pnl_dollars)));
  return <div className="shadow-breakdown"><h4>{title}</h4>{rows.length===0?<p>No closed option quotes in this group yet.</p>:<div>{rows.map(row=><div className="shadow-breakdown-row" key={row.label}><span>{humanize(row.label)}</span><ResultBar value={row.pnl_dollars} max={maximum} unit="DOLLARS"/><small>{row.closed_with_quote} quoted · {row.wins}W/{row.losses}L</small></div>)}</div>}</div>;
}

function PlanRail({row}:{row:PerformanceSignal}){
  const markers=[{label:'Stop',value:row.stop_price,className:'stop'},{label:'Entry',value:row.entry_price,className:'entry'},{label:'Target',value:row.target_price,className:'target'},...(row.exit_price==null?[]:[{label:'Exit',value:row.exit_price,className:'exit'}])];
  let min=Math.min(...markers.map(marker=>marker.value)),max=Math.max(...markers.map(marker=>marker.value));
  const padding=Math.max((max-min)*.1,.01);min-=padding;max+=padding;
  const position=(value:number)=>`${Math.max(2,Math.min(98,100*(value-min)/(max-min)))}%`;
  return <div className="plan-rail" role="img" aria-label={`${row.ticker} price plan from stop through target`}><div className={`plan-track ${row.direction.toLowerCase()}`}/>{markers.map(marker=><span className={`plan-marker ${marker.className}`} style={{left:position(marker.value)}} key={marker.label}><i/><b>{marker.label}</b><small>{marker.value.toFixed(2)}</small></span>)}</div>;
}

function PlayCard({row,expanded,onToggle,unit}:{row:PerformanceSignal;expanded:boolean;onToggle:()=>void;unit:OutcomeUnit}){
  const shadow=row.automated_option_shadow;
  const underlying=playMove(row,unit);
  const suffix=unit==='R'?'R':'%';
  const resultLabel=unit==='R'?'Strategy R':unit==='DIRECTIONAL'?'Directional move':'Raw underlying move';
  const outcome=row.analytics_exclusion_reason?'EXCLUDED':row.exit_reason;
  const optionResult=shadow?.pnl_dollars;
  const optionClass=optionResult==null?'':optionResult>=0?'positive-text':'negative-text';
  return <article className={`performance-play-card play-${outcome.toLowerCase()}`}>
    <header><div><div className="play-tags"><span>{row.ticker} {row.direction}</span><small>{row.strategy_mode==='STRUCTURED_INTRADAY'?'STRUCTURED':'TRUE 0DTE'}</small></div><h3>{humanize(row.setup_type)}</h3><p>{formatEasternDateTime(row.triggered_at)} · score {row.score.toFixed(1)}</p></div><strong className="play-outcome">{humanize(outcome)}</strong></header>
    <div className="play-result-grid"><div><span>{resultLabel}</span><strong className={underlying==null?'':underlying>=0?'positive-text':'negative-text'}>{underlying==null?'—':signed(underlying,2,suffix)}</strong></div><div><span>Option shadow</span><strong className={optionClass}>{optionResult==null?(shadow?.status.replaceAll('_',' ')??'Not tracked'):`${optionResult>0?'+':''}${dollars.format(optionResult)}`}</strong><small>{optionResult==null?'Ask → bid evidence':`${dollars.format(shadow?.entry_cost_dollars??0)} → ${dollars.format(shadow?.exit_value_dollars??0)}`}</small></div><div><span>Time in play</span><strong>{row.duration_minutes==null?'Open':`${row.duration_minutes} min`}</strong></div><div><span>Excursion</span><strong>+{row.mfe_r.toFixed(2)}R / -{row.mae_r.toFixed(2)}R</strong><small>best / worst</small></div></div>
    <PlanRail row={row}/>
    {shadow&&<div className="option-journey"><span>OPTION EVIDENCE</span><strong>{shadow.option_symbol}</strong><p>Entry ask {dollars.format(shadow.entry_ask)}{shadow.exit_bid==null?' · awaiting or missing exit bid':` → exit bid ${dollars.format(shadow.exit_bid)}`}</p>{shadow.gap_reason&&<small>{shadow.gap_reason}</small>}</div>}
    <button className="play-detail-toggle" type="button" aria-expanded={expanded} onClick={onToggle}>{expanded?'Hide details':'See play details'}</button>
    {expanded&&<div className="play-details"><dl><div><dt>Triggered</dt><dd>{formatEasternDateTime(row.triggered_at)}</dd></div><div><dt>Exited</dt><dd>{formatEasternDateTime(row.exit_at)}</dd></div><div><dt>Entry / stop / target</dt><dd>{row.entry_price.toFixed(2)} / {row.stop_price.toFixed(2)} / {row.target_price.toFixed(2)}</dd></div><div><dt>Initial risk</dt><dd>{row.initial_risk_points.toFixed(2)} points · {row.initial_risk_pct.toFixed(2)}%</dd></div><div><dt>Eligible for stats</dt><dd>{row.analytics_eligible?'Yes':`No — ${row.analytics_exclusion_reason?.replaceAll('_',' ')}`}</dd></div><div><dt>Same-candle rule</dt><dd>{row.conservative_same_candle?'Conservative stop used':'Not invoked'}</dd></div></dl><details className="raw-audit"><summary>Technical audit data</summary><pre>{JSON.stringify({strategy_version:row.strategy_version,strategy:row.strategy_snapshot,conditions:row.condition_snapshot,option_at_trigger:row.option_snapshot,automated_option_shadow:row.automated_option_shadow},null,2)}</pre></details></div>}
  </article>;
}

export function Performance({active=true}:{active?:boolean}){
  const [pane,setPane]=useState<'OVERVIEW'|'EXECUTION'|'RESEARCH'|'LOG'>('OVERVIEW');
  const [data,setData]=useState<PerformanceResponse|null>(null);
  const [view,setView]=useState<LedgerView>('ALL');
  const [strategy,setStrategy]=useState<PerformanceStrategy>('ONE_MIN_0DTE');
  const [unit,setUnit]=useState<OutcomeUnit>('R');
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(10);
  const [paperStartingCash,setPaperStartingCash]=useState(2000);
  const [commissionPerContract,setCommissionPerContract]=useState(1);
  const [additionalFeesPerContract,setAdditionalFeesPerContract]=useState(1);
  const [extraSlippagePerSide,setExtraSlippagePerSide]=useState(.01);
  const [expanded,setExpanded]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{let cancelled=false;setLoading(true);setError('');void getPerformance(strategy,{page,pageSize,view,paperStartingCash,commissionPerContract,additionalFeesPerContract,extraSlippagePerSide}).then(result=>{if(cancelled)return;if(!validResponse(result))throw new Error('Performance response was incomplete');setData(result);setPage(result.pagination.page)}).catch(reason=>{if(!cancelled)setError(reason instanceof Error?reason.message:'Unable to load performance')}).finally(()=>{if(!cancelled)setLoading(false)});return()=>{cancelled=true}},[strategy,view,page,pageSize,paperStartingCash,commissionPerContract,additionalFeesPerContract,extraSlippagePerSide]);
  const metrics=data?.metrics;
  const movement=data?.market_movement;
  const graphData=useMemo(()=>data?graphPoints(data,unit):[],[data,unit]);
  const metricCards=useMemo((): [string,string][]=>{
    if(!metrics||!movement)return [];
    if(unit==='R')return [
      ['Total R',signed(metrics.cumulative_r,2,'R')],
      ['Average R per resolved play',signed(metrics.average_r,3,'R')],
      ['Win Rate',`${metrics.win_rate}%`],
      ['Profit Factor',metrics.profit_factor?.toFixed(2)??'N/A'],
      ['Max Drawdown in R',`${metrics.maximum_drawdown_r.toFixed(2)}R`],
      ['Resolved Plays',metrics.resolved_signals.toString()],
      ['Open Plays',metrics.open_signals.toString()],
      ['Total Selected Plays',metrics.total_triggered_signals.toString()],
    ];
    if(unit==='DIRECTIONAL')return [
      ['Average Directional Move',signed(movement.average_directional_move_pct,3,'%')],
      ['Positive Direction Rate',`${movement.positive_direction_rate}%`],
      ['Cumulative Directional Move',signed(movement.cumulative_directional_move_pct,2,'%')],
      ['Resolved with prices',movement.resolved_with_prices.toString()],
    ];
    return [
      ['Net Raw Underlying Move',signed(movement.net_raw_underlying_move_pct,2,'%')],
      ['Avg. Raw Underlying Move',signed(movement.average_raw_underlying_move_pct,3,'%')],
      ['Resolved with prices',movement.resolved_with_prices.toString()],
    ];
  },[metrics,movement,unit]);
  const glanceCards=unit==='R'?metricCards.slice(0,4):metricCards.slice(0,3);
  const headline=unit==='R'?signed(metrics?.cumulative_r??0,2,'R'):unit==='DIRECTIONAL'?
    signed(movement?.cumulative_directional_move_pct??0,2,'%'):signed(movement?.net_raw_underlying_move_pct??0,2,'%');
  const chartLabel=unit==='R'?'Cumulative Strategy R':unit==='DIRECTIONAL'?'Cumulative Directional Move':'Raw Underlying Movement';
  const chartQuestion=unit==='R'?'Is the strategy growing?':unit==='DIRECTIONAL'?
    'Did Parlay correctly predict the direction of the underlying?':'How did the underlying price move?';
  const glanceText=unit==='R'?(metrics?.resolved_signals?
    `${metrics.resolved_signals} resolved plays have produced ${signed(metrics.cumulative_r,2,'R')} with ${metrics.average_r>0?'positive':metrics.average_r<0?'negative':'flat'} expectancy of ${signed(metrics.average_r,3,'R')} per play.`:
    'No resolved plays are available for strategy performance yet.'):
    unit==='DIRECTIONAL'?(movement?.resolved_with_prices?
      `${movement.positive_direction_rate}% of ${movement.resolved_with_prices} priced, resolved plays moved in the predicted direction. This measures the underlying, not option P/L or portfolio return.`:
      'No priced, resolved plays are available for directional accuracy yet.'):
      (movement?.resolved_with_prices?
        `Across ${movement.resolved_with_prices} priced, resolved plays, the sum of raw underlying price moves is ${signed(movement.net_raw_underlying_move_pct,2,'%')}. This sum is not an investment return.`:
        'No priced, resolved plays are available for raw underlying movement yet.');
  const pagination=data?.pagination;
  const first=pagination&&pagination.total_items>0?(pagination.page-1)*pagination.page_size+1:0;
  const last=pagination?Math.min(pagination.page*pagination.page_size,pagination.total_items):0;
  return <section id="performance" className="performance-page">
    <div className="performance-title"><div><p className="eyebrow">Visual play history · automated · one ticker per day</p><h2>Play History &amp; Performance</h2><p>Browse the account, strategy results, execution evidence and play log separately.</p></div>{data&&<span>{strategyName(strategy)}</span>}</div>
    <nav className="workspace-tabs" aria-label="Play History sections">{([['OVERVIEW','Account & trades'],['EXECUTION','Option execution'],['RESEARCH','Research'],['LOG','Signal log']] as const).map(([value,label])=><button type="button" key={value} aria-current={pane===value?'page':undefined} onClick={()=>setPane(value)}>{label}</button>)}</nav>
    {pane!=='OVERVIEW'&&<div className="performance-controls"><div><span>Strategy</span><div className="filter-tabs">{([['ONE_MIN_0DTE','True 0DTE'],['STRUCTURED_INTRADAY','Structured 5–14 DTE']] as [PerformanceStrategy,string][]).map(([value,label])=><button className={strategy===value?'active':''} onClick={()=>{setStrategy(value);setView('ALL');setPage(1);setExpanded('')}} key={value}>{label}</button>)}</div></div>{pane==='RESEARCH'&&<div className="performance-unit-control"><span>Graph unit</span><div className="performance-unit-groups"><div className="performance-unit-group strategy-unit"><span>Strategy Performance</span><div className="filter-tabs"><button type="button" aria-pressed={unit==='R'} className={unit==='R'?'active':''} onClick={()=>setUnit('R')}>Strategy R</button></div></div><div className="performance-unit-group market-unit"><span>Market Movement</span><div className="filter-tabs"><button type="button" aria-pressed={unit==='DIRECTIONAL'} className={unit==='DIRECTIONAL'?'active':''} onClick={()=>setUnit('DIRECTIONAL')}>Directional Move</button><button type="button" aria-pressed={unit==='RAW'} className={unit==='RAW'?'active':''} onClick={()=>setUnit('RAW')}>Raw Underlying</button></div></div></div><p className="performance-unit-hint">R = underlying benchmark movement divided by entry-to-stop risk; not option P/L</p></div>}</div>}
    {pane==='OVERVIEW'&&<ForwardPaperAccount active={active}/>}
    {pane==='RESEARCH'&&data?.measurement_integrity&&<details className="execution-warning"><summary>Result assumptions · earlier records preserved</summary><p>New underlying benchmarks use the quote after confirmation. Earlier trigger-based results remain unchanged. These are research price benchmarks, not option fills.</p>{data.measurement_integrity.mixed_models&&<p>Different measurement bases are present. Compare within each group before attributing a change to the strategy.</p>}<div className="research-evidence-counts">{data.measurement_integrity.cohorts.map(c=><span key={c.basis}>{c.label}: {c.selected_plays} selected · {c.resolved_plays} resolved · {signed(c.total_r,2,'R')}</span>)}</div></details>}
    {pane==='LOG'&&<div className="filter-tabs source-tabs">{(['ALL','OPEN','COMPLETED','EXCLUDED'] as LedgerView[]).map(value=><button className={view===value?'active':''} onClick={()=>{setView(value);setPage(1);setExpanded('')}} key={value}>{value}</button>)}</div>}
    {pane!=='OVERVIEW'&&error&&<div className="performance-error" role="alert"><strong>Performance unavailable</strong><span>{error}</span></div>}
    {pane!=='OVERVIEW'&&loading&&!data&&<div className="performance-loading">Building performance graphs…</div>}
    {data&&<>
      {pane!=='OVERVIEW'&&data.research_breakdowns.input_cohorts&&<details className="execution-warning"><summary>Input-quality boundary · historical totals are preserved</summary><p>Earlier plays were not revalidated under the current-session fix. Legacy does not mean every play was affected, but those results are not a clean test of the corrected inputs. No saved R or trade was rewritten.</p><ul>{data.research_breakdowns.input_cohorts.map(cohort=><li key={cohort.label}>{cohort.label}: {cohort.selected_plays} selected · {cohort.resolved_plays} resolved · {signed(cohort.total_r,2,'R')}</li>)}</ul></details>}
      {pane==='RESEARCH'&&strategy==='ONE_MIN_0DTE'&&<OneMinuteRules/>}
      {pane!=='OVERVIEW'&&!!data.selection_integrity?.legacy_linked_rows_included&&<p className="execution-warning">This view includes {data.selection_integrity.legacy_linked_rows_included} original automated plays previously hidden by manual journal links. Saved R and manual position P/L are unchanged; the automatic selection now follows original signal provenance.</p>}
      {pane==='RESEARCH'&&<div className="selection-summary"><span>Every engine fire</span><strong>{data.raw_metrics.total_triggered_signals} raw BUY alerts</strong><i>→</i><span>Account-like view</span><strong>{data.metrics.total_triggered_signals} first ticker-day plays</strong></div>}
      {pane==='EXECUTION'&&<ExecutionEvidencePanel data={data} loading={loading} onCommissionChange={value=>{if(Number.isFinite(value)&&value>=0&&value<=100)setCommissionPerContract(value)}} onFeesChange={value=>{if(Number.isFinite(value)&&value>=0&&value<=100)setAdditionalFeesPerContract(value)}} onSlippageChange={setExtraSlippagePerSide}/>}
      {pane==='RESEARCH'&&<>
      <section className={`performance-at-glance ${unit==='R'?'strategy-glance':'market-glance'}`} aria-label="At a Glance"><header><span>AT A GLANCE</span><strong>{unit==='R'?'Strategy Performance':'Market Movement'}</strong></header><div className="glance-stats">{glanceCards.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div><p>{glanceText}</p></section>
      <section className={`performance-measure-panel ${unit==='R'?'strategy-measure':'market-measure'}`} aria-label={unit==='R'?'Strategy Performance metrics':'Market Movement metrics'}><div className="performance-measure-heading"><span>{unit==='R'?'STRATEGY PERFORMANCE':'MARKET MOVEMENT'}</span><h3>{unit==='R'?'Risk-normalized play results':unit==='DIRECTIONAL'?'Direction-adjusted underlying price movement':'Raw underlying price movement'}</h3><p>{unit==='R'?`Each resolved play is measured against its original entry-to-stop risk. Win Rate counts positive-R plays; Profit Factor compares positive and negative R; Max Drawdown is the largest fall from a prior R peak. ${metrics?.quality_exclusions??0} selected plays are quality-excluded.`:unit==='DIRECTIONAL'?'Calls keep the underlying price move; puts reverse its sign. This is not option P/L or portfolio return.':"Shows price movement of the underlying, not the option trade's return. Calls and puts are not direction-adjusted in this view."}</p></div><div className="performance-metrics headline-metrics">{metricCards.map(([label,value])=><div className="metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></section>
      <div className={`performance-chart-grid ${unit==='R'?'strategy-charts':'market-charts'}`}>
        <section className="graph-panel graph-wide"><header><div><span>{chartLabel}</span><h3>{chartQuestion}</h3></div><strong>{headline}</strong></header><CumulativeChart points={graphData} unit={unit}/></section>
        <section className="graph-panel"><header><div><span>DAY BY DAY</span><h3>{unit==='R'?'Scanner signals by day (R)':unit==='DIRECTIONAL'?'When direction was right or wrong':'When underlying prices rose or fell'}</h3></div></header><DailyBars points={graphData} unit={unit}/></section>
        <section className="graph-panel"><header><div><span>OUTCOME MIX</span><h3>How plays finished</h3></div><strong>{data.metrics.resolved_signals} resolved</strong></header><OutcomeGraph data={data.chart_data.outcomes}/></section>
      </div>
      </>}
      {pane==='RESEARCH'&&<><CohortComparison cohorts={data.research_breakdowns.cohorts}/>
      {data.option_path_research&&<OptionResearchLab data={data.option_path_research}/>}</>}
      {pane==='EXECUTION'&&<>
      <p className="performance-method">Option quote coverage: {data.option_shadow_metrics.closed_with_quote} priced exits / {data.metrics.total_triggered_signals} selected plays ({data.option_shadow_metrics.selected_quote_coverage_percent??'—'}%). The tracked-entry coverage below excludes plays without an entry mark. R drawdown is calculated in entry-time order, not as a cash-account drawdown.</p>
      <ShadowEvidenceChecks audit={data.option_shadow_metrics.evidence_audit}/>
      <section className="option-shadow"><header><div><span>REAL OPTION EVIDENCE · FORWARD ONLY</span><h3>Automated ask-to-bid shadow</h3></div><strong>{data.option_shadow_metrics.quote_coverage_percent}% of tracked exits quoted</strong></header><div className="shadow-layout"><OptionEquityChart points={data.chart_data.daily}/><div className="shadow-stats"><div><span>Tracked</span><strong>{data.option_shadow_metrics.tracked_positions}</strong></div><div><span>Closed with quote</span><strong>{data.option_shadow_metrics.closed_with_quote}</strong></div><div><span>Quote gaps</span><strong>{data.option_shadow_metrics.quote_gaps}</strong></div><div><span>Shadow P/L</span><strong>{dollars.format(data.option_shadow_metrics.cumulative_pnl_dollars)}</strong></div><p>Entry is the verified ask. Exit is the first verified bid after the underlying exit. This never mixes into underlying-R headlines.</p></div></div><div className="shadow-breakdown-grid"><ShadowBreakdownGraph title="P/L by ticker" rows={data.research_breakdowns.option_shadow_by_ticker}/><ShadowBreakdownGraph title="P/L by underlying exit" rows={data.research_breakdowns.option_shadow_by_exit_reason}/></div></section>
      <PaperMoneyPanel data={data} loading={loading} onStartingCashChange={setPaperStartingCash}/>
      </>}
      {pane==='LOG'&&<>
      <div className="play-log-heading"><div><p className="eyebrow">THE PLAYS</p><h3>{view==='ALL'?'Every selected play':view.charAt(0)+view.slice(1).toLowerCase()}</h3><p>{first}–{last} of {pagination?.total_items??0} · newest first</p></div><label>Rows per page<select value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(1)}}>{PAGE_SIZES.map(size=><option key={size} value={size}>{size}</option>)}</select></label></div>
      {pagination&&pagination.total_pages>1&&<nav className="pagination pagination-top" aria-label="Performance log quick pages"><button type="button" disabled={loading||pagination.page<=1} onClick={()=>{setPage(value=>value-1);setExpanded('')}}>Previous page</button><span>Page {pagination.page} of {pagination.total_pages}</span><button type="button" disabled={loading||pagination.page>=pagination.total_pages} onClick={()=>{setPage(value=>value+1);setExpanded('')}}>Next page</button></nav>}
      {data.signals.length===0?<div className="play-log-empty">No plays match this view.</div>:<div className="performance-play-grid">{data.signals.map(row=><PlayCard row={row} unit={unit} expanded={expanded===row.signal_id} onToggle={()=>setExpanded(expanded===row.signal_id?'':row.signal_id)} key={row.signal_id}/>)}</div>}
      {pagination&&<nav className="pagination" aria-label="Performance log pages"><button type="button" disabled={loading||pagination.page<=1} onClick={()=>{setPage(value=>value-1);setExpanded('')}}>← Previous</button><span>Page <strong>{pagination.page}</strong> of <strong>{pagination.total_pages}</strong></span><button type="button" disabled={loading||pagination.page>=pagination.total_pages} onClick={()=>{setPage(value=>value+1);setExpanded('')}}>Next →</button></nav>}
      <p className="performance-method"><strong>Research boundary:</strong> Strategy R uses underlying-path outcomes normalized by original risk. Market Movement shows underlying price changes, not option or portfolio returns. Manual positions and backtests remain excluded. Raw repeated alerts remain visible only in aggregate counts.</p>
      </>}
    </>}
  </section>;
}
