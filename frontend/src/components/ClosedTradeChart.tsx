import {useState} from 'react';
import {formatDateOnly} from '../lib/dates';
import type {ClosedTradeDay} from '../types';
import './closed-trade-chart.css';

const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', signDisplay: 'exceptZero'});
const axisUsd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});
const easternDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
const money = (cents: number) => usd.format(cents / 100);
const tone = (cents: number) => cents > 0 ? 'positive-text' : cents < 0 ? 'negative-text' : '';

export function ClosedTradeChart({daily, asOf}: {daily: ClosedTradeDay[]; asOf: string}) {
  const [mode, setMode] = useState<'daily' | 'running'>('daily');
  const [selectedDate, setSelectedDate] = useState('');
  const today = daily.find(day => day.date === easternDay.format(new Date(asOf)));
  const points = daily.reduce<(ClosedTradeDay & {cumulative: number})[]>((points, day) => {
    points.push({...day, cumulative: (points.at(-1)?.cumulative ?? 0) + day.net_cents});
    return points;
  }, []);
  const latest = points.at(-1);
  const selected = points.find(day => day.date === selectedDate) ?? latest;
  const values = points.map(day => mode === 'daily' ? day.net_cents : day.cumulative);
  const low = Math.min(0, ...values);
  const high = Math.max(100, ...values);
  const left = 58, right = 464, top = 12, bottom = 142;
  const slot = (right - left) / Math.max(1, points.length);
  const x = (index: number) => left + (index + .5) * slot;
  const y = (cents: number) => top + (high - cents) / (high - low) * (bottom - top);
  const barWidth = Math.min(30, slot * .7);

  return <section className="closed-trade-chart" aria-label="Closed-trade paper P/L">
    <div className="closed-trade-stats">
      <div><span>Today’s P/L</span><strong className={tone(today?.net_cents ?? 0)}>{today ? money(today.net_cents) : '—'}</strong>
        <small>{today ? `${today.closed_trades} closed` : 'No closed trades today'}</small></div>
      <div><span>Since funding</span><strong className={tone(latest?.cumulative ?? 0)}>{latest ? money(latest.cumulative) : '—'}</strong>
        <small>Closed trades after modeled costs</small></div>
    </div>
    {latest && <><div className="filter-tabs" role="group" aria-label="Closed-trade chart mode">
      <button type="button" aria-pressed={mode === 'daily'} className={mode === 'daily' ? 'active' : ''} onClick={() => setMode('daily')}>Daily P/L</button>
      <button type="button" aria-pressed={mode === 'running'} className={mode === 'running' ? 'active' : ''} onClick={() => setMode('running')}>Running P/L</button>
    </div>
    <svg viewBox="0 0 480 168" role="img" aria-label={mode === 'daily' ? 'Net P/L by exit day' : 'Running total of closed-trade P/L'}>
      {[...new Set([low, 0, high])].map(cents => <g key={cents}>
        <line className={cents === 0 ? 'graph-zero' : 'graph-grid'} x1={left} x2={right} y1={y(cents)} y2={y(cents)}/>
        <text className="graph-axis" x={left - 6} y={y(cents) + 4} textAnchor="end">{axisUsd.format(cents / 100)}</text>
      </g>)}
      {mode === 'running' && <polyline className="graph-line" points={values.map((cents, index) => `${x(index)},${y(cents)}`).join(' ')}/>}
      {points.map((day, index) => {
        const value = values[index];
        const title = `${formatDateOnly(day.date)} · ${money(value)}`;
        return mode === 'daily' ?
          <rect key={day.date} className={`daily-bar ${value < 0 ? 'negative' : 'positive'}`} x={x(index) - barWidth / 2}
            y={Math.min(y(0), y(value))} width={barWidth} height={Math.max(1, Math.abs(y(value) - y(0)))} rx="2"
            onClick={() => setSelectedDate(day.date)}><title>{title}</title></rect> :
          <circle key={day.date} className="graph-point" cx={x(index)} cy={y(value)} r={selected?.date === day.date ? 4 : 2}
            onClick={() => setSelectedDate(day.date)}><title>{title}</title></circle>;
      })}
      <text className="graph-axis" x={left} y={162}>{formatDateOnly(points[0].date)}</text>
      {points.length > 1 && <text className="graph-axis" x={right} y={162} textAnchor="end">{formatDateOnly(latest.date)}</text>}
    </svg>
    <div className="closed-trade-inspect">
      <label>Inspect exit day <select value={selected?.date ?? ''} onChange={event => setSelectedDate(event.target.value)}>
        {[...points].reverse().map(day => <option key={day.date} value={day.date}>{formatDateOnly(day.date)}</option>)}
      </select></label>
      {selected && <span>{selected.closed_trades} closed · <strong className={tone(mode === 'daily' ? selected.net_cents : selected.cumulative)}>
        {money(mode === 'daily' ? selected.net_cents : selected.cumulative)}</strong></span>}
    </div></>}
    <p>Paper trades with recorded exits. Account value includes open positions and any manual adjustments.</p>
  </section>;
}
