import {useState} from 'react';
import {formatEasternDateTime} from '../lib/dates';
import type {ForwardAccount} from '../types';

const dollars = (cents:number) => (Math.abs(cents)/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const impact = (pnl:number) => pnl < 0 ? `Saved ${dollars(pnl)}` : pnl > 0 ? `Missed ${dollars(pnl)}` : 'Break-even';

export function SpreadShadow({test}:{test:NonNullable<ForwardAccount['spread_shadow']>}) {
  const [limit,setLimit]=useState(5);
  const net=test.saved_cents-test.missed_cents;
  return <section className="option-shadow" aria-label="Entry spread test">
    <h4>10% entry spread test</h4>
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
  </section>;
}
