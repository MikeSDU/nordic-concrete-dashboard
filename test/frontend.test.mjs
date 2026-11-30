import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {parseCsv} from '../lib/data.mjs';

const source=await fs.readFile(new URL('../public/app.js',import.meta.url),'utf8');
async function page(){
  const nodes=new Map();let exported=null,anchor=null;
  const node=selector=>{
    if(!nodes.has(selector))nodes.set(selector,{value:'2025-03',textContent:'',listeners:{},addEventListener(event,fn){this.listeners[event]=fn;}});
    return nodes.get(selector);
  };
  class BrowserURL extends URL {
    static createObjectURL(blob){exported=blob;return 'blob:local-qa';}
    static revokeObjectURL(){}
  }
  const context=vm.createContext({Intl,Date,URL:BrowserURL,URLSearchParams,Blob,
    fetch:async()=>{throw new Error('Test connection failure');},
    document:{querySelector:node,querySelectorAll:()=>[],createElement:()=>anchor={click(){}}}});
  vm.runInContext(source,context);
  await new Promise(resolve=>setImmediate(resolve));
  context.fixture={month:'2025-03',rows:[{category:'Maintenance',actual:54200,budget:16000,variance:38200,variancePct:238.75}]};
  vm.runInContext('data=fixture',context);
  return {node,blob:()=>exported,anchor:()=>anchor};
}
test('Changing AI category clears both drafts from the previous category',async()=>{
  const p=await page();p.node('#ai-totals').textContent='Old totals';p.node('#ai-evidence').textContent='Old evidence';
  p.node('#ai-category').listeners.change();
  assert.equal(p.node('#ai-totals').textContent,'No explanation generated.');
  assert.equal(p.node('#ai-evidence').textContent,'No explanation generated.');
});
test('A failed month change restores the selector to the month of the visible figures',async()=>{
  const p=await page();p.node('#month').value='2025-04';await p.node('#month').listeners.change();
  assert.equal(p.node('#month').value,'2025-03');
  assert.match(p.node('#status').textContent,/previous figures remain visible/);
});
test('Comparison export contains the selected month, DKK amounts and variance percentage',async()=>{
  const p=await page();p.node('#download').listeners.click();
  assert.equal(p.anchor().download,'nordic-concrete-2025-03.csv');
  assert.deepEqual(parseCsv(await p.blob().text()),[
    ['Month','Category','Actual DKK','Budget DKK','Variance DKK','Variance %'],
    ['2025-03','Maintenance','54200','16000','38200','238.75']
  ]);
});
