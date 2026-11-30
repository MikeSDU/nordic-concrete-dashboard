import fs from 'node:fs/promises';
import {createSign} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const TABLES={
  chart_of_accounts:'A1:E1000', accounting_transactions:'A1:J10000',cost_budget:'A1:E10000',
  production_daily:'A1:E10000',production_budget:'A1:C1000',electricity_consumption:'A1:F20000',
  electricity_budget_assumptions:'A1:G1000',electricity_bill_components:'A1:G1000',
  operating_notes:'A1:F1000',document_register:'A1:D1000'
};
export class DataError extends Error { constructor(message,status=422){super(message);this.status=status;} }

export function parseCsv(text){
  const result=[];let row=[],field='',quoted=false;
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;
    }else if(c===','&&!quoted){row.push(field);field='';}
    else if((c==='\n'||c==='\r')&&!quoted){
      if(c==='\r'&&text[i+1]==='\n')i++;
      row.push(field);if(row.some(x=>x!==''))result.push(row);row=[];field='';
    }else field+=c;
  }
  if(quoted)throw new DataError('CSV has an unfinished quoted field.');
  if(field||row.length){row.push(field);result.push(row);}
  return result;
}
export function objects(matrix,name){
  if(!matrix?.length)throw new DataError(`Missing table: ${name}.`);
  const headers=matrix[0].map(x=>String(x).trim());
  if(new Set(headers).size!==headers.length||headers.some(x=>!x))throw new DataError(`Invalid headers in ${name}.`);
  return matrix.slice(1).filter(r=>r.some(v=>v!==''&&v!==null)).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])));
}
export function number(value,label){
  if(value===''||value===null||value===undefined)throw new DataError(`Missing numeric value: ${label}.`);
  if(typeof value==='string'&&!/^-?\d+(\.\d+)?$/.test(value.trim()))throw new DataError(`Invalid number: ${label}. Use a decimal point.`);
  const n=Number(value);if(!Number.isFinite(n))throw new DataError(`Invalid number: ${label}.`);return n;
}
export function cents(value,label){
  const n=number(value,label);const c=Math.round(n*100);
  if(Math.abs(n*100-c)>.000001)throw new DataError(`More than two decimal places: ${label}.`);
  return c;
}
export function unique(rows,key,label){
  const seen=new Set();for(const r of rows){const k=key(r);if(!k||seen.has(k))throw new DataError(`Missing or duplicate key in ${label}: ${k}.`);seen.add(k);}
}

let tokenCache=null;
async function accessToken(){
  if(tokenCache&&tokenCache.expires>Date.now()+60000)return tokenCache.value;
  const filename=process.env.GOOGLE_CREDENTIALS_FILE;
  if(!filename)throw new DataError('Google Sheets is not connected. Set GOOGLE_CREDENTIALS_FILE on the server.',503);
  let credentials;
  try{credentials=JSON.parse(await fs.readFile(filename,'utf8'));}catch{throw new DataError('The server could not open its Google service-account secret file.',503);}
  if(!credentials.client_email||!credentials.private_key)throw new DataError('Invalid service-account secret file.',503);
  const now=Math.floor(Date.now()/1000);
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const input=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:credentials.client_email,
    scope:'https://www.googleapis.com/auth/spreadsheets.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
  const signature=createSign('RSA-SHA256').update(input).sign(credentials.private_key,'base64url');
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(20000),
    headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:input+'.'+signature})});
  if(!response.ok)throw new DataError('Google authentication failed. Check the service-account key and system clock.',502);
  const body=await response.json();tokenCache={value:body.access_token,expires:Date.now()+body.expires_in*1000};return body.access_token;
}
let cachedData=null;let pendingData=null;
export async function loadData(refresh=false){
  if(cachedData&&!refresh&&Date.now()-cachedData.time<60000)return cachedData;
  if(pendingData)return pendingData;
  pendingData=(async()=>{
    let tables={};let source;
    if(process.env.DATA_MODE==='demo'){
      source='Local demonstration files';
      for(const name of Object.keys(TABLES))tables[name]=objects(parseCsv(await fs.readFile(path.join(ROOT,'sample-data',name+'.csv'),'utf8')),name);
    }else{
      source='Private Google Sheet';
      const id=process.env.GOOGLE_SHEET_ID;
      if(!id||!/^[\w-]+$/.test(id))throw new DataError('Set GOOGLE_SHEET_ID on the server.',503);
      const url=new URL(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet`);
      for(const [name,range]of Object.entries(TABLES))url.searchParams.append('ranges',`'${name}'!${range}`);
      url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');url.searchParams.set('dateTimeRenderOption','SERIAL_NUMBER');
      const response=await fetch(url,{headers:{authorization:`Bearer ${await accessToken()}`},signal:AbortSignal.timeout(25000)});
      if(!response.ok)throw new DataError(response.status===403||response.status===404?'Google Sheet access failed. Share the native spreadsheet with the service account as Viewer and check the spreadsheet ID.':'Google Sheets could not be read. Try refreshing again.',502);
      const body=await response.json();
      Object.keys(TABLES).forEach((name,i)=>{tables[name]=objects(body.valueRanges?.[i]?.values,name);});
    }
    validateData(tables);
    cachedData={tables,source,time:Date.now(),readAt:new Date().toISOString()};return cachedData;
  })();
  try{return await pendingData;}finally{pendingData=null;}
}
export function validateData(t){
  for(const name of Object.keys(TABLES))if(!Array.isArray(t[name])||!t[name].length)throw new DataError(`Missing table: ${name}.`);
  const required={chart_of_accounts:['account_code','category'],accounting_transactions:['transaction_id','account_code','accounting_month','posting_date','amount_dkk'],cost_budget:['month','account_code','budget_dkk'],production_daily:['month','record_id','actual_output_m3'],production_budget:['month','budget_output_m3'],electricity_consumption:['meter_record_id','time_start','time_end','price_area','consumption_kwh'],electricity_budget_assumptions:['month','budget_kwh_per_m3','budget_spot_dkk_per_kwh','variable_service_dkk_per_kwh','fixed_subscription_dkk'],operating_notes:['note_id','month','observation'],document_register:['document_id','relative_path']};
  for(const[name,fields]of Object.entries(required))for(const row of t[name])for(const field of fields)if(row[field]===undefined||row[field]==='')throw new DataError(`Missing ${field} in ${name}.`);
  for(const [name,key]of [['chart_of_accounts','account_code'],['accounting_transactions','transaction_id'],['production_daily','record_id'],['electricity_consumption','meter_record_id'],['operating_notes','note_id'],['document_register','document_id']])unique(t[name],r=>String(r[key]),name);
  unique(t.cost_budget,r=>r.month+'|'+r.account_code,'cost_budget');
  unique(t.production_budget,r=>r.month,'production_budget');
  unique(t.electricity_budget_assumptions,r=>r.month,'electricity_budget_assumptions');
  const accounts=new Set(t.chart_of_accounts.map(r=>String(r.account_code)));
  for(const r of [...t.accounting_transactions,...t.cost_budget]){
    if(!accounts.has(String(r.account_code)))throw new DataError(`Unmapped account: ${r.account_code}. No transactions were discarded.`);
    cents(r.amount_dkk??r.budget_dkk,r.transaction_id??r.month+'/'+r.account_code);
  }
  if(t.electricity_consumption.some(r=>r.price_area!=='DK1'))throw new DataError('This case expects DK1 consumption records.');
}
export async function savedPrices(){return objects(parseCsv(await fs.readFile(path.join(ROOT,'sample-data','electricity_prices_saved.csv'),'utf8')),'electricity_prices_saved');}
const priceCache=new Map();
export async function electricityPrices(month){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new DataError('Invalid month.');
  if(process.env.PRICE_MODE==='saved')return {rows:(await savedPrices()).filter(r=>r.time_start.startsWith(month)),source:'Saved reference extract',fallback:true,reason:'Server explicitly configured to use the saved reference.',retrievedAt:null};
  const cached=priceCache.get(month);if(cached&&Date.now()-cached.time<3600000)return {...await cached.promise,cached:true};
  const promise=(async()=>{
    const count=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
    const days=Array.from({length:count},(_,i)=>i+1);const rows=[];let next=0;
    await Promise.all(Array.from({length:4},async()=>{
      while(next<days.length){const day=days[next++];
        const url=`https://www.elprisenligenu.dk/api/v1/prices/${month.slice(0,4)}/${month.slice(5)}-${String(day).padStart(2,'0')}_DK1.json`;
        const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
        if(!response.ok)throw new Error('Price endpoint unavailable');
        const daily=await response.json();if(!Array.isArray(daily)||!daily.length)throw new Error('Empty price response');
        rows.push(...daily.map(r=>({...r,price_area:'DK1',source_url:url})));
      }
    }));
    rows.sort((a,b)=>Date.parse(a.time_start)-Date.parse(b.time_start));
    return {rows,source:'Elprisen lige nu API',fallback:false,retrievedAt:new Date().toISOString()};
  })();
  priceCache.set(month,{time:Date.now(),promise});
  try{return await promise;}catch{
    priceCache.delete(month);
    const rows=(await savedPrices()).filter(r=>r.time_start.startsWith(month));
    if(!rows.length)throw new DataError('Electricity API is unavailable and no saved prices cover this month.',502);
    return {rows,source:'Saved reference extract',fallback:true,reason:'The live price request failed. Calculations use the supplied reference prices.',retrievedAt:rows[0].retrieved_at_utc};
  }
}
