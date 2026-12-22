import {useEffect,useState} from 'react';
import {getForwardPaperAccount} from '../api/client';
import {formatEasternDateTime} from '../lib/dates';
import type {ForwardAccount,PaperAccountChoice} from '../types';
import {AccountEquityChart} from './AccountEquityChart';
import {TradeResultCards} from './TradeResultCards';
import {AccountCapacity} from './AccountCapacity';
import {SpreadShadow} from './SpreadShadow';
import {ClosedTradeChart} from './ClosedTradeChart';
import './research-overview.css';

const money=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const human=(text:string)=>text.replaceAll('_',' ').toLowerCase();

function MoneyChart({daily,field,title}:{daily:ForwardAccount['daily'];field:'cash_cents'|'realized_cents';title:string}){
  const width=640,height=210,left=65,right=15,top=20,bottom=35;
  const values=daily.map(d=>d[field]);
  const min=Math.min(0,...values),max=Math.max(100,...values);
  const x=(i:number)=>left+(daily.length===1?.5:i/(daily.length-1))*(width-left-right);
  const y=(value:number)=>top+(max-value)/(max-min)*(height-top-bottom);
  return <svg className="performance-line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
    {[0,.5,1].map(t=>{const value=min+t*(max-min);return <g key={t}><line className="graph-grid" x1={left} x2={width-right} y1={y(value)} y2={y(value)}/><text className="graph-axis" x={left-6} y={y(value)+4} textAnchor="end">{money(value)}</text></g>})}
    <polyline className="graph-line" points={values.map((v,i)=>`${x(i)},${y(v)}`).join(' ')}/>
    {daily.map((d,i)=><circle className="graph-point" key={d.date} cx={x(i)} cy={y(d[field])} r="4"><title>{d.date}: {money(d[field])}</title></circle>)}
    {daily.length>0&&<><text className="graph-axis" x={left} y={height-8}>{daily[0].date}</text><text className="graph-axis" textAnchor="end" x={width-right} y={height-8}>{daily[daily.length-1].date}</text></>}
  </svg>;
}

export function ForwardPaperAccount({active=true}:{active?:boolean}){
  const [data,setData]=useState<ForwardAccount|null>(null);
  const [page,setPage]=useState(1);
  const [pane,setPane]=useState<'ACCOUNT'|'TRADES'|'DETAILS'|'EXCLUDED'>('ACCOUNT');
  const [accountKey,setAccountKey]=useState<string|undefined>(()=>new URLSearchParams(window.location.search).get('paper_account')??undefined);
  const [accounts,setAccounts]=useState<PaperAccountChoice[]>([]);
  const [status,setStatus]=useState('Loading the forward account…');
  const [error,setError]=useState('');
  const tradeView=pane==='EXCLUDED'?'EXCLUDED':'INCLUDED';
  const simple=!!data?.research_view?.excluded_count;
  useEffect(()=>{
    if(!active)return;
    let mounted=true;
    const load=()=>getForwardPaperAccount(page,accountKey,tradeView).then(result=>{
      if(!mounted)return;
      setAccounts(result.accounts??[]);
      if(result.status==='SCHEDULED'||result.status==='NOT_STARTED'){
        setData(null);setStatus(result.status==='SCHEDULED'
          ? `Scheduled for ${formatEasternDateTime(result.scheduled_start!)}. A separate ${money(result.starting_cash_cents!)} paper trial will start when the scanner next processes the account on or after that time. No old trades or positions will be imported.`
          : result.activation_required?'Not started. The ten-position account is prepared but requires explicit after-hours activation. No funding or historical trades have been imported. Select the existing trial to inspect its preserved balance.':'Not started. Waiting for the scanner to initialize the corrected trial. Historical plays will not be imported.');setError('');return;
      }
      if((result.status!=='ACTIVE'&&result.status!=='ARCHIVED')||!Array.isArray(result.events)||!result.policy)throw new Error('Invalid account response');
      setData(result);setError('');
    }).catch(()=>{if(mounted)setError('Account update unavailable. Any figures below are the last saved response, not a live balance.')});
    void load();const timer=window.setInterval(()=>{void load()},30000);
    return()=>{mounted=false;window.clearInterval(timer)};
  },[active,page,accountKey,tradeView]);
  return <section className="forward-account graph-panel" aria-label="Forward simulated cash account">
    <header><div><span>{simple?'MAIN · PAPER RESEARCH':'FORWARD CASH ACCOUNT · SIMULATED, NOT BROKER FILLS'}</span><h3>{simple?'Your results':'What could this account actually keep?'}</h3></div><strong>{data?`${money(data.policy.starting_cash_cents)} ${simple?'research baseline':'starting cash'}`:'New account'}</strong></header>
    {(!simple||pane==='DETAILS')&&<p>Both automated engines share this account. Lotto and manual trades stay separate. History filters and replay sliders below do not change it.</p>}
    {accounts.length>0&&(!simple||pane==='DETAILS')&&<label className="account-trial-selector">Paper trial <select value={accountKey??accounts[0].key} onChange={event=>{setAccountKey(event.target.value);setPane('ACCOUNT');setPage(1);setData(null);setError('');setStatus('Loading selected account…')}}>{accounts.map(account=><option key={account.key} value={account.key}>{account.label}</option>)}</select></label>}
    {error&&<p role="alert" className="execution-warning">{error}</p>}
    {!data&&!error&&<p>{status}</p>}
    {data&&<>
      <nav className="workspace-tabs" aria-label="Cash account sections">{(['ACCOUNT','TRADES','DETAILS'] as const).map(value=><button key={value} aria-current={pane===value?'page':undefined} onClick={()=>{if(pane==='EXCLUDED'){setData(null);setStatus('Loading included results…')}setPane(value);setPage(1)}}>{value==='ACCOUNT'?(simple?'Overview':'Balance'):value==='TRADES'?'Trades':'Account details'}</button>)}</nav>
      {simple&&<div className="research-view-meta"><span>Included trades · research results</span><button type="button" className="research-exclusion-link" onClick={()=>{setPane('EXCLUDED');setPage(1);setData(null);setStatus('Loading data exclusions…')}}>{data.research_view!.excluded_count} data exclusions</button></div>}
      {data.data_exclusions?.state==='SCOPE_REQUIRES_REVIEW'&&<p role="alert" className="execution-warning">The exclusion list needs review. Showing the unchanged account figures; no trades were silently removed.</p>}
      {(!simple||pane==='DETAILS')&&<>
      {data.status==='ARCHIVED'?<p className="execution-warning">Legacy research — read-only. These balances and position states are preserved, not settled or forgiven. Held exposure remains unknown; no new entries, exits or settlements are processed here. It is not included in the corrected trial.</p>:<p>{data.policy.label??'Corrected Tastytrade trial'} — its own starting capital, saved rules and results. Restarting does not reset it. Other accounts remain separate; do not add their balances or overlapping trades together.</p>}
      <p className="forward-account-dates">Started {formatEasternDateTime(data.activated_at)} · Account last processed {formatEasternDateTime(data.processed_at)} · Snapshot {formatEasternDateTime(data.as_of)}</p>
      {data.execution_boundaries?.map(boundary=><p key={boundary.execution_version} className="execution-warning">Collection update {formatEasternDateTime(boundary.at)}: new trades use corrected decision-based exit timing and independently verified option quotes. Earlier trades and unknown exits retain their saved outcomes. The account balance spans both collection versions.</p>)}
      {data.lifecycle_boundaries?.map(boundary=><p key={boundary.lifecycle_version} className="execution-warning">Lifecycle update {formatEasternDateTime(boundary.at)}: ended contract sessions no longer use live position slots. Entry cash, original quotes and missing-exit evidence are preserved. Earlier capacity skips are not replayed.</p>)}
      </>}
      {data.processing_stale&&<p role="alert" className="execution-warning">Account processing is behind during market hours. Check scanner health; these figures do not confirm that new entries or exits are being tracked.</p>}
      {(!simple||pane==='DETAILS')&&<AccountCapacity account={data}/>}
      {(!simple||pane==='DETAILS')&&!!data.write_off_adjustments?.count&&<aside className="execution-warning" aria-label="Manual write-off adjustments">
        <strong>{data.write_off_adjustments.count} manual write-off(s) · {money(data.write_off_adjustments.loss_cents)} modeled loss</strong>
        <p>These ended trades use explicitly approved $0 proceeds, not verified sales or proven worthless expirations. Their original costs were already spent; cash was not debited again. No historical gap or quote evidence was rewritten.</p>
        <p>Completed simulated trades: {money(data.confirmed_realized_cents??data.realized_cents+data.write_off_adjustments.loss_cents)} net P/L. Including manual write-offs: {money(data.realized_cents)}. Neither is a fully verified total account return.</p>
      </aside>}
      {pane==='ACCOUNT'&&<>
        {data.account_key==='tasty-capacity-ten-v1'&&data.spread_shadow&&<SpreadShadow test={data.spread_shadow} loser={data.loser_shadow} daily={data.closed_trade_daily??[]} asOf={data.as_of}/>}
        {data.account_key==='tasty-capacity-ten-v1'&&data.closed_trade_daily?
          <><ClosedTradeChart daily={data.closed_trade_daily} asOf={data.as_of}/>
            {!!data.unresolved_expirations?.length&&<p className="execution-warning">
              Exit proceeds unknown · {data.unresolved_expirations.map(trade=>trade.option_symbol??trade.ticker).join(', ')}.
              {' '}These positions are outside the closed-trade chart.
            </p>}
            <details className="closed-trade-account-value"><summary>Account value · {data.equity_cents===null?'Incomplete':money(data.equity_cents)}</summary>
              <AccountEquityChart key={data.account_key} account={{...data,research_view:null}}/>
            </details></>:
          <AccountEquityChart key={data.account_key} account={data}/>}
        {simple&&<><div className="research-cash-line"><span>Available paper cash</span><strong>{money(data.available_cents)}</strong><small>Actual buying power · not the adjusted research value</small></div>
          <section className="research-overview-list" aria-label="Open positions"><h4>Open positions</h4>{data.open_trades?.length?<TradeResultCards trades={data.open_trades} compact/>:<p>No open positions.</p>}</section>
          <section className="research-overview-list" aria-label="Recent trades"><h4>Recent trades</h4>{data.recent_trades?.length?<TradeResultCards trades={data.recent_trades} compact/>:<p>Completed trades will appear here.</p>}</section>
        </>}
      </>}
      {(!simple||pane==='DETAILS')&&(data.expired_unresolved_count??0)>0&&<aside className="execution-warning" aria-label="Ended trades needing reconciliation">
        <strong>{data.expired_unresolved_count} expired/session-ended trade(s) · {money(data.expired_unresolved_debit_cents??0)} original cost</strong>
        <p>Paper monitoring has ended for these contracts; their final proceeds remain unverified. No cash has been refunded and no sale, worthless expiry or exercise has been invented.</p>
        <p>Cash on record: {money(data.settled_cents+data.unsettled_cents)}, including {money(data.unsettled_cents)} awaiting settlement. Cash alone is not the total account value or profit.</p>
        <details><summary>Which contracts need reconciliation?</summary><ul>{data.unresolved_expirations?.map(trade=><li key={trade.id}><strong>{trade.option_symbol}</strong> · {trade.lifecycle_label} · {trade.entry_dte===0?'0DTE · ':''}expiration {trade.expiration} · original cost {money(trade.entry_debit_cents??0)}</li>)}</ul><p>Missing historical exit prices will not fix themselves when the market opens. They require separately verified evidence; until then the account-total graph keeps its gaps.</p></details>
      </aside>}
      {simple&&data.research_view!.included_manual_write_off_count>0&&pane!=='DETAILS'&&<p className="research-view-meta">{data.research_view!.included_manual_write_off_count} other manual assumption(s) remain included. See Account details.</p>}
      {pane!=='DETAILS'&&data.unpriced_positions-(data.expired_unresolved_count??0)>0&&<p className="execution-warning">Account result is incomplete: {data.unpriced_positions-(data.expired_unresolved_count??0)} held position(s) have unknown value—not zero. Open Account details for the preserved exposure.</p>}
      {pane==='TRADES'&&<><TradeResultCards trades={data.trades??[]}/><nav className="forward-pagination" aria-label="Paper trade pages"><button disabled={page<=1} onClick={()=>setPage(value=>value-1)}>Previous trades</button><span>Page {data.trade_pagination?.page??1} of {data.trade_pagination?.pages??1}</span><button disabled={page>=(data.trade_pagination?.pages??1)} onClick={()=>setPage(value=>value+1)}>Next trades</button></nav></>}
      {pane==='EXCLUDED'&&<section aria-label="Data exclusions archive"><h4>Excluded · missing exit data</h4><p>These trades are not scored in the research overview. Original entries, write-offs and cash records remain in Account details. Excluding them does not restore spending power or recreate skipped trades.</p><TradeResultCards trades={data.trades??[]}/>
        {data.research_view&&<details><summary>Included-trade research value</summary><AccountEquityChart account={data}/></details>}
      </section>}
      {pane==='DETAILS'&&<>
      <div className="performance-metrics headline-metrics">
        {[
          [data.write_off_adjustments?.count?'Realized P/L · write-off adjusted':'Net realized P/L',money(data.realized_cents)],
          ['Settled cash',money(data.settled_cents)],
          ['Available to enter',money(data.available_cents)],
          ['Unsettled proceeds',money(data.unsettled_cents)],
          ['Estimated liquidation equity',data.equity_cents===null?'Incomplete':money(data.equity_cents)],
          ['Costs charged so far',money(data.charged_fees_cents)],
        ].map(([label,value])=><div className="metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>
      <p>Realized P/L includes opening and closing costs for completed simulated trades{data.write_off_adjustments?.count?' and separately labeled manual full-loss write-offs':' only'}. Cash is not profit. {money(data.reserved_exit_fees_cents)} is reserved for closing costs; {money(data.open_entry_fees_cents)} of charged costs belong to positions not yet closed.</p>
      {data.unpriced_positions>0&&<p className="execution-warning">Account result is incomplete: {data.unpriced_positions} unresolved trade(s), with {money(data.unpriced_debit_cents)} in entry debits, lack verified value or exit proceeds. Their value is unknown—not zero, and not their purchase cost.</p>}
      <div className="performance-chart-grid">
        <div><h4>Net realized P/L · after modeled costs{data.write_off_adjustments?.count?' · includes manual write-offs':''}</h4><MoneyChart daily={data.daily} field="realized_cents" title={data.write_off_adjustments?.count?'Forward account P/L including manual write-offs':'Forward account net realized P/L'}/></div>
        <div><h4>Cash held · settled + unsettled, excludes options</h4><MoneyChart daily={data.daily} field="cash_cents" title="Forward account cash held, not profit"/></div>
      </div>
      <details><summary>Frozen assumptions &amp; limitations</summary><p>One contract per entry; {data.policy.max_positions} simultaneous positions maximum. {money(data.policy.max_entry_cents)} maximum entry debit including closing-cost reserve. Ask + {money(data.policy.slippage_cents_per_share??data.policy.slippage_premium_cents??0)} premium per share at entry; bid − {money(data.policy.slippage_cents_per_share??data.policy.slippage_premium_cents??0)} premium per share at exit, floored at zero. Options use a 100-share multiplier.</p><p>Opening commission {money(data.policy.opening_commission_cents)}; closing commission {money(data.policy.closing_commission_cents)}. Additional fee allowance {money(data.policy.fee_allowance_per_side_cents)} per side is an assumption, not a broker invoice. Quotes must be live, exact-contract and at most {data.policy.quote_age_seconds}s old, after the decision. Fills happen on a later scanner observation, not the signal candle. Entry deadline {data.policy.entry_deadline_seconds}s; exit deadline {data.policy.exit_deadline_seconds}s after the exit request.</p><p>Unchanged underlying stop/target/time exits. Proceeds become available on the next eligible banking and market day at 9:30 ET, when the scanner processes settlement. No margin, partial fills, queue guarantees, assignment or exercise simulation. {data.lifecycle_policy?'Unresolved exits consume live slots only until the contract’s final regular session ends; missing proceeds remain unresolved afterward.':'Missing exit prices stay unresolved and consume a position slot.'} Settings changes cannot reset this account or rewrite its policy. This is a more constrained estimate—not proof of executable returns.</p></details>
      <h4>Pending entries and money still in flight</h4>
      {data.positions.length===0?<p>No pending entries, held positions or unsettled sales.</p>:<div className="forward-ledger-scroll"><table><thead><tr><th>Contract</th><th>State</th><th>Entry debit</th><th>Details</th></tr></thead><tbody>{data.positions.map(p=><tr key={p.id}><td>{p.option_symbol}</td><td>{human(p.status)}</td><td>{p.entry_debit_cents==null?'—':money(p.entry_debit_cents)}</td><td>{p.reason??(p.settles_at?`Settlement eligible ${formatEasternDateTime(p.settles_at)}`:p.status==='UNSETTLED'?'Settlement calendar unavailable—cash held':p.exit_requested_at?'Waiting for a post-exit quote':'Waiting for fresh evidence')}</td></tr>)}</tbody></table></div>}
      <h4>Money ledger · every debit, sale, settlement and skip</h4>
      <div className="forward-ledger-scroll"><table><thead><tr><th>Time (ET)</th><th>Event</th><th>Settled cash Δ</th><th>Unsettled Δ</th><th>Evidence</th></tr></thead><tbody>{data.events.map(e=><tr key={e.id}><td>{formatEasternDateTime(e.at)}</td><td>{human(e.kind)}</td><td>{money(e.settled_cents)}</td><td>{money(e.unsettled_cents)}</td><td><details><summary>{e.detail.ticker??'Account'} · {e.detail.reason??'View saved evidence'}</summary><pre>{JSON.stringify(e.detail,null,2)}</pre></details></td></tr>)}</tbody></table></div>
      <div className="forward-pagination"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous cash events</button><span>Page {data.pagination.page} of {data.pagination.pages} · {data.pagination.total} events</span><button disabled={page>=data.pagination.pages} onClick={()=>setPage(p=>p+1)}>Next cash events</button></div>
      </>}
    </>}
  </section>;
}
