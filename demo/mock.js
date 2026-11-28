'use strict';
/* طبقة بيانات تجريبية في الذاكرة — تحاكي خادم البوابة لتعمل المعاينة بدون خادم أو إنترنت */
(function(){
const now = Date.now();
const iso = d => new Date(d).toISOString();
const day = 864e5;
const ORIGIN = window.__ORIGIN || 'https://basma.demo';
let seq = 1; const uid = p => p + '-' + (seq++) + '-' + Math.random().toString(16).slice(2,8);
const hex = n => Array.from({length:n},()=> '0123456789abcdef'[Math.floor(Math.random()*16)]).join('');
const b64url = n => Array.from({length:n},()=> 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[Math.floor(Math.random()*64)]).join('');

const FEATURES = {
  seed:  {customers:1,custom_links:1},
  athar: {customers:1,custom_links:1,circle_notifications:1,wallet_passes:1,basic_reports:1},
  ibdaa: {customers:1,custom_links:1,circle_notifications:1,wallet_passes:1,basic_reports:1,campaigns:1,ai_taste:1,pos_integrations:1,advanced_reports:1},
  chains:{customers:1,custom_links:1,circle_notifications:1,wallet_passes:1,basic_reports:1,campaigns:1,ai_taste:1,pos_integrations:1,advanced_reports:1,api_access:1,team_roles:1,unlimited_branches:1}
};
const DB = {
  session: null,
  merchants: [{id:'m1', name:'كافيه الموج', plan:'ibdaa', status:'active', provider_notes:'بيانات تجريبية — كافيه الموج', trial_ends_at:null, created_at:iso(now-40*day), phone:'+966500000000', commercial_reg:'1010XXXXXX'}],
  branches: [
    {id:'b1', merchant_id:'m1', name:'فرع الدمام — حي الشاطئ', city:'الدمام', lat:26.4367, lng:50.1030, radius_m:120, circle_message:'بصمتك ناقصة ختم ☕ ننتظرك', quiet_hours:true, weekly_cap:1, active:true, join_slug:'34e7c605e8', join_enabled:true},
    {id:'b2', merchant_id:'m1', name:'فرع الخبر — العقربية', city:'الخبر', lat:26.2794, lng:50.2083, radius_m:120, circle_message:'ختمك جاهز، مرّ علينا ☕', quiet_hours:true, weekly_cap:1, active:true, join_slug:'6c8ecbe4ce', join_enabled:true}
  ],
  program: {id:'p1', merchant_id:'m1', name:'كارت البصمة', stamps_required:8, reward_text:'قهوتك المختصة مجانًا ☕', tier_rules:{gold:25, platinum:60}},
  campaigns: [
    {id:'c1', merchant_id:'m1', kind:'birthday', message_template:'كل عام وأنت بخير 🎂 هديتك منّا: ختم مضاعف في يوم ميلادك', active:true},
    {id:'c2', merchant_id:'m1', kind:'winback', message_template:'اشتقنا لبصمتك ☕ مرّ علينا وختمك جاهز', active:true},
    {id:'c3', merchant_id:'m1', kind:'national_day', message_template:'يوم وطني سعيد 🇸🇦 احتفل معنا بمكافأة مضاعفة', active:false}
  ],
  customers: [], links: []
};
function seedCustomer(o){
  const c = Object.assign({id:uid('cu'), merchant_id:'m1', email:null, phone:null, favorite_item:null, birthday:null, location_consent:false, contact_consent:true, push_consent:false, status:'active', source:'manual', origin_branch_id:'b1', invited_at:iso(now-20*day), activated_at:iso(now-19*day), last_visit_at:iso(now-day), created_at:iso(now-20*day), stamps_count:0, lifetime_stamps:0, tier:'فضية', card_id:uid('card'), card_status:'active'}, o);
  if(c.lifetime_stamps < c.stamps_count) c.lifetime_stamps = c.stamps_count;
  if(c.lifetime_stamps >= 60) c.tier='بلاتينية'; else if(c.lifetime_stamps >= 25) c.tier='ذهبية'; else c.tier='فضية';
  DB.customers.push(c); return c;
}
function seedLink(c, state, channel){
  const l = {id:uid('lk'), merchant_id:'m1', customer_id:c.id, branch_id:c.origin_branch_id, token:hex(32), status:'active', channel:channel||'whatsapp', sent_at:null, opened_at:null, activated_at:null, expires_at:iso(now+30*day), created_at:iso(now-15*day)};
  if(['sent','opened','activated'].includes(state)) l.sent_at=iso(now-10*day);
  if(['opened','activated'].includes(state)) l.opened_at=iso(now-9*day);
  if(state==='activated') l.activated_at=iso(now-9*day);
  DB.links.push(l); return l;
}
const sara=seedCustomer({first_name:'سارة', source:'demo', stamps_count:3, lifetime_stamps:3, phone:null, email:null, origin_branch_id:'b1', last_visit_at:iso(now-2*day)});
const ahmad=seedCustomer({first_name:'أحمد', source:'qr', stamps_count:2, phone:'+966500000001', origin_branch_id:'b1'});
const noura=seedCustomer({first_name:'نورة', source:'self_signup', stamps_count:5, phone:'+966500000002', origin_branch_id:'b2'});
const khaled=seedCustomer({first_name:'خالد', source:'manual', status:'invited', stamps_count:0, phone:'+966500000003', origin_branch_id:'b1', last_visit_at:null, activated_at:null});
const reem=seedCustomer({first_name:'ريم', source:'pos', status:'inactive', stamps_count:3, phone:'+966500000004', origin_branch_id:'b2', last_visit_at:iso(now-30*day)});
const fahad=seedCustomer({first_name:'فهد', source:'nfc', stamps_count:7, phone:'+966500000005', origin_branch_id:'b1'});
const lina=seedCustomer({first_name:'لينا', source:'manual', stamps_count:2, lifetime_stamps:26, phone:'+966500000006', email:'lina@example.com', origin_branch_id:'b2'});
seedLink(ahmad,'activated'); seedLink(noura,'opened'); seedLink(khaled,'sent'); seedLink(reem,'ready','link'); seedLink(fahad,'activated'); seedLink(lina,'sent');

let custSession = null; const OTPS = {}; const IDEM = new Set();
const TIER_EN = {'فضية':'Silver','ذهبية':'Gold','بلاتينية':'Platinum'};
const CODES = {'basma-provider-091eb4b53b':{role:'provider',label:'مزود الخدمة'}, 'basma-merchant-97a93fb23f':{role:'merchant',merchant_id:'m1',label:'كافيه الموج'}};
const merchant = id => DB.merchants.find(m=>m.id===(id||'m1'));
const pubMerchant = m => ({id:m.id,name:m.name,plan:m.plan,status:m.status});
const branchName = id => (DB.branches.find(b=>b.id===id)||{}).name || null;
function latestLink(cid){ const ls=DB.links.filter(l=>l.customer_id===cid).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))); return ls[0]||null; }
function dirRow(c){
  const l = latestLink(c.id);
  return Object.assign({}, c, {
    program_id:DB.program.id, stamps_required:DB.program.stamps_required, reward_text:DB.program.reward_text,
    branch_name:branchName(c.origin_branch_id), branch_city:(DB.branches.find(b=>b.id===c.origin_branch_id)||{}).city||null,
    last_stamp_at:c.last_visit_at,
    link_id:l?l.id:null, link_token:l?l.token:null, link_status:l?l.status:null, link_channel:l?l.channel:null,
    link_sent_at:l?l.sent_at:null, link_opened_at:l?l.opened_at:null, link_activated_at:l?l.activated_at:null, link_expires_at:l?l.expires_at:null, link_created_at:l?l.created_at:null,
    link_url:(l&&l.status==='active')?(ORIGIN+'/card/'+l.token):null
  });
}
function stats(mid){
  const cs=DB.customers.filter(c=>c.merchant_id===mid&&c.status!=='deleted');
  const ls=DB.links.filter(l=>l.merchant_id===mid);
  return {id:mid, name:merchant(mid).name, plan:merchant(mid).plan, status:merchant(mid).status, provider_notes:merchant(mid).provider_notes, trial_ends_at:merchant(mid).trial_ends_at, created_at:merchant(mid).created_at, updated_at:iso(now),
    customers_total:cs.length, customers_active:cs.filter(c=>c.status==='active').length, cards_active:cs.filter(c=>c.card_status==='active').length,
    stamps_total:cs.reduce((a,c)=>a+c.stamps_count,0), stamps_today:cs.reduce((a,c)=>a+c.stamps_count,0), redemptions_today:0, circle_events_today:0,
    links_sent:ls.filter(l=>l.sent_at).length, links_activated:ls.filter(l=>l.activated_at).length, branches_total:DB.branches.filter(b=>b.merchant_id===mid).length, last_activity:iso(now-36e5)};
}
function err(status,msg){ const e=new Error(msg); e.status=status; throw e; }
function normPhone(v){ if(!v)return null; let p=String(v).replace(/[\s\-().]/g,''); if(p.startsWith('00'))p='+'+p.slice(2); if(p.startsWith('05'))p='+966'+p.slice(1); else if(p.startsWith('966'))p='+'+p; else if(p.startsWith('5')&&p.length===9)p='+966'+p; if(!p.startsWith('+'))p='+'+p; return p; }
function searchMatch(c,q){ if(!q)return true; q=q.toLowerCase(); const dig=q.replace(/\D/g,''); let local=dig; if(local.startsWith('966'))local=local.slice(3); if(local.startsWith('0'))local=local.slice(1);
  return (c.first_name||'').toLowerCase().includes(q) || (c.phone||'').includes(q) || (c.email||'').toLowerCase().includes(q) || (dig.length>=7 && (c.phone||'').includes(local)); }

window.mockApi = async function(path, opts={}){
  await new Promise(r=>setTimeout(r,120)); // simulate latency
  const method=(opts.method||'GET').toUpperCase();
  const u=new URL(path, ORIGIN); const p=u.pathname; const q=u.searchParams;
  let body={}; if(opts.body){ try{ body=typeof opts.body==='string'?JSON.parse(opts.body):opts.body; }catch{ body={}; } }
  const M=p.match.bind(p);
  const LANG=window.__LANG||'ar'; const T=(ar,en)=>LANG==='en'?en:ar;

  if(p==='/api/health') return {ok:true,service:'basma-demo'};
  if(p==='/api/auth/login'&&method==='POST'){ const acc=CODES[String(body.code||'').trim()]; if(!acc)err(401,'رمز الدخول غير صحيح'); DB.session=Object.assign({},acc); return {role:acc.role, merchant:acc.role==='merchant'?pubMerchant(merchant(acc.merchant_id)):null, label:acc.label}; }
  if(p==='/api/auth/logout'&&method==='POST'){ DB.session=null; return {ok:true}; }
  if(p==='/api/auth/me'){ if(!DB.session)err(401,'unauthorized'); const s=DB.session; return {role:s.role,label:s.label,merchant:s.role==='merchant'?pubMerchant(merchant(s.merchant_id)):null,features:s.role==='merchant'?FEATURES[merchant(s.merchant_id).plan]:{}}; }

  if(p.startsWith('/api/merchant/')){
    if(!DB.session||DB.session.role!=='merchant')err(401,'unauthorized');
    const mid=DB.session.merchant_id; const m=merchant(mid); if(m.status==='suspended')err(403,'الحساب موقوف');
    if(p==='/api/merchant/analytics'){ const days=[...Array(14)].map((_,i)=>({date:iso(now-(13-i)*day).slice(0,10),stamps:0,redemptions:0})); const seed=[1,0,2,1,0,3,2,0,1,2,4,3,2,5]; days.forEach((d,i)=>{d.stamps=seed[i];d.redemptions=i%4===0?1:0;}); const cs=DB.customers.filter(c=>c.merchant_id===mid&&c.status!=='deleted'); const tiers={Silver:0,Gold:0,Platinum:0},sources={},statuses={}; cs.forEach(c=>{tiers[TIER_EN[c.tier]||'Silver']++;sources[c.source]=(sources[c.source]||0)+1;statuses[c.status]=(statuses[c.status]||0)+1;}); return {days,tiers,sources,statuses}; }
    if(p==='/api/merchant/overview'){ const st=stats(mid); const act=[{at:iso(now-36e5),kind:'stamp',text:T('ختم زيارة جديد','New visit stamp')},{at:iso(now-2*36e5),kind:'stamp',text:T('ختم زيارة جديد','New visit stamp')},{at:iso(now-5*36e5),kind:'link',text:T('تفعيل كارت عبر رابط','Card activated via link')},{at:iso(now-day),kind:'redeem',text:T('استبدال مكافأة: قهوة مجانية','Reward redeemed: free coffee')},{at:iso(now-2*day),kind:'link',text:T('فتح رابط الكارت','Card link opened')}];
      return {merchant:pubMerchant(m),stats:st,branches:DB.branches.filter(b=>b.merchant_id===mid),program:DB.program,campaigns:DB.campaigns.filter(c=>c.merchant_id===mid),features:FEATURES[m.plan],activity:act}; }
    if(p==='/api/merchant/customers'&&method==='GET'){ let rows=DB.customers.filter(c=>c.merchant_id===mid).map(dirRow);
      const search=q.get('search'); const status=q.get('status'); const tier=q.get('tier'); const branch=q.get('branch'); const source=q.get('source'); const sort=q.get('sort')||'created_desc';
      rows=rows.filter(c=>(!status||c.status===status)&&(!tier||c.tier===tier)&&(!branch||c.origin_branch_id===branch)&&(!source||c.source===source)&&searchMatch(c,search));
      const cmp={created_desc:(a,b)=>String(b.created_at).localeCompare(String(a.created_at)),name_asc:(a,b)=>String(a.first_name).localeCompare(String(b.first_name),'ar'),visits_desc:(a,b)=>String(b.last_visit_at||'').localeCompare(String(a.last_visit_at||'')),stamps_desc:(a,b)=>b.stamps_count-a.stamps_count}[sort];
      rows.sort(cmp||cmp.created_desc); const total=rows.length; const limit=Math.min(100,Math.max(5,Number(q.get('limit')||20))); const page=Math.max(1,Number(q.get('page')||1));
      return {rows:rows.slice((page-1)*limit,(page-1)*limit+limit),total,page,limit}; }
    if(p==='/api/merchant/customers'&&method==='POST'){ const fn=String(body.first_name||'').trim(); if(!fn)err(400,'الاسم مطلوب'); const phone=normPhone(body.phone); const email=body.email?String(body.email).toLowerCase():null;
      if(!phone&&!email&&!body.allow_no_contact)err(400,'أدخل جوالًا أو بريدًا'); if(phone&&DB.customers.some(c=>c.phone===phone&&c.status!=='deleted'))err(409,'العميل موجود بهذا الجوال');
      const c=seedCustomer({first_name:fn,phone,email,origin_branch_id:body.origin_branch_id||'b1',favorite_item:body.favorite_item||null,status:'invited',source:body.source||'manual',contact_consent:!!body.contact_consent,created_at:iso(now),last_visit_at:null,activated_at:null,stamps_count:0,lifetime_stamps:0});
      const l=seedLink(c,'ready',body.channel||'link'); l.created_at=iso(now); return {customer:Object.assign(dirRow(c),{link_url:ORIGIN+'/card/'+l.token}),link_url:ORIGIN+'/card/'+l.token}; }
    let mg=p.match(/^\/api\/merchant\/customers\/([^/]+)$/);
    if(mg&&method==='GET'){ const c=DB.customers.find(x=>x.id===mg[1]); if(!c)err(404,'العميل غير موجود'); return {customer:dirRow(c)}; }
    let mm=p.match(/^\/api\/merchant\/customers\/([^/]+)$/);
    if(mm&&(method==='PATCH'||method==='DELETE')){ const c=DB.customers.find(x=>x.id===mm[1]); if(!c)err(404,'العميل غير موجود');
      if(method==='DELETE'){ c.status='deleted'; DB.links.filter(l=>l.customer_id===c.id&&l.status==='active').forEach(l=>l.status='revoked'); c.card_status='deleted'; }
      else{ for(const k of ['first_name','favorite_item','birthday','status','source','origin_branch_id'])if(body[k]!==undefined)c[k]=body[k]||null; if(body.phone!==undefined)c.phone=normPhone(body.phone); if(body.email!==undefined)c.email=body.email?String(body.email).toLowerCase():null; for(const k of ['location_consent','contact_consent','push_consent'])if(body[k]!==undefined)c[k]=!!body[k]; }
      return {customer:dirRow(c)}; }
    mm=p.match(/^\/api\/merchant\/customers\/([^/]+)\/card-link$/);
    if(mm&&method==='POST'){ const c=DB.customers.find(x=>x.id===mm[1]); if(!c)err(404,'العميل غير موجود'); DB.links.filter(l=>l.customer_id===c.id&&l.status==='active').forEach(l=>l.status='revoked'); const l=seedLink(c,'ready','link'); l.created_at=iso(now); return {link_url:ORIGIN+'/card/'+l.token,link:l}; }
    mm=p.match(/^\/api\/merchant\/card-links\/([^/]+)\/(sent|revoke)$/);
    if(mm&&method==='POST'){ const l=DB.links.find(x=>x.id===mm[1]); if(!l)err(404,'الرابط غير موجود'); if(mm[2]==='sent'){l.sent_at=iso(now);l.channel=body.channel||'link';}else l.status='revoked'; return {link:l,link_url:l.status==='active'?ORIGIN+'/card/'+l.token:null}; }
    if(p==='/api/merchant/stamps'&&method==='POST'){ const c=DB.customers.find(x=>x.id===body.customer_id); if(!c)err(404,'لا يوجد كارت'); if(c.status==='deleted'||c.status==='blocked')err(400,'الكارت غير نشط'); const ik=body.idempotency_key?('m1:'+body.idempotency_key):null; if(ik&&IDEM.has(ik))return {ok:true,duplicate:true,customer:dirRow(c)}; if(ik)IDEM.add(ik); c.stamps_count++; c.lifetime_stamps++; c.last_visit_at=iso(now); if(c.status==='invited'){c.status='active';c.activated_at=iso(now);} if(c.lifetime_stamps>=60)c.tier='بلاتينية';else if(c.lifetime_stamps>=25)c.tier='ذهبية'; return {ok:true,duplicate:false,customer:dirRow(c)}; }
    if(p==='/api/merchant/redemptions'&&method==='POST'){ const c=DB.customers.find(x=>x.id===body.customer_id); if(!c)err(404,'لا يوجد كارت'); const ik=body.idempotency_key?('m1:'+body.idempotency_key):null; if(ik&&IDEM.has(ik))return {ok:true,duplicate:true,customer:dirRow(c)}; if(c.stamps_count<DB.program.stamps_required)err(400,'الأختام غير مكتملة'); if(ik)IDEM.add(ik); c.stamps_count=0; return {ok:true,duplicate:false,customer:dirRow(c)}; }
    if(p==='/api/merchant/settings'){ return {merchant:pubMerchant(m),branches:DB.branches.filter(b=>b.merchant_id===mid),program:DB.program,campaigns:DB.campaigns.filter(c=>c.merchant_id===mid),features:FEATURES[m.plan]}; }
    mm=p.match(/^\/api\/merchant\/branches\/([^/]+)$/);
    if(mm&&method==='PUT'){ const b=DB.branches.find(x=>x.id===mm[1]); if(!b)err(404,'الفرع غير موجود'); for(const k of ['name','city','circle_message','join_slug'])if(body[k]!==undefined)b[k]=String(body[k]).trim(); for(const k of ['radius_m','weekly_cap'])if(body[k]!==undefined)b[k]=Number(body[k]); for(const k of ['quiet_hours','join_enabled','active'])if(body[k]!==undefined)b[k]=!!body[k]; if(b.join_slug&&!/^[a-z0-9-]{4,40}$/.test(b.join_slug))err(400,'الرابط المخصص: أحرف إنجليزية صغيرة وأرقام وشرطات فقط'); return {branch:b,join_url:ORIGIN+'/join/'+b.join_slug}; }
    if(p==='/api/merchant/program'&&method==='PUT'){ if(body.name!==undefined)DB.program.name=String(body.name); if(body.reward_text!==undefined)DB.program.reward_text=String(body.reward_text); if(body.stamps_required!==undefined){const n=Number(body.stamps_required); if(n<3||n>20)err(400,'عدد الأختام بين 3 و20'); DB.program.stamps_required=n;} return {program:DB.program}; }
    mm=p.match(/^\/api\/merchant\/campaigns\/([^/]+)$/);
    if(mm&&method==='PUT'){ if(!FEATURES[m.plan].campaigns)err(403,'المناسبات متاحة في باقة إبداع فأعلى'); const c=DB.campaigns.find(x=>x.id===mm[1]); if(!c)err(404,'الحملة غير موجودة'); if(body.active!==undefined)c.active=!!body.active; if(body.message_template!==undefined)c.message_template=String(body.message_template); return {campaign:c}; }
    err(404,'not_found');
  }

  if(p.startsWith('/api/provider/')){
    if(!DB.session||DB.session.role!=='provider')err(401,'unauthorized');
    if(p==='/api/provider/overview'){ const ms=DB.merchants.map(m=>stats(m.id)); const totals={merchants:ms.length,active:ms.filter(x=>x.status==='active').length,trial:ms.filter(x=>x.status==='trial').length,suspended:ms.filter(x=>x.status==='suspended').length,customers:ms.reduce((a,x)=>a+x.customers_total,0),cards:ms.reduce((a,x)=>a+x.cards_active,0),stamps_today:ms.reduce((a,x)=>a+x.stamps_today,0),links_activated:ms.reduce((a,x)=>a+x.links_activated,0)}; const plans={}; ms.forEach(x=>plans[x.plan]=(plans[x.plan]||0)+1); return {totals,plans,merchants:ms}; }
    if(p==='/api/provider/merchants'&&method==='GET'){ let rows=DB.merchants.map(m=>stats(m.id)); const search=q.get('search'),status=q.get('status'),plan=q.get('plan'); rows=rows.filter(x=>(!status||x.status===status)&&(!plan||x.plan===plan)&&(!search||x.name.includes(search))); return {rows}; }
    if(p==='/api/provider/merchants'&&method==='POST'){ const name=String(body.name||'').trim(); if(!name)err(400,'اسم التاجر مطلوب'); const id=uid('m'); const m={id,name,plan:['seed','athar','ibdaa','chains'].includes(body.plan)?body.plan:'seed',status:'trial',provider_notes:body.provider_notes||null,trial_ends_at:iso(now+14*day),created_at:iso(now),phone:body.phone||null,commercial_reg:body.commercial_reg||null}; DB.merchants.push(m); const b={id:uid('b'),merchant_id:id,name:body.branch_name||'الفرع الرئيسي',city:body.city||'الدمام',lat:Number(body.lat||26.4367),lng:Number(body.lng||50.1030),radius_m:120,circle_message:'بصمتك ناقصة ختم ☕',quiet_hours:true,weekly_cap:1,active:true,join_slug:hex(10),join_enabled:true}; DB.branches.push(b); const code='basma-merchant-'+b64url(22); CODES[code]={role:'merchant',merchant_id:id,label:name}; return {merchant:m,branch:b,access_code:code,join_url:ORIGIN+'/join/'+b.join_slug}; }
    let mm=p.match(/^\/api\/provider\/merchants\/([^/]+)$/);
    if(mm&&method==='PATCH'){ const m=merchant(mm[1]); if(!m)err(404,'التاجر غير موجود'); for(const k of ['name','phone','commercial_reg','provider_notes'])if(body[k]!==undefined)m[k]=body[k]||null; if(body.plan!==undefined)m.plan=body.plan; if(body.status!==undefined)m.status=body.status; return {merchant:m}; }
    mm=p.match(/^\/api\/provider\/merchants\/([^/]+)\/access-code$/);
    if(mm&&method==='POST'){ const code='basma-merchant-'+b64url(22); CODES[code]={role:'merchant',merchant_id:mm[1],label:merchant(mm[1]).name}; return {access_code:code}; }
    mm=p.match(/^\/api\/provider\/merchants\/([^/]+)\/customers$/);
    if(mm){ return {rows:DB.customers.filter(c=>c.merchant_id===mm[1]&&c.status!=='deleted').map(dirRow)}; }
    err(404,'not_found');
  }

  if(p.startsWith('/api/customer/')){
    if(p==='/api/customer/otp/request'&&method==='POST'){ const phone=normPhone(body.phone); if(!phone)err(400,'رقم الجوال غير صالح'); const code=String(Math.floor(Math.random()*1000000)).padStart(6,'0'); OTPS[phone]={code,exp:now+600000,attempts:0}; return {ok:true,expires_in:600,dev_code:code,delivery:'dev'}; }
    if(p==='/api/customer/otp/verify'&&method==='POST'){ const phone=normPhone(body.phone); const code=String(body.code||'').trim(); const o=OTPS[phone]; if(!o)err(400,'اطلب رمزًا أولًا'); if(o.code!==code){o.attempts++;err(401,'الرمز غير صحيح');} custSession=phone; return {ok:true,phone}; }
    if(p==='/api/customer/logout'&&method==='POST'){ custSession=null; return {ok:true}; }
    if(p==='/api/customer/me'||p==='/api/customer/cards'){ if(!custSession)err(401,'unauthorized'); const cards=DB.customers.filter(c=>c.phone===custSession&&c.status!=='deleted'&&c.card_status!=='deleted').map(c=>({customer_id:c.id,phone:c.phone,first_name:c.first_name,customer_status:c.status,location_consent:c.location_consent,contact_consent:c.contact_consent,merchant_id:c.merchant_id,merchant_name:merchant(c.merchant_id).name,merchant_status:merchant(c.merchant_id).status,card_id:c.card_id,stamps_count:c.stamps_count,lifetime_stamps:c.lifetime_stamps,tier:c.tier,card_status:c.card_status,program_name:DB.program.name,stamps_required:DB.program.stamps_required,reward_text:DB.program.reward_text,branch_name:branchName(c.origin_branch_id),branch_city:(DB.branches.find(b=>b.id===c.origin_branch_id)||{}).city||null,card_updated_at:iso(now)})); return {phone:custSession,name:(cards[0]&&cards[0].first_name)||null,cards}; }
    let cm=p.match(/^\/api\/customer\/card\/([^/]+)\/(consent|activate)$/);
    if(cm&&method==='POST'){ if(!custSession)err(401,'unauthorized'); const c=DB.customers.find(x=>x.card_id===cm[1]&&x.phone===custSession); if(!c)err(404,'الكارت غير موجود'); if(cm[2]==='consent'){c.location_consent=!!body.location_consent;c.push_consent=!!body.location_consent;c.contact_consent=!!body.contact_consent;}else{c.status='active';c.activated_at=iso(now);c.card_status='active';} return {ok:true}; }
    cm=p.match(/^\/api\/customer\/card\/([^/]+)$/);
    if(cm&&method==='GET'){ if(!custSession)err(401,'unauthorized'); const c=DB.customers.find(x=>x.card_id===cm[1]&&x.phone===custSession); if(!c)err(404,'الكارت غير موجود'); const card={customer_id:c.id,phone:c.phone,first_name:c.first_name,customer_status:c.status,location_consent:c.location_consent,contact_consent:c.contact_consent,merchant_name:merchant(c.merchant_id).name,card_id:c.card_id,stamps_count:c.stamps_count,lifetime_stamps:c.lifetime_stamps,tier:c.tier,card_status:c.card_status,stamps_required:DB.program.stamps_required,reward_text:DB.program.reward_text,branch_name:branchName(c.origin_branch_id),branch_city:(DB.branches.find(b=>b.id===c.origin_branch_id)||{}).city||null}; const timeline=[{at:iso(now-2*day),kind:'stamp',source:'qr'},{at:iso(now-5*day),kind:'stamp',source:'manual'},{at:iso(now-9*day),kind:'redeem',text:DB.program.reward_text}].slice(0,Math.max(1,c.stamps_count)); return {card,timeline}; }
    err(404,'not_found');
  }

  let mm=p.match(/^\/api\/public\/join\/([^/]+)$/);
  if(mm){ const b=DB.branches.find(x=>x.join_slug===mm[1]&&x.join_enabled); if(!b)err(404,'رابط التسجيل غير متاح'); const m=merchant(b.merchant_id);
    if(method==='GET')return {merchant:pubMerchant(m),branch:{id:b.id,name:b.name,city:b.city,circle_message:b.circle_message},program:DB.program};
    const fn=String(body.first_name||'').trim(); if(!fn)err(400,'الاسم مطلوب'); const phone=normPhone(body.phone); const email=body.email?String(body.email).toLowerCase():null; if(!phone&&!email)err(400,'أدخل جوالًا أو بريدًا');
    let c=DB.customers.find(x=>x.merchant_id===m.id&&((phone&&x.phone===phone)||(email&&x.email===email)));
    if(!c)c=seedCustomer({merchant_id:m.id,first_name:fn,phone,email,origin_branch_id:b.id,source:'self_signup',status:'invited',location_consent:!!body.location_consent,contact_consent:!!body.contact_consent,created_at:iso(now),last_visit_at:null,activated_at:null,stamps_count:0,lifetime_stamps:0});
    DB.links.filter(l=>l.customer_id===c.id&&l.status==='active').forEach(l=>l.status='revoked'); const l=seedLink(c,'ready','self_signup'); l.created_at=iso(now);
    return {redirect:'/card/'+l.token,link_url:ORIGIN+'/card/'+l.token}; }
  mm=p.match(/^\/api\/public\/card\/([a-f0-9]{32})(?:\/(activate|consent))?$/);
  if(mm){ const l=DB.links.find(x=>x.token===mm[1]); if(!l)err(404,'الرابط غير موجود'); if(l.status!=='active')err(410,l.status==='revoked'?'تم إلغاء هذا الرابط':'انتهت صلاحية الرابط'); const c=DB.customers.find(x=>x.id===l.customer_id); const m=merchant(l.merchant_id); const b=DB.branches.find(x=>x.id===(l.branch_id||c.origin_branch_id));
    if(method==='GET'){ if(!l.opened_at)l.opened_at=iso(now); return {merchant:pubMerchant(m),customer:{first_name:c.first_name,status:c.status,location_consent:c.location_consent,contact_consent:c.contact_consent},card:{stamps_count:c.stamps_count,stamps_required:DB.program.stamps_required,reward_text:DB.program.reward_text,tier:c.tier,lifetime_stamps:c.lifetime_stamps},branch:b?{name:b.name,city:b.city,circle_message:b.circle_message}:null,activated:!!l.activated_at}; }
    if(method==='POST'&&mm[2]==='activate'){ l.activated_at=iso(now); c.status='active'; c.activated_at=iso(now); c.card_status='active'; return {ok:true}; }
    if(method==='POST'&&mm[2]==='consent'){ c.location_consent=!!body.location_consent; c.push_consent=!!body.location_consent; c.contact_consent=!!body.contact_consent; return {ok:true}; }
  }
  err(404,'not_found');
};
window.__demoReset = () => location.reload();
})();
