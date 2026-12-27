import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import {SkippedPlaysLab} from './SkippedPlaysLab';

afterEach(()=>{cleanup();vi.restoreAllMocks()});
test('isolates overlapping strikes and unknown exits and opens the selected saved path',async()=>{
  const decision='2026-12-22T15:00:00Z';
  const base={date:'2026-12-22',side:'call',decision,entry:decision,premium:2100,reason:'One selected contract per ticker/day',
    timing:'Same scan',status:'Entered',picked:{fixed5:{contract:'SPY261222C00730000',net:300},trail40:null}};
  const rows=[
    {...base,id:'a',ticker:'SPY',contract:'SPY261222C00731000',fixed5:{net:5400},trail40:{net:-400}},
    {...base,id:'b',ticker:'QQQ',contract:'QQQ261222C00650000',fixed5:{net:null,status:'Unknown exit'},trail40:{net:1000}},
  ];
  vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({rows,account_key:'multi',processed_at:decision})));
  const inspect=vi.fn();
  render(<SkippedPlaysLab account="multi" onInspect={inspect}/>);
  expect(await screen.findByText('+$6.00')).toBeInTheDocument();
  expect(screen.getByText('1 unknown · 0 pending')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Ticker'),{target:{value:'SPY'}});
  expect(screen.getAllByText('−$4.00')).toHaveLength(2);
  expect(screen.getByText(/Selected \$730 call/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('View quote path'));
  expect(inspect).toHaveBeenCalledWith('a');
});
