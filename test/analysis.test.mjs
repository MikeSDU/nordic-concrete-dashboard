import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT,TABLES,parseCsv,objects,validateData,cents} from '../lib/data.mjs';
import {buildSummary,electricityAnalysis,variance} from '../lib/analysis.mjs';
const tables={};
for(const name of [...Object.keys(TABLES),'electricity_prices_saved'])tables[name]=objects(parseCsv(await fs.readFile(path.join(ROOT,'sample-data',name+'.csv'),'utf8')),name);
const copy=()=>structuredClone(tables);
function analyse(t,month){const summary=buildSummary(t,month);return {summary,electricity:electricityAnalysis(t,month,t.electricity_prices_saved.filter(r=>r.time_start.startsWith(month)),summary)};}
test('All three monthly ledger totals match independently checked source totals',()=>{
  validateData(tables);
  for(const [m,expected]of [['2025-01',2167774.49],['2025-02',2530404.52],['2025-03',2410399.83]]){
    const {summary,electricity}=analyse(tables,m);assert.equal(summary.totals.actual,expected);
    assert.equal(electricity.reconciliation,0);assert.equal(electricity.billReconciliation,0);assert.equal(electricity.budgetMismatch,0);
    assert.ok(Math.abs(electricity.energyVariance-electricity.bridge.reduce((s,r)=>s+r.amount,0)-electricity.bridgeRounding)<.00001);
  }
});
test('Year to date sums months once and raw bill rows do not double count ledger expenses',()=>{
  assert.equal(buildSummary(tables,'2025-03').ytd.actual,7108578.84);
  const t=copy();t.electricity_bill_components.push(...t.electricity_bill_components);
  assert.equal(buildSummary(t,'2025-03').totals.actual,2410399.83);
});
test('Credit note reduces costs, and a new transaction changes only the correct period',()=>{
  const t=copy(),credit=t.accounting_transactions.find(r=>r.entry_type==='Credit note');assert.equal(Number(credit.amount_dkk),-4500);
  t.accounting_transactions=t.accounting_transactions.filter(r=>r.transaction_id!==credit.transaction_id);
  assert.equal(buildSummary(t,'2025-02').totals.actual,2534904.52);
  t.accounting_transactions.push({transaction_id:'TEST-REFRESH',account_code:'6110',accounting_month:'2025-03',posting_date:'2025-03-31',amount_dkk:'1000.00'});
  assert.equal(buildSummary(t,'2025-03').totals.actual,2411399.83);
  assert.equal(buildSummary(t,'2025-01').totals.actual,2167774.49);
});
test('Zero budget is not an infinite or zero percentage; missing budgets fail visibly',()=>{
  assert.equal(variance(38400,0).variancePct,null);
  const t=copy();t.cost_budget=t.cost_budget.filter(r=>!(r.month==='2025-03'&&r.account_code==='6110'));
  assert.throws(()=>buildSummary(t,'2025-03'),/Missing budget/);
});
test('March daylight-saving day has 23 matched intervals, negative prices are retained',()=>{
  const {electricity}=analyse(tables,'2025-03');assert.equal(electricity.intervalCount,743);
  assert.equal(tables.electricity_consumption.filter(r=>r.time_start.startsWith('2025-03-30')).length,23);
  assert.ok(tables.electricity_prices_saved.some(r=>Number(r.DKK_per_kWh)<0));
  assert.equal(electricity.kwh,55000);
  assert.notEqual(electricity.energy,electricity.simplePriceCost);
});
test('A missing price, duplicate interval or missing consumption interval fails rather than becoming zero',()=>{
  const t=copy();const s=buildSummary(t,'2025-03'),p=t.electricity_prices_saved.filter(r=>r.time_start.startsWith('2025-03'));
  assert.throws(()=>electricityAnalysis(t,'2025-03',p.slice(1),s),/No matching price/);
  assert.throws(()=>electricityAnalysis(t,'2025-03',[...p,p[0]],s),/duplicate/);
  t.electricity_consumption=t.electricity_consumption.filter(r=>r.meter_record_id!=='MTR-01500');
  assert.throws(()=>electricityAnalysis(t,'2025-03',p,s),/gap or overlap/);
});
test('Unmapped accounts and duplicate ledger IDs are rejected',()=>{
  const t=copy();t.accounting_transactions[0].account_code='9999';assert.throws(()=>validateData(t),/Unmapped account/);
  const d=copy();d.accounting_transactions.push(d.accounting_transactions[0]);assert.throws(()=>validateData(d),/duplicate/);
});
test('CSV handles quoted commas, linebreaks and BOM; money rejects malformed values',()=>{
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"a,b","two\nlines"\r\n'),[['a','b'],['a,b','two\nlines']]);
  assert.equal(cents('-4500.00','credit'),-450000);
  assert.throws(()=>cents('1,25','amount'),/Invalid number/);
  assert.throws(()=>cents('0.001','amount'),/decimal places/);
});
