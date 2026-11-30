import test from 'node:test';
import assert from 'node:assert/strict';
import {AI_INSTRUCTIONS,reviewExplanation} from '../lib/ai.mjs';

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
