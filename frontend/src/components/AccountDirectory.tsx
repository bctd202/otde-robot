import {useEffect, useState} from 'react';
import {getForwardPaperAccount} from '../api/client';
import {easternDateKey, formatDateOnly, formatEasternTime} from '../lib/dates';
import type {ForwardAccount, PendingPaperAccount} from '../types';
import './account-directory.css';

type AccountGroup={title:string;parameter:string;page:string;items:{key:string;label:string;note:string}[]};

const main:AccountGroup={title:'Main account',parameter:'paper_account',page:'performance',items:[
  {key:'tasty-capacity-ten-v1',label:'Main · ten positions',note:'1-minute + Structured Intraday'},
]};

const history:AccountGroup={title:'Earlier main account',parameter:'paper_account',page:'performance',items:[
  {key:'tasty-session-v2-20261019',label:'Original · three positions',note:'Preserved balance and unresolved exits'},
]};

const experiments:AccountGroup[]=[
  {title:'Lotto · calls + puts',parameter:'lotto_account',page:'lottery',items:[
    {key:'lotto-v3-contract100-multi5-fixed5',label:'Lotto · 5× exit',note:'$500 start · up to five positions'},
    {key:'lotto-v3-contract100-multi5-trail40',label:'Lotto · trail after 2×',note:'$500 start · 40% trail · five positions'},
  ]},
  {title:'Frozen breakout / retest study',parameter:'research_account',page:'backtest-lab',items:[
    {key:'breakout-retest-v1:control:base',label:'Immediate breakout',note:'$2,000 start · original modeled costs'},
    {key:'breakout-retest-v1:treatment:base',label:'Wait for retest',note:'$2,000 start · original modeled costs'},
    {key:'breakout-retest-v1:control:stress',label:'Immediate · cost stress',note:'$2,000 start · 3¢/side slippage'},
    {key:'breakout-retest-v1:treatment:stress',label:'Retest · cost stress',note:'$2,000 start · 3¢/side slippage'},
  ]},
];

function AccountLinks({group}:{group:AccountGroup}){
  return <div className="account-directory-grid">
      {group.items.map(item=>{const url=new URL(window.location.href);
        for(const key of ['paper_account','lotto_account','research_account','spread_account'])url.searchParams.delete(key);
        url.searchParams.set(group.parameter,item.key);url.hash=group.page;
        return <a key={item.key} href={`${url.pathname}${url.search}${url.hash}`}><strong>{item.label}</strong><small>{item.note}</small><span>View balance &amp; trades →</span></a>;
      })}
    </div>;
}

const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const signedMoney=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',signDisplay:'exceptZero'});
const tone=(cents:number)=>cents>0?'positive-text':cents<0?'negative-text':'';

function MainAccountResults(){
  const [snapshot,setSnapshot]=useState<ForwardAccount|PendingPaperAccount|null>(null);
  const [unavailable,setUnavailable]=useState(false);
  const accountKey=main.items[0].key;
  useEffect(()=>{
    let mounted=true;
    let pending=false;
    const refresh=async()=>{
      if(pending)return;
      pending=true;
      try{
        const next=await getForwardPaperAccount(1,accountKey);
        if(next.paper_only!==true||next.account_key!==accountKey)throw new Error('Wrong paper account');
        if(mounted){setSnapshot(next);setUnavailable(false)}
      }catch{
        if(mounted)setUnavailable(true);
      }finally{pending=false}
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),30_000);
    return()=>{mounted=false;window.clearInterval(timer)};
  },[accountKey]);

  if(!snapshot)return <p role="status">{unavailable?'Main account results unavailable.':'Loading main account results…'}</p>;
  if(!('policy' in snapshot))
    return <p>{unavailable?'Main account results unavailable.':'Main paper account is awaiting activation.'}</p>;

  const account=snapshot;
  const day=easternDateKey(account.as_of);
  const today=account.closed_trade_daily?.find(row=>row.date===day);
  const starting=account.policy.starting_cash_cents;
  const change=account.equity_cents===null?null:account.equity_cents-starting;
  const adjusted=Boolean(account.write_off_adjustments?.count);
  return <div className="main-account-results">
    <dl className="main-account-metrics">
      <div><dt>Today’s closed-trade P/L</dt>
        <dd><strong className={tone(today?.net_cents??0)}>{today?signedMoney.format(today.net_cents/100):'—'}</strong>
          <small>{formatDateOnly(day)} · {today?`${today.closed_trades} closed`:account.closed_trade_daily?'No trades closed':'Daily P/L unavailable'}</small></dd></div>
      <div><dt>Account value</dt>
        <dd><strong>{account.equity_cents===null?'Incomplete':money.format(account.equity_cents/100)}</strong>
          <small>{account.equity_cents===null?'Some position values or exits are missing':adjusted?'Includes manual write-offs':'Cash and priced open positions'}</small></dd></div>
      <div><dt>Change since start</dt>
        <dd><strong className={tone(change??0)}>{change===null?'—':signedMoney.format(change/100)}</strong>
          <small>Started with {money.format(starting/100)}</small></dd></div>
    </dl>
    <small>{unavailable||account.processing_stale?'Last saved snapshot':'As of'} {formatEasternTime(account.as_of)}</small>
  </div>;
}

export function AccountDirectory({active=true}:{active?:boolean}){
  return <section className="account-directory" aria-label="Paper accounts">
    <header><h2>Your paper accounts</h2><span>Simulated money · separate results</span></header>
    <section className="account-directory-main" aria-label={main.title}>
      {active&&<MainAccountResults/>}
      <AccountLinks group={main}/>
    </section>
    <details>
      <summary>Experiments <span>6 comparison accounts</span></summary>
      <p>Separate paper tests following shared opportunities. These are comparisons, not six independent sources of profit.</p>
      {experiments.map(group=><section key={group.title} aria-label={group.title}><h3>{group.title}</h3><AccountLinks group={group}/></section>)}
    </details>
    <section aria-label="Debit-spread account"><AccountLinks group={{title:'Debit spreads',parameter:'spread_account',page:'backtest-lab',items:[{key:'debit-vertical-v1',label:'Debit spreads · separate research account',note:'$2,000 starting policy · $250 per spread · ten slots'}]}}/></section>
    <details>
      <summary>History <span>Earlier accounts &amp; preserved exposure</span></summary>
      <p>Organized here for a cleaner board—not stopped, reset or settled. Existing processing rules remain unchanged; unresolved exits still count as unknown exposure.</p>
      <AccountLinks group={history}/>
      <p>For older archived main or lotto trials, open the corresponding account page and use its trial selector. Saved records remain available.</p>
    </details>
  </section>;
}
