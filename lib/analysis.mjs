import {cents,number,unique,DataError} from './data.mjs';
const sum=(arr,fn)=>arr.reduce((s,r)=>s+fn(r),0);
const monthOf=r=>String(r.accounting_month??r.month);
export const rounded=x=>Math.round((x+Math.sign(x||1)*Number.EPSILON)*100)/100;
export const variance=(actual,budget)=>({actual,budget,variance:rounded(actual-budget),variancePct:budget===0?null:(actual-budget)/Math.abs(budget)*100});
function dateString(v){if(typeof v==='number')return new Date(Date.UTC(1899,11,30)+v*86400000).toISOString().slice(0,10);return String(v).slice(0,10);}
export function buildSummary(t,month){
  const months=[...new Set(t.cost_budget.map(r=>r.month))].sort();
  if(!months.includes(month))throw new DataError('Select a month present in the budget.');
  const accounts=new Map(t.chart_of_accounts.map(r=>[String(r.account_code),r]));
  const categories=[...new Set(t.chart_of_accounts.map(r=>r.category))];
  const current=t.accounting_transactions.filter(r=>monthOf(r)===month);
  const plan=t.cost_budget.filter(r=>monthOf(r)===month);
  const budgetKeys=new Set(plan.map(r=>String(r.account_code)));
  for(const r of current)if(!budgetKeys.has(String(r.account_code)))throw new DataError(`Missing budget for account ${r.account_code} in ${month}; a missing budget is not zero.`);
  const rows=categories.map(category=>({category,...variance(
    sum(current.filter(r=>accounts.get(String(r.account_code)).category===category),r=>cents(r.amount_dkk,r.transaction_id))/100,
    sum(plan.filter(r=>accounts.get(String(r.account_code)).category===category),r=>cents(r.budget_dkk,r.account_code))/100)}));
  const trends=months.filter(m=>m<=month&&m.slice(0,4)===month.slice(0,4)).map(m=>({month:m,
    actual:sum(t.accounting_transactions.filter(r=>monthOf(r)===m),r=>cents(r.amount_dkk,r.transaction_id))/100,
    budget:sum(t.cost_budget.filter(r=>r.month===m),r=>cents(r.budget_dkk,r.account_code))/100}));
  const actual=sum(current,r=>cents(r.amount_dkk,r.transaction_id))/100,budget=sum(plan,r=>cents(r.budget_dkk,r.account_code))/100;
  const prodBudget=t.production_budget.find(r=>r.month===month);
  if(!prodBudget)throw new DataError('Missing monthly production budget.');
  const production=variance(rounded(sum(t.production_daily.filter(r=>r.month===month),r=>number(r.actual_output_m3,r.record_id))),number(prodBudget.budget_output_m3,'budget production'));
  if(!t.production_daily.some(r=>r.month===month))throw new DataError('Missing actual production records.');
  const transactions=current.map(r=>({...r,posting_date:dateString(r.posting_date),amount_dkk:cents(r.amount_dkk,r.transaction_id)/100,
    category:accounts.get(String(r.account_code)).category,account_name:accounts.get(String(r.account_code)).account_name})).sort((a,b)=>a.posting_date.localeCompare(b.posting_date));
  return {month,months,totals:variance(actual,budget),ytd:variance(sum(trends,r=>r.actual),sum(trends,r=>r.budget)),
    production,rows,trends,transactions,notes:t.operating_notes.filter(r=>r.month===month),documents:t.document_register};
}
export function electricityAnalysis(t,month,priceRows,summary){
  const intervals=t.electricity_consumption.filter(r=>String(r.time_start).startsWith(month));
  if(!intervals.length)throw new DataError('No consumption readings for this month.');
  function key(r){
    if(!/(Z|[+-]\d\d:\d\d)$/.test(r.time_start)||!/(Z|[+-]\d\d:\d\d)$/.test(r.time_end))throw new DataError('An electricity timestamp is missing its timezone offset.');
    const start=Date.parse(r.time_start),end=Date.parse(r.time_end);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw new DataError('Invalid electricity interval.');
    return `${start}|${end}|${r.price_area}`;
  }
  unique(intervals,key,'meter intervals');unique(priceRows,key,'price intervals');
  const prices=new Map(priceRows.map(r=>[key(r),number(r.DKK_per_kWh,'electricity price')]));
  const ordered=[...intervals].sort((a,b)=>Date.parse(a.time_start)-Date.parse(b.time_start));
  const nextMonth=new Date(`${month}-01T00:00:00Z`);nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);
  // Local calendar boundary is obtained from the actual offset-bearing endpoints.
  if(!ordered[0].time_start.startsWith(`${month}-01T00:00:00`))throw new DataError('Consumption is missing the first interval of the month.');
  if(!ordered.at(-1).time_end.startsWith(nextMonth.toISOString().slice(0,10)+'T00:00:00'))throw new DataError('Consumption is missing the final interval of the month.');
  let energy=0,kwh=0,priceHours=0,hours=0;const daily=new Map();
  for(let i=0;i<ordered.length;i++){
    const r=ordered[i];if(i&&Date.parse(ordered[i-1].time_end)!==Date.parse(r.time_start))throw new DataError('There is a gap or overlap in electricity consumption.');
    const p=prices.get(key(r));if(p===undefined)throw new DataError(`No matching price for ${r.time_start}. Do not substitute zero.`);
    const q=number(r.consumption_kwh,r.meter_record_id);if(q<0)throw new DataError('Negative consumption in this case.');
    const h=(Date.parse(r.time_end)-Date.parse(r.time_start))/3600000;
    energy+=q*p;kwh+=q;priceHours+=p*h;hours+=h;
    const date=r.time_start.slice(0,10),day=daily.get(date)??{date,kwh:0,energy:0};day.kwh+=q;day.energy+=q*p;daily.set(date,day);
  }
  kwh=rounded(kwh);
  const a=t.electricity_budget_assumptions.find(r=>r.month===month);if(!a)throw new DataError('Missing electricity budget assumptions.');
  if(kwh<=0||summary.production.actual<=0||summary.production.budget<=0)throw new DataError('The electricity driver analysis requires positive production and consumption.');
  const qb=summary.production.budget,qa=summary.production.actual,
    ib=number(a.budget_kwh_per_m3,'budget intensity'),pb=number(a.budget_spot_dkk_per_kwh,'budget price'),
    ia=kwh/qa,pa=energy/kwh;
  const bridge=[{label:'Production volume',amount:(qa-qb)*ib*pb},{label:'Site consumption per m³',amount:qa*(ia-ib)*pb},
    {label:'Consumption-weighted spot price',amount:qa*ia*(pa-pb)}];
  const budgetEnergy=qb*ib*pb;
  const ledgerEnergy=sum(summary.transactions.filter(r=>String(r.account_code)==='6000'),r=>r.amount_dkk);
  const ledgerTotal=sum(summary.transactions.filter(r=>r.category==='Electricity'),r=>r.amount_dkk);
  const service=kwh*number(a.variable_service_dkk_per_kwh,'service rate'),subscription=number(a.fixed_subscription_dkk,'subscription');
  const postedBudget=sum(t.cost_budget.filter(r=>r.month===month&&String(r.account_code)==='6000'),r=>cents(r.budget_dkk,'energy budget'))/100;
  return {kwh,energy:rounded(energy),ledgerEnergy,service:rounded(service),subscription,ledgerTotal,
    weightedPrice:pa,timeWeightedPrice:priceHours/hours,simplePriceCost:rounded(kwh*priceHours/hours),
    actualKwhPerM3:ia,budgetKwhPerM3:ib,budgetPrice:pb,budgetEnergy:rounded(budgetEnergy),
    budgetMismatch:rounded(postedBudget-budgetEnergy),reconciliation:rounded(ledgerEnergy-rounded(energy)),
    billReconciliation:rounded(ledgerTotal-(rounded(energy)+rounded(service)+subscription)),
    bridge:bridge.map(r=>({...r,amount:rounded(r.amount)})),
    bridgeRounding:rounded(rounded(energy-budgetEnergy)-sum(bridge,r=>rounded(r.amount))),
    energyVariance:rounded(energy-budgetEnergy),intervalCount:intervals.length,
    daily:[...daily.values()].map(r=>({...r,kwh:rounded(r.kwh),weightedPrice:r.energy/r.kwh})),
    method:'Sequential bridge: volume, then total-site kWh per m³, then consumption-weighted price. Interactions follow this order. Intensity includes background load and is not a machine-efficiency measure.'};
}
