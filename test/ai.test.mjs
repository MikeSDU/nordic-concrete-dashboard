import test from 'node:test';
import assert from 'node:assert/strict';
import {AI_INSTRUCTIONS,reviewExplanation,composeExplanation} from '../lib/ai.mjs';

const candidate=text=>({finishReason:'STOP',content:{parts:[{text}]}});
test('DKK explanations pass; foreign-currency drafts fail visibly',()=>{
  assert.match(AI_INSTRUCTIONS,/Danish kroner/);
  assert.equal(reviewExplanation(candidate('Observed variance: DKK 27,260 (1.67%).')),'Observed variance: DKK 27,260 (1.67%).');
  for(const text of ['$27,260','USD 27,260','27,260 euros','£27,260'])assert.throws(()=>reviewExplanation(candidate(text)),/incorrect currency/);
});
test('Empty, truncated and internal-thinking-only responses are not displayed as explanations',()=>{
  assert.throws(()=>reviewExplanation(undefined),/no explanation/);
  assert.throws(()=>reviewExplanation({...candidate('partial'),finishReason:'MAX_TOKENS'}),/cut short/);
  assert.throws(()=>reviewExplanation({content:{parts:[{thought:true,text:'Internal reasoning'}]}}),/no explanation/);
});
const context={month:'2025-03',category:{category:'Maintenance',actual:54200,budget:16000,variance:38200,variancePct:238.75},production:{actual:1980,budget:2000},transactions:[{transaction_id:'TX-0080',document_reference:'REP-03-1',support_document_id:'DOC-REP-01'}],notes:[{note_id:'NOTE-03',document_id:'DOC-REP-01'}]};
test('Observed variance uses the dashboard calculation, not the emergency repair amount',()=>{
  const result=composeExplanation('Supported explanation\nThe emergency repair is supported by TX-0080 and DOC-REP-01 (NOTE-03).',context);
  assert.match(result,/DKK 38,200\.00 over budget \(238\.75%\)/);
  assert.match(result,/1,980\.00 m³ against budget 2,000\.00 m³/);
  assert.doesNotMatch(result,/38,400/);
});
test('AI may cite supplied IDs but cannot add its own numeric conclusion or invented IDs',()=>{
  for(const narrative of ['Variance is DKK 38,400.','Production is 1,980 units.','Variance is 238.75%.','See TX-9999.'])assert.throws(()=>composeExplanation(narrative,context),/added figures or identifiers/);
  assert.doesNotThrow(()=>composeExplanation('See TX-0080, DOC-REP-01 and NOTE-03.',context));
});
