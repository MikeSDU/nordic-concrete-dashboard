const $=s=>document.querySelector(s);
const money=n=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:0}).format(n);
const precise=n=>new Intl.NumberFormat('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
const qty=n=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:1}).format(n);
const pct=n=>n===null?'n/a':`${n>0?'+':''}${n.toFixed(1)}%`;
const monthName=m=>new Date(m+'-01T12:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const colors=['#315d78','#dc713c','#7fa5b4','#b3c6d0','#829584'];
let data=null,busy=false,view='overview';let aiBusy=false;
function setView(name){view=name;document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!==`view-${name}`);document.querySelectorAll('.nav').forEach(el=>{el.classList.toggle('active',el.dataset.view===name);el.setAttribute('aria-current',el.dataset.view===name?'page':'false');});$('#page-title').textContent={overview:'Cost overview',budget:'Budget performance',electricity:'Electricity analysis',records:'Transactions & evidence'}[name];}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
async function load(refresh=false){
  if(busy)return;busy=true;$('#refresh').disabled=true;$('#month').disabled=true;$('#error').hidden=true;
  $('#status').textContent=refresh?'Refreshing the spreadsheet and matching electricity prices…':'Loading costs and electricity prices…';
  document.querySelectorAll('.explain').forEach(b=>b.disabled=true);
  try{
    const params=new URLSearchParams();if(data)params.set('month',$('#month').value);if(refresh)params.set('refresh','1');
    const response=await fetch('/api/dashboard?'+params);const body=await response.json();if(!response.ok)throw new Error(body.error);
    data=body;render();$('#content').hidden=false;
    $('#status').textContent=`${data.source} · Read ${new Date(data.readAt).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'})} · ${data.transactions.length} transactions this month`;
  }catch(e){if(data)$('#month').value=data.month;$('#error').textContent=e.message;$('#error').hidden=false;$('#status').textContent=data?'Refresh failed. The previous figures remain visible; they have not been updated.':'No data loaded. Connect the private Google Sheet in the server settings.';}
  finally{busy=false;$('#refresh').disabled=false;$('#month').disabled=!data;document.querySelectorAll('.explain').forEach(b=>b.disabled=!data?.aiEnabled);}
}
$('#refresh').addEventListener('click',()=>load(true));$('#month').addEventListener('change',()=>load(false));
function table(headers,rows,footer=''){return `<div class="table-wrap"><table><thead><tr>${headers.map((h,i)=>`<th${i?' class="num"':''}>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>${footer}</table></div>`;}
function costRows(){return data.rows.map(r=>`<tr class="category-row" tabindex="0" data-category="${escape(r.category)}"><td>${escape(r.category)}</td><td class="num">${precise(r.actual)}</td><td class="num">${precise(r.budget)}</td><td class="num ${r.variance>0?'over':'under'}">${r.variance>0?'+':''}${precise(r.variance)}</td><td class="num">${pct(r.variancePct)}</td></tr>`).join('');}
function chartLine(rows,series,labels){
  const w=620,h=250,left=65,right=20,top=25,bottom=43;
  const values=rows.flatMap(r=>series.map(s=>r[s]));const min=Math.min(0,...values),max=Math.max(1,...values)*1.12;
  const y=v=>top+(max-v)/(max-min)*(h-top-bottom),x=i=>rows.length===1?w/2:left+i*(w-left-right)/(rows.length-1);
  let s=`<svg role="img" aria-label="${escape(labels)}" viewBox="0 0 ${w} ${h}">`;
  for(let i=0;i<=4;i++){const v=min+(max-min)*i/4;s+=`<line x1="${left}" y1="${y(v)}" x2="${w-right}" y2="${y(v)}" stroke="#e5ebf0"/><text x="${left-9}" y="${y(v)+4}" text-anchor="end">${Math.abs(max)>100000?(v/1000000).toFixed(1)+'m':money(v)}</text>`;}
  series.forEach((key,j)=>{s+=`<polyline points="${rows.map((r,i)=>`${x(i)},${y(r[key])}`).join(' ')}" fill="none" stroke="${j?'#aebac5':'#356b8e'}" stroke-width="3" ${j?'stroke-dasharray="6 5"':''}/>`;rows.forEach((r,i)=>{s+=`<circle cx="${x(i)}" cy="${y(r[key])}" r="4" fill="${j?'#aebac5':'#356b8e'}"><title>${escape(r.month??r.date)}: ${precise(r[key])}</title></circle>`;});});
  const step=Math.max(1,Math.ceil(rows.length/8));rows.forEach((r,i)=>{if(i%step===0||i===rows.length-1)s+=`<text x="${x(i)}" y="${h-13}" text-anchor="middle">${r.month?monthName(r.month).split(' ')[0].slice(0,3):r.date.slice(8)}</text>`;});return s+'</svg>';
}
function donut(){
  const positive=data.rows.filter(r=>r.actual>0),total=positive.reduce((s,r)=>s+r.actual,0);let offset=0;
  let svg='<svg viewBox="0 0 220 220" role="img" aria-label="Cost distribution"><circle cx="110" cy="110" r="78" fill="none" stroke="#eef2f5" stroke-width="27"/>';
  positive.forEach((r,i)=>{const share=r.actual/total*100;svg+=`<circle cx="110" cy="110" r="78" pathLength="100" fill="none" stroke="${colors[i%colors.length]}" stroke-width="27" stroke-dasharray="${Math.max(0,share-.6)} ${100-Math.max(0,share-.6)}" stroke-dashoffset="${-offset}" transform="rotate(-90 110 110)"><title>${escape(r.category)}: ${precise(r.actual)} DKK</title></circle>`;offset+=share;});
  svg+='<text x="110" y="103" text-anchor="middle">MONTHLY COSTS</text><text x="110" y="127" text-anchor="middle" font-weight="bold">DKK</text></svg>';
  return svg+`<ul class="legend">${positive.map((r,i)=>`<li><span class="dot" style="background:${colors[i%colors.length]}"></span>${escape(r.category)}<b>${(r.actual/total*100).toFixed(1)}%</b></li>`).join('')}</ul>`;
}
function bars(rows){const max=Math.max(1,...rows.map(r=>Math.abs(r.amount)));return rows.map(r=>`<div class="bar-row"><span>${escape(r.label)}</span><div class="bar-track"><div class="bar-fill ${r.amount<0?'good':''}" style="width:${Math.abs(r.amount)/max*100}%"></div></div><b class="${r.amount<0?'under':'over'}">${r.amount>0?'+':''}${money(r.amount)}</b></div>`).join('');}
function metrics(items){return `<div class="metrics">${items.map(([label,value])=>`<div class="metric"><span>${escape(label)}</span><b>${value}</b></div>`).join('')}</div>`;}
function render(){
  $('#month').innerHTML=data.months.map(m=>`<option value="${m}" ${m===data.month?'selected':''}>${monthName(m)}</option>`).join('');
  $('#source-badge').innerHTML=`<span class="pill">${data.demo?'DEMO FILES':'GOOGLE SHEETS'}</span>`;
  $('#kpi-actual').textContent=money(data.totals.actual);$('#kpi-month').textContent=monthName(data.month)+' · DKK';
  $('#kpi-variance').textContent=(data.totals.variance>0?'+':'')+money(data.totals.variance);$('#kpi-variance').className=data.totals.variance>0?'over':'under';
  $('#kpi-percent').textContent=pct(data.totals.variancePct)+' versus approved budget';$('#kpi-ytd').textContent=money(data.ytd.actual);
  $('#kpi-ytd-budget').textContent='Budget: '+money(data.ytd.budget)+' DKK';$('#kpi-production').textContent=qty(data.production.actual)+' m³';$('#kpi-prod-budget').textContent='Budget: '+qty(data.production.budget)+' m³';
  $('#cost-chart').innerHTML=donut();$('#trend-chart').innerHTML=chartLine(data.trends,['actual','budget'],'Actual and budgeted monthly costs');
  const total=`<tfoot><tr><td>Total</td><td class="num">${precise(data.totals.actual)}</td><td class="num">${precise(data.totals.budget)}</td><td class="num">${precise(data.totals.variance)}</td><td class="num">${pct(data.totals.variancePct)}</td></tr></tfoot>`;
  for(const id of ['#overview-table','#budget-table'])$(id).innerHTML=table(['Cost category','Actual · DKK','Budget · DKK','Variance · DKK','Variance %'],costRows(),total);
  document.querySelectorAll('.category-row').forEach(row=>{const open=()=>{$('#category-filter').value=row.dataset.category;renderTransactions();setView('records');};row.addEventListener('click',open);row.addEventListener('keydown',e=>{if(e.key==='Enter'){open();}});});
  $('#variance-chart').innerHTML=bars(data.rows.map(r=>({label:r.category,amount:r.variance})).sort((a,b)=>b.amount-a.amount));
  $('#production-context').innerHTML=metrics([['Actual output',qty(data.production.actual)+' m³'],['Budget output',qty(data.production.budget)+' m³'],['Volume variance',pct(data.production.variancePct)],['Actual costs per m³',data.production.actual?money(data.totals.actual/data.production.actual)+' DKK':'n/a']]);
  const opts=data.rows.map(r=>`<option value="${escape(r.category)}">${escape(r.category)}</option>`).join('');$('#category-filter').innerHTML='<option value="">All categories</option>'+opts;$('#ai-category').innerHTML=opts;
  resetExplanations();
  $('#ai-status').textContent=data.aiEnabled?'Drafts require your review. Only the selected case records are sent to the configured AI service.':'AI is not connected yet. The dashboard calculations work independently; connect an AI service on the server to enable explanations.';
  renderTransactions();$('#notes').innerHTML=data.notes.map(n=>`<div class="note"><small>${escape(n.note_id)} · ${escape(n.document_id)}</small><strong>${escape(n.topic)}</strong><p>${escape(n.observation)}</p></div>`).join('');
  renderElectricity();setView(view);
}
function renderTransactions(){const category=$('#category-filter').value;const rows=data.transactions.filter(r=>!category||r.category===category);$('#transactions').innerHTML=table(['Date / ID','Account / Category','Description','Net DKK','Evidence'],rows.map(r=>`<tr><td>${escape(r.posting_date)}<br><small>${escape(r.transaction_id)}</small></td><td>${escape(r.account_code)}<br>${escape(r.category)}</td><td>${escape(r.description)}</td><td class="num">${precise(r.amount_dkk)}</td><td>${escape(r.support_document_id||'Not supplied')}</td></tr>`).join(''));}
$('#category-filter').addEventListener('change',renderTransactions);
function resetExplanations(){for(const mode of ['totals','evidence'])$('#ai-'+mode).textContent='No explanation generated.';}
$('#ai-category').addEventListener('change',resetExplanations);
function renderElectricity(){
  const e=data.electricity;$('#electricity-content').hidden=!e;$('#electricity-message').hidden=!data.electricityError&&!data.priceInfo?.fallback;
  $('#electricity-message').textContent=data.electricityError??(data.priceInfo?.reason+' Source: saved reference, not a successful live API response.');
  if(!e)return;
  $('#electricity-metrics').innerHTML=metrics([['Main-meter consumption',qty(e.kwh)+' kWh'],['Spot energy charge',money(e.energy)+' DKK'],['Actual site consumption',e.actualKwhPerM3.toFixed(2)+' kWh/m³'],['Budget site consumption',e.budgetKwhPerM3.toFixed(2)+' kWh/m³']]);
  $('#price-source').textContent=`${data.priceInfo.source}${data.priceInfo.cached?' (cached)':''} · DK1 · ${e.intervalCount} matched intervals${data.priceInfo.retrievedAt?' · Captured '+new Date(data.priceInfo.retrievedAt).toLocaleString('en-GB'):''}`;
  $('#bridge').innerHTML=metrics([['Budget energy',money(e.budgetEnergy)+' DKK'],['Actual energy',money(e.energy)+' DKK']])+bars(e.bridge)+`<p class="footnote">Rounding: ${precise(e.bridgeRounding)} DKK. ${escape(e.method)}</p>`;
  $('#electricity-chart').innerHTML=chartLine(e.daily,['kwh'],'Daily electricity consumption in kilowatt-hours');
  $('#reconciliation').innerHTML=table(['Component','DKK'],[['Calculated energy',e.energy],['Variable service charge',e.service],['Fixed subscription',e.subscription],['Total electricity in ledger',e.ledgerTotal],['Energy reconciliation difference',e.reconciliation],['Bill reconciliation difference',e.billReconciliation],['Budget driver reconciliation difference',e.budgetMismatch]].map(([k,v])=>`<tr><td>${k}</td><td class="num ${Math.abs(v)>.01&&k.includes('difference')?'over':''}">${precise(v)}</td></tr>`).join(''));
  $('#price-comparison').innerHTML=metrics([['Consumption-weighted price',e.weightedPrice.toFixed(5)+' DKK/kWh'],['Time-weighted price',e.timeWeightedPrice.toFixed(5)+' DKK/kWh'],['Cost using actual timing',money(e.energy)+' DKK'],['Cost using the time average',money(e.simplePriceCost)+' DKK']]);
}
document.querySelectorAll('.explain').forEach(b=>b.addEventListener('click',async()=>{
  if(aiBusy||busy)return;aiBusy=true;const mode=b.dataset.mode;const target=$('#ai-'+mode);target.textContent='Generating a draft…';document.querySelectorAll('.explain').forEach(x=>x.disabled=true);
  $('#month').disabled=true;$('#refresh').disabled=true;$('#ai-category').disabled=true;
  try{const response=await fetch('/api/explain',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({month:data.month,category:$('#ai-category').value,mode})});const result=await response.json();if(!response.ok)throw new Error(result.error);target.textContent=result.text+`\n\n${result.category} · ${monthName(result.month)} · ${result.model} · ${new Date(result.generatedAt).toLocaleString('en-GB')}`;}catch(e){target.textContent=e.message;}finally{aiBusy=false;$('#month').disabled=false;$('#refresh').disabled=false;$('#ai-category').disabled=false;document.querySelectorAll('.explain').forEach(x=>x.disabled=!data.aiEnabled);}
}));
$('#download').addEventListener('click',()=>{const rows=[['Month','Category','Actual DKK','Budget DKK','Variance DKK','Variance %'],...data.rows.map(r=>[data.month,r.category,r.actual,r.budget,r.variance,r.variancePct??'n/a'])];const text=rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');const a=document.createElement('a');const url=URL.createObjectURL(new Blob(['\uFEFF'+text],{type:'text/csv;charset=utf-8'}));a.href=url;a.download=`nordic-concrete-${data.month}.csv`;a.click();URL.revokeObjectURL(url);});
load();
