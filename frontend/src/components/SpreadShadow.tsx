import {useState} from 'react';
import {easternDateKey,formatDateOnly,formatEasternDateTime} from '../lib/dates';
import type {ClosedTradeDay,ForwardAccount} from '../types';

const dollars = (cents:number) => (Math.abs(cents)/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const impact = (pnl:number) => pnl < 0 ? `Saved ${dollars(pnl)}` : pnl > 0 ? `Missed ${dollars(pnl)}` : 'Break-even';

const signed=(cents:number)=>(cents<0?'−':cents>0?'+':'')+dollars(cents);

export function SpreadShadow({test,daily,asOf}:{test:NonNullable<ForwardAccount['spread_shadow']>;daily:ClosedTradeDay[];asOf:string}) {
  const [limit,setLimit]=useState(5);
  const [choice,setChoice]=useState('');
  const start=easternDateKey(test.started_at);
  const today=easternDateKey(asOf);
  const dates=new Set(daily.map(row=>row.date).filter(date=>date>=start));
  dates.add(start);
  if(today>=start && ![0,6].includes(new Date(today+'T12:00:00Z').getUTCDay())) dates.add(today);
  for(const trade of test.flagged) dates.add(easternDateKey(trade.at));
  const days=[...dates].sort().reverse();
  const day=dates.has(choice)?choice:days[0];
  const actual=daily.find(row=>row.date===day);
  const changed=test.flagged.filter(row=>row.status==='Closed' && row.pnl!==null && row.outcome_at && easternDateKey(row.outcome_at)===day);
  const difference=changed.reduce((sum,row)=>sum-(row.pnl??0),0);
  const unresolved=test.flagged.filter(row=>row.status!=='Closed' && easternDateKey(row.at)===day);
  const unknown=test.unknown_closes?.[day]??0;
  const net=test.saved_cents-test.missed_cents;
  return <section className="option-shadow" aria-label="Entry spread test">
    <h4>10% entry spread test</h4>
    <label>Compare exit day <select value={day} onChange={e=>setChoice(e.target.value)}>
      {days.map(date=><option key={date} value={date}>{formatDateOnly(date)}</option>)}
    </select></label>
    <div className="performance-metrics">
      <div className="metric"><span>Main account</span><strong>{signed(actual?.net_cents??0)}</strong></div>
      <div className="metric"><span>With 10% rule</span><strong>{unknown?'Incomplete':signed((actual?.net_cents??0)+difference)}</strong></div>
      <div className="metric"><span>{unknown?'Known difference':'Difference'}</span><strong>{signed(difference)}</strong></div>
    </div>
    <p>{actual?.closed_trades??0} priced closes after costs · {changed.length} would skip. Same fills and exits, with no replacement trades.</p>
    {day===start&&<p>The spread test applies only to new entries after {formatEasternDateTime(test.started_at)}.</p>}
    {unknown>0&&<p>{unknown} closed trades have unknown entry spreads.</p>}
    {changed.length>0&&<ul>{changed.map(row=><li key={row.id}><strong>{row.ticker} · {impact(row.pnl!)}</strong>
      <div>{row.symbol} · {row.spread.toFixed(1)}% entry spread</div>
      <small>Entered {formatEasternDateTime(row.at)} · Closed {formatEasternDateTime(row.outcome_at)}</small></li>)}</ul>}
    {unresolved.map(row=><p key={row.id}>{row.symbol} · {row.status==='Pending'?'Exit proceeds pending':'Manual write-off'} · excluded from closed P/L.</p>)}
    <details><summary>Since the spread test started</summary>
    <strong>{net<0?'Net cost':'Net savings'} · {dollars(net)}</strong>
    <p>Losses avoided {dollars(test.saved_cents)} · Winning profits missed {dollars(test.missed_cents)}</p>
    <p>Would skip {test.flagged.length} of {test.entries} paper entries since {formatEasternDateTime(test.started_at)}.
      {' '}The test flags a bid–ask spread of 10% or more of the midpoint at entry. Dollar impact uses closed trades.</p>
    {test.unknown>0&&<p>{test.unknown} entries have an unknown spread.</p>}
    {test.flagged.length>0 ? <>
      <h5>Trades the test would skip</h5>
      <ul>{test.flagged.slice(0,limit).map(row=><li key={row.id}>
        <strong>{row.ticker} · {row.spread.toFixed(1)}% spread</strong>
        <div>{formatEasternDateTime(row.at)} · {row.symbol}</div>
        <div>{row.status==='Closed' && row.pnl!==null ? impact(row.pnl) : row.status==='Pending' ? 'Awaiting exit' : 'Manual write-off · excluded from savings'}</div>
      </li>)}</ul>
      {limit<test.flagged.length&&<button type="button" onClick={()=>setLimit(limit+5)}>Show more flagged trades</button>}
    </> : <p>No trades have met the skip threshold yet.</p>}
    </details>
  </section>;
}
