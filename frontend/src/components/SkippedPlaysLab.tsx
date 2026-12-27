import {useEffect,useState} from 'react';
import {getSkippedLab} from '../api/client';
import {formatDateOnly,formatEasternDateTime,formatEasternTime} from '../lib/dates';
import './skipped-lab.css';

const rules=['fixed5','trail40'] as const;
type Rule=typeof rules[number];
const labels={fixed5:'5× exit',trail40:'40% trail after 2×'};
type Exit={net:number|null;status:string;at?:string};
type Skip={
  id:string;date:string;ticker:string;contract:string;side:string;decision:string;
  reason:string;timing:string;status:string;entry?:string;premium?:number;legacy?:boolean;
  fixed5?:Exit;trail40?:Exit;
  picked:Record<Rule,{contract:string;net:number|null}|null>;
};
export type LabResponse={account_key:string;processed_at:string;rows:Skip[]};
const money=(value:number)=> (value<0?'−':value>0?'+':'')+
  (Math.abs(value)/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const strike=(symbol:string)=>'$'+Number(symbol.slice(-8))/1000;
const unique=(items:string[])=>[...new Set(items)].sort();
const pageSize=8;

function dailyResults(rows:Skip[],rule:Rule){
  const byDate=new Map<string,number>();
  for(const row of rows){
    const net=row[rule]?.net;
    if(net!=null)byDate.set(row.date,(byDate.get(row.date)??0)+net);
  }
  return byDate;
}

function Results({rows}:{rows:Skip[]}){
  const [cumulative,setCumulative]=useState(true);
  const daily={fixed5:dailyResults(rows,'fixed5'),trail40:dailyResults(rows,'trail40')};
  const dates=unique([...daily.fixed5.keys(),...daily.trail40.keys()]);
  const series=rules.map(rule=>{
    let sum=0;
    return dates.map(date=>{
      const net=daily[rule].get(date);
      if(net==null)return null;
      sum+=net;
      return cumulative?sum:net;
    });
  });
  const values=series.flat().filter((v):v is number=>v!=null);
  const low=Math.min(0,...values),high=Math.max(0,...values);
  const y=(v:number)=>125-(v-low)*110/(high-low||1);
  const x=(i:number)=>6+308*i/Math.max(1,dates.length-1);
  return <>
    <div className="skip-totals">{rules.map(rule=>{
      const closed=rows.filter(r=>r[rule]?.net!=null);
      const wins=closed.filter(r=>Number(r[rule]?.net)>0).length;
      const days=[...daily[rule].values()].sort((a,b)=>b-a);
      const net=days.reduce((sum,n)=>sum+n,0);
      const unknown=rows.filter(r=>r[rule]?.status==='Unknown exit').length;
      const pending=rows.filter(r=>r[rule]?.status==='Pending').length;
      return <article key={rule} className={rule}>
        <h5>{labels[rule]}</h5><strong>{closed.length?money(net):'—'}</strong>
        <p>{closed.length} priced · {closed.length?Math.round(100*wins/closed.length)+'% won':'No closes'}</p>
        <p>{unknown} unknown · {pending} pending</p>
        {days.length>3&&<small>Without best 3 days<br/>{money(days.slice(3).reduce((sum,n)=>sum+n,0))}</small>}
      </article>;
    })}</div>
    {dates.length>1&&<>
      <div className="filter-tabs" role="group" aria-label="Skipped P/L chart">
        {['Cumulative','Daily'].map((label,i)=><button key={label} aria-pressed={cumulative===(i===0)}
          className={cumulative===(i===0)?'active':''} onClick={()=>setCumulative(i===0)}>{label}</button>)}
      </div>
      <figure className="skip-chart">
        <small>{money(high)}</small>
        <svg viewBox="0 0 320 140" role="img" aria-label="Skipped option net P/L by entry day for both rules">
          <path d={`M0 ${y(0)} H320`} stroke="#718397" strokeDasharray="3 4"/>
          {series.map((data,j)=><g key={rules[j]} className={rules[j]}>
            {data.map((v,i)=>{
              if(v==null)return null;
              const previous=data[i-1];
              return <g key={dates[i]}>
                {previous!=null&&<line x1={x(i-1)} y1={y(previous)} x2={x(i)} y2={y(v)} stroke="currentColor" strokeWidth="2"/>}
                <circle cx={x(i)} cy={y(v)} r="2" fill="currentColor"><title>{dates[i]} · {labels[rules[j]]} · {money(v)}</title></circle>
              </g>;
            })}
          </g>)}
        </svg>
        <small>{money(low)}</small>
        <figcaption>{formatDateOnly(dates[0])}<span>{formatDateOnly(dates[dates.length-1])}</span></figcaption>
      </figure>
      <details><summary>Daily results · {dates.length} priced sessions</summary>
        <table><thead><tr><th>Session</th><th>5×</th><th>Trail</th></tr></thead>
          <tbody>{dates.reverse().map(date=><tr key={date}><td>{formatDateOnly(date)}</td>
            {rules.map(rule=><td key={rule}>{daily[rule].has(date)?money(daily[rule].get(date)!):'—'}</td>)}
          </tr>)}</tbody></table>
      </details>
    </>}
  </>;
}

function Contract({row,onInspect}:{row:Skip;onInspect:(id:string)=>void}){
  return <article className="skip-contract">
    <strong>{row.ticker} {strike(row.contract)} {row.side.toUpperCase()}</strong> · {formatEasternDateTime(row.decision)}
    <p>{row.reason} · {row.timing}</p>
    {row.entry?<p>Simulated entry {formatEasternTime(row.entry)} · {money(row.premium!).replace('+','')} premium
      {row.legacy?' · Legacy quote timing':''}</p>:<p>{row.status}</p>}
    <div className="skip-results">{rules.map(rule=>{
      const exit=row[rule], pick=row.picked[rule];
      return <div key={rule}><b className={rule}>{labels[rule]}</b>
        <div>{exit?.net!=null?money(exit.net):exit?.status??'No entry'}</div>
        {exit?.at&&<small>{exit.status} · {formatEasternTime(exit.at)}</small>}
        {pick&&<p>Selected {strike(pick.contract)} {pick.contract.slice(-9,-8)==='C'?'call':'put'} · {pick.net==null?'Unpriced':money(pick.net)}</p>}
      </div>;
    })}</div>
    <button onClick={()=>onInspect(row.id)}>View quote path</button>
  </article>;
}

export function SkippedPlaysLab({account,onInspect}:{account:string;onInspect:(id:string)=>void}){
  const [data,setData]=useState<LabResponse>();
  const [error,setError]=useState(false);
  const [filters,setFilters]=useState<Record<string,string>>({});
  const [page,setPage]=useState(1);
  useEffect(()=>{
    let active=true;
    let timer:number;
    async function load(){
      try{
        const result=await getSkippedLab(account);
        if(result.account_key!==account||!Array.isArray(result.rows))throw Error();
        if(active){setData(result);setError(false)}
      }catch{if(active)setError(true)}
      finally{if(active)timer=window.setTimeout(load,60000)}
    }
    void load();
    return ()=>{active=false;window.clearTimeout(timer)};
  },[account]);
  const all=data?.rows??[];
  const fields={date:'Session',ticker:'Ticker',side:'Direction',timing:'Timing',reason:'Skip reason',strike:'Strike'};
  const keys=Object.keys(fields) as (keyof typeof fields)[];
  const value=(r:Skip,k:keyof typeof fields)=>k==='strike'?strike(r.contract):r[k];
  const rows=all.filter(r=>keys.every(k=>!filters[k]||value(r,k)===filters[k]));
  const pages=Math.max(1,Math.ceil(rows.length/pageSize));
  const current=Math.min(page,pages);
  return <section className="skip-lab" aria-label="Skipped Plays Lab">
    <h4>What happened to the skipped contracts?</h4>
    <p>Each contract is replayed independently using saved Tastytrade quotes. Overlapping strikes can multiply one market move. These totals ignore cash and slot limits and stay outside the $500 accounts.</p>
    {error&&<p role="alert">Replay unavailable. Previous results may be stale.</p>}
    {!data&&!error&&<p role="status">Replaying saved bids and asks…</p>}
    {data&&<>
      <small>Account processed {formatEasternDateTime(data.processed_at)} · Paper research</small>
      <div className="skip-filters">{keys.map(k=>{
        const options=unique(all.map(r=>value(r,k)));
        if(k==='date')options.reverse();
        if(k==='strike')options.sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)));
        return <label key={k}>{fields[k]}<select value={filters[k]??''} onChange={e=>{
          setFilters({...filters,[k]:e.target.value});setPage(1);
        }}><option value="">All</option>{options.map(v=><option key={v} value={v}>{k==='date'?formatDateOnly(v):v}</option>)}</select></label>;
      })}</div>
      {Object.values(filters).some(Boolean)&&<button onClick={()=>{setFilters({});setPage(1)}}>Clear filters</button>}
      <p>{rows.length} skips · {rows.filter(r=>r.entry).length} simulated entries · {rows.filter(r=>r.legacy).length} with legacy timing</p>
      <Results rows={rows}/>
      <details><summary>Replay rules and evidence</summary>
        <p>Both rules use the skips of the selected account. Entry requires a later ask within 120 seconds, a positive bid, spread up to 30% of ask and a $100 premium ceiling. Entries stop 15 minutes before close.</p>
        <p>After a trigger or five minutes before close, the next verified bid within 180 seconds sets the sale. Costs include $2 in fees and 1¢ per share of slippage per side. Legacy timestamps use processing time. Unknown exits stay outside totals.</p>
        <p>Each card shows the original paper pick for that ticker and date. The same pick can appear on several cards. Timing refers to the selected account’s entry decision.</p>
      </details>
      {rows.slice((current-1)*pageSize,current*pageSize).map(row=><Contract key={row.id} row={row} onInspect={onInspect}/>)}
      {pages>1&&<nav className="forward-pagination" aria-label="Skipped lab pages">
        <button disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button>
        <span>{current} / {pages}</span><button disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button>
      </nav>}
    </>}
  </section>;
}
