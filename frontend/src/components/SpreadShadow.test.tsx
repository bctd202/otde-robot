import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,test} from 'vitest';
import {SpreadShadow} from './SpreadShadow';

afterEach(cleanup);

test('attributes a skipped winner to its exit day and preserves the signed main P/L',()=>{
  const entry={id:4,ticker:'QQQ',symbol:'QQQ call',at:'2026-12-17T18:00:00Z',spread:10,
    status:'Closed',pnl:3000,outcome_at:'2026-12-18T18:00:00Z'};
  render(<SpreadShadow asOf="2026-12-19T18:00:00Z" test={{started_at:'2026-12-15T18:35:00Z',
    entries:3,unknown:1,unknown_closes:{'2026-12-17':1},saved_cents:0,missed_cents:3000,flagged:[entry]}}
    daily={[{date:'2026-12-17',net_cents:400,closed_trades:1},{date:'2026-12-18',net_cents:-800,closed_trades:2}]}/>);
  expect(screen.getByText('−$38.00')).toBeInTheDocument();
  expect(screen.getByText('−$8.00')).toBeInTheDocument();
  expect(screen.getByText('QQQ · Missed $30.00')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Compare exit day'),{target:{value:'2026-12-17'}});
  expect(screen.getByText('Incomplete')).toBeInTheDocument();
  expect(screen.getByText('+$4.00')).toBeInTheDocument();
});

test('compares both rules independently by Eastern close date and separates pending and missing quotes',()=>{
  const at='2026-12-23T15:00:00Z';
  const trade={ticker:'ABC',symbol:'ABC call',at,outcome:'Closed' as const,status:'Early exit',
    actual_cents:-5000,outcome_at:'2026-12-24T00:15:00Z'};
  render(<SpreadShadow asOf="2026-12-24T21:00:00Z"
    test={{started_at:at,entries:3,unknown:0,saved_cents:0,missed_cents:0,flagged:[]}}
    daily={[{date:'2026-12-23',net_cents:-4000,closed_trades:2},{date:'2026-12-24',net_cents:500,closed_trades:1}]}
    loser={{started_at:at,trades:[
      {...trade,id:1,shadow_cents:-2000,difference_cents:3000},
      {...trade,id:2,ticker:'XYZ',actual_cents:1000,shadow_cents:-500,difference_cents:-1500},
      {...trade,id:3,status:'Missing exit quote',outcome_at:'2026-12-24T17:00:00Z'},
      {...trade,id:4,outcome:'Open',actual_cents:null,outcome_at:null,shadow_cents:9000},
    ]}}/>);
  expect(screen.getByText('Incomplete')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Compare exit day'),{target:{value:'2026-12-23'}});
  expect(screen.getByText('−$25.00')).toBeInTheDocument();
  expect(screen.getByText('Saved $15.00')).toBeInTheDocument();
  expect(screen.getByText('ABC · Saved $30.00')).toBeInTheDocument();
  expect(screen.getByText('XYZ · Cost $15.00')).toBeInTheDocument();
  expect(screen.getByText(/Shadow \+\$90.00/)).toBeInTheDocument();
});
