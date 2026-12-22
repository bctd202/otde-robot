import './SpreadShadow.css';
import {useState} from 'react';
import {easternDateKey,formatDateOnly,formatEasternDateTime,formatEasternTime} from '../lib/dates';
import type {ClosedTradeDay,ForwardAccount} from '../types';

const dollars = (cents:number) => (Math.abs(cents)/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const impact = (pnl:number) => pnl < 0 ? `Saved ${dollars(pnl)}` : pnl > 0 ? `Missed ${dollars(pnl)}` : 'Break-even';

const signed=(cents:number)=>(cents<0?'−':cents>0?'+':'')+dollars(cents);

type LoserTest = NonNullable<ForwardAccount['loser_shadow']>;
function savings(delta:number) {
  if(delta===0) return 'No change';
  return (delta>0?'Saved ':'Cost ')+dollars(delta);
}

function LoserResults({test,day,actual}:{test:LoserTest;day:string;actual?:ClosedTradeDay}) {
  const trades=test.trades.filter(row=>easternDateKey(row.outcome_at??row.at)===day);
  const closed=trades.filter(row=>row.outcome==='Closed');
  const missing=closed.filter(row=>row.difference_cents==null).length;
  const delta=closed.reduce((sum,row)=>sum+(row.difference_cents??0),0);
  const changed=closed.filter(row=>row.shadow_cents!=null);
  const pending=trades.filter(row=>row.outcome!=='Closed');
  const started=day>=easternDateKey(test.started_at);
  return <section className="daily-rule" aria-label="30-minute loser test">
    <h4>30-minute loser test</h4>
    {!started ? <p>Starts {formatEasternDateTime(test.started_at)}.</p> : <>
      <strong className="rule-total">{missing?'Incomplete':signed((actual?.net_cents??0)+delta)}</strong>
      <b className="rule-impact" data-sign={Math.sign(delta)}>{missing?'Known impact · ':''}{savings(delta)}</b>
      <p>{changed.length} early exits across {closed.length} closed one-minute trades.</p>
      {missing>0&&<p>{missing} missing quote comparisons. Only priced differences count.</p>}
      {closed.filter(row=>row.shadow_cents!=null||row.difference_cents==null).map(row=>
        <div className="rule-trade" key={row.id}>
          <strong>{row.ticker} · {row.difference_cents==null?row.status:savings(row.difference_cents)}</strong>
          {row.shadow_cents!=null&&row.actual_cents!=null&&<div>Main {signed(row.actual_cents)} · Early {signed(row.shadow_cents)}</div>}
          <small>{row.symbol} · Entered {formatEasternTime(row.at)}</small>
          {row.shadow_at&&<div><small>Shadow exit {formatEasternTime(row.shadow_at)}</small></div>}
        </div>)}
      {pending.map(row=><div className="rule-trade" key={row.id}>{row.symbol} · {row.outcome==='Open'?row.status:row.outcome}
        {row.shadow_cents!=null&&<> · Shadow {signed(row.shadow_cents)}</>} · Excluded until a priced main exit.</div>)}
    </>}
    <details><summary>How the test works</summary>
      <p>New one-minute entries from {formatEasternDateTime(test.started_at)}. Check once at the first fresh quote 30–32 minutes after entry.
      If selling would lose money after costs, use the next qualifying bid within three minutes. Otherwise follow the main exit.</p>
      <p>Each day uses the original close date. Other trades keep their results. Both tests run independently.</p>
    </details>
  </section>;
}

export function SpreadShadow({test,loser,daily,asOf}:{loser?:LoserTest;test:NonNullable<ForwardAccount['spread_shadow']>;daily:ClosedTradeDay[];asOf:string}) {
  const [limit,setLimit]=useState(5);
  const [choice,setChoice]=useState('');
  const start=easternDateKey(test.started_at);
  const today=easternDateKey(asOf);
  const dates=new Set(daily.map(row=>row.date).filter(date=>date>=start));
  dates.add(start);
  if(today>=start && ![0,6].includes(new Date(today+'T12:00:00Z').getUTCDay())) dates.add(today);
  for(const trade of test.flagged) dates.add(easternDateKey(trade.at));
  for(const trade of loser?.trades??[]) dates.add(easternDateKey(trade.outcome_at??trade.at));
  const days=[...dates].sort().reverse();
  const day=dates.has(choice)?choice:days[0];
  const actual=daily.find(row=>row.date===day);
  const changed=test.flagged.filter(row=>row.status==='Closed' && row.pnl!==null && row.outcome_at && easternDateKey(row.outcome_at)===day);
  const difference=changed.reduce((sum,row)=>sum-(row.pnl??0),0);
  const unresolved=test.flagged.filter(row=>row.status!=='Closed' && easternDateKey(row.at)===day);
  const unknown=test.unknown_closes?.[day]??0;
  const net=test.saved_cents-test.missed_cents;
  return <section className="option-shadow" aria-label="Entry spread test">
    <h4>Daily paper P/L</h4>
    <label>Compare exit day <select value={day} onChange={e=>setChoice(e.target.value)}>
      {days.map(date=><option key={date} value={date}>{formatDateOnly(date)}</option>)}
    </select></label>
    <p className="rule-baseline">Main account <strong>{signed(actual?.net_cents??0)}</strong> · {actual?.closed_trades??0} priced closes after costs</p>
    <div className="daily-rules">
    <section className="daily-rule">
    <h4>10% entry spread test</h4>
    <strong className="rule-total">{unknown?'Incomplete':signed((actual?.net_cents??0)+difference)}</strong>
    <b className="rule-impact" data-sign={Math.sign(difference)}>{unknown?'Known impact · ':''}{savings(difference)}</b>
    <p>{changed.length} would skip. Same fills and exits, with no replacement trades.</p>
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
    </section>
    {loser&&<LoserResults test={loser} day={day} actual={actual}/>}
    </div>
  </section>;
}
