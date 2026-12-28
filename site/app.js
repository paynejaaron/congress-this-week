{
let D=JSON.parse(document.getElementById('data').textContent);
let M=JSON.parse(document.getElementById('members').textContent);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
const view=$('view');
const PN={D:'Democrat',R:'Republican',I:'Independent'};
const pty=p=>`<span class="pty p${esc(p)}" title="${esc(PN[p]||p)}" aria-label="${esc(PN[p]||p)}">${esc(p)}</span>`;
const VN={Y:'Yea',N:'Nay',P:'Present',NV:'Not Voting',O:'Other'};
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYN=['Mon','Tue','Wed','Thu','Fri'],DAYF=['Monday','Tuesday','Wednesday','Thursday','Friday'];
const fmt=iso=>{if(!iso)return'';const[y,m,d]=iso.split('-').map(Number);return `${MONTHS[m-1]} ${d}, ${y}`};
const isoD=dt=>dt.toISOString().slice(0,10);
const sr='position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)';

/* ---------- state derived from data + today's date (Eastern Time) ---------- */
let dow,monday,friday,dates,wk,W,isCurrent,items,byId,weekVotes,anyItem;
function compute(){
  const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const g=t=>+p.find(x=>x.type===t).value;
  const today=new Date(Date.UTC(g('year'),g('month')-1,g('day')));
  dow=(today.getUTCDay()+6)%7;
  monday=new Date(today);monday.setUTCDate(monday.getUTCDate()-dow);
  dates=[0,1,2,3,4].map(i=>{const x=new Date(monday);x.setUTCDate(x.getUTCDate()+i);return x});friday=dates[4];
  const key=isoD(monday),loaded=Object.keys(D.weeks).sort();
  wk=D.weeks[key]?key:loaded.filter(k=>k<=key).pop()||loaded[loaded.length-1];
  W=D.weeks[wk];isCurrent=wk===key;items=W.items;
  byId=Object.fromEntries(items.map(i=>[i.id,i]));
  anyItem={};for(const k of loaded)for(const i of D.weeks[k].items||[])if(!byId[i.id])anyItem[i.id]={i,wk:k};
  for(const i of items)anyItem[i.id]={i,wk};
  const s=isCurrent?key:wk,e=new Date(Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10)+6));
  weekVotes=Object.entries(D.votes).filter(([k,v])=>v.date>=s&&v.date<=isoD(e)).sort((a,b)=>(b[1].date+b[1].time).localeCompare(a[1].date+a[1].time));
}
compute();
const ui={day:null,ch:'All',q:'',gq:'',gHit:'',fms:''};

const status=i=>i.result||'Pending';
const stc=s=>s==='Pending'?'pend':/Pass|Agreed|Confirm/.test(s)?'pass':'fail';
const st=s=>`<span class="st ${stc(s)}">${esc(s)}</span>`;
const chip=c=>`<span class="chip ${c==='House'?'house':'senate'}">${esc(c)}</span>`;
const thr=i=>i.proc==='Suspension'?'Two-thirds majority':'Simple majority';
const stale=()=>isCurrent?'':`<div class="notice" role="status"><b>Heads up.</b> This week's data is not loaded yet. Showing the week of ${esc(fmt(wk))}, the latest on file.</div>`;
const maybe=(i,k)=>(i.day==='Tue-Thu'&&k>=1&&k<=3)||(i.ch==='House'&&i.day==='TBD');
const dayOf=i=>{const k=DAYN.indexOf(i.day);return k>=0?k:null};
const dayLabel=i=>i.day==='TBD'?'day not set':i.day==='Tue-Thu'?'Tue–Thu, day not set':DAYF[DAYN.indexOf(i.day)]||i.day;
const procLabel=i=>i.nom?'Nomination':i.proc==='Suspension'?'Fast track':i.proc==='Rule'?'Under a rule':i.proc||'Floor vote';
const vrow=(k)=>{const v=D.votes[k];return v?`<li><a href="#vote-${esc(k)}"><span class="t">${esc(v.q)}</span><span class="m"><b>${esc(v.ch)} ${esc(v.num)}</b><span class="dot-sep">|</span>${st(v.result)}<span class="dot-sep">|</span>${v.tally[0]}–${v.tally[1]}<span class="dot-sep">|</span>${esc(fmt(v.date))}</span></a></li>`:''};
const vlink=k=>vrow(k);

/* ---------- views ---------- */
const rangeTxt=()=>`${MONTHS[monday.getUTCMonth()]} ${monday.getUTCDate()}${monday.getUTCFullYear()!==friday.getUTCFullYear()?', '+monday.getUTCFullYear():''} – ${MONTHS[friday.getUTCMonth()]} ${friday.getUTCDate()}, ${friday.getUTCFullYear()}`;
const wkRange=k=>{const a=new Date(k+'T00:00:00Z'),b=new Date(a);b.setUTCDate(b.getUTCDate()+4);return `${MONTHS[a.getUTCMonth()]} ${a.getUTCDate()}${a.getUTCFullYear()!==b.getUTCFullYear()?', '+a.getUTCFullYear():''} – ${MONTHS[b.getUTCMonth()]} ${b.getUTCDate()}, ${b.getUTCFullYear()}`};
function row(i){
  const meta=[`<b>${esc(i.num.replace(' (Senate amendment)',''))}</b>`,esc(i.ch),st(status(i)),esc(procLabel(i)),'Needs '+esc(thr(i).toLowerCase())];
  if(i.time)meta.push(esc(i.time));
  if(/Senate amendment/.test(i.num))meta.push('Senate changes');
  if(i.draft)meta.push('<span class="chip draft">Plain-English version pending</span>');
  return `<li><a href="#item-${esc(i.id)}"><span class="t">${esc(i.plain)}</span><span class="m">${meta.join('<span class="dot-sep">|</span>')}</span></a></li>`;
}

function weekView(){
  const f=items.filter(i=>(ui.ch==='All'||i.ch===ui.ch)&&(ui.day===null||dayOf(i)===ui.day||(dayOf(i)===null&&maybe(i,ui.day))));
  const groups=[];
  if(ui.day!==null){const lbl=`${DAYF[ui.day]}, ${MONTHS[dates[ui.day].getUTCMonth()]} ${dates[ui.day].getUTCDate()}`;const a=f.filter(i=>dayOf(i)===ui.day),b=f.filter(i=>dayOf(i)!==ui.day);if(a.length)groups.push([lbl,a]);if(b.length)groups.push([`Could come up ${DAYF[ui.day]}`,b,'Day not set yet'])}
  else{
    DAYN.forEach((d,k)=>{const g=f.filter(i=>dayOf(i)===k);if(g.length)groups.push([`${DAYF[k]}, ${MONTHS[dates[k].getUTCMonth()]} ${dates[k].getUTCDate()}${isCurrent&&k===dow?' · Today':''}`,g])});
    const later=f.filter(i=>dayOf(i)===null);
    if(later.length)groups.push(['Later this week',later,'Day not set yet']);
  }
  const dayTabs=`<button type="button" data-day="all" aria-pressed="${ui.day===null}">All week</button>`+dates.map((dt,k)=>`<button type="button" data-day="${k}" aria-pressed="${ui.day===k}"${isCurrent&&k===dow?' class="today"':''}>${DAYN[k]} ${dt.getUTCDate()}${isCurrent&&k===dow?' · Today':''}</button>`).join('');
  let h=stale()+`<div class="front"><h1><span class="r">This Week:</span> ${esc(rangeTxt())}</h1><p>What the House and Senate vote on, in plain English. ${esc(D.congress)}.</p></div>
  <div class="filters"><div class="ftabs" role="group" aria-label="Filter by day">${dayTabs}</div><span class="fsep" aria-hidden="true"></span><div class="ftabs" role="group" aria-label="Filter by chamber">${['All','House','Senate'].map(c=>`<button type="button" data-ch="${c}" aria-pressed="${ui.ch===c}">${c==='All'?'Both chambers':c}</button>`).join('')}</div></div>`;
  if(!items.length){
    h+=`<div class="empty">No House or Senate floor items are posted for this week yet.</div>`;
    const pk=Object.keys(D.weeks).sort().filter(k=>k<wk).pop(),pw=pk&&D.weeks[pk];
    if(pw&&pw.items&&pw.items.length)h+=`<section class="sect"><h2>Last week: ${esc(wkRange(pk))} <small>${pw.items.length} item${pw.items.length>1?'s':''}</small></h2><ul class="hl">${pw.items.map(row).join('')}</ul></section>`;
  }
  else if(!f.length)h+=`<div class="empty">Nothing matches these filters.</div>`;
  h+=groups.map(([t,g,sub])=>`<section class="sect"><h2>${esc(t)} <small>${g.length} item${g.length>1?'s':''}${sub?' · '+esc(sub):''}</small></h2><ul class="hl">${g.map(row).join('')}</ul></section>`).join('');
  if(W.houseNote||W.senateNote)h+=`<section class="sect"><h2>Floor hours</h2><div class="prose">${W.houseNote?`<p><b>House.</b> ${esc(W.houseNote)} <a href="${esc(W.houseSrc)}">Source</a></p>`:''}${W.senateNote?`<p><b>Senate.</b> ${esc(W.senateNote)} <a href="${esc(W.senateSrc)}">Source</a></p>`:''}</div></section>`;
  return h;
}

function rrailHTML(){
  const H=items.filter(i=>i.ch==='House'),S=items.filter(i=>i.ch==='Senate');
  const done=a=>a.filter(i=>i.result&&stc(i.result)==='pass').length,fail=a=>a.filter(i=>i.result&&stc(i.result)==='fail').length;
  let h=`<section class="rbox"><h3>Week at a Glance</h3><table class="rt"><thead><tr><th>Chamber</th><th class="n">Items</th><th class="n">Passed</th><th class="n">Failed</th><th class="n">Pending</th></tr></thead><tbody>
  <tr><td>House</td><td class="n">${H.length}</td><td class="n">${done(H)}</td><td class="n">${fail(H)}</td><td class="n">${H.length-done(H)-fail(H)}</td></tr>
  <tr><td>Senate</td><td class="n">${S.length}</td><td class="n">${done(S)}</td><td class="n">${fail(S)}</td><td class="n">${S.length-done(S)-fail(S)}</td></tr></tbody></table>
  <p class="fine" style="margin:6px 0 0">Passed includes confirmed nominations. Voice votes may not show until recorded.</p></section>`;
  h+=`<section class="rbox"><h3>Recorded Votes</h3>${weekVotes.length?`<table class="rt"><thead><tr><th>Vote</th><th class="n">Yea</th><th class="n">Nay</th></tr></thead><tbody>${weekVotes.slice(0,10).map(([k,v])=>`<tr><td><a href="#vote-${esc(k)}">${esc(v.ch)} ${esc(v.num.replace('Roll Call ','#'))}</a><div class="fine">${esc((v.q.split(':')[1]||v.q).trim().slice(0,70))}</div><div>${st(v.result)}</div></td><td class="n">${v.tally[0]}</td><td class="n">${v.tally[1]}</td></tr>`).join('')}</tbody></table>${weekVotes.length>10?`<p class="fine"><a href="#votes">All ${weekVotes.length} votes</a></p>`:''}`:'<p class="fine">No recorded votes yet this week.</p>'}</section>`;
  h+=`<section class="rbox"><h3>Find My Members</h3><p class="fine" style="margin:8px 0">See how your senators and representative voted.</p><a href="#members" class="fine" style="font-weight:700">Browse members by state</a></section>`;
  return h;
}

const BILLSTEPS=['Introduced','Committee','Reported','Rule (House)','Floor vote (first chamber)','Second chamber','Conference / ping-pong','Enrolled','President','Veto override','Public law'];
const SHORT={'Floor vote (first chamber)':'First chamber','Second chamber':'Second chamber','Conference / ping-pong':'Final agreement','Rule (House)':'House rule'};
const NOMSTEPS=['Nominated','Committee','Reported','Cloture','Confirmation'];
function tracker(i){
  const steps=i.nom?NOMSTEPS:BILLSTEPS,done=i.steps||{};
  let cur=i.current;
  if(!cur){if(i.nom)cur=i.result?null:'Confirmation';else{const last=Math.max(...steps.map((s,k)=>done[s]?k:-1));cur=steps[last+1];if(cur==='Rule (House)'&&i.proc==='Suspension')cur='Floor vote (first chamber)'}}
  const curK=cur?steps.indexOf(cur):steps.length;
  return `<div class="stepwrap"><ol class="stepper" style="--n:${steps.length}" aria-label="Where this item is">`+steps.map((s,k)=>{
    const d=done[s];let cls=d||k<curK?'done':k===curK?'now':'';let note=d?fmt(d):k===curK?'Now':k<curK?(i.nom?'Date not verified':'Done'):'';
    if(s==='Rule (House)'&&i.proc==='Suspension'&&!d){cls='skip';note='Not used'}
    if(s==='Veto override'&&!d){cls='skip';note='Only if vetoed'}
    return `<li class="${cls}"${k===curK?' aria-current="step"':''}><i aria-hidden="true"></i><b>${esc(SHORT[s]||s)}</b>${esc(note)}</li>`}).join('')+`</ol></div>`;
}

function nextStep(i){
  if(i.result)return `<p><b>This week:</b> ${esc(i.result)}${i.tally?` (${esc(i.tally)})`:''}.</p><p>${i.nom?(i.result==='Confirmed'?'The President signs a commission. Then the nominee can take office.':'The nomination does not move forward unless the Senate acts again.'):stc(i.result)==='pass'?(/Senate amendment/.test(i.num)?'If both chambers have now passed the same text, the bill is enrolled and sent to the President.':i.ch==='House'&&/^S\./.test(i.num)?'If the House passed the Senate text with no changes, the bill goes to the President. If the House changed it, the Senate must vote again.':`The bill goes to the ${i.ch==='House'?'Senate':'House'}, which must pass the same text.`):'The item does not move forward this week unless the chamber acts again.'}</p><p class="fine">The tracker updates after Congress.gov records the action. This site does not predict outcomes.</p>`;
  if(i.nom)return `<p>The Senate votes on confirmation${i.time?' '+esc(dayLabel(i))+' at '+esc(i.time):'. The time is not set yet'}. It needs a simple majority. If confirmed, the President signs a commission and the nominee can take office.</p>`;
  const sa=/Senate amendment/.test(i.num),sBill=/^S\./.test(i.num);
  const who=sa?'If the House agrees to the Senate changes, both chambers have passed the same text. It then goes to the President. If the House changes it again, it goes back to the Senate.':sBill?'The Senate already passed it. If the House passes it with no changes, it goes to the President. If the House changes it, the Senate must vote again.':i.ch==='House'?'If the House passes it, it goes to the Senate. The Senate must pass the same text before it goes to the President.':'If the Senate passes it, it goes to the House. The House must pass the same text before it goes to the President.';
  return `<p><b>Next:</b> ${esc(i.ch)} floor vote, ${esc(dayLabel(i))}${i.day==='Mon'&&i.ch==='House'?', after 6:30 p.m':''}. It needs a ${esc(thr(i).toLowerCase())}.</p><p><b>Then:</b> ${esc(who)}</p><p class="fine">Effective dates and affected groups are not checked against bill text. This site does not predict outcomes.</p>`;
}

function itemView(id){
  const hit=anyItem[id];if(!hit)return `<div class="empty">Item not found. <a href="#week">Back to this week</a></div>`;
  const i=hit.i,old=!byId[id],list=old?D.weeks[hit.wk].items:items;
  const k=list.indexOf(i),prev=list[k-1],next=list[k+1];
  const vs=[...(i.votes||[]),...(i.prior||[])].filter(v=>D.votes[v]);
  let h=`<nav class="crumb" aria-label="Breadcrumb"><a href="#week">${old?'Week of '+esc(fmt(hit.wk)):'This week'}</a> / ${esc(i.num)} <span class="fine">(${k+1} of ${list.length})</span></nav>${old?`<div class="notice" role="status"><b>Earlier week.</b> This item was on the floor schedule for ${esc(wkRange(hit.wk))}. It is not on this week's schedule. Status is as of that week.</div>`:''}
  <div class="ihead"><div class="row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${chip(i.ch)}${st(status(i))}<span class="chip">${esc(i.nom?'Nomination':i.proc==='Suspension'?'Fast track (suspension)':procLabel(i))}</span><span class="chip">Needs ${esc(thr(i).toLowerCase())}</span>${i.draft?'<span class="chip draft">Plain-English version pending</span>':''}</div>
  <h1>${esc(i.plain)}</h1><p class="sub">${esc(i.num)} · ${esc(i.title)}</p></div>`;
  if(i.warn)h+=`<div class="notice"><b>Not verified.</b> ${esc(i.warn)}</div>`;
  h+=`<div class="layout"><div>`;
  h+=`<section class="panel"><h2>What it does</h2><ol class="what">${(i.what||[]).map(s=>`<li>${esc(s)}</li>`).join('')}</ol><p class="fine" style="margin:0">${i.whatFromCRS?'Official Congressional Research Service summary text. Not yet rewritten in plain English.':'Editorial summary, not legal text. Based on the Congressional Research Service summary where one exists.'}${i.lawSrc?` Current-law source: <a href="${esc(i.lawSrc)}">28 U.S.C. 1332</a>.`:''}</p></section>`;
  h+=`<section class="panel"><h2>Where it stands</h2>${tracker(i)}</section>`;
  h+=`<section class="panel"><h2>What happens next</h2>${old?'<p>This item is not on this week\'s floor schedule. Check Congress.gov for its latest action.</p>':nextStep(i)}</section>`;
  if(i.official)h+=`<section class="panel"><h2>Official title, in plain English</h2><div class="compare"><div><h4>Official wording</h4><p class="legal" style="margin:0">${esc(i.official)}</p></div><div><h4>Plain English (editorial)</h4><p style="margin:0">${esc(i.plain)}</p></div></div></section>`;
  if(i.sides)h+=`<section class="panel"><h2>The main arguments</h2><p class="fine">One documented statement from each side, equal length.</p><div class="sides">${[['Supports','for'],['Opposes','against']].map(([l,s])=>`<div><h4>${l}: ${esc(i.sides[s].who)}</h4><p style="margin:0">${esc(i.sides[s].text)}</p><blockquote>“${esc(i.sides[s].q)}”</blockquote><a class="fine" href="${esc(i.sides[s].src)}">${esc(i.sides[s].srcLabel)}</a></div>`).join('')}</div></section>`;
  else if(i.sidesNote)h+=`<section class="panel"><h2>The main arguments</h2><p style="margin:0">${esc(i.sidesNote)}</p></section>`;
  if(vs.length)h+=`<section class="panel"><h2>Recorded votes</h2><ul class="hl">${vs.map(vlink).join('')}</ul></section>`;
  h+=`<nav class="pager" aria-label="Previous and next item">${prev?`<a href="#item-${esc(prev.id)}"><small>‹ Previous item</small><span>${esc(prev.plain)}</span></a>`:'<span style="flex:1"></span>'}${next?`<a class="next" href="#item-${esc(next.id)}"><small>Next item ›</small><span>${esc(next.plain)}</span></a>`:'<span style="flex:1"></span>'}</nav>`;
  h+=`</div><aside class="side"><section class="panel facts"><h2>Key facts</h2><dl>`;
  h+=`<dt>Status this week</dt><dd>${st(status(i))}${(i.votes||[]).length?'':' · no recorded vote yet'}</dd>`;
  h+=`<dt>When</dt><dd>${esc(i.ch)} · ${esc(dayLabel(i))}${i.time?', '+esc(i.time):''}</dd>`;
  h+=`<dt>Vote type</dt><dd>${esc(i.motion||(i.nom?'Confirmation':i.proc==='Suspension'?'Motion to suspend the rules and pass':'Passage'))}</dd>`;
  if(i.rule)h+=`<dt>Rule</dt><dd>${esc(i.rule)}</dd>`;
  if(i.tally)h+=`<dt>${i.result?'Tally':'Earlier tally'}</dt><dd>${esc(i.tally)}</dd>`;
  if(i.sp)h+=`<dt>Sponsor</dt><dd>${pty(i.sp[1])} ${esc(i.sp[0])} (${esc(i.sp[1])}-${esc(i.sp[2])})${i.spNote?`<div class="fine">${esc(i.spNote)}</div>`:''}</dd>`;
  if(i.sp)h+=`<dt>Cosponsors</dt><dd>${i.co?`${pty('D')} ${i.co.D} &nbsp; ${pty('R')} ${i.co.R} &nbsp; ${pty('I')} ${i.co.I}`:'Not verified'}${i.coNote?`<div class="fine">${esc(i.coNote)}</div>`:''}</dd>`;
  if(!i.nom)h+=`<dt>CBO cost estimate</dt><dd>${(i.cbo||[]).length?i.cbo.map(c=>`<a href="${esc(c.u)}">${esc(c.t)}</a> <span class="fine">(${esc(fmt(c.d))})</span>`).join('<br>'):'None found in the bill record'}</dd>`;
  if(i.note)h+=`<dt>From the record</dt><dd class="fine" style="font-size:14px">${esc(i.note)}</dd>`;
  h+=`</dl></section><section class="panel links"><h2>Sources</h2>${i.text?`<a href="${esc(i.text)}">Full text on Congress.gov</a>`:''}${i.src?`<a href="${esc(i.src)}">${i.nom?'Senate roll call record':'Bill status record (GovInfo)'}</a>`:''}<a href="${esc(i.ch==='House'?(W.scheduleSrc||W.houseSrc):W.senateSrc)}">Floor schedule</a></section></aside></div>`;
  return h;
}

function counts(v){const c={};for(const r of M[v]){const p=r[1],x=r[3];c[p]=c[p]||{Y:0,N:0,P:0,NV:0,O:0};c[p][x]=(c[p][x]||0)+1}return c}
function partyLine(v){const c=counts(v);const maj=p=>c[p]?(c[p].Y>c[p].N?'Y':c[p].N>c[p].Y?'N':'tie'):null;const dM=maj('D'),rM=maj('R');
  const pure=!!(c.D&&c.R&&(c.D.Y===0||c.D.N===0)&&(c.R.Y===0||c.R.N===0)&&dM!==rM);
  const dev=M[v].filter(r=>(r[1]==='D'&&r[3]!==dM&&(r[3]==='Y'||r[3]==='N'))||(r[1]==='R'&&r[3]!==rM&&(r[3]==='Y'||r[3]==='N')));return{c,dM,rM,pure,dev}}
const sbar=(c,lab)=>{const t=c.Y+c.N+c.P+c.NV;return `<div class="sbar" role="img" aria-label="${esc(lab)}: Yea ${c.Y}, Nay ${c.N}, Present ${c.P}, Not Voting ${c.NV}">${['Y','N','P','NV'].map(k=>c[k]?`<span class="b${k}" style="width:${c[k]/t*100}%"></span>`:'').join('')}</div>`};
const legend=`<div class="legend"><span><i class="bY"></i>Yea</span><span><i class="bN"></i>Nay</span><span><i class="bP"></i>Present</span><span><i class="bNV"></i>Not Voting</span></div>`;
const vcard=([k,v])=>vrow(k);

function votesView(){
  const states=[...new Set([...(D.rosters?.senate||[]),...(D.rosters?.house||[])].map(r=>r[2]))].sort();
  const thisKeys=new Set(weekVotes.map(e=>e[0]));
  const earlier=Object.entries(D.votes).filter(([k])=>!thisKeys.has(k));
  recMembers();
  let h=stale()+`<div class="front"><h1><span class="r">Votes:</span> ${esc(rangeTxt())}</h1><p>Recorded votes in the House and Senate, with every member's vote.</p></div>`;
  h+=weekVotes.length?`<section class="sect"><h2>This Week <small>${weekVotes.length} recorded</small></h2><ul class="hl">${weekVotes.map(vcard).join('')}</ul></section>`:`<div class="empty" style="text-align:left"><b style="color:var(--ink)">No recorded votes yet this week.</b><br>New roll calls appear here after the data updates. Voice votes and unanimous consent leave no individual record.</div>`;
  if(earlier.length)h+=`<section class="sect"><h2>Earlier Votes on This Week's Items</h2><ul class="hl">${earlier.map(vcard).join('')}</ul></section>`;
  h+=`<section class="sect" id="fmm"><h2>Find My Members</h2><div style="height:10px"></div><div class="controls" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)"><label for="fms">State<select id="fms"><option value="">Choose a state</option>${states.map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><label for="fmd">House district<select id="fmd" disabled><option value="">All districts</option></select></label></div><div id="fmsOut" aria-live="polite"></div>${D.rosters?.house?'':'<p class="fine">House members appear after the first data refresh that loads the House roster.</p>'}</section>`;
  return h;
}

function voteView(k){
  const v=D.votes[k];if(!v)return `<div class="empty">Vote not found.</div>`;
  if(!M[k])return `<div class="empty">The member list for this vote is not loaded.</div>`;
  const pl=partyLine(k);const tot={Y:0,N:0,P:0,NV:0};for(const p in pl.c)for(const x in tot)tot[x]+=pl.c[p][x];
  const ok=tot.Y===v.tally[0]&&tot.N===v.tally[1]&&tot.P===v.tally[2]&&tot.NV===v.tally[3];
  const it=v.item&&anyItem[v.item]&&anyItem[v.item].i;
  let h=`<nav class="crumb" aria-label="Breadcrumb"><a href="#votes">Votes</a> / ${esc(v.ch)} ${esc(v.num)}</nav>`;
  if(!weekVotes.some(e=>e[0]===k))h+=`<div class="notice">This vote took place before this week. It appears because the item is on this week's schedule.</div>`;
  h+=`<div class="ihead"><div class="vhead"><div><div style="display:flex;gap:8px;flex-wrap:wrap">${chip(v.ch)}${st(v.result)}<span class="chip">${esc(v.type)}</span><span class="chip">Needs ${esc(String(v.threshold).toLowerCase())}</span></div><h1>${esc(v.q)}</h1><p class="sub">${esc(v.ch)} ${esc(v.num)} · ${esc(fmt(v.date))}, ${esc(v.time)} ET · <a href="${esc(v.src)}">Official record</a>${it?` · <a href="#item-${esc(it.id)}">About this item</a>`:''}</p></div><div class="big" aria-label="${v.tally[0]} Yea, ${v.tally[1]} Nay">${v.tally[0]}<span style="color:var(--mute)">–</span>${v.tally[1]}</div></div></div>`;
  h+=`<section class="panel" style="margin-top:20px"><h2>By party</h2>${legend}${[['All members',tot],...['D','R','I'].filter(p=>pl.c[p]).map(p=>[PN[p]+'s',pl.c[p],p])].map(([l,c,p])=>`<div class="prow"><div>${p?pty(p)+' ':''}<b>${esc(l)}</b></div>${sbar(c,l)}<div class="fine" style="white-space:nowrap">${c.Y} Y · ${c.N} N${c.P?` · ${c.P} P`:''}${c.NV?` · ${c.NV} NV`:''}</div></div>`).join('')}<p class="fine" style="margin:10px 0 0">Total check against the official record (${v.tally.join('-')}): ${ok?'matches':'does not match'}.</p></section>`;
  h+=`<section class="panel"><h2>Was it a party-line vote?</h2><p><span class="verdict">${pl.pure?'Yes, party-line':'No, not party-line'}</span></p><p>Test: every voting Democrat voted one way and every voting Republican voted the other way. Most Democrats voted <b>${VN[pl.dM]||'tie'}</b>. Most Republicans voted <b>${VN[pl.rM]||'tie'}</b>. Independents are shown separately and not tested.</p>`;
  const ind=M[k].filter(m=>m[1]==='I');if(ind.length)h+=`<p class="fine">Independents: ${ind.map(m=>`${esc(m[0])} (${esc(m[2])}) ${esc(VN[m[3]])}`).join('; ')}.</p>`;
  if(pl.dev.length)h+=`<h3 style="margin-top:20px">Voted against most of their party (${pl.dev.length})</h3><div class="tblwrap scroll"><table class="stack"><thead><tr><th>Member</th><th>Party</th><th>Vote</th><th>Documented reason</th></tr></thead><tbody>`+pl.dev.map(r=>{const re=D.reasons?.[`${k}|${r[0]}|${r[2]}`];return `<tr><td><b>${esc(r[0])}</b></td><td>${pty(r[1])} ${esc(r[2])}</td><td>${esc(VN[r[3]])}</td><td>${re?`${esc(re.text)} <a href="${esc(re.src)}">Source</a>`:'<span class="fine" style="font-size:14px">No public statement found in the sources checked.</span>'}</td></tr>`}).join('')+`</tbody></table></div>`;
  h+=`</section><section class="panel"><h2>Every vote</h2><div class="controls"><label for="rq">Search name<input id="rq" type="search" autocomplete="off" placeholder="e.g. Collins"></label><label for="rp">Party<select id="rp"><option value="">All</option><option value="D">Democrat</option><option value="R">Republican</option><option value="I">Independent</option></select></label><label for="rs">State<select id="rs"><option value="">All</option>${[...new Set(M[k].map(m=>m[2]))].sort().map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><label for="rv">Vote<select id="rv"><option value="">All</option><option value="Y">Yea</option><option value="N">Nay</option><option value="P">Present</option><option value="NV">Not Voting</option></select></label></div><p id="rcN" aria-live="polite" class="fine"></p><div class="tblwrap scroll"><table class="stack"><thead><tr><th>Member</th><th>Party</th><th>State</th><th>Vote</th></tr></thead><tbody id="rcB"></tbody></table></div></section>`;
  const all=Object.keys(D.votes).sort((a,b)=>(D.votes[a].date+D.votes[a].time).localeCompare(D.votes[b].date+D.votes[b].time)),j=all.indexOf(k),pv=all[j-1],nx=all[j+1];
  h+=`<nav class="pager" aria-label="Previous and next vote">${pv?`<a href="#vote-${esc(pv)}"><small>‹ Earlier vote</small><span>${esc(D.votes[pv].ch)} ${esc(D.votes[pv].num)}</span></a>`:'<span style="flex:1"></span>'}${nx?`<a class="next" href="#vote-${esc(nx)}"><small>Later vote ›</small><span>${esc(D.votes[nx].ch)} ${esc(D.votes[nx].num)}</span></a>`:'<span style="flex:1"></span>'}</nav>`;
  return h;
}

/* ---------- full-Congress record: loaded on demand from record/*.json ---------- */
const REC={members:null,laws:null,meta:null,votes:{},m:{},maj:{},failed:{}};
const pending={};
function need(key,url,store,sub){
  const have=sub?store[sub]:REC[key];
  if(have!==undefined&&have!==null)return have;
  const id=key+(sub||'');
  if(REC.failed[id])return false;
  if(!pending[id]){
    const h0=location.hash;
    pending[id]=fetch(url,{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})
      .then(j=>{if(sub)store[sub]=j;else REC[key]=j;IDX=null})
      .catch(()=>{REC.failed[id]=true})
      .finally(()=>{delete pending[id];if(location.hash===h0)render(true)});
  }
  return null;
}
const recMembers=()=>need('members','record/members.json');
const recLaws=()=>need('laws','record/laws.json');
const recMeta=()=>need('meta','record/meta.json');
const recVotes=(ch,y)=>need('votes',`record/votes-${ch.toLowerCase()}-${y}.json`,REC.votes,ch+y);
const recM=id=>need('m',`record/m/${encodeURIComponent(id)}.json`,REC.m,id);
const loading=t=>`<div class="empty">Loading ${esc(t)}…</div>`;
const unavailable=t=>`<div class="empty">${esc(t)}: not available yet. The data runs build it in stages. Check back after the next update.</div>`;
const BILLD={HR:'H.R.',S:'S.',HRES:'H.Res.',SRES:'S.Res.',HJRES:'H.J.Res.',SJRES:'S.J.Res.',HCONRES:'H.Con.Res.',SCONRES:'S.Con.Res.'};
const BILLP={HR:'house-bill',S:'senate-bill',HRES:'house-resolution',SRES:'senate-resolution',HJRES:'house-joint-resolution',SJRES:'senate-joint-resolution',HCONRES:'house-concurrent-resolution',SCONRES:'senate-concurrent-resolution'};
const billLabel=b=>`${BILLD[b.t]||b.t} ${b.n}`;
const billURL=(b,c)=>`https://www.congress.gov/bill/${c}th-congress/${BILLP[b.t]||'house-bill'}/${b.n}`;
const congNum=()=>(REC.members&&REC.members.congress)||119;
const seat=m=>m.chamber==='Senate'?`Senator, ${m.stateName}`:`Representative, ${m.stateName}${m.district&&m.district!=='0'&&m.district!=='00'?', District '+m.district:', at large'}`;
const thisWeekByBill=()=>{const o={};for(const i of items){const p=parse(i.num);if(p)o[p]=i.id}return o};
const parse=num=>{const m=String(num).toUpperCase().replace(/\s|\./g,'').match(/^(HCONRES|SCONRES|HJRES|SJRES|HRES|SRES|HR|S)(\d+)/);return m?m[1]+m[2]:null};
const more=(id,shown,total)=>total>shown?`<p><button type="button" class="tb refresh" data-more="${id}">Show more (${total-shown} left)</button></p>`:'';
ui.mch=ui.mch||'House';ui.mstate='';ui.mq='';ui.mtab='votes';ui.vfil='all';ui.vq='';ui.lq='';ui.lim={};

function membersView(ch){
  if(ch)ui.mch=ch;
  const R=recMembers();
  let h=`<div class="front"><h1><span class="r">Members:</span> ${esc(ui.mch==='House'?'House of Representatives':'Senate')}</h1><p>Pick a member to see the bills they sponsor and cosponsor, and every vote they cast in this Congress.</p></div>
  <div class="filters"><div class="ftabs" role="group" aria-label="Chamber">${['House','Senate'].map(c=>`<a href="#members-${c.toLowerCase()}" class="ftab" aria-current="${ui.mch===c?'page':'false'}">${c}</a>`).join('')}</div></div>`;
  if(R===null)return h+loading('the member list');
  if(R===false)return h+unavailable('The member list');
  const all=R.members.filter(m=>m.chamber===ui.mch);
  const states=[...new Set(all.map(m=>m.stateName))];
  h+=`<div class="controls" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr)"><label for="mst">State<select id="mst"><option value="">All states</option>${states.map(s=>`<option${ui.mstate===s?' selected':''}>${esc(s)}</option>`).join('')}</select></label><label for="mq">Name<input id="mq" type="search" autocomplete="off" placeholder="Type a name" value="${esc(ui.mq)}"></label></div>`;
  const q=norm(ui.mq).trim();
  const list=all.filter(m=>(!ui.mstate||m.stateName===ui.mstate)&&(!q||norm(m.name).includes(q)));
  h+=`<p class="fine" id="mcount">${list.length} of ${all.length} ${ui.mch==='House'?'representatives':'senators'}, by state, then by last name.</p>`;
  const by={};for(const m of list)(by[m.stateName]=by[m.stateName]||[]).push(m);
  h+=Object.entries(by).map(([s,ms])=>`<section class="sect"><h2>${esc(s)} <small>${ms.length}</small></h2><ul class="hl mlist">${ms.map(m=>`<li><a href="#member-${esc(m.id)}"><span class="t">${esc(m.last)}, ${esc(m.first)}</span><span class="m">${pty(m.party)} ${esc(PN[m.party]||m.party)}<span class="dot-sep">|</span>${esc(m.chamber==='Senate'?'Senator':(m.district==='0'||m.district==='00'?'At large':'District '+m.district))}</span></a></li>`).join('')}</ul></section>`).join('')||'<div class="empty">No members match.</div>';
  return h;
}

function majorities(store){
  const key=store.chamber+store.year;if(REC.maj[key])return REC.maj[key];
  const party={};for(const m of(REC.members?.members||[]))party[m.id]=m.party;
  const n=store.rolls.length,cnt=Array.from({length:n},()=>({D:[0,0],R:[0,0]}));
  for(const[id,codes]of Object.entries(store.codes)){const p=party[id];if(p!=='D'&&p!=='R')continue;for(let i=0;i<n;i++){const c=codes[i];if(c==='Y')cnt[i][p][0]++;else if(c==='N')cnt[i][p][1]++}}
  return REC.maj[key]=cnt.map(c=>({D:c.D[0]>c.D[1]?'Y':c.D[1]>c.D[0]?'N':null,R:c.R[0]>c.R[1]?'Y':c.R[1]>c.R[0]?'N':null}));
}

function memberView(id){
  const R=recMembers();
  if(R===null)return loading('this member');
  if(R===false)return unavailable('The member list');
  const m=R.members.find(x=>x.id===id);
  if(!m)return `<div class="empty">Member not found. <a href="#members">All members</a></div>`;
  const ch=m.chamber,years=[...new Set([2025,2026,new Date().getFullYear()])].filter(y=>Math.floor((y-1789)/2)+1===congNum()).sort();
  const stores=years.map(y=>recVotes(ch,y));
  const L=recM(id);
  const tabs=[['votes','Votes'],['sponsored','Sponsored'],['cosponsored','Cosponsored']];
  const cnt={sponsored:L&&L.sponsored?L.sponsored.length:null,cosponsored:L&&L.cosponsored?L.cosponsored.length:null};
  let h=`<nav class="crumb" aria-label="Breadcrumb"><a href="#members-${ch.toLowerCase()}">Members</a> / ${esc(ch)} / ${esc(m.stateName)}</nav>
  <div class="ihead"><div class="row"><span class="chip house">${esc(ch)}</span><span class="chip">${esc(seat(m))}</span></div><h1>${esc(m.name)}</h1><p class="sub">${pty(m.party)} ${esc(PN[m.party]||m.party)} · ${esc(seat(m))} · ${esc(R.label||'')} · <a href="https://bioguide.congress.gov/search/bio/${esc(id)}">Official biography</a></p></div>
  <div class="filters"><div class="ftabs" role="tablist" aria-label="Member record">${tabs.map(([k,l])=>`<button type="button" role="tab" data-mtab="${k}" aria-selected="${ui.mtab===k}" aria-pressed="${ui.mtab===k}">${l}${cnt[k]!=null?` (${cnt[k]})`:''}</button>`).join('')}</div></div>`;
  if(ui.mtab==='votes'){
    if(stores.some(s=>s===null))return h+loading('the voting record');
    const ok=stores.filter(Boolean);
    if(!ok.length)return h+unavailable('The voting record');
    const rows=[];let cast=0,miss=0,withP=0,partyVotes=0;
    for(const st of ok){const codes=st.codes[id];if(!codes)continue;const maj=majorities(st);
      st.rolls.forEach((r,i)=>{const c=codes[i];if(!c||c==='-')return;const pm=(m.party==='D'||m.party==='R')?maj[i][m.party]:null;
        const against=pm&&(c==='Y'||c==='N')&&c!==pm;if(c==='V')miss++;else cast++;if(pm&&(c==='Y'||c==='N')){partyVotes++;if(!against)withP++}
        rows.push({r,c,against,pm,year:st.year,ch:st.chamber})})}
    rows.sort((a,b)=>(b.r.date+String(b.r.n).padStart(5,'0')).localeCompare(a.r.date+String(a.r.n).padStart(5,'0')));
    const total=cast+miss;
    h+=`<section class="sect"><h2>Voting record <small>${esc(years.join('–'))}</small></h2><div class="scroll"><table class="rt" style="max-width:640px;min-width:300px"><thead><tr><th>Roll calls while serving</th><th class="n">Votes cast</th><th class="n">Missed</th><th class="n">With party majority</th></tr></thead><tbody><tr><td>${total}</td><td class="n">${cast}</td><td class="n">${miss}${total?` (${(miss/total*100).toFixed(1)}%)`:''}</td><td class="n">${partyVotes?`${(withP/partyVotes*100).toFixed(1)}%`:'n/a'}</td></tr></tbody></table></div>
    <p class="fine">"With party majority" counts Yea and Nay votes where most of the member's party voted the same way. It is a count, not a rating. Independents are not compared.</p>`;
    const FIL=[['all','All'],['Y','Yea'],['N','Nay'],['V','Not voting'],['against','Against party majority']];
    h+=`<div class="filters"><div class="ftabs" role="group" aria-label="Filter votes">${FIL.map(([k,l])=>`<button type="button" data-vfil="${k}" aria-pressed="${ui.vfil===k}">${l}</button>`).join('')}</div></div>
    <div class="controls" style="grid-template-columns:minmax(0,1fr)"><label for="vq">Search votes<input id="vq" type="search" autocomplete="off" placeholder="Bill number or words in the question" value="${esc(ui.vq)}"></label></div>`;
    const q=norm(ui.vq).trim(),qs=squash(ui.vq);
    const f=rows.filter(x=>(ui.vfil==='all'||(ui.vfil==='against'?x.against:x.c===ui.vfil))&&(!q||norm(x.r.q).includes(q)||(qs&&squash(x.r.legis).includes(qs))));
    const lim=ui.lim.v||50;
    h+=`<p class="fine">${f.length} vote${f.length===1?'':'s'}.</p><div class="tblwrap scroll"><table class="stack"><thead><tr><th>Date</th><th>Roll call</th><th>Question</th><th>Vote</th><th>Result</th></tr></thead><tbody>${f.slice(0,lim).map(x=>`<tr><td style="white-space:nowrap">${esc(fmt(x.r.date))}</td><td style="white-space:nowrap">${esc(x.ch)} ${x.r.n} <span class="fine">(${x.year})</span></td><td>${esc(x.r.q)}</td><td><span class="st ${x.c==='Y'?'pass':x.c==='N'?'fail':'pend'}">${{Y:'Yea',N:'Nay',P:'Present',V:'Not voting',O:'Named a candidate'}[x.c]}</span>${x.against?'<div class="fine">Against party majority</div>':''}</td><td>${esc(x.r.result)} <span class="fine">${x.r.tally[0]}–${x.r.tally[1]}</span></td></tr>`).join('')}</tbody></table></div>${more('v',Math.min(lim,f.length),f.length)}`;
    return h;
  }
  if(L===null)return h+loading('bill lists');
  if(L===false||!L[ui.mtab])return h+unavailable("This member's bill lists");
  const tw=thisWeekByBill(),list=L[ui.mtab],q=norm(ui.vq).trim(),qs=squash(ui.vq);
  const f=list.filter(b=>!q||norm(b.title+' '+b.pa).includes(q)||(qs&&squash(billLabel(b)).includes(qs)));
  const lim=ui.lim[ui.mtab]||50,c=congNum();
  h+=`<div class="controls" style="grid-template-columns:minmax(0,1fr)"><label for="vq">Search ${ui.mtab} bills<input id="vq" type="search" autocomplete="off" placeholder="Bill number, title words, or policy area" value="${esc(ui.vq)}"></label></div>
  <p class="fine">${f.length} ${ui.mtab} bill${f.length===1?'':'s'} and resolutions in this Congress, newest first${ui.mtab==='cosponsored'?' by the date this member signed on as a cosponsor':''}. Titles are official titles. Bill lists updated ${esc(fmt(L.updated))}.</p>
  <ul class="hl">${f.slice(0,lim).map(b=>{const k=b.t+b.n,inw=tw[k];return `<li><a href="${inw?'#item-'+esc(inw):esc(billURL(b,c))}"><span class="t">${esc(b.title||billLabel(b))}</span><span class="m"><b>${esc(billLabel(b))}</b>${inw?'<span class="dot-sep">|</span><span class="chip house">On the floor this week</span>':''}<span class="dot-sep">|</span>${ui.mtab==='cosponsored'?'Cosponsored':'Introduced'} ${esc(fmt(b.intro))}${b.pa?`<span class="dot-sep">|</span>${esc(b.pa)}`:''}${b.la?`<br>Latest: ${esc(fmt(b.lad))}: ${esc(b.la)}`:''}</span></a></li>`}).join('')}</ul>${more(ui.mtab,Math.min(lim,f.length),f.length)}`;
  return h;
}

function lawsView(){
  const R=recLaws();
  let h=`<div class="front"><h1><span class="r">Laws:</span> ${esc((R&&R.label)||'This Congress')}</h1><p>Every bill that has become law in this Congress, newest first. Titles are official titles.</p></div>`;
  if(R===null)return h+loading('the list of laws');
  if(R===false)return h+unavailable('The list of laws');
  const q=norm(ui.lq).trim(),qs=squash(ui.lq),c=R.congress||congNum();
  const f=R.items.filter(l=>!q||norm(l.title).includes(q)||(qs&&(squash(billLabel(l)).includes(qs)||squash(l.law).includes(qs))));
  h+=`<div class="controls" style="grid-template-columns:minmax(0,1fr)"><label for="lq">Search laws<input id="lq" type="search" autocomplete="off" placeholder="Law number, bill number, or title words" value="${esc(ui.lq)}"></label></div><p class="fine">${f.length} of ${R.items.length} laws.</p>`;
  const by={};for(const l of f){const k=l.date?l.date.slice(0,7):'Date not listed';(by[k]=by[k]||[]).push(l)}
  h+=Object.entries(by).map(([k,ls])=>`<section class="sect"><h2>${k.length===7?esc(new Date(k+'-15T12:00:00').toLocaleString('en-US',{month:'long',year:'numeric'})):esc(k)} <small>${ls.length}</small></h2><ul class="hl">${ls.map(l=>`<li><a href="${esc(billURL(l,c))}"><span class="t">${esc(l.title)}</span><span class="m"><b>${esc(l.kind)} ${esc(l.law)}</b><span class="dot-sep">|</span>${esc(billLabel(l))}${l.date?`<span class="dot-sep">|</span>Became law ${esc(fmt(l.date))}`:''}${l.origin?`<span class="dot-sep">|</span>Started in the ${esc(l.origin)}`:''}</span></a></li>`).join('')}</ul></section>`).join('')||'<div class="empty">No laws match.</div>';
  return h;
}

/*GL*/
function glossaryView(){return `<div class="front"><h1><span class="r">Glossary</span></h1><p>Plain-English meanings of the terms used on this site.</p></div><p class="fine" style="font-size:15px">Plain English definitions are editorial. Where a term is legal wording, the plain version keeps its full meaning.</p><label style="display:block;max-width:420px;margin:16px 0"><span class="fine">Search terms</span><input id="gq" type="search" autocomplete="off" placeholder="e.g. cloture" value="${esc(ui.gq)}"></label><div class="glgrid" id="glg">${GL.map(([t,d])=>`<div class="term${ui.gHit===t?' hit':''}" id="term-${esc(slug(t))}" data-t="${esc((t+' '+d).toLowerCase())}"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div>`}
const slug=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

function sourcesView(){
  const S=new Map();const add=(u,l)=>{if(u&&!S.has(u))S.set(u,l)};
  add(W.houseSrc,'House Majority Leader weekly schedule');if(W.scheduleSrc)add(W.scheduleSrc,`docs.house.gov floor schedule, week of ${fmt(wk)}`);add(W.senateSrc,'Senate floor schedule (Democrats daily press)');add('https://www.periodicalpress.senate.gov/','Senate Periodical Press Gallery floor log');add('https://clerk.house.gov/Votes','House Clerk roll call votes');add('https://www.senate.gov/legislative/votes_new.htm','Senate roll call votes');
  for(const v of Object.values(D.votes))add(v.src,`${v.ch} ${v.num}, official record`);
  for(const i of items){if(i.src)add(i.src,`${i.num}, status record`);for(const c of(i.cbo||[]))add(c.u,c.t);if(i.lawSrc)add(i.lawSrc,'28 U.S.C. 1332 (Cornell LII)');if(i.sides)add(i.sides.for.src,'Maui Now, Hawaii delegation statements (secondary)')}
  for(const r of Object.values(D.reasons||{}))add(r.src,r.kind==='role'?'Senator press release':'News report (secondary)');
  return `<div class="front"><h1><span class="r">Sources</span></h1><p>Data as of ${esc(D.asOfLabel)}. Primary sources first. News is secondary and used only for context.</p>
  <div class="layout"><section class="panel"><h2>${S.size} sources</h2><ol class="srcs">${[...S].map(([u,l])=>`<li><b>${esc(l)}</b><a href="${esc(u)}">${esc(u)}</a></li>`).join('')}</ol></section>
  <aside><section class="panel"><h2>Not verified</h2><ol style="padding-left:1.2em;margin:0">${(D.unverified||[]).map(u=>`<li style="margin-bottom:8px">${esc(u)}</li>`).join('')}</ol></section>${(D.log||[]).length?`<section class="panel"><h2>Last update notes</h2><ol style="padding-left:1.2em;margin:0" class="fine">${D.log.map(u=>`<li>${esc(u)}</li>`).join('')}</ol></section>`:''}</aside></div>`;
}

/*ABOUT*/

/* ---------- shell: left pane, toolbar, history, refresh ---------- */
const ICON={week:'<path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"/>',votes:'<path d="M5 12l4 4 10-10"/>',glossary:'<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>',sources:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',about:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'};
const svg=p=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const NAV=[['week','This week'],['members','Members'],['votes','Votes'],['laws','Laws'],['glossary','Glossary'],['sources','Sources'],['about','About']];
function sideHTML(h,nav){
  const grp=ch=>{const g=items.filter(i=>i.ch===ch);return g.length?`<section class="rbox"><h3>${ch} Floor</h3><div class="rlist">`+g.map(i=>`<a href="#item-${esc(i.id)}"${h==='item-'+i.id?' aria-current="page"':''}>${esc(i.plain)}<small>${esc(i.num.replace(' (Senate amendment)',''))} · ${esc(status(i))}</small></a>`).join('')+`</div></section>`:''};
  return `<div class="dnav"><section class="rbox"><h3>Sections</h3><div class="rlist">${NAV.map(([k,l])=>`<a href="#${k}"${nav===k?' aria-current="page"':''}>${l}</a>`).join('')}</div></section></div>
  <div id="sideList">${grp('House')}${grp('Senate')}</div><div class="sidefoot">Data as of ${esc(D.asOfLabel)}</div>`;
}
const TITLES={week:'This week',members:'Members',votes:'Votes',laws:'Laws',glossary:'Glossary',sources:'Sources',about:'About'};
const hist={stack:[],pos:-1};let curTitle='This week';
function track(){const h=location.hash||'#week';if(hist.stack[hist.pos-1]===h)hist.pos--;else if(hist.stack[hist.pos+1]===h)hist.pos++;else if(hist.stack[hist.pos]!==h){hist.stack=hist.stack.slice(0,hist.pos+1);hist.stack.push(h);hist.pos++}
  $('tbBack').disabled=hist.pos<=0;$('tbFwd').disabled=hist.pos>=hist.stack.length-1}

const routes={week:weekView,members:()=>membersView(),laws:lawsView,votes:votesView,glossary:glossaryView,sources:sourcesView,about:()=>`<div class="front"><h1><span class="r">About</span></h1><p>How this site works.</p></div><div class="prose">${aboutView()}</div>`};
function render(keepFocus){
  const h=(location.hash||'#week').slice(1);let html,nav='week',title;
  if(h.startsWith('item-')){html=itemView(h.slice(5));const i=anyItem[h.slice(5)];title=i?i.i.num:'Item'}
  else if(h==='members-house'||h==='members-senate'){html=membersView(h==='members-house'?'House':'Senate');nav='members';title='Members'}
  else if(h.startsWith('member-')){if(ui.curMember!==h){ui.curMember=h;ui.mtab='votes';ui.vfil='all';ui.vq='';ui.lim={}}html=memberView(h.slice(7));nav='members';const mm=REC.members?.members.find(x=>x.id===h.slice(7));title=mm?mm.name:'Member'}
  else if(h.startsWith('vote-')){html=voteView(h.slice(5));nav='votes';const v=D.votes[h.slice(5)];title=v?`${v.ch} ${v.num}`:'Vote'}
  else{nav=routes[h]?h:'week';html=routes[nav]();title=TITLES[nav]}
  const home=nav==='week'&&!h.startsWith('item-');
  $('rrail').innerHTML=home?rrailHTML():'';document.querySelector('.page').classList.toggle('norail',!home);
  document.querySelectorAll('#mnav a').forEach(a=>{if(a.getAttribute('href')==='#'+nav&&!h.startsWith('item-'))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  view.innerHTML=html;
  const sc=$('sidenav').scrollTop;
  $('sidenav').innerHTML=sideHTML(h,nav);$('sidenav').scrollTop=sc;
  curTitle=title;document.title=nav==='week'&&!h.startsWith('item-')?'Congress This Week':`${title} · Congress This Week`;
  $('stamp2').textContent='Data as of '+D.asOfLabel+'.';$('utilStamp').textContent='Updated '+D.asOfLabel;
  wire(h);
  if(!keepFocus){closeNav();if(location.hash&&location.hash!=='#week'){view.focus({preventScroll:true});scrollTo(0,0)}}
}
function keepInput(id,set){const el=$(id);if(!el)return;el.addEventListener('input',()=>{set(el.value);ui.lim={};const pos=el.selectionStart;render(true);const n=$(id);if(n){n.focus();n.setSelectionRange(pos,pos)}})}
function wire(h){
  view.querySelectorAll('[data-mtab]').forEach(b=>b.addEventListener('click',()=>{ui.mtab=b.dataset.mtab;ui.vq='';ui.lim={};render(true);view.querySelector(`[data-mtab="${ui.mtab}"]`)?.focus()}));
  view.querySelectorAll('[data-vfil]').forEach(b=>b.addEventListener('click',()=>{ui.vfil=b.dataset.vfil;ui.lim={};render(true);view.querySelector(`[data-vfil="${ui.vfil}"]`)?.focus()}));
  view.querySelectorAll('[data-more]').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.more;ui.lim[k]=(ui.lim[k]||50)+100;render(true)}));
  const mst=$('mst');if(mst)mst.addEventListener('change',()=>{ui.mstate=mst.value;render(true);$('mst').focus()});
  keepInput('mq',v=>ui.mq=v);keepInput('vq',v=>ui.vq=v);keepInput('lq',v=>ui.lq=v);
  view.querySelectorAll('[data-day]').forEach(b=>b.addEventListener('click',()=>{const d=b.dataset.day;ui.day=d==='all'?null:+d;render(true);view.querySelector(`[data-day="${d}"]`)?.focus()}));
  view.querySelectorAll('[data-ch]').forEach(b=>b.addEventListener('click',()=>{ui.ch=b.dataset.ch;render(true);view.querySelector(`[data-ch="${ui.ch}"]`).focus()}));
  const gq=$('gq');if(gq){const ap=()=>{const t=gq.value.trim().toLowerCase();ui.gq=gq.value;document.querySelectorAll('#glg .term').forEach(e=>e.hidden=!!t&&!e.dataset.t.includes(t))};gq.addEventListener('input',ap);ap();
    if(ui.gHit){const el=document.getElementById('term-'+slug(ui.gHit));if(el)el.scrollIntoView({block:'center'});ui.gHit=''}}
  if(h.startsWith('vote-')&&M[h.slice(5)])wireRC(h.slice(5));
  const f=$('fms'),fd=$('fmd');
  if(f){const draw=()=>{const s=f.value,out=$('fmsOut');if(!s){out.textContent='';fd.disabled=true;return}
      const H=(D.rosters?.house||[]).filter(r=>r[2]===s);
      const dists=[...new Set(H.map(r=>r[3]))].sort((a,b)=>(+a||0)-(+b||0));
      if(fd.dataset.state!==s){fd.innerHTML='<option value="">All districts</option>'+dists.map(d=>`<option value="${esc(d)}">${d==='0'||d==='00'?'At large':'District '+esc(d)}</option>`).join('');fd.dataset.state=s}
      fd.disabled=!dists.length;
      const sen=(D.rosters?.senate||[]).filter(r=>r[2]===s),rep=H.filter(r=>!fd.value||r[3]===fd.value);
      const ks=Object.keys(D.votes).sort((a,b)=>(D.votes[b].date+D.votes[b].time).localeCompare(D.votes[a].date+D.votes[a].time)).slice(0,6);
      const voteOf=(r,ch)=>ks.filter(k=>D.votes[k].ch===ch&&M[k]).map(k=>{const m=M[k].find(x=>(r[4]&&x[4])?x[4]===r[4]:(x[0]===r[0]&&x[2]===s));return `<a href="#vote-${esc(k)}">${esc(D.votes[k].num)}</a>: ${m?esc(VN[m[3]]):'n/a'}`}).join(' · ')||'<span class="fine">No recorded votes on file</span>';
      const RM=recMembers()||null;const mid=(r,ch)=>{if(!RM)return null;const x=RM.members.find(m=>m.chamber===ch&&(ch==='House'?m.id===r[4]:(m.last===r[0]&&m.state===r[2])));return x?x.id:null};
      const row=(r,ch,role)=>`<tr><td><b>${mid(r,ch)?`<a href="#member-${esc(mid(r,ch))}">${esc(r[0])}</a>`:esc(r[0])}</b></td><td>${pty(r[1])}</td><td>${esc(role)}</td><td>${voteOf(r,ch)}</td></tr>`;
      out.innerHTML=`<div class="tblwrap scroll"><table class="stack"><thead><tr><th>Member</th><th>Party</th><th>Seat</th><th>Recent votes</th></tr></thead><tbody>${sen.map(r=>row(r,'Senate','Senator')).join('')}${rep.map(r=>row(r,'House',r[3]==='0'||r[3]==='00'?'Representative, at large':'Representative, District '+r[3])).join('')}</tbody></table></div>`};
    f.addEventListener('change',draw);fd.addEventListener('change',draw);
    if(ui.fms){const [st,di]=ui.fms.split('|');ui.fms='';f.value=st;draw();if(di){fd.value=di;draw()}$('fmsOut').scrollIntoView({block:'center'})}}
}
function wireRC(k){
  const q=$('rq'),p=$('rp'),s=$('rs'),v=$('rv'),B=$('rcB'),N=$('rcN');
  const draw=()=>{const t=q.value.trim().toLowerCase();const rows=M[k].filter(m=>(!t||m[0].toLowerCase().includes(t))&&(!p.value||m[1]===p.value)&&(!s.value||m[2]===s.value)&&(!v.value||m[3]===v.value));
    B.innerHTML=rows.map(m=>`<tr><td><b>${esc(m[0])}</b></td><td>${pty(m[1])}</td><td>${esc(m[2])}</td><td><span class="st ${m[3]==='Y'?'pass':m[3]==='N'?'fail':'pend'}">${esc(VN[m[3]])}</span></td></tr>`).join('');N.textContent=`Showing ${rows.length} of ${M[k].length} members`};
  [q,p,s,v].forEach(e=>e.addEventListener('input',draw));draw();
}

let toastT;
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),4200)}
async function refresh(){
  const b=$('tbRefresh');if(b.getAttribute('aria-busy')==='true')return;
  b.setAttribute('aria-busy','true');
  const before=D.asOf;
  try{
    const bust='?t='+Date.now();
    const [d,m]=await Promise.all(['data.json','members.json'].map(f=>fetch(f+bust,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})));
    D=d;M=m;compute();IDX=null;render(true);
    toast(D.asOf!==before?`Updated. Data as of ${D.asOfLabel}.`:`Already current. Data as of ${D.asOfLabel}.`);
  }catch(e){compute();render(true);toast(`Could not load newer data here. Showing data as of ${D.asOfLabel}.`)}
  finally{b.setAttribute('aria-busy','false')}
}
function openNav(){$('sidenav').classList.add('open');$('scrim').classList.add('on');$('tbMenu').setAttribute('aria-expanded','true');$('sidenav').querySelector('a')?.focus()}
function closeNav(){$('sidenav').classList.remove('open');$('scrim').classList.remove('on');$('tbMenu').setAttribute('aria-expanded','false')}
$('tbMenu').addEventListener('click',()=>$('sidenav').classList.contains('open')?closeNav():openNav());
$('scrim').addEventListener('click',closeNav);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('sidenav').classList.contains('open')){closeNav();$('tbMenu').focus()}});
$('tbBack').addEventListener('click',()=>history.back());
$('tbFwd').addEventListener('click',()=>history.forward());
$('tbHome').addEventListener('click',()=>{ui.day=null;ui.ch='All';ui.q='';if((location.hash||'#week')==='#week')render();else location.hash='#week'});
$('tbRefresh').addEventListener('click',refresh);

/* ---------- sharing and install ---------- */
async function share(){
  const url=location.href,title=document.title,text=curTitle==='This week'?'What Congress is voting on this week, in plain English.':`${curTitle}: plain-English explainer`;
  if(navigator.share){try{await navigator.share({title,text,url});return}catch(e){if(e&&e.name==='AbortError')return}}
  try{await navigator.clipboard.writeText(url);toast('Link copied. Paste it anywhere to share this page.')}
  catch(e){toast('Copy this link to share: '+url)}
}
$('tbShare').addEventListener('click',share);
let installEvt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;$('tbInstall').hidden=false});
$('tbInstall').addEventListener('click',async()=>{if(!installEvt)return;installEvt.prompt();const r=await installEvt.userChoice;installEvt=null;$('tbInstall').hidden=true;if(r.outcome==='accepted')toast('Installed. Open Congress This Week from your apps.')});
window.addEventListener('appinstalled',()=>{$('tbInstall').hidden=true});
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').catch(()=>{});
window.addEventListener('offline',()=>toast('You are offline. Showing the last data loaded.'));

/* ---------- site search (runs in the browser; nothing is sent anywhere) ---------- */
let IDX=null;
const STN={"AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California","CO":"Colorado","CT":"Connecticut","DE":"Delaware","FL":"Florida","GA":"Georgia","HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas","KY":"Kentucky","LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts","MI":"Michigan","MN":"Minnesota","MS":"Mississippi","MO":"Missouri","MT":"Montana","NE":"Nebraska","NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico","NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio","OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota","TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VA":"Virginia","WA":"Washington","WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming","DC":"District of Columbia","PR":"Puerto Rico","GU":"Guam","VI":"U.S. Virgin Islands","AS":"American Samoa","AQ":"American Samoa","MP":"Northern Mariana Islands"};
const norm=t=>String(t??'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
const squash=t=>norm(t).replace(/[^a-z0-9]/g,'');
function buildIndex(){
  const out=[];
  const add=(o)=>{o.hay=norm([o.title,o.sub,o.extra].join(' '));o.sq=squash(o.title+' '+(o.num||''));out.push(o)};
  for(const i of items)add({kind:'Bill',k:i.nom?'Nomination':i.ch,title:i.plain,sub:`${i.num} · ${status(i)}`,num:i.num,extra:[i.title,i.official,(i.what||[]).join(' '),i.sp?.[0],i.proc,i.note].join(' '),href:'#item-'+i.id,w:3});
  for(const[k,v]of Object.entries(D.votes))add({kind:'Vote',k:v.ch+' vote',title:v.q,sub:`${v.ch} ${v.num} · ${fmt(v.date)} · ${v.result} ${v.tally[0]}-${v.tally[1]}`,num:v.num,extra:[v.type,v.legis].join(' '),href:'#vote-'+k,w:2});
  const seen=new Set();
  for(const r of(D.rosters?.senate||[])){const key='S'+r[0]+r[2];if(seen.has(key))continue;seen.add(key);add({kind:'Member',k:'Senator',title:`${r[0]} (${r[1]}-${r[2]})`,sub:`Senator from ${STN[r[2]]||r[2]} · ${PN[r[1]]||r[1]}`,extra:'senator senate '+r[2]+' '+(STN[r[2]]||''),go:{fms:r[2]},w:1})}
  for(const r of(D.rosters?.house||[]))add({kind:'Member',k:'Representative',title:`${r[0]} (${r[1]}-${r[2]}${r[3]&&r[3]!=='0'?'-'+r[3]:''})`,sub:`Representative, ${STN[r[2]]||r[2]} ${r[3]==='0'||r[3]==='00'?'at large':'District '+r[3]} · ${PN[r[1]]||r[1]}`,extra:'representative house '+r[2]+' '+(STN[r[2]]||''),go:{fms:r[2]+'|'+r[3]},w:1});
  if(REC.members){out.splice(0,out.length,...out.filter(o=>o.kind!=='Member'));for(const m of REC.members.members)add({kind:'Member',k:m.chamber==='Senate'?'Senator':'Representative',title:`${m.name} (${m.party}-${m.state}${m.chamber==='House'&&m.district!=='0'?'-'+m.district:''})`,sub:seat(m)+' · '+(PN[m.party]||m.party),extra:m.chamber+' '+m.state+' '+(STN[m.state]||''),href:'#member-'+m.id,w:1})}
  if(REC.laws)for(const l of REC.laws.items)add({kind:'Law',k:'Law',title:l.title,sub:`${l.kind} ${l.law} · ${billLabel(l)} · Became law ${fmt(l.date)}`,num:billLabel(l)+' '+l.law,extra:'law',href:'#laws',w:2});
  for(const[t,d]of GL)add({kind:'Term',k:'Glossary',title:t,sub:d,go:{term:t},w:2});
  for(const[k,l]of NAV)add({kind:'Page',k:'Page',title:l,sub:{week:"This week's floor schedule",votes:'Recorded votes and member lookup',glossary:'Plain-English definitions',sources:'Every source used, and what is not verified',about:'How this site works'}[k],href:'#'+k,w:1});
  return out;
}
function runSearch(q){
  const toks=norm(q).split(/\s+/).filter(Boolean);if(!toks.length)return[];
  IDX=IDX||buildIndex();
  const qs=squash(q);
  const res=[];
  for(const o of IDX){
    const numHit=qs.length>=2&&/\d/.test(qs)&&o.sq.includes(qs);
    if(!numHit&&!toks.every(t=>o.hay.includes(t)))continue;
    const tl=norm(o.title);let sc=o.w+(numHit?(o.kind==='Bill'?30:8):0);
    if(tl===norm(q).trim())sc+=10;for(const t of toks){if(tl.includes(t))sc+=3;if(new RegExp('\\b'+t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).test(tl))sc+=2;if(tl.startsWith(t))sc+=2}
    res.push([sc,o]);
  }
  return res.sort((a,b)=>b[0]-a[0]).map(r=>(r[1].sc=r[0],r[1]));
}
function hl(text,q){
  let h=esc(text);const toks=[...new Set(norm(q).split(/\s+/).filter(t=>t.length>1))].sort((a,b)=>b.length-a.length);
  for(const t of toks){const rx=new RegExp('('+esc(t).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','gi');h=h.replace(/(<[^>]*>)|([^<]+)/g,(m,tag,txt)=>tag?tag:txt.replace(rx,'<mark>$1</mark>'))}
  return h;
}
const sb=$('sb'),sl=$('sbList');let sel=-1,shown=[];
function openRes(o){
  closeRes();sb.blur();
  if(o.go?.term){ui.gq=o.go.term;ui.gHit=o.go.term;if(location.hash==='#glossary')render(true);else location.hash='#glossary';return}
  if(o.kind==='Law'){ui.lq=o.num.split(' ').slice(-1)[0];if(location.hash==='#laws')render(true);else location.hash='#laws';return}
  if(o.go?.fms){ui.fms=o.go.fms;if(location.hash==='#votes')render(true);else location.hash='#votes';return}
  if(location.hash===o.href)render();else location.hash=o.href;
}
function drawRes(){
  const q=sb.value.trim();
  if(!q){closeRes();return}
  const all=runSearch(q),LIM={Bill:8,Vote:6,Member:6,Law:5,Term:5,Page:3},groups={};
  for(const o of all){(groups[o.kind]=groups[o.kind]||[]);if(groups[o.kind].length<LIM[o.kind])groups[o.kind].push(o)}
  const base=['Bill','Vote','Member','Law','Term','Page'];const order=base.filter(k=>groups[k]).sort((a,b)=>(groups[b][0].sc-groups[a][0].sc)||(base.indexOf(a)-base.indexOf(b)));const names={Bill:'Bills and nominations',Vote:'Votes',Member:'Members of Congress',Law:'Laws',Term:'Glossary',Page:'Pages'};
  shown=order.flatMap(k=>groups[k]||[]);sel=shown.length?0:-1;
  let n=-1;
  sl.innerHTML=shown.length?order.filter(k=>groups[k]).map(k=>`<h5 aria-hidden="true">${names[k]}</h5>`+groups[k].map(o=>{n++;return `<div role="option" id="sbo-${n}" data-n="${n}" aria-selected="${n===sel}"><span class="k">${esc(o.k)}</span><span><b>${hl(o.title,q)}</b><small>${hl(o.sub,q)}</small></span></div>`}).join('')).join('')+`<div class="foot" aria-hidden="true">${all.length} match${all.length===1?'':'es'} · Enter to open · Esc to close</div>`
    :`<div class="none">No matches for “${esc(q)}”. Try a bill number (H.R. 3100), a name, a state code (TX), or a term (cloture).</div>`;
  sl.hidden=false;sb.setAttribute('aria-expanded','true');sb.setAttribute('aria-activedescendant',sel>=0?'sbo-0':'');
}
function move(d){if(!shown.length)return;sel=(sel+d+shown.length)%shown.length;sl.querySelectorAll('[role=option]').forEach(e=>e.setAttribute('aria-selected',String(+e.dataset.n===sel)));const el=$('sbo-'+sel);sb.setAttribute('aria-activedescendant','sbo-'+sel);el?.scrollIntoView({block:'nearest'})}
function closeRes(){sl.hidden=true;sb.setAttribute('aria-expanded','false');sb.removeAttribute('aria-activedescendant')}
sb.addEventListener('input',drawRes);
sb.addEventListener('focus',()=>{recMembers();recLaws();if(sb.value.trim())drawRes()});
sb.addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'){e.preventDefault();if(sl.hidden)drawRes();else move(1)}
  else if(e.key==='ArrowUp'){e.preventDefault();move(-1)}
  else if(e.key==='Enter'){if(sel>=0&&shown[sel]){e.preventDefault();openRes(shown[sel])}}
  else if(e.key==='Escape'){if(!sl.hidden){e.preventDefault();closeRes()}else if(sb.value){sb.value=''}else sb.blur()}
});
sl.addEventListener('mousedown',e=>e.preventDefault());
sl.addEventListener('click',e=>{const o=e.target.closest('[role=option]');if(o)openRes(shown[+o.dataset.n])});
document.addEventListener('click',e=>{if(!e.target.closest('.srch'))closeRes()});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'')&&!e.metaKey&&!e.ctrlKey){e.preventDefault();sb.focus();sb.select()}});
/* ---------- theme: day/night by clock (default), system, light, dark ---------- */
const root=document.documentElement,themeBtn=$('themeBtn'),themeMenu=$('themeMenu');
const MODE_LABEL={time:'Day and night',system:'Match system',light:'Light',dark:'Dark'};
function applyTheme(){
  let m='time';try{m=localStorage.getItem('ctw-theme')||'time'}catch(e){}
  if(!MODE_LABEL[m])m='time';
  const hr=new Date().getHours();
  if(m==='light'||m==='dark')root.dataset.theme=m;else if(m==='time')root.dataset.theme=(hr>=7&&hr<19)?'light':'dark';else root.removeAttribute('data-theme');
  root.dataset.mode=m;
  $('themeVal').textContent=MODE_LABEL[m];
  themeMenu.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.mode===m)));
  const dark=root.dataset.theme==='dark'||(!root.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',dark?'#0a0d14':'#1b2440');
}
const themeItems=()=>[...themeMenu.querySelectorAll('[role=menuitemradio]')];
function openTheme(focusChecked=true){themeMenu.hidden=false;themeBtn.setAttribute('aria-expanded','true');
  themeMenu.style.left=themeMenu.style.right='';const r=themeMenu.getBoundingClientRect();if(r.left<8){themeMenu.style.right='auto';themeMenu.style.left='0px';const r2=themeMenu.getBoundingClientRect();if(r2.right>innerWidth-8)themeMenu.style.left=(8-themeBtn.getBoundingClientRect().left)+'px'}
  if(focusChecked)(themeItems().find(b=>b.getAttribute('aria-checked')==='true')||themeItems()[0]).focus()}
function closeTheme(refocus){themeMenu.hidden=true;themeBtn.setAttribute('aria-expanded','false');if(refocus)themeBtn.focus()}
function setMode(m){try{localStorage.setItem('ctw-theme',m)}catch(e){}applyTheme();closeTheme(true);toast({time:'Theme: light from 7 a.m. to 7 p.m., dark after.',system:'Theme: matches your device setting.',light:'Theme: light.',dark:'Theme: dark.'}[m])}
themeBtn.addEventListener('click',()=>themeMenu.hidden?openTheme():closeTheme(false));
themeBtn.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();openTheme()}});
themeMenu.addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(b)setMode(b.dataset.mode)});
themeMenu.addEventListener('keydown',e=>{const it=themeItems(),i=it.indexOf(document.activeElement);
  if(e.key==='ArrowDown'){e.preventDefault();it[(i+1)%it.length].focus()}
  else if(e.key==='ArrowUp'){e.preventDefault();it[(i-1+it.length)%it.length].focus()}
  else if(e.key==='Home'){e.preventDefault();it[0].focus()}else if(e.key==='End'){e.preventDefault();it[it.length-1].focus()}
  else if(e.key==='Escape'){e.preventDefault();closeTheme(true)}else if(e.key==='Tab'){closeTheme(false)}});
document.addEventListener('click',e=>{if(!themeMenu.hidden&&!e.target.closest('#themePick'))closeTheme(false)});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',applyTheme);
setInterval(applyTheme,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)applyTheme()});
applyTheme();
{const n=new Date(),f=o=>new Intl.DateTimeFormat('en-US',o).format(n);$('utilDate').innerHTML=`<span class="dl">${f({weekday:'long',month:'long',day:'numeric',year:'numeric'})}</span><span class="ds">${f({weekday:'short',month:'short',day:'numeric',year:'numeric'})}</span><span class="dm">${f({month:'short',day:'numeric',year:'numeric'})}</span>`}

window.addEventListener('hashchange',()=>{track();render()});
track();render();
}
