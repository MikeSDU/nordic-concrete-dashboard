import {loadData,electricityPrices} from '../lib/data.mjs';
import {buildSummary,electricityAnalysis} from '../lib/analysis.mjs';
process.env.DATA_MODE='demo';process.env.PRICE_MODE='live';
const {tables}=await loadData();
for(const month of ['2025-01','2025-02','2025-03']){
  const prices=await electricityPrices(month);
  if(prices.fallback)throw new Error(`Live API failed in ${month}; fallback does not count as a successful live test.`);
  const result=electricityAnalysis(tables,month,prices.rows,buildSummary(tables,month));
  console.log(JSON.stringify({month,source:prices.source,intervals:result.intervalCount,reconciliation:result.reconciliation,energy:result.energy}));
}
