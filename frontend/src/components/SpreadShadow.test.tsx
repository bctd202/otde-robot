import {fireEvent,render,screen} from '@testing-library/react';
import {expect,test} from 'vitest';
import {SpreadShadow} from './SpreadShadow';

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
