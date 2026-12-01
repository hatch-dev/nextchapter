/* Phones and tablets scroll inside <body>, which starts under the header (see the end of the
   stylesheet), so the window no longer scrolls; send window.scrollTo/scrollBy to the body while
   that layout is on (1 Dec 2026). */
(function(){if(window.__leadersBodyScroll)return;window.__leadersBodyScroll=true;
function bodyScrolls(){try{return getComputedStyle(document.body).position==='fixed'}catch(e){return false}}
var to=window.scrollTo,by=window.scrollBy;
window.scrollTo=function(a,b){if(!bodyScrolls())return to.apply(window,arguments);if(a&&typeof a==='object')document.body.scrollTo(a);else document.body.scrollTo(+a||0,+b||0)};
window.scrollBy=function(a,b){if(!bodyScrolls())return by.apply(window,arguments);if(a&&typeof a==='object')document.body.scrollBy(a);else document.body.scrollBy(+a||0,+b||0)};})();

/* ═══════════════════════════════════════════════════════════════
   CLAUDE API ENDPOINT
   ─────────────────────────────────────────────────────────────
   Default: direct to Anthropic. Works inside Anthropic's hosted
   environment (Claude Artifacts), which injects the API key and
   handles CORS automatically.

   For self-hosted deployment (your own server, faisalhoque.com,
   any static host), point this at your proxy that holds the API
   key server-side. See /proxy/server.js for a minimal Express
   example, or /proxy/cloudflare-worker.js for serverless.
   A browser-held API key is unacceptable in production.

   Example for a proxied deployment:
     var CLAUDE_API_URL = '/api/claude';
     // or
     var CLAUDE_API_URL = 'https://your-proxy.example.com/claude';
   ═══════════════════════════════════════════════════════════════ */
var CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages';
var SK='dl-v9',CATS=['Career','Strategy','Investment','Team/People','Product','Personal','Other'];

/* ============================================================
   STORE \u2014 the persistence adapter (ported from the deployed
   Executive Readiness Store, July 28: the enterprise pattern in
   single-user form, per Paul's ruling \u2014 one architecture, with
   localStorage as the stand-in behind the seam).
   THE one place to repoint data to a server. Wholesale blob write
   today (localStorage has no partial write); the discrete ops
   (patch / setPath / removeRec) are the server-shaped write
   vocabulary the dev team reroutes onto (a PATCH per record).
   DL adaptations from the ER original (four, documented):
   (1) org \u2192 user: records key off the signed-in identity
       (currentUserId = normalized lowercase username);
   (2) no org list / roster / admin surfaces (single-user module);
   (3) `decisions` is an id-keyed ARRAY, so mergeDirtyInto overlays
       array records by .id;
   (4) legacy adoption: the first identity adoption migrates the
       pre-per-user blob (dl-v9) into the user record.
   ============================================================ */
var STORE_ENDPOINT=''; // '' = device-local (shipped). Dev team: set to the data service base URL.
var currentUserId=null,bootUserData=null;
var Store=(function(){
/* -- ADAPTER: the one place to repoint to a server -- */
function rawGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
function rawSet(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}}
function rawDel(k){try{localStorage.removeItem(k)}catch(e){}}
function readJSON(k,f){var s=rawGet(k);if(s==null)return f;try{return JSON.parse(s)}catch(e){return f}}
function writeJSON(k,v){return rawSet(k,JSON.stringify(v))}
/* -- keys (one source of truth) -- */
var LEGACY_KEY=SK; /* the pre-per-user blob ('dl-v9') */
function userKey(u){return 'dl-data::'+u}
function revKey(u){return 'dl-rev::'+u}
function prefKey(name){return 'dl-'+name}
/* -- revisioned writes (server optimistic concurrency; ER pattern) --
   Every persisted blob carries schemaVersion and a monotonic rev. The
   local store never rejects a write; the server enforces optimistic
   concurrency: PUT {baseRev, blob} \u2192 200 {rev: baseRev+1} when its
   stored rev === baseRev, else 409 {stale:true, rev} \u2013 and on a 409
   the server adapter calls handleStaleWrite() below. revKey mirrors
   the blob's rev in a tiny record so change-polling never parses the
   whole blob (server equivalent: GET /user/{id}/rev). */
var SCHEMA_VERSION=1;
function userRev(u){var v=parseInt(rawGet(revKey(u)),10);return isNaN(v)?0:v}
function readUser(u){return u?readJSON(userKey(u),null):null}
function userRaw(u){return u?rawGet(userKey(u)):null}
function writeUser(u,obj){
if(!u)return false;
if(obj&&typeof obj==='object'){obj.schemaVersion=SCHEMA_VERSION;obj.rev=(obj.rev||0)+1}
var okW=writeJSON(userKey(u),obj);
if(okW&&obj)rawSet(revKey(u),String(obj.rev||0));
return okW;
}
function removeUser(u){rawDel(userKey(u));rawDel(revKey(u))}
/* -- discrete write vocabulary (server-shaped; reroute targets) --
   Local impl mutates the active replica `data`, then persists it whole;
   a server maps each call to a PATCH on one record. The dirty set means
   'changed since the last successful sync': the server adapter clears it
   on every 200 (locally it is scaffolding and accumulates). */
var _dirty={};
function recKey(collection,id){return collection+(id==null?'':('::'+id))}
function persistActive(){if(currentUserId)writeUser(currentUserId,data)}
function commit(collection,id){_dirty[recKey(collection,id)]=true;persistActive()}
function patch(collection,id,fields){
if(!data[collection])data[collection]={};
var rec=(id==null)?data[collection]:(data[collection][id]||(data[collection][id]={}));
for(var k in fields){if(Object.prototype.hasOwnProperty.call(fields,k))rec[k]=fields[k]}
commit(collection,id);
}
function setPath(path,value){
var parts=(''+path).split('.'),o=data,i;
for(i=0;i<parts.length-1;i++){if(o[parts[i]]==null||typeof o[parts[i]]!=='object')o[parts[i]]={};o=o[parts[i]]}
o[parts[parts.length-1]]=value;commit(parts[0],parts.length>1?parts[1]:null);
}
function removeRec(collection,id){if(data[collection])delete data[collection][id];commit(collection,id)}
/* -- stale-write recovery: re-pull, overlay the local dirty records onto
   the fresh blob, persist, clear the dirty set. Unreachable in local mode
   (the local store never rejects a write); the server adapter calls it on
   a 409. Record-level last-writer-wins \u2013 optimize only if contention
   demands. -- */
function mergeDirtyInto(fresh,local,dirtyKeys){
(dirtyKeys||[]).forEach(function(k){
var i=k.indexOf('::');
if(i<0){fresh[k]=local[k]}
else{var col=k.slice(0,i),id=k.slice(i+2);
if(Array.isArray(local[col])){ /* DL adaptation (3): array records by .id */
if(!Array.isArray(fresh[col]))fresh[col]=[];
var rec=null,a,b;for(a=0;a<local[col].length;a++)if(String(local[col][a]&&local[col][a].id)===id){rec=local[col][a];break}
if(rec){var hit=-1;for(b=0;b<fresh[col].length;b++)if(String(fresh[col][b]&&fresh[col][b].id)===id){hit=b;break}
if(hit>=0)fresh[col][hit]=rec;else fresh[col].push(rec)}
}else{
if(!fresh[col]||typeof fresh[col]!=='object')fresh[col]={};
fresh[col][id]=(local[col]||{})[id];
}}
});
return fresh;
}
function handleStaleWrite(u){
var fresh=readUser(u);if(!fresh)return false;
mergeDirtyInto(fresh,data,Object.keys(_dirty));
data=fresh;
var okW=writeUser(u,data);
if(okW)_dirty={};
try{render()}catch(e){}
return okW;
}
/* -- multi-tab machinery (same user, two tabs; a server build pushes the
   same nudge over its channel and keeps this polling as the fallback.
   Cheap: compares the mirrored rev record, never the blob). Focus capture
   keeps a user typing mid-refresh typing. -- */
function captureFocus(){
try{var a=document.activeElement;
if(!a||!a.id||!('value' in a))return null;
return {id:a.id,value:a.value,
s:(typeof a.selectionStart==='number')?a.selectionStart:null,
e:(typeof a.selectionEnd==='number')?a.selectionEnd:null};
}catch(e){return null}
}
function restoreFocus(f){
try{if(!f)return;var el=document.getElementById(f.id);if(!el)return;
el.value=f.value;el.focus();
if(f.s!=null&&el.setSelectionRange)el.setSelectionRange(f.s,f.e==null?f.s:f.e);
}catch(e){}
}
function refreshUser(){
if(!currentUserId)return false;
if(userRev(currentUserId)<=((data&&data.rev)||0))return false;
var f=captureFocus();
loadData();
try{render()}catch(e){}
restoreFocus(f);
return true;
}
var CHANGE_POLL_MS=5000;
function checkRemote(){try{
if(!currentUserId)return false;
if(userRev(currentUserId)>((data&&data.rev)||0))return refreshUser();
}catch(e){}return false}
function startChangeSignal(){
try{window.addEventListener('storage',function(ev){try{if(ev&&currentUserId&&(ev.key===userKey(currentUserId)||ev.key===revKey(currentUserId)))checkRemote()}catch(e){}})}catch(e){}
try{setInterval(function(){try{if(typeof document!=='undefined'&&document.hidden)return}catch(e){}checkRemote()},CHANGE_POLL_MS)}catch(e){}
}
/* -- legacy adoption (DL adaptation 4): on the first identity adoption the
   pre-per-user blob becomes the user's record; the legacy key is left in
   place untouched as a safety copy. -- */
function migrateLegacy(u){
if(!u)return false;
if(userRaw(u)!==null)return false;
var s=rawGet(LEGACY_KEY);if(s==null)return false;
try{var d=JSON.parse(s);writeUser(u,d);return true}catch(e){return false}
}
/* -- boot readiness (async seam). Local mode: cb fires synchronously in
   the same tick (the harness depends on this) and boot is the shipped
   behavior unchanged. Server mode: warm an in-memory cache here \u2013 the
   user blob and its rev, the remember record \u2013 then fire cb; every
   synchronous Store getter serves from that warm cache afterward, so no
   other call site changes. Device prefs (getPref/setPref) stay on
   localStorage in every mode and may be read at eval time. -- */
function ready(cb){cb()}
return {raw:{get:rawGet,set:rawSet,del:rawDel},
userKey:userKey,readUser:readUser,userRaw:userRaw,writeUser:writeUser,removeUser:removeUser,userRev:userRev,
patch:patch,setPath:setPath,removeRec:removeRec,commit:commit,persistActive:persistActive,
dirtyRecords:function(){return Object.keys(_dirty)},clearDirty:function(){_dirty={}},
mergeDirtyInto:mergeDirtyInto,handleStaleWrite:handleStaleWrite,
refreshUser:refreshUser,checkRemote:checkRemote,startChangeSignal:startChangeSignal,ready:ready,
migrateLegacy:migrateLegacy,schemaVersion:function(){return SCHEMA_VERSION},
getPref:function(name,f){var v=rawGet(prefKey(name));return v==null?f:v},
setPref:function(name,v){rawSet(prefKey(name),v)}};
})();


var FLOW_SECTIONS=[
{id:'problem',label:'The Problem',icon:'\u25CE',fields:['options']},
{id:'thecase',label:'The Case',icon:'\u2696',fields:['caseFor','caseAgainst','friendTest']},
{id:'biascheck',label:'Bias Check',icon:'\u2298',fields:['confirmation','sunkCost','anchoring']},
{id:'stress',label:'Stress Test',icon:'\u26A0',fields:['wwhbt','premortem','earlyWarning']},
{id:'provisional',label:'Provisional Decision',icon:'\u25C6',fields:['provisional']},
{id:'challenge',label:'The Challenge',icon:'\u2726',fields:['challengeResponse']},
{id:'final',label:'Final Call',icon:'\u25C7',fields:['finalCall']},
{id:'debrief',label:'Debrief',icon:'\u25C8',fields:['debriefKnow','debriefSurprise','debriefNextTime']}
];

var PARTS=[
{id:'p1',num:'I',name:'The Frame',sub:'See the decision before you solve it',color:'#2D5A8E',video:null,sections:['problem']},
{id:'p2',num:'II',name:'The Examination',sub:'Test the thinking before you trust it',color:'#E8621A',video:null,sections:['thecase','biascheck','stress']},
{id:'p3',num:'III',name:'The Call',sub:'Decide, defend it, close the loop',color:'#1B6B5A',video:null,sections:['provisional','challenge','final','debrief']}
];
function partOf(secId){for(var i=0;i<PARTS.length;i++){if(PARTS[i].sections.indexOf(secId)>=0)return PARTS[i]}return null}

var ARTICLES=[
{title:'When Doing Gets Easy, Deciding Gets Difficult',date:'Dec 2025',url:'https://www.psychologytoday.com/us/blog/code-conscience/202512/when-doing-gets-easy-deciding-gets-difficult',desc:'As AI makes tasks effortless, the real strain shifts inward \u2014 toward judgment, priorities, and the quiet psychological work of leading yourself.',tag:'Anchor Article'},
{title:'Are You Accepting Reality \u2014 Or Just Putting Up With It?',date:'Feb 2026',url:'https://www.psychologytoday.com/us/blog/code-conscience/202602/are-you-accepting-reality-or-just-putting-up-with-it',desc:'Problems compound in the dark. What you won\u2019t look at keeps growing while you wait.',tag:'Anchor Article'},
{title:'Stop Outsourcing Your Brain',date:'Sep 2025',url:'https://www.psychologytoday.com/us/blog/code-conscience/202509/stop-outsourcing-your-brain',desc:'AI doesn\u2019t create expertise; it amplifies it. Mastery is earned through practice, persistence, and embracing the struggle.',tag:'Critical Thinking'},
{title:'When Everyone Agrees, Nobody Sees',date:'Feb 2026',url:'https://www.psychologytoday.com/us/blog/code-conscience/202602/when-everyone-agrees-nobody-sees',desc:'Cognitive diversity isn\u2019t about ideology. Strip it away and you get increasingly confident blindness.',tag:'Bias & Groupthink'},
{title:'7 Things You Can Do to Thrive in 2026',date:'Dec 2025',url:'https://www.psychologytoday.com/us/blog/code-conscience/202512/7-things-you-can-do-to-thrive-in-2026',desc:'Build resilience through slow thinking, embrace contradictions, and protect your humanity.',tag:'Resilience'},
{title:'The Data Within',date:'Nov 2025',url:'https://www.psychologytoday.com/us/blog/code-conscience/202511/the-data-within',desc:'Algorithms can\u2019t read your inner signals. Trusting your gut means knowing when your feelings are the crucial missing data point.',tag:'Intuition'}
],BOOKS=[
{title:'TRANSCEND',author:'Faisal Hoque',url:'https://www.amazon.com/dp/B0DGF7T8QG',desc:'USA Today and LA Times bestseller. The OPEN and CARE frameworks in full, with the thinking behind them.'},
{title:'Reimagining Government',author:'Hoque, Nelson & Davenport',url:'https://www.amazon.com/Reimagining-Government-Achieving-Promise-AI/dp/B0FLDZHCR5',desc:'AI transformation for the public sector. Develops the step-by-step portfolio management approach in depth.'},
{title:'REINVENT',author:'Faisal Hoque',url:'https://www.amazon.com/dp/B0BWSD8HPK',desc:'#1 Wall Street Journal bestseller, published in association with IMD. How organizations navigate continuous business transformation in a hyperdigital era.'},
{title:'Everything Connects',author:'Faisal Hoque',url:'https://www.amazon.com/dp/1639080201',desc:'#2 Wall Street Journal and USA Today bestseller. Cultivating mindfulness, creativity, and innovation as the foundations of long-term value.'}
];

var data={decisions:[]},currentPage='home',activeId=null,currentTab='problem',currentModal=null;
function $(id){return document.getElementById(id)}
function uid(){return Math.random().toString(36).slice(2,10)}
function fmt(d){return new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}
function daysSince(d){return Math.round((Date.now()-d)/86400000)}
function esc(s){if(!s)return'';var d=document.createElement('div');d.textContent=s;return d.innerHTML}
/* Identity chip (ER conformance, ruled July 29). orgInitials + userAv ported verbatim from the ER donor (luminance text + 28px default, ER \u00A75A.10, ruled July 16). */
function orgInitials(name){var p=(name||'').trim().split(/\s+/).filter(Boolean);if(!p.length)return '?';return (p[0].charAt(0)+(p.length>1?p[p.length-1].charAt(0):'')).toUpperCase();}
function userAv(u,size){var s=size||28;var txt=(function(){var h=(u.color||'#888888').replace('#','');var r=parseInt(h.substr(0,2),16),g=parseInt(h.substr(2,2),16),b=parseInt(h.substr(4,2),16);return (0.299*r+0.587*g+0.114*b)>140?'#1A1612':'#fff';})();return'<div title="'+esc(u.name)+'" style="width:'+s+'px;height:'+s+'px;border-radius:'+s/2+'px;background:'+(u.color||'#888888')+';color:'+txt+';display:inline-flex;align-items:center;justify-content:center;font-size:'+(s*.38)+'px;font-weight:700;flex-shrink:0;letter-spacing:0">'+esc(u.initials)+'</div>'}
function navUserChip(){if(!authSignedIn||!currentUserId)return'';var a=null;try{var L=JSON.parse(localStorage.getItem('dl-accounts')||'[]');for(var i=0;i<L.length;i++){if(((L[i].username||'')+'').trim().toLowerCase()===((currentUserId||'')+'').trim().toLowerCase())a=L[i]}}catch(e){}
var nm=(a&&a.name)||currentUserId||'';
return '<div class="nav-user-chip" onclick="signOut()" title="Click to sign out">'+userAv({name:nm,initials:orgInitials(nm),color:'#4E7FA6'},26)+'<div class="nav-user-name">'+esc(nm.split(' ')[0])+'</div></div>'}
/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
   AUTH \u2014 identity & credential adapter (single-user)
   \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
   The one place to repoint sign-in and session state to a server.
   AUTH_ENDPOINT is a source constant (gov-cloud rule: no runtime
   remote configuration). '' = device-local credentials \u2013 the shipped
   behavior: the single account record lives in localStorage ('dl-auth'),
   the remember flag in 'dl-remember', sessions in page state.

   Verification calls are CALLBACK-shaped. In local mode the callback
   fires synchronously in the same tick (the harness depends on this);
   a server implementation fires it from its fetch handler. Call sites
   are written for either timing, so swapping the internals needs no
   second surgery. Server contract: see the production dev doc. */
var AUTH_ENDPOINT=''; // '' = device-local (shipped). Dev team: set to the auth service base URL.
var authSignedIn=false;
var Auth=(function(){
/* -- accounts list (July 28: the enterprise gate in single-user form \u2014 sign in
   OR create a new account; the ER org-list grammar, one account per person).
   The legacy single record ('dl-auth') adopts into the list once and stays in
   place as a safety copy. -- */
function accounts(){try{var s=localStorage.getItem('dl-accounts');return s?JSON.parse(s):[]}catch(e){return []}}
function setAccounts(list){try{localStorage.setItem('dl-accounts',JSON.stringify(list))}catch(e){}}
(function migrateAuthLegacy(){try{if(accounts().length)return;var s=localStorage.getItem('dl-auth');if(!s)return;var a=JSON.parse(s);if(a&&a.username)setAccounts([{id:'acct_legacy',name:a.name||'',username:a.username,email:a.email||'',pin:a.pin,createdAt:a.createdAt||Date.now()}])}catch(e){}})();
function findAccount(username){username=((username||'')+'').trim().toLowerCase();var l=accounts();for(var i=0;i<l.length;i++){if(((l[i].username||'')+'').trim().toLowerCase()===username)return l[i]}return null}
function hasAccount(){return accounts().length>0}
function account(){var l=accounts();return l.length?l[0]:null}
/* -- first-run account creation: username + PIN (minimum 4 characters) -- */
function createAccount(profile,pin,cb){
var p=(profile&&typeof profile==='object')?profile:{username:profile};
if(!AUTH_ENDPOINT){
var username=((p.username||'')+'').trim();pin=((pin||'')+'').trim();
if(!username)return cb({ok:false,reason:'no-user'});
if(pin.length<4)return cb({ok:false,reason:'weak'});
if(findAccount(username))return cb({ok:false,reason:'dup-user'});
var list=accounts();
list.push({id:'acct_'+Math.random().toString(36).slice(2,9),name:((p.name||'')+'').trim(),username:username,email:((p.email||'')+'').trim(),pin:pin,createdAt:Date.now()});
setAccounts(list);
return cb({ok:true});
}
try{
fetch(AUTH_ENDPOINT+'/account',{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({username:p.username,passcode:pin,name:p.name||'',email:p.email||''})})
.then(function(r){return r.json()}).then(function(res){cb(res||{ok:false,reason:'network'})})
.catch(function(){cb({ok:false,reason:'network'})});
}catch(e){cb({ok:false,reason:'network'})}
}
/* -- sign-in: username + PIN against the device account (local mode) -- */
function signIn(username,pin,cb){
if(!AUTH_ENDPOINT){
if(!accounts().length)return cb({ok:false,reason:'no-account'});
pin=((pin||'')+'').trim();
var a=findAccount(username);
if(!a)return cb({ok:false,reason:'no-user'});
if(pin===''||pin!==((a.pin||'')+''))return cb({ok:false,reason:'bad-pin'});
return cb({ok:true});
}
try{
fetch(AUTH_ENDPOINT+'/session',{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({username:username,passcode:pin})})
.then(function(r){return r.json()}).then(function(res){cb(res||{ok:false,reason:'network'})})
.catch(function(){cb({ok:false,reason:'network'})});
}catch(e){cb({ok:false,reason:'network'})}
}
/* -- session state (client-held; a server build keeps its token here too) -- */
function setSession(on){authSignedIn=!!on}
function clearSession(){authSignedIn=false;try{localStorage.removeItem('dl-remember')}catch(e){}}
function setRemember(usernameOrNull){try{if(usernameOrNull)localStorage.setItem('dl-remember',JSON.stringify({username:((usernameOrNull+'').trim().toLowerCase())}));else localStorage.removeItem('dl-remember')}catch(e){}}
function rememberedUser(){try{var s=localStorage.getItem('dl-remember');if(!s)return null;if(s==='1'){var a=account();return a?(((a.username||'')+'').trim().toLowerCase()):null}var o=JSON.parse(s);return (o&&o.username)||null}catch(e){return null}}
function remembered(){return !!rememberedUser()}
return {hasAccount:hasAccount,account:account,accounts:accounts,findAccount:findAccount,createAccount:createAccount,signIn:signIn,
setSession:setSession,clearSession:clearSession,setRemember:setRemember,remembered:remembered,rememberedUser:rememberedUser};
})();
/* Identity adoption (July 28 per-user store ruling): resolve the signed-in
   username to the store key and boot that user's data. Called from both
   doEntry success paths and the remembered-session boot restore. */
function dlAdoptIdentity(username){currentUserId=(((username||'')+'').trim().toLowerCase())||null;assessRetakeBuf=null;assessGhostSel={};/* F-4/C + compare selection: neither survives identity adoption */if(currentUserId&&typeof bootUserData==='function')bootUserData()}
/* Session-scoped video collapse (July 28 ruling): once a page's top video is
   collapsed it stays collapsed for the rest of the signed-in session — across
   navigation and reloads — until the user expands it or signs out. signOut
   clears the record; the next sign-in starts expanded. Stored beside the
   device prefs but session-classed: 'dl-vidcollapse' (a map of page ids). */
var vidCollapsed=(function(){try{return JSON.parse(Store.getPref('vidcollapse','{}'))||{}}catch(e){return {}}})();
function vidToggle(page,isOpen){if(isOpen)delete vidCollapsed[page];else vidCollapsed[page]=true;try{Store.setPref('vidcollapse',JSON.stringify(vidCollapsed))}catch(e){}}
function loadData(){if(!currentUserId)return;try{var s=Store.userRaw(currentUserId);if(s)data=JSON.parse(s)}catch(e){}}
function saveData(){if(!currentUserId)return;try{Store.writeUser(currentUserId,data)}catch(e){}}
function seedIsFresh(){if(!currentUserId)return true;try{return Store.userRaw(currentUserId)===null}catch(e){return true}}
function getD(){for(var i=0;i<data.decisions.length;i++){if(data.decisions[i].id===activeId)return data.decisions[i]}return null}
function upD(key,val){var d=getD();if(!d)return;if(typeof key==='object'){for(var k in key)d[k]=key[k]}else d[key]=val;Store.commit('decisions',(d&&d.id)||null)}

function calcPct(d){
var f=d.flow||{};
var fields=['options','caseFor','caseAgainst','friendTest','confirmation','sunkCost','anchoring','wwhbt','premortem','earlyWarning','provisional','challengeResponse','finalCall'];
var n=0;
for(var i=0;i<fields.length;i++){if(f[fields[i]])n++}
if(d.leaning)n++;
return Math.round(n/14*100);
}

function sectionDone(d,secId){
var f=d.flow||{};
var sec=null;for(var i=0;i<FLOW_SECTIONS.length;i++){if(FLOW_SECTIONS[i].id===secId)sec=FLOW_SECTIONS[i]}
if(!sec)return false;
if(secId==='problem')return !!(d.leaning&&f.options);
if(secId==='challenge')return !!(f.challengeAI&&f.challengeResponse);
var filled=0;
for(var i=0;i<sec.fields.length;i++){if(f[sec.fields[i]])filled++}
return filled===sec.fields.length;
}

/* ═══ NAVIGATION HISTORY — universal back, ported from the architecture app.
   Architecture records each move on a stack and goBack() pops it, returning the
   user to wherever they actually came from. DL's sections render as page-like
   swaps (no visible tab bar), so we record both page jumps (go) and section
   changes (goSection); back retraces the real path — including non-linear rail
   jumps — and steps out of the decision when the path runs back to the entry. */
var navHistory=[];
function navSnapshot(){return{page:currentPage,tab:currentTab,id:activeId};}
function go(v,id){
navHistory.push(navSnapshot());
if(navHistory.length>50)navHistory=navHistory.slice(-50);
currentPage=v;if(id)activeId=id;currentTab='problem';currentModal=null;assessStep=0;assessHistIdx=null;render();window.scrollTo(0,0);
}
// Section change within a decision (problem -> thecase, rail jumps, etc.)
function goSection(sid){
navHistory.push(navSnapshot());
if(navHistory.length>50)navHistory=navHistory.slice(-50);
currentTab=sid;render();window.scrollTo(0,0);
}
// Explicitly mark the current section complete (architecture's Mark Complete model),
// then advance to the next section if there is one. The button that calls this is
// gated (disabled) until the section's required fields are filled.
function markSectionComplete(secId,next){
var d=getD();if(d){if(!d.flow)d.flow={};if(!d.flow.completed)d.flow.completed={};d.flow.completed[secId]=true;saveData();}
if(next)goSection(next);else render();
}
function goBack(){
if(!navHistory.length)return;
var prev=navHistory.pop();
currentPage=prev.page;currentTab=prev.tab;if(prev.id)activeId=prev.id;currentModal=null;
render();window.scrollTo(0,0);
}
// Small universal back control, pinned at the top of the step (architecture style).
function backBtn(label){
if(!navHistory.length)return'';
return'<button class="prail-backbtn" onclick="goBack()">\u2190 '+(label||'Back')+'</button>';
}
function openModal(m){currentModal=m;render()}
function closeModal(){currentModal=null;render()}

// syncNavHeight — ported from the architecture app. Sets --nav-h to the live nav
// height (+16) so every page derives its top clearance from one source instead of
// hardcoding it. Wired to resize and the end of render().
/* ═══ NAV MORE MENU + APP ZOOM — ported from the architecture app.
   DL has no UI namespace, so these are module-level (appZoom, navMoreOpen). */
var navMoreOpen=false;
var notesOpen=false; /* F-1 fix (QA sweep 1, ruled July 29): declared at module level — the only prior assignment lived inside renderEntry(), which the remember-me boot path skips, crashing render() at first read */
var appZoom=(function(){try{var z=parseFloat(localStorage.getItem('dl-zoom'));return(z&&z>=0.5&&z<=2.0)?z:1}catch(e){return 1}})();
function toggleNavMore(e){if(e)e.stopPropagation();navMoreOpen=!navMoreOpen;render()}
function closeNavMore(){if(navMoreOpen){navMoreOpen=false;render()}}
if(typeof document!=='undefined'){document.addEventListener('click',function(e){
if(!navMoreOpen)return;
if(e.target.closest&&e.target.closest('.nav-more-wrap'))return;
closeNavMore();
});}
function setZoom(val){
var z=Math.max(0.5,Math.min(2.0,Math.round(val*100)/100));
appZoom=z;
try{localStorage.setItem('dl-zoom',z)}catch(e){}
render();
}
function zoomIn(){setZoom((appZoom||1)+0.1)}
function zoomOut(){setZoom((appZoom||1)-0.1)}
function zoomReset(){setZoom(1)}
function zoomFit(){
var w=document.getElementById('zoomWrap');
if(!w)return setZoom(1);
var prevZoom=w.style.zoom||'';
w.style.zoom=1;
var naturalH=w.scrollHeight;
var viewportH=(window.innerHeight||800)-120;
if(prevZoom)w.style.zoom=prevZoom;
var fitScale=naturalH>0?Math.max(0.5,Math.min(1,viewportH/naturalH)):1;
setZoom(fitScale);
}

function syncNavHeight(){
var n=document.querySelector('nav');
if(!n)return;
var h=n.offsetHeight;
if(h>0)document.documentElement.style.setProperty('--nav-h',(h+16)+'px');
}
if(typeof window!=='undefined'){window.addEventListener('resize',function(){syncNavHeight();});}

var entryUI=null;
function renderEntry(){
var app=$('app'),nb=$('navRight'),nt=$('navTabs');
if(!entryUI)entryUI={step:Auth.hasAccount()?'login':'setup',err:'',user:''};
if(nt)nt.innerHTML='';if(nb)nb.innerHTML='';
var rail=$('prail');if(rail){rail.className='prail';rail.innerHTML=''}
var np=$('notesPanel');if(np){np.className='notes-panel';np.innerHTML=''}
notesOpen=false;
/* Pre-login chrome (July 28, user testing): the AI Guide floater is signed-in chrome only */
var cf=$('coachFab');if(cf)cf.style.display='none';
var fp=$('fabPulse');if(fp)fp.style.display='none';
var nv=document.querySelector('nav');if(nv)nv.style.display='none'; /* ruled July 29 (post-R1): the top bar is signed-in chrome only — the entry gate stands alone */
coachOpen=false;var cp=$('coachPanel');if(cp){cp.className='coach-panel';cp.innerHTML=''}
var setup=entryUI.step==='setup';
var h='<div class="entry-wrap">';
if(setup&&Auth.hasAccount())h+='<button class="entry-back" onclick="gotoLogin()">\u2190 Back to sign in</button>';
h+='<div class="section-label">'+(setup?'Create your account':'Welcome back')+'</div>';
h+='<div class="section-title" style="margin-bottom:10px">Judgment \u2014 <em>Critical Thinking</em></div>';
h+='<p style="color:var(--stone);line-height:1.7;margin:0">'+(setup?'Your lab is private. Choose a username and a PIN of at least 4 characters to protect what you write here.':'Sign in to open your lab.')+'</p>';
h+='<div class="entry-card">';
if(setup){h+='<label class="entry-label" for="entryName">Your name</label>';
h+='<input class="entry-input" id="entryName" type="text" autocomplete="name" value="'+esc(entryUI.name||'')+'" onkeydown="entryKey(event)">';}
h+='<label class="entry-label" for="entryUser">Username</label>';
h+='<input class="entry-input" id="entryUser" type="text" autocomplete="username" value="'+esc(entryUI.user||'')+'" onkeydown="entryKey(event)">';
if(setup){h+='<label class="entry-label" for="entryEmail">Email</label>';
h+='<input class="entry-input" id="entryEmail" type="email" autocomplete="email" value="'+esc(entryUI.email||'')+'" onkeydown="entryKey(event)">';}
h+='<label class="entry-label" for="entryPin">PIN</label>';
h+='<input class="entry-input" id="entryPin" type="password" autocomplete="'+(setup?'new-password':'current-password')+'" onkeydown="entryKey(event)">';
h+='<label class="entry-remember"><input type="checkbox" id="entryRemember"'+(entryUI.remember?' checked':'')+'> Remember me on this device</label>';
h+='<div class="entry-err">'+esc(entryUI.err||'')+'</div>';
h+='<button class="entry-btn" onclick="doEntry()">'+(setup?'Create account \u2192':'Sign in \u2192')+'</button>';
if(!setup)h+='<div class="entry-foot"><button class="entry-foot-btn" onclick="gotoSetup()">Create a new account</button></div>';
h+='</div>';
h+='<div class="entry-note">'+(setup?'Everything you write stays in this module.':'')+'</div>';
h+='</div>';
app.innerHTML='<div class="zoom-wrap">'+h+'</div>';
app.className='';
var u=$('entryUser'),p=$('entryPin');
if(entryUI.user&&p){try{p.focus()}catch(e){}}else if(u){try{u.focus()}catch(e){}}
}
function entryKey(e){if(e&&e.key==='Enter')doEntry()}
function gotoSetup(){if(!entryUI)entryUI={step:'setup'};entryUI.step='setup';entryUI.err='';renderEntry();window.scrollTo(0,0)}
function gotoLogin(){if(!entryUI)entryUI={step:'login'};entryUI.step='login';entryUI.err='';renderEntry();window.scrollTo(0,0)}
function signOut(){if(!confirm('Sign out? Your work is saved.'))return; /* ER conformance (ruled July 29): the chip signs out behind the enterprise confirm */
Auth.clearSession();currentUserId=null;assessRetakeBuf=null;assessGhostSel={};/* F-4/C: a half-done retake never crosses an identity boundary */vidCollapsed={};vidSeen={};try{Store.raw.del('dl-vidcollapse');Store.raw.del('dl-vidseen')}catch(e){}entryUI=null;render();window.scrollTo(0,0)}
function doEntry(){
if(!entryUI)return;
var un=$('entryUser'),pn=$('entryPin'),rc=$('entryRemember');
var username=un?un.value.trim():'',pin=pn?pn.value.trim():'';
var remember=rc?rc.checked:false;
entryUI.user=username;entryUI.remember=remember;
if(entryUI.step==='setup'){entryUI.name=($('entryName')?$('entryName').value:'');entryUI.email=($('entryEmail')?$('entryEmail').value:'')}
if(!username){entryUI.err='Enter your username.';renderEntry();return}
if(entryUI.step==='setup'){
Auth.createAccount({name:entryUI.name||'',username:username,email:entryUI.email||''},pin,function(res){
if(res&&res.ok){Auth.setSession(true);Auth.setRemember(remember?username:null);dlAdoptIdentity(username);entryUI=null;render();window.scrollTo(0,0);return}
if(res&&res.reason==='weak')entryUI.err='Choose a PIN of at least 4 characters.';
else if(res&&res.reason==='dup-user')entryUI.err='That username is already taken on this device.';
else if(res&&res.reason==='network')entryUI.err='Could not reach the sign-in service. Try again.';
else entryUI.err='Could not create the account. Try again.';
renderEntry();
});
}else{
Auth.signIn(username,pin,function(res){
if(res&&res.ok){Auth.setSession(true);Auth.setRemember(remember?username:null);dlAdoptIdentity(username);entryUI=null;render();window.scrollTo(0,0);return}
if(res&&(res.reason==='no-user'||res.reason==='no-account'))entryUI.err='No account with that username on this device.';
else if(res&&res.reason==='network')entryUI.err='Could not reach the sign-in service. Try again.';
else entryUI.err='Incorrect PIN. Try again.';
renderEntry();
});
}
}
function render(){
try{
if(!authSignedIn){renderEntry();return}
var __cf=$('coachFab');if(__cf)__cf.style.display='';
var __fp=$('fabPulse');if(__fp)__fp.style.display='';
var __nv=document.querySelector('nav');if(__nv)__nv.style.display='';
var app=$('app'),nb=$('navRight'),nt=$('navTabs');
var pages=[{id:'home',l:'Home'},{id:'learn',l:'Learn'},{id:'assess',l:'Assess'},{id:'lab',l:'Practice'},{id:'dashboard',l:'Dashboard'},{id:'insights',l:'Insights'}];
var th='';for(var i=0;i<pages.length;i++){var p=pages[i];var act=currentPage===p.id||(currentPage==='detail'&&p.id==='lab');th+='<button class="nav-tab'+(act?' active':'')+'" onclick="go(\''+p.id+'\')">'+p.l+'</button>'}
nt.innerHTML=th;
var _zp=Math.round((appZoom||1)*100);
var navMoreHtml=navMoreOpen?(
'<div class="nav-more-backdrop" onclick="closeNavMore()"></div>'+
'<div class="nav-more-menu" role="menu">'+
'<div class="nav-more-zoom">'+
'<div class="nmz-head"><span class="nmz-lbl">View</span><span class="nmz-val">'+_zp+'%</span></div>'+
'<div class="nmz-row">'+
'<button class="nmz-btn" onclick="zoomOut()" title="Zoom out" aria-label="Zoom out"'+((appZoom||1)<=0.5?' disabled':'')+'>\u2212</button>'+
'<button class="nmz-btn" onclick="zoomIn()" title="Zoom in" aria-label="Zoom in"'+((appZoom||1)>=2?' disabled':'')+'>+</button>'+
'<button class="nmz-chip" onclick="zoomFit()" title="Fit page to screen">Fit</button>'+
'<button class="nmz-chip" onclick="zoomReset()" title="Reset to 100%">Reset</button>'+
'</div>'+
'</div>'+
'<div class="nav-more-sep"></div>'+
'<button class="nav-more-item" role="menuitem" onclick="closeNavMore();toggleVoice()"><span class="nav-more-ic">&#9673;</span> Voice</button>'+
'<div class="nav-more-sep"></div>'+
'<button class="nav-more-item" role="menuitem" onclick="closeNavMore();exportAIState1()"><span class="nav-more-ic">1</span> Export AI State 1</button>'+
'<button class="nav-more-item" role="menuitem" onclick="closeNavMore();exportAIState2()"><span class="nav-more-ic">2</span> Export AI State 2</button>'+
'<div class="nav-more-sep"></div>'+
'<button class="nav-more-item" role="menuitem" onclick="closeNavMore();signOut()"><span class="nav-more-ic">&#8594;</span> Sign out</button>'+
'<div class="nav-more-sep"></div>'+
'<button class="nav-more-item" role="menuitem" onclick="closeNavMore();seedSampleData()"><span class="nav-more-ic">&#8635;</span> Seed sample data</button>'+
'<button class="nav-more-item nav-more-danger" role="menuitem" onclick="closeNavMore();resetAllData()"><span class="nav-more-ic">&#10005;</span> Reset all data</button>'+
'</div>'
):'';
nb.innerHTML=navUserChip()+'<button class="btn-ghost pad-chip-md nav-action" onclick="openModal(\'help\')" title="Help">?&nbsp; Help</button>'+themeNavBtn()+'<button id="notesNavBtn" class="btn-ghost pad-chip-md nav-action'+(notesOpen?' nav-action-on':'')+'" onclick="toggleNotes()">&#9998; Notes<span class="notes-count" id="notesCount">0</span></button><span class="nav-more-wrap"><button class="btn-ghost pad-chip-md nav-action'+(navMoreOpen?' nav-action-on':'')+'" onclick="toggleNavMore(event)" aria-haspopup="true" aria-expanded="'+(navMoreOpen?'true':'false')+'" title="More">&#8943; More</button>'+navMoreHtml+'</span>';
var h='';
// Screens migrated to <name>.html + <name>.js (see screen-loader.js).
var SCREEN_MODULES={home:window.renderHome,learn:window.renderLearn};
var screenFn=SCREEN_MODULES[currentPage];
if(screenFn){screenFn(app);}
else if(currentPage==='insights')h=renderInsights();
else if(currentPage==='assess')h=renderAssess();
else if(currentPage==='lab')h=renderLab();
else if(currentPage==='detail')h=renderDetail();
else if(currentPage==='dashboard')h=renderDash();
if(!screenFn){
var _zs=(appZoom&&appZoom!==1)?(' style="zoom:'+appZoom+'"'):'';
var wrapped='<div class="zoom-wrap" id="zoomWrap"'+_zs+'>'+h+'</div>';
if(currentModal)wrapped+=renderModal();
app.innerHTML=wrapped;
}
var inPractice=(currentPage==='lab'||currentPage==='detail');
// renderRail manages the #app with-rail / with-rail-mini classes itself.
// When the rail is globally closed (nav hamburger), render it hidden.
app.className='';
renderRail(railVisible()&&railOpen);
updateRailToggle(railVisible());
setTimeout(function(){var els=document.querySelectorAll('.reveal');for(var i=0;i<els.length;i++){(function(el,d){setTimeout(function(){el.classList.add('visible')},d)})(els[i],i*60)}},50);
if(coachOpen)renderCoachPanel();
if(notesOpen)renderNotesPanel();
updateNotesCount();
syncNavHeight();
}catch(e){
var app=$('app');
if(app)app.innerHTML='<div style="padding:120px 40px;color:#9B2D3F;font-family:monospace"><h2>Render Error</h2><pre>'+e.message+'\n'+e.stack+'</pre></div>';
console.error('RENDER ERROR:',e);
}
}

function buildDecCard(d){
var a=daysSince(d.createdAt),pct=calcPct(d);
return '<div class="dec-card reveal" onclick="go(\'detail\',\''+d.id+'\')"><div><div class="dec-meta"><span class="offer-tag">'+esc(d.category)+'</span><span style="font-family:var(--mono);font-size:12px;color:var(--stone);letter-spacing:.08em">'+fmt(d.createdAt)+' \u00B7 '+a+'D</span>'+(d.resolved?'<span class="offer-tag" style="color:var(--gold-light)">Resolved</span>':'')+'</div><div class="dec-title">'+esc(d.title)+'</div><div class="dec-desc">'+(d.description?esc(d.description.length>140?d.description.slice(0,140)+'\u2026':d.description):'<span style="font-style:italic;color:var(--text-fade)">Not yet described \u2014 open to begin</span>')+'</div></div><div class="gauge-wrap"><div class="gauge-num">'+pct+'%</div><div class="gauge-label">Analyzed</div></div></div>';
}

function renderLab(){
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px"><div class="section-label reveal">Practice</div><details class="video-collapse reveal"'+(vidCollapsed.lab?'':' open')+' ontoggle="vidToggle(\'lab\',this.open)"><summary><span>Watch: Introduction to the Practice</span><span class="vc-chevron">\u25BE</span></summary><div class="vc-body"><div class="overview-video-card"><video class="overview-video" controls preload="auto" playsinline poster="The Decision Lab - INTRO TO THE FLOW.jpg"><source src="The Decision Lab - INTRO TO THE FLOW.mp4" type="video/mp4">Your browser does not support embedded video.</video></div></div></details>';
h+='<div class="board-stage view-files" id="boardStage"><div class="board-layout"><div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div></div></div></div>';
h+='</div></div>';
setTimeout(bdRenderFiles,0);
return h;
}

// ============================================================
// DETAIL VIEW — the evidence board
// ============================================================

function renderDetail(){
var d=getD();if(!d){currentPage='lab';return renderLab()}
if(!d.flow)d.flow={};if(!d.flow.completed)d.flow.completed={};
bdD=d;
if(currentSecOwner!==d.id){currentSec=deriveCurrent(d);drawerOpen={};pendingAnim=[];currentSecOwner=d.id;bdIntroShow=false;if(!d._boardIntroSeen&&!d.description&&!(d.flow.completed||{}).problem){bdIntroShow=true;d._boardIntroSeen=true;saveData()}}
var a=daysSince(d.createdAt),pct=calcPct(d);
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px">';
var bkPage=null;for(var bi=navHistory.length-1;bi>=0;bi--){if(navHistory[bi].page!=='detail'){bkPage=navHistory[bi].page;break}}
h+='<div class="det-band"><div class="det-band-back">'+backBtn(bkPage==='dashboard'?'Back to Dashboard':'Back to Decision Files')+'</div>';
h+='<div class="det-band-left"><span class="det-band-tags"><span class="offer-tag">'+esc(d.category)+'</span>'+(d.resolved?'<span class="offer-tag" style="color:var(--gold-light)">Resolved</span>':'')+'</span><span style="font-family:var(--mono);font-size:12px;color:var(--stone)">'+fmt(d.createdAt)+' \u00B7 '+a+' days</span></div>';
h+='<h2 class="det-title">'+esc(d.title)+'</h2>';
h+='<div class="det-band-right"><div class="gauge-wrap"><div class="gauge-num" id="gaugeNum">'+pct+'<span style="font-size:20px">%</span></div><div class="gauge-label">Analysis Depth</div></div></div></div>';
h+='<div class="board-stage" id="boardStage"><div class="board-layout">';
h+='<aside class="drawers"><div id="bnav"><div class="dutil-cap">JUDGMENT</div>';
h+='<button class="bnav-it" onclick="bnavGo(\'home\')">Home</button>';
h+='<button class="bnav-it" onclick="bnavGo(\'learn\')">Learn</button>';
h+='<button class="bnav-it" onclick="bnavGo(\'assess\')">Assess</button>';
h+='<button class="bnav-it on" onclick="bnavGo(\'lab\')">Practice</button>';
h+='<button class="bnav-it" onclick="bnavGo(\'dashboard\')">Dashboard</button>';
h+='<button class="bnav-it" onclick="bnavGo(\'insights\')">Insights</button>';
h+='</div><div id="drawerList"></div>';
h+='<div id="drawerUtils"><div class="dutil-cap">BOARD TOOLS</div>';
h+='<button class="dutil" onclick="toggleStage();toggleCoach()"><span class="dutil-ic" style="background:var(--gold);color:var(--ink)">\u2726</span>AI Guide</button>';
h+='<button class="dutil" onclick="toggleStage();openModal(\'help\')"><span class="dutil-ic">?</span>Help</button>';
h+='<button class="dutil" onclick="toggleStage();toggleNotes()"><span class="dutil-ic">\u270E</span>Notes</button>';
h+='</div></aside>';
h+='<div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div><div class="chart-hint" id="hintRow"></div></div>';
h+='</div></div>';
h+='</div></div>';
setTimeout(function(){bdRenderHint();renderBoard()},0);
return h;
}

/* ═══ RAIL STATE & CONTROLS — interaction model ported from the architecture sidebar ═══
   Three states: open-full, open-mini (icon strip), collapsed (hidden).
   railOpen = global open/close (nav hamburger). railMinimized = mini strip.
   Both persisted. railOpenSet tracks which Part groups are expanded. */
var railOpen=true;
var railOpenSet={};        // which Part groups are expanded (DL has no UI namespace)
var _railPageKey=null;     // tracks page/section changes to auto-open the active Part
var railMinimized=(function(){try{return localStorage.getItem('dl-rail-min')==='1'}catch(e){return false}})();
function railVisible(){return false} /* rail retired — board drawers replace it */
function minimizeRail(){railMinimized=true;try{localStorage.setItem('dl-rail-min','1')}catch(e){}railOpen=true;render()}
function maximizeRail(){railMinimized=false;try{localStorage.setItem('dl-rail-min','0')}catch(e){}railOpen=true;render()}
function toggleRailSize(){if(railMinimized)maximizeRail();else minimizeRail()}
function toggleRail(){railOpen=!railOpen;render()}
// Show the nav hamburger only on pages where the rail is available.
function updateRailToggle(avail){
var btn=$('railToggle');if(!btn)return;
btn.style.display=avail?'block':'none';
}
// Which Part contains the active section (or null when no decision is open)
function activeRailPartId(){
if(currentPage!=='detail')return null;
var part=partOf(currentTab);return part?part.id:null;
}
// Chevron handler: toggle just this Part open/closed, leaving others untouched.
function toggleRailPart(id){
if(!railOpenSet)railOpenSet={};
if(railOpenSet[id])delete railOpenSet[id];else railOpenSet[id]=true;
var ss=document.querySelector('.prail');var top=ss?ss.scrollTop:0;
renderRail(railVisible());
var ss2=document.querySelector('.prail');if(ss2)ss2.scrollTop=top;
}
// Part-head handler: collapsed → open and jump to the Part's first section;
// open → collapse in place (don't navigate away).
function goRailPart(id){
if(!railOpenSet)railOpenSet={};
if(railOpenSet[id]){
delete railOpenSet[id];
var ss=document.querySelector('.prail');var top=ss?ss.scrollTop:0;
renderRail(railVisible());
var ss2=document.querySelector('.prail');if(ss2)ss2.scrollTop=top;
}else{
railOpenSet[id]=true;
var part=null;for(var i=0;i<PARTS.length;i++){if(PARTS[i].id===id)part=PARTS[i]}
if(part&&part.sections.length&&currentPage==='detail'){goSection(part.sections[0])}
else renderRail(railVisible());
}
}

function renderRail(show){
var rail=$('prail');if(!rail)return;
var app=$('app');
if(!show){rail.className='prail';rail.innerHTML='';if(app)app.className=app.className.replace(/\s*with-rail(-mini)?/g,'');return}
var d=currentPage==='detail'?getD():null;

// Reserve the active Part's open state on navigation (reveal it, keep the rest)
if(!railOpenSet)railOpenSet={};
var actId=activeRailPartId();
var pageKey=currentPage+':'+currentTab+':'+activeId;
if(_railPageKey!==pageKey){_railPageKey=pageKey;if(actId)railOpenSet[actId]=true;}

// Header with logo + minimize/maximize toggle
var togContent=railMinimized?'\u00BB':'\u00AB&nbsp;&nbsp;Minimize';
var togTitle=railMinimized?'Maximize panel':'Minimize panel';
var headerHtml='<div class="prail-header">'
+(railMinimized?'<div class="prail-logo-mini" title="Judgment \u2014 Critical Thinking">JCT</div>':'<div class="prail-logo">Judgment \u2014 <span>Critical Thinking</span></div>')
+'<button class="prail-size-tog" onclick="toggleRailSize()" title="'+togTitle+'" aria-label="'+togTitle+'">'+togContent+'</button>'
+'</div>';

// ── Minimized state: Part circles only ──
if(railMinimized){
var h='<div class="prail-inner">'+headerHtml+'<div class="prail-scroll">';
h+='<div class="prail-mini-row'+(currentPage==='lab'?' active':'')+'" onclick="go(\'lab\')" title="Overview"><span class="prail-mini-icon">\u25A6</span></div>';
for(var p=0;p<PARTS.length;p++){
var part=PARTS[p];
var partActive=actId===part.id;
h+='<div class="prail-mini-row'+(partActive?' active':'')+'" onclick="goRailPart(\''+part.id+'\')" title="Part '+part.num+' \u00B7 '+part.name+'">'
+'<span class="prail-mini-dot" style="background:'+part.color+'">'+part.num+'</span></div>';
}
h+='</div><button class="prail-mini-max" onclick="maximizeRail()" title="Maximize panel" aria-label="Maximize panel">\u00BB</button></div>';
rail.className='prail show mini';
rail.innerHTML=h;
if(app){app.className=app.className.replace(/\s*with-rail(-mini)?/g,'')+' with-rail-mini';}
return;
}

// ── Maximized (full) state ──
var openSet=railOpenSet;
var h='<div class="prail-inner">'+headerHtml+'<div class="prail-scroll">';
h+='<div class="prail-home'+(currentPage==='lab'?' active':'')+'" onclick="go(\'lab\')">Overview</div>';
h+='<button class="prail-newdec" onclick="openModal(\'new\')">+ Start a new decision</button>';
if(d)h+='<div class="prail-context">'+esc(d.title)+'</div>';
for(var p=0;p<PARTS.length;p++){
var part=PARTS[p];
var openThis=!!openSet[part.id];
h+='<div class="prail-part-group">';
h+='<div class="prail-part-head" onclick="goRailPart(\''+part.id+'\')">';
h+='<span class="prail-part-dot" style="background:'+part.color+'"></span>';
h+='<span class="prail-part-name" style="color:'+(actId===part.id?'var(--paper)':'color-mix(in srgb, '+part.color+' 38%, var(--stone))')+'">'+part.name+'</span>';
h+='<span class="prail-part-tog" onclick="event.stopPropagation();toggleRailPart(\''+part.id+'\')" title="'+(openThis?'Collapse':'Expand')+'">'+(openThis?'\u25BE':'\u25B8')+'</span>';
h+='</div>';
if(openThis){
for(var s=0;s<part.sections.length;s++){
var sid=part.sections[s],sec=null;
for(var i=0;i<FLOW_SECTIONS.length;i++){if(FLOW_SECTIONS[i].id===sid)sec=FLOW_SECTIONS[i]}
if(!sec)continue;
var cls='prail-sec';
if(!d)cls+=' dimmed';
else{if(currentTab===sid)cls+=' active';if(d.flow&&d.flow.completed&&d.flow.completed[sid])cls+=' done'}
h+='<div class="'+cls+'"'+(d&&currentTab===sid?' style="border-left-color:'+part.color+'"':'')+(d?' onclick="goSection(\''+sid+'\')"':'')+'>'+sec.icon+' '+sec.label+'</div>';
}
}
h+='</div>';
}
h+='</div></div>';
rail.className='prail show';
rail.innerHTML=h;
if(app){app.className=app.className.replace(/\s*with-rail(-mini)?/g,'')+' with-rail';}
}

function saveFlow(el){
var d=getD();if(!d)return;
if(!d.flow)d.flow={};
d.flow[el.dataset.key]=el.value;
saveData();
var q=el.closest('.flow-q');
if(q)q.classList.toggle('answered',!!el.value);
renderRail(railVisible()&&railOpen);
refreshDoneBtn();
}

function saveDec(el){
var d=getD();if(!d)return;
d[el.dataset.key]=el.value;
saveData();
var q=el.closest('.flow-q');
if(q)q.classList.toggle('answered',!!el.value);
renderRail(railVisible()&&railOpen);
refreshDoneBtn();
}

// emTitle — wrap the section-title accent word in <em>, matching the architecture
// step-title em treatment. Paul's rule: the second word if there is one, else the
// only word. (All current titles are 1-2 words.)
function emTitle(title){
var parts=String(title).split(' ');
if(parts.length>=2)parts[1]='<em>'+parts[1]+'</em>';
else parts[0]='<em>'+parts[0]+'</em>';
return parts.join(' ');
}

var CAROUSEL_DATA={
problem:[
{cat:'WHY',icon:'?',headline:'Most people frame their decision questions too narrowly before the thinking even starts.',body:'The way you frame a decision often determines which options you see and which you miss. For instance, a \u201Cyes or no\u201D frame makes it hard to see the third option you haven\u2019t considered. An honest statement about how you are leaning up front also helps widen your view by giving you something concrete to think around, instead of an abstract possibility.'},
{cat:'HOW',icon:'\u25B2',headline:'Name the situation, own your starting position, then widen the frame.',body:'Three questions. First, describe the decision you need to make and what\u2019s at stake in making it. Don\u2019t write out a brief summary. Describe the situation itself in all its messy detail. Second, state what position you\u2019re leaning toward and why. Be honest \u2014 this isn\u2019t a commitment, it\u2019s a starting point, so what you say here won\u2019t trap you further down the line. Third, check whether you\u2019re trapped in a false binary or are choosing between real alternatives. The third option you\u2019ve dismissed too quickly is often the most interesting one.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A decision with a frame you can trust.',body:'You leave with a clearly stated decision, an honest starting position, and a check on whether your options are genuinely open. Your initial leaning travels with you from here \u2014 it becomes the thing under examination that you will move toward or away from as you move through the rest of the questions.'}
],
thecase:[
{cat:'WHY',icon:'?',headline:'The strongest case for your position is also the thing most worth attacking.',body:'Most people build the case for what they already believe they should do, and then treat potential counter-arguments as if they are nothing more than a formality. This section forces honest opposition. If your best argument for a decision can\u2019t survive your own arguments against it, then it wasn\u2019t a strong position.'},
{cat:'HOW',icon:'\u25B2',headline:'Build it, attack it, then step outside yourself.',body:'Three questions. First, make the best case for the decision you are leaning toward \u2014 argue it like you\u2019re trying to convince someone who is deeply skeptical. Second, make the strongest honest case against it \u2014 argue the other side like you mean it. If your case against comes out thinner than your case for, that\u2019s a finding in itself. Third, the friend test: if a friend brought you this exact situation with no personal stakes, what would you tell them?'},
{cat:'OUTCOME',icon:'\u2605',headline:'Your best argument \u2014 and the case that challenges it.',body:'You leave with a genuine case for and against, plus an outside perspective from the friend test. Your best argument is now pinned to every section that follows \u2014 the bias checks and stress tests will interrogate it directly.'}
],
biascheck:[
{cat:'WHY',icon:'?',headline:'You can\u2019t see the lens you\u2019re looking through.',body:'Three cognitive biases \u2014 confirmation bias, the sunk cost fallacy, and the anchoring bias \u2014 consistently distort decisions without the decider noticing. They don\u2019t announce themselves. Instead, they nudge you toward seeking out certain types of evidence, rejecting the possibility of change, and accepting numerical ranges set by the first figures you think about. Thinking about how each is affecting your thinking is important for any decision-making process. Each bias gets a targeted question set against your specific situation.'},
{cat:'HOW',icon:'\u25B2',headline:'Three biases, three honest answers.',body:'<a href="https://en.wikipedia.org/wiki/Confirmation_bias" target="_blank" rel="noopener">Confirmation bias</a>: Have you been looking for evidence that supports what you already believe instead of the strongest evidence that challenges it? <a href="https://en.wikipedia.org/wiki/Sunk_cost#Fallacy_effect" target="_blank" rel="noopener">The sunk cost fallacy</a>: What have you already invested that\u2019s making it harder to walk away? <a href="https://en.wikipedia.org/wiki/Anchoring_effect" target="_blank" rel="noopener">The anchoring effect</a>: What was the first number or piece of information you considered in relation to the decision, and how much is it shaping your thinking about what range of numbers could be appropriate? Don\u2019t rush these. The uncomfortable answers are normally the useful ones.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A map of what might be distorting your thinking.',body:'You leave knowing whether some of the most common biases are active in your decision \u2014 not in theory, but in your specific situation. This isn\u2019t about eliminating bias; it\u2019s about seeing it clearly enough that it stops operating invisibly. The three biases tackled do not constitute an exhaustive list. Feel free to explore other biases that might be affecting your thinking about the problem. A useful list is available <a href="https://en.wikipedia.org/wiki/List_of_cognitive_biases" target="_blank" rel="noopener">here</a>.'}
],
stress:[
{cat:'WHY',icon:'?',headline:'Confidence in a decision should survive being stress-tested.',body:'A pre-mortem is more useful than a post-mortem \u2014 you can still change course. This section works in deliberate layers: first, name the conditions under which you would be wrong; next, narrate one of them vividly and then mine that story for the earliest warning sign. Conditions, story, signal \u2014 each layer feeds the next.'},
{cat:'HOW',icon:'\u25B2',headline:'Find the failure, then find the warning sign you\u2019d catch first.',body:'Three questions, each building on the last. First: what would have to be true for the decision you favor to be wrong? Name the conditions, not vague worries. Second: it\u2019s six months from now and this decision has failed \u2014 write the story of what went wrong. Make it specific. Third: in that failure story, what\u2019s the earliest warning sign of a negative outcome, and what can you do now to make sure you\u2019d catch it?'},
{cat:'OUTCOME',icon:'\u2605',headline:'A failure story you wrote before it had a chance to become reality.',body:'You leave with a vivid picture of how this decision could go wrong, and a concrete early warning sign to watch for. The pre-mortem converts anxiety into actionable intelligence \u2014 you now know what to monitor, not just what to worry about.'}
],
provisional:[
{cat:'WHY',icon:'?',headline:'Deciding twice is not indecision \u2014 it\u2019s the process working.',body:'A provisional decision is a first draft. You commit to a position based on everything you\u2019ve done so far, knowing the challenge is coming next. Making it provisional isn\u2019t a hedge \u2014 it\u2019s how you deliberately create a decision that\u2019s both cheap to change while also being real enough to give the AI challenge that follows something real to push against.'},
{cat:'HOW',icon:'\u25B2',headline:'State your call and the single reason behind it.',body:'One question. Taking everything into account \u2014 your case, your bias check, your stress test \u2014 what do you decide, and in one sentence, why? Your original leaning is shown for reference. Notice whether it\u2019s changed, and if so, what changed it.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A committed position, ready to be challenged.',body:'You leave with a clear provisional decision and the reasoning behind it. This becomes the target for the AI challenge in the next section. If the challenge changes your mind, that\u2019s the process working, not failing.'}
],
challenge:[
{cat:'WHY',icon:'?',headline:'Your own analysis has blind spots. A second reader can help you find them.',body:'You\u2019ve built the case, checked the biases, run the pre-mortem \u2014 but everything so far has been written by you. An outside reader sees contradictions between sections that you can\u2019t, because you wrote them at different times with different things in mind. The AI reads your entire analysis and delivers one sharp, specific challenge.'},
{cat:'HOW',icon:'\u25B2',headline:'Read the challenge, then answer it honestly.',body:'The AI will quote your own words back, surface contradictions, name biases it can see operating with evidence from your answers, and point out asymmetries \u2014 a detailed case-for next to a thin case-against is itself a finding. It ends with one question you must answer. It will not make the decision for you. Its job is to make your thinking sharper.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A challenge you\u2019ve answered \u2014 or been moved by.',body:'You leave after facing a targeted challenge to your reasoning and then responding to it. If the challenge exposed something real, you\u2019ll know it when you make your final call.'}
],
final:[
{cat:'WHY',icon:'?',headline:'The final call carries the weight of everything that came before it.',body:'You\u2019ve framed the situation, argued both sides of your initial leanings, checked biases, stress-tested, made a provisional call, and faced a challenge. This is the decision point. Whether you stand by your provisional decision or change it, your choice is now informed by a deep process of reasoning and reflection.'},
{cat:'HOW',icon:'\u25B2',headline:'Stand by it or change it.',body:'One question. Do you stand by your provisional decision, or has it changed? State your final call. Your original leaning and provisional decision are both shown here for reference. If your mind changed between the provisional call and final call, that\u2019s recorded for your profile \u2014 visible proof that the process moved something.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A decision you can defend.',body:'You leave with a final call that has been argued, examined, and challenged. Whether you changed your mind or held your ground, you now know why. When you\u2019ve lived with this decision for a time, come back to complete the debrief. That\u2019s where you\u2019ll add a new layer of lasting value you can carry over into all your future decisions.'}
],
debrief:[
{cat:'WHY',icon:'?',headline:'A decision without a debrief is experience wasted.',body:'The debrief is where decisions become self-knowledge. Most people make a call and move on, learning nothing even when things go wrong. Coming back after you\u2019ve lived with the decision \u2014 seeing what you know now that you didn\u2019t know then, identifying what surprised you \u2014 turns every decision into a lesson that compounds.'},
{cat:'HOW',icon:'\u25B2',headline:'Three questions that close the loop.',body:'First: what\u2019s clear now that was invisible when you made this decision? Second: what surprised you about how it played out, or about yourself? Third: what have you learned for next time? That last answer becomes part of your Playbook on the Dashboard \u2014 a personal decision-making manual that grows with every decision you close.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A lesson that becomes part of your Playbook.',body:'You leave with the loop closed. What you learned is captured in your Playbook \u2014 a growing collection of lessons you\u2019ve written for yourself. Over time, this becomes the most valuable thing in the app: not any single decision, but the pattern of what you keep learning about how to make better decisions.'}
]
};

function navButtonsInner(next,secId){
var h='';
var d=secId?getD():null;
if(d){
var sec=null;for(var i=0;i<FLOW_SECTIONS.length;i++){if(FLOW_SECTIONS[i].id===secId)sec=FLOW_SECTIONS[i]}
if(sec&&sec.fields.length>0){
var f=d.flow||{},total=sec.fields.length,filled=0;
for(var i=0;i<sec.fields.length;i++){if(f[sec.fields[i]])filled++}
h+='<div class="flow-progress">';
h+='<div class="flow-progress-dots">';
for(var i=0;i<total;i++)h+='<div class="flow-progress-dot'+(i<filled?' filled':'')+'"></div>';
h+='</div>';
h+='<div class="flow-progress-text">'+filled+'/'+total+'</div>';
h+='</div>';
}
}
if(secId&&d){
var isComplete=!!(d.flow&&d.flow.completed&&d.flow.completed[secId]);
var ready=sectionDone(d,secId);
if(isComplete){
h+='<button class="flow-done-btn is-complete" onclick="markSectionComplete(\''+secId+'\','+(next?'\''+next+'\'':'null')+')">\u2713 Complete</button>';
}else{
h+='<button class="flow-done-btn" onclick="markSectionComplete(\''+secId+'\','+(next?'\''+next+'\'':'null')+')"'+(ready?'':' disabled')+'>\u2713 Mark Complete &amp; Continue \u2192</button>';
if(!ready)h+='<p class="flow-done-helper">Fill in the fields above to mark this step complete.</p>';
}
}
return h;
}
function refreshDoneBtn(){
var el=document.getElementById('flowNav');if(!el)return;
el.innerHTML=navButtonsInner(el.getAttribute('data-next')||null,el.getAttribute('data-sec')||null);
}

// Question-text lookup, live from SECTIONS, shared by the AI context builders
// (challenge + written profile), so question copy edits flow through everywhere.
function qText(key){for(var sk in SECTIONS){var qs=SECTIONS[sk].qs||[];for(var i=0;i<qs.length;i++)if(qs[i].key===key)return qs[i].label}return ''}
function buildChallengePrompt(d){
var f=d.flow||{};
function ex(label,key,val){var q=qText(key);var out=label+'\n';if(q)out+='QUESTION ASKED: "'+q+'"\n';out+='THEIR ANSWER: "'+val+'"\n\n';return out}
var ctx='DECISION: "'+d.title+'"\n\n';
ctx+=ex('PROBLEM/CONTEXT','description',d.description);
ctx+=ex('LEANING','leaning',(d.leaning||'Not stated'));
ctx+=ex('OPTIONS CHECK','options',(f.options||'Not answered'));
ctx+=ex('CASE FOR','caseFor',(f.caseFor||'Not answered'));
ctx+=ex('CASE AGAINST','caseAgainst',(f.caseAgainst||'Not answered'));
ctx+=ex('FRIEND TEST','friendTest',(f.friendTest||'Not answered'));
ctx+=ex('CONFIRMATION BIAS CHECK','confirmation',(f.confirmation||'Not answered'));
ctx+=ex('SUNK COST CHECK','sunkCost',(f.sunkCost||'Not answered'));
ctx+=ex('ANCHORING CHECK','anchoring',(f.anchoring||'Not answered'));
ctx+=ex('WHAT WOULD HAVE TO BE TRUE TO BE WRONG','wwhbt',(f.wwhbt||'Not answered'));
ctx+=ex('PRE-MORTEM FAILURE STORY','premortem',(f.premortem||'Not answered'));
ctx+=ex('EARLY WARNING SIGN','earlyWarning',(f.earlyWarning||'Not answered'));
ctx+=ex('PROVISIONAL DECISION','provisional',(f.provisional||'Not answered'));

var caseForLen=(f.caseFor||'').split(/\s+/).length;
var caseAgainstLen=(f.caseAgainst||'').split(/\s+/).length;
ctx+='NOTE: Case-for is approximately '+caseForLen+' words. Case-against is approximately '+caseAgainstLen+' words.\n';

var sysPrompt='You are a Decision Challenger inside the Judgment \u2014 Critical Thinking app, a decision-training tool. You have the user\'s complete decision analysis below.\n\n'+ctx+'\n\nYour task: deliver ONE sharp, specific challenge that this person has not considered. Your challenge should:\n- Reference their SPECIFIC words and surface contradictions between sections\n- Name any cognitive biases you see operating, citing evidence from their actual answers\n- Point out asymmetries (e.g., case-for was much longer/more detailed than case-against)\n- Note anything thin, missing, or suspiciously confident\n- Be direct, warm, and impossible to dismiss with a hand-wave\n- End with ONE pointed question they must answer\n- Keep to 2-3 paragraphs maximum\n- NEVER make the decision for them. Your job is to make their thinking sharper, not to think for them.\n- Write in a direct, slightly provocative but warm tone. Like a trusted advisor who respects them enough to be honest.';
return {ctx:ctx,sys:sysPrompt};
}

function toggleNotes(){
notesOpen=!notesOpen;
$('notesPanel').className='notes-panel'+(notesOpen?' open':'');
var btn=$('notesNavBtn');if(btn)btn.className='btn-ghost pad-chip-md nav-action'+(notesOpen?' nav-action-on':'');
if(notesOpen)renderNotesPanel();
}
function updateNotesCount(){
var d=getD(),count=d&&d.notes?d.notes.length:0;
var el=$('notesCount');if(el)el.textContent=count;
}
function renderNotesPanel(){
var panel=$('notesPanel'),d=getD();
var h='<div class="notes-header"><div class="notes-header-title">\u270E Notes</div><button class="notes-close" onclick="toggleNotes()">\u2715</button></div>';
if(!d){
h+='<div class="notes-context">No decision selected</div><div class="notes-list"><div class="notes-empty">Open a decision from Practice to start taking notes.</div></div>';
panel.innerHTML=h;return;
}
h+='<div class="notes-context">'+esc(d.title)+'</div>';
h+='<div class="notes-list" id="notes-scroll">';
if(!d.notes||!d.notes.length)h+='<div class="notes-empty">No notes yet. Capture thoughts as you analyze.</div>';
else for(var i=d.notes.length-1;i>=0;i--){var n=d.notes[i];h+='<div class="note-card"><div class="note-text">'+esc(n.text)+'</div><div class="note-meta"><span class="note-date">'+fmt(n.createdAt)+'</span><button class="note-del" onclick="deleteDecNote(\''+n.id+'\')">\u00D7</button></div></div>'}
h+='</div>';
h+='<div class="notes-input-row"><textarea id="notes-input" placeholder="Write a note\u2026" onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();addDecNote()}"></textarea><button class="notes-send" onclick="addDecNote()">\u270E</button></div>';
panel.innerHTML=h;
}
function addDecNote(){var inp=$('notes-input'),d=getD();if(!inp||!inp.value.trim()||!d)return;if(!d.notes)d.notes=[];d.notes.push({id:uid(),text:inp.value.trim(),createdAt:Date.now()});saveData();renderNotesPanel();updateNotesCount()}
function deleteDecNote(nid){var d=getD();if(!d||!d.notes)return;d.notes=d.notes.filter(function(n){return n.id!==nid});saveData();renderNotesPanel();updateNotesCount()}

// ============================================================
// AI COACH
// ============================================================
var coachOpen=false;
function toggleCoach(){
coachOpen=!coachOpen;
$('coachFab').className='coach-fab'+(coachOpen?' open':'');
$('fabPulse').style.display=coachOpen?'none':'block';
var panel=$('coachPanel');
panel.className='coach-panel'+(coachOpen?' open':'');
if(coachOpen)renderCoachPanel();
}

function renderCoachPanel(){
var panel=$('coachPanel');
var d=getD();
var h='<div class="coach-header"><div class="coach-header-title">\u2726 AI Guide</div><button class="coach-close" onclick="toggleCoach()">\u2715</button></div>';
if(!d){
h+='<div style="flex:1;display:flex;align-items:center;justify-content:center;padding:40px;text-align:center"><div><div style="font-size:40px;margin-bottom:20px;opacity:.3">\u2726</div><div style="font-family:var(--serif);font-size:22px;font-weight:300;margin-bottom:12px">No decision selected</div><div style="font-size:14px;color:var(--stone);line-height:1.6;margin-bottom:24px">Open a decision from the Practice tab to start coaching.</div><button class="btn-gold" onclick="toggleCoach();go(\'lab\')" style="font-size:12px;padding:10px 20px">Go to Practice</button></div></div>';
panel.innerHTML=h;return;
}
h+='<div class="coach-context"><div class="coach-context-title">'+esc(d.title)+'</div><div class="coach-context-meta">'+esc(d.category)+' \u00B7 '+calcPct(d)+'% analyzed</div></div>';
var msgs=d._coachMsgs||[];
h+='<div class="coach-msgs" id="coach-scroll">';
if(!msgs.length){
h+='<div class="coach-msg ai"><div class="coach-sender">\u2726 Decision Coach</div>I can see your full analysis for <strong>'+esc(d.title)+'</strong>. Ask me anything \u2014 challenge your thinking, explore blind spots, or use the prompts below.</div>';
}
for(var i=0;i<msgs.length;i++){
var m=msgs[i];
h+='<div class="coach-msg '+m.role+'"><div class="coach-sender">'+(m.role==='ai'?'\u2726 Decision Coach':'You')+'</div>'+esc(m.text).replace(/\n/g,'<br>')+'</div>';
}
h+='<div id="coach-loading" style="display:none" class="coach-msg ai"><div class="coach-sender">\u2726 Decision Coach</div><span style="color:var(--stone);font-style:italic">Thinking\u2026</span></div>';
h+='</div>';
var presets=buildPresets(d);
if(msgs.length<2){
h+='<div class="coach-presets" id="coach-presets">';
for(var i=0;i<presets.length;i++){
h+='<button class="coach-preset" onclick="sendPreset('+i+')">'+presets[i].l+'</button>';
}
h+='</div>';
}
window._coachPresets=presets;
h+='<div class="coach-input-row"><textarea id="coach-input" placeholder="Ask anything\u2026" onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();sendCoach()}"></textarea><button class="coach-send" onclick="sendCoach()">\u2726</button></div>';
panel.innerHTML=h;
setTimeout(function(){var s=$('coach-scroll');if(s)s.scrollTop=s.scrollHeight},50);
}

function buildPresets(d){
var presets=[];
var f=d.flow||{};
var pct=calcPct(d);
if(!f.caseFor)presets.push({l:'Help me build my case',q:'I haven\'t written my case for and against yet. Help me think through the strongest arguments on both sides. Ask me questions to draw it out.'});
else presets.push({l:'Challenge my case',q:'Look at my case for and against. Where is my argument weakest? What am I not seeing?'});
if(!f.premortem)presets.push({l:'Help with the pre-mortem',q:'I haven\'t done the pre-mortem yet. Help me imagine how this decision could fail. Ask me sharp questions to make the failure story vivid and specific.'});
if(pct>50)presets.push({l:'What am I still missing?',q:'I\'ve done substantial analysis. What gaps remain? What question haven\'t I asked myself?'});
presets.push({l:'Am I ready to decide?',q:'Based on everything so far, am I ready to make this decision? Or is there more work to do? Be honest.'});
return presets;
}

function buildCoachContext(d){
var ctx='DECISION: "'+d.title+'"\n';
ctx+='CONTEXT: "'+d.description+'"\n';
ctx+='LEANING: "'+(d.leaning||'Not stated')+'"\n';
var f=d.flow||{};
if(f.options)ctx+='OPTIONS CHECK: "'+f.options+'"\n';
if(f.caseFor)ctx+='CASE FOR: "'+f.caseFor+'"\n';
if(f.caseAgainst)ctx+='CASE AGAINST: "'+f.caseAgainst+'"\n';
if(f.friendTest)ctx+='FRIEND TEST: "'+f.friendTest+'"\n';
if(f.confirmation)ctx+='CONFIRMATION BIAS: "'+f.confirmation+'"\n';
if(f.sunkCost)ctx+='SUNK COST: "'+f.sunkCost+'"\n';
if(f.anchoring)ctx+='ANCHORING: "'+f.anchoring+'"\n';
if(f.wwhbt)ctx+='WHAT WOULD HAVE TO BE TRUE: "'+f.wwhbt+'"\n';
if(f.premortem)ctx+='PRE-MORTEM: "'+f.premortem+'"\n';
if(f.earlyWarning)ctx+='EARLY WARNING: "'+f.earlyWarning+'"\n';
if(f.provisional)ctx+='PROVISIONAL DECISION: "'+f.provisional+'"\n';
if(f.challengeAI)ctx+='AI CHALLENGE: "'+f.challengeAI.substring(0,200)+'"\n';
if(f.challengeResponse)ctx+='CHALLENGE RESPONSE: "'+f.challengeResponse+'"\n';
if(f.finalCall)ctx+='FINAL CALL: "'+f.finalCall+'"\n';
return ctx;
}

function sendPreset(idx){
var presets=window._coachPresets;
if(!presets||!presets[idx])return;
var inp=$('coach-input');
if(inp)inp.value=presets[idx].q;
sendCoach();
}

function sendCoach(){
var d=getD(),inp=$('coach-input');
if(!d||!inp||!inp.value.trim())return;
var userMsg=inp.value.trim();
inp.value='';
if(!d._coachMsgs)d._coachMsgs=[];
d._coachMsgs.push({role:'user',text:userMsg});
saveData();
var scroll=$('coach-scroll');
var loading=$('coach-loading');
if(scroll){
var div=document.createElement('div');
div.className='coach-msg user';
div.innerHTML='<div class="coach-sender">You</div>'+esc(userMsg).replace(/\n/g,'<br>');
scroll.insertBefore(div,loading);
scroll.scrollTop=scroll.scrollHeight;
}
if(loading)loading.style.display='block';
var pp=$('coach-presets');
if(pp)pp.style.display='none';
var ctx=buildCoachContext(d);
var sysPrompt='You are a Decision Coach inside the Judgment \u2014 Critical Thinking app, a decision-training tool. You have access to the user\'s full decision analysis.\n\nHere is their current state:\n'+ctx+'\n\nYour role:\n- Help them think more clearly, not think for them\n- Ask sharp questions that expose blind spots\n- Challenge assumptions with warmth but directness\n- Reference their specific answers\n- Keep responses to 2-3 short paragraphs\n- Be honest. If they are avoiding something, name it.\n- Never make the decision for them. Build their judgment muscle.\n- Write in a direct, warm, slightly provocative tone';
var apiMsgs=[{role:'user',content:sysPrompt}];
var history=d._coachMsgs;
var start=Math.max(0,history.length-10);
for(var i=start;i<history.length;i++){
apiMsgs.push({role:history[i].role==='user'?'user':'assistant',content:history[i].text});
}
fetch(CLAUDE_API_URL,{
method:'POST',
headers:{'Content-Type':'application/json'},
body:JSON.stringify({model:'claude-sonnet-4-20250514',max_tokens:1000,messages:apiMsgs})
}).then(function(r){return r.json()}).then(function(j){
var text='';
if(j.content){for(var i=0;i<j.content.length;i++)if(j.content[i].text)text+=j.content[i].text}
if(!text)text='I had trouble generating a response. Try rephrasing.';
d._coachMsgs.push({role:'ai',text:text});
saveData();
if(loading)loading.style.display='none';
if(scroll){
var div=document.createElement('div');
div.className='coach-msg ai';
div.innerHTML='<div class="coach-sender">\u2726 Decision Coach</div>'+esc(text).replace(/\n/g,'<br>');
scroll.insertBefore(div,loading);
scroll.scrollTop=scroll.scrollHeight;
}
}).catch(function(){
if(loading)loading.style.display='none';
if(scroll){
var div=document.createElement('div');
div.className='coach-msg ai';
div.innerHTML='<div class="coach-sender">\u2726 Decision Coach</div><span style="color:#9B2D3F">Connection error. Try again.</span>';
scroll.appendChild(div);
}
});
}

// ============================================================
// DASHBOARD
// ============================================================
function dashSectionsDone(d){
var n=0,c=(d.flow&&d.flow.completed)||{};
for(var i=0;i<FLOW_SECTIONS.length;i++){if(c[FLOW_SECTIONS[i].id])n++}
return n;
}

function buildNudges(){
var nudges=[];
for(var i=0;i<data.decisions.length;i++){
var d=data.decisions[i],f=d.flow||{},age=daysSince(d.createdAt);
// Resolved but not debriefed
if(d.resolved&&!f.debriefKnow&&!f.debriefSurprise&&!f.debriefNextTime){
nudges.push({priority:0,icon:'\u26A0',color:'#9B2D3F',text:'<strong>'+esc(d.title)+'</strong> is resolved but you haven\u2019t debriefed. The lesson is where the value is.',action:'go(\'detail\',\''+d.id+'\')',btn:'Open Debrief'});
}
// Has final call but old, no debrief yet
else if(!d.resolved&&f.finalCall&&age>=14&&!f.debriefKnow){
nudges.push({priority:1,icon:'\u25C8',color:'var(--gold-light)',text:'You decided on <strong>'+esc(d.title)+'</strong> '+age+' days ago. Time to check in \u2014 what\u2019s happened since?',action:'go(\'detail\',\''+d.id+'\')',btn:'Open Debrief'});
}
// Old decision, incomplete analysis
else if(!d.resolved&&!f.finalCall&&age>=7){
nudges.push({priority:2,icon:'\u25CE',color:'var(--stone)',text:'<strong>'+esc(d.title)+'</strong> has been open for '+age+' days without a final call. Still deciding, or avoiding?',action:'go(\'detail\',\''+d.id+'\')',btn:'Continue Analysis'});
}
}
nudges.sort(function(a,b){return a.priority-b.priority});
return nudges;
}

var profileGenerating=false,profileError=false;
function decidedCount(){var n=0;data.decisions.forEach(function(d){if((d.flow||{}).finalCall)n++});return n}
function bdRefreshDash(){var _bs=document.getElementById('boardStage');if(currentPage==='dashboard'&&_bs&&_bs.classList.contains('stage-full')){bdRenderDash();}else{render();}}
function buildProfilePrompt(){
var qKeys=['description','leaning','options','caseFor','caseAgainst','friendTest','confirmation','sunkCost','anchoring','wwhbt','premortem','earlyWarning','provisional'];
var qList=qKeys.map(function(k,i){return (i+1)+'. '+qText(k)}).join('\n');
var pool=data.decisions.filter(function(d){return d.flow&&d.flow.finalCall});
var ctx='DECIDED DECISIONS: '+pool.length+'\n\n';
for(var i=0;i<pool.length;i++){
var d=pool[i],f=d.flow||{};
ctx+='--- DECISION '+(i+1)+': "'+d.title+'" ('+d.category+') ---\n';
ctx+='Status: '+(d.resolved?'Resolved':'Active')+'\n';
if(d.description)ctx+='Problem/context: "'+d.description+'"\n';
if(d.leaning)ctx+='Initial leaning: "'+d.leaning+'"\n';
if(f.options)ctx+='Options check: "'+f.options+'"\n';
if(f.caseFor)ctx+='Case for: "'+f.caseFor+'"\n';
if(f.caseAgainst)ctx+='Case against: "'+f.caseAgainst+'"\n';
if(f.friendTest)ctx+='Friend test: "'+f.friendTest+'"\n';
if(f.confirmation)ctx+='Confirmation bias check: "'+f.confirmation+'"\n';
if(f.sunkCost)ctx+='Sunk cost check: "'+f.sunkCost+'"\n';
if(f.anchoring)ctx+='Anchoring check: "'+f.anchoring+'"\n';
if(f.wwhbt)ctx+='What would have to be true to be wrong: "'+f.wwhbt+'"\n';
if(f.premortem)ctx+='Pre-mortem: "'+f.premortem+'"\n';
if(f.earlyWarning)ctx+='Early warning: "'+f.earlyWarning+'"\n';
if(f.provisional)ctx+='Provisional decision: "'+f.provisional+'"\n';
if(f.challengeAI)ctx+='AI challenge given: "'+f.challengeAI+'"\n';
if(f.challengeResponse)ctx+='Their response to challenge: "'+f.challengeResponse+'"\n';
if(f.finalCall)ctx+='Final call: "'+f.finalCall+'"\n';
if(f.provisional&&f.finalCall&&f.provisional.trim()!==f.finalCall.trim())ctx+='NOTE: They changed their mind during the process.\n';
if(f.debriefKnow)ctx+='Debrief - what they know now: "'+f.debriefKnow+'"\n';
if(f.debriefSurprise)ctx+='Debrief - what surprised them: "'+f.debriefSurprise+'"\n';
if(f.debriefNextTime)ctx+='Debrief - lesson for next time: "'+f.debriefNextTime+'"\n';
var skipped=[];
if(!f.options)skipped.push('Options check');
if(!f.caseAgainst)skipped.push('Case against');
if(!f.friendTest)skipped.push('Friend test');
if(!f.confirmation)skipped.push('Confirmation bias');
if(!f.sunkCost)skipped.push('Sunk cost');
if(!f.anchoring)skipped.push('Anchoring');
if(!f.wwhbt)skipped.push('WWHBT');
if(!f.premortem)skipped.push('Pre-mortem');
if(!f.earlyWarning)skipped.push('Early warning');
if(skipped.length)ctx+='Sections skipped: '+skipped.join(', ')+'\n';
ctx+='\n';
}
var sysPrompt='You are the Decision Profile Analyst inside the Judgment \u2014 Critical Thinking app, a decision-training module in NextChapter\'s Leadership Edge program. The app trains one skill: making better decisions by examining your own thinking. The person works through real decisions from their life and work in a structured sequence. They state the problem and their initial leaning, check whether they have real alternatives, argue the case for and against, run a friend test, check themselves for confirmation bias, sunk cost, and anchoring, describe what would have to be true for them to be wrong, write a pre-mortem failure story, set an early warning sign, and make a provisional decision. An AI then challenges their reasoning, they respond, make their final call, and close the file with a debrief on what they learned. Your job is to read everything they wrote across all of their decisions and hold up an honest mirror: how this person actually decides, where their judgment is strong, where it fails them, and what to work on next. The profile you write appears on their Dashboard and is a core part of their training.\n\nThese are the questions they answered in each decision:\n'+qList+'\n\nWrite a decision profile for them. This should be:\n\n1. GENUINE INSIGHT, not flattery. Read the actual content of what they wrote and identify real patterns.\n\n2. Structured as:\n- WHO THEY ARE AS A DECIDER (2-3 sentences capturing their core tendencies)\n- STRENGTHS (what they genuinely do well, with evidence from their decisions)\n- BLIND SPOTS (what they consistently miss, avoid, or get wrong \u2014 be specific)\n- PATTERNS (recurring themes across decisions: what surprises them, what lessons repeat, whether they change their mind, what kinds of failure they imagine)\n- FOR NEXT TIME (2-3 specific things to focus on in their next decision, based on actual evidence)\n\n3. Written in second person ("you tend to..."), direct, warm, no hedging. If something is clearly a weakness, say so. If a debrief lesson keeps repeating, point out they haven\'t learned it yet.\n\n4. Keep it to roughly 400-600 words total. Dense with insight, no filler.\n\nIMPORTANT: Base everything on what they ACTUALLY WROTE. Don\'t invent patterns that aren\'t there. If the data is thin, say so \u2014 "you\'ve only completed N decisions, so patterns are provisional" \u2014 but still give what insight you can.';
return sysPrompt+'\n\nHere is the data:\n'+ctx;
}
function generateProfile(){
if(decidedCount()<1||profileGenerating)return;
profileGenerating=true;profileError=false;
bdRefreshDash();
fetch(CLAUDE_API_URL,{
method:'POST',
headers:{'Content-Type':'application/json'},
body:JSON.stringify({model:'claude-sonnet-4-20250514',max_tokens:3000,messages:[{role:'user',content:buildProfilePrompt()}]})
}).then(function(r){return r.json()}).then(function(j){
var text='';
if(j.content){for(var ci=0;ci<j.content.length;ci++)if(j.content[ci].text)text+=j.content[ci].text}
if(!text)text='Could not generate profile. Try again.';
if(!data.profile)data.profile={};
data.profile.text=text;
data.profile.generatedAt=Date.now();
data.profile.decisionCount=decidedCount();
profileGenerating=false;
saveData();
bdRefreshDash();
}).catch(function(err){
console.error('Profile error:',err);
profileGenerating=false;profileError=true;
bdRefreshDash();
});
}

// === AI STATE EXPORTS — the exact prompts, downloadable for locally hosted use ===
function dlDownload(name,text){
var blob=new Blob([text],{type:'text/markdown'});
var url=URL.createObjectURL(blob);
var a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();
setTimeout(function(){document.body.removeChild(a);URL.revokeObjectURL(url)},0);
}
function buildAIState1Md(){
var md='# Judgment \u2014 AI State Export 1: Challenge Prompts\n\n';
md+='Exported '+fmt(Date.now())+'.\n\n';
md+='Each section below is the exact prompt the Judgment \u2014 Critical Thinking app sends to the AI to compose the Challenge for that decision. Paste a section into Claude to see the challenge it would generate.\n\n';
var n=0;
data.decisions.forEach(function(d){var f=d.flow||{};
if(!f.provisional)return;n++;
md+='---\n\n## '+n+'. '+d.title+'\n\n';
md+='```\n'+buildChallengePrompt(d).sys+'\n```\n\n';
});
if(!n)md+='_No decision has reached the Challenge stage yet. The Challenge is composed once a provisional decision is filed._\n';
return md;
}
function exportAIState1(){dlDownload('judgment-ai-state-1-challenges.md',buildAIState1Md())}
function buildAIState2Md(){
var md='# Judgment \u2014 AI State Export 2: Written Profile Prompt\n\n';
md+='Exported '+fmt(Date.now())+' \u00B7 '+data.decisions.length+' decision(s), '+decidedCount()+' decided.\n\n';
md+='Below is the exact prompt the Judgment \u2014 Critical Thinking app sends to the AI when the written profile is generated or regenerated. Paste it into Claude to see the profile it would produce from the current decisions.\n\n';
if(decidedCount()<1)md+='_Note: the in-app Generate button unlocks once one decision reaches its final call. This export shows the prompt as it stands anyway._\n\n';
md+='```\n'+buildProfilePrompt()+'\n```\n';
return md;
}
function exportAIState2(){dlDownload('judgment-ai-state-2-profile.md',buildAIState2Md())}


// ============================================================
// SELF-ASSESSMENT
// ============================================================
var assessStep=0;
var assessRetakeBuf=null; /* F-4 option C (ruled July 29): retake answers accumulate here, in memory only — the persisted assessment is replaced solely by completing all ten questions. No abandonment detection exists or is needed; reload/sign-out discards the buffer and the last completed result stands. */
var assessHistIdx=null;
var assessGhostSel={},assessGhostOffer=[]; /* ruled July 29: compare checkboxes \u2014 ghost threads are opt-in, max the last three offered, keyed by completedAt */
/*BOARD-BUILDER-START*/
var W=1500,H=1384;
var INK='#3A3226',BOARD='#E9E1CE',REDI='#9E3B2E',SLATE='#5A7D8A',GREEN='#1B6B5A',BROWN='#8B5E3C',GOLDT='#C99A2E',FMAN='#F1E5C9',FMAN_D='#E7D8B4';
var P1='#2D5A8E',P2='#E8621A',P3='#1B6B5A';
var VIBES={
modern:{name:'MODERN',board:'#D5DEE9',ink:'#1E2530',red:'#9B2D3F',goldT:'#E8621A',white:'#FFFFFF',
 p1:'#2D5A8E',p2:'#E8621A',p3:'#1B6B5A',slate:'#076D9E',green:'#1B6B5A',brown:'#8B5E3C',pre:'#076D9E',purple:'#6B4C8A',
 stocks:{s1:'#F7F9FB',s2:'#FFFFFF',s3:'#FAF7F5',s4:'#FBF4F5',s5:'#F4F9FB',s6:'#F4F9FB',s7:'#F5F9F8',s8:'#FDF7F3',s9:'#F5F9F8',white:'#FFFFFF'},
 man:'#FFFFFF',manD:'#FDE8D8',pull:'#FFFFFF',
 tex:false,rx:14,cardRx:7,rotM:0.3,rail:true,tape:false,pinStyle:'magnet',
 sh:{dx:0,dy:6,bl:9,col:'#1E2530',op:0.16},pinSh:0.35,
 cardStroke:'rgba(30,37,48,0.28)',cardSW:1,cardSWH:1.5,
 tw:{main:[1.8,0.55],next:[1.8,0.6],fut:[1,0.22]},knotOp:0.5,
 stamp:'single',thread:'#E8621A',qpin:'#E8621A',keypin:'#58656F',ghostPin:'#8E9BAA',resPin:'#1B6B5A',clipCol:'#58656F',gthreads:['#345E9C','#177A63','#A63D52'],
 folderCols:{Career:'#2D5A8E',Strategy:'#6B4C8A',Investment:'#1B6B5A','Team/People':'#8B5E3C',Product:'#076D9E',Personal:'#9B2D3F',Other:'#58656F',_:'#E8621A'},ghostOp:0.34},
modernDark:{name:'MODERN',board:'#1D2531',ink:'#E2E9F1',red:'#E07788',goldT:'#F07A37',white:'#2C3846',
 p1:'#6B9FE0',p2:'#F07A37',p3:'#4FB39A',slate:'#38B5EF',green:'#4FB39A',brown:'#C8956A',pre:'#38B5EF',purple:'#A688D0',
 stocks:{s1:'#2A3745',s2:'#2C3846',s3:'#323B45',s4:'#333846',s5:'#293A47',s6:'#293A47',s7:'#2A3B45',s8:'#343C45',s9:'#2A3B45',white:'#2C3846'},
 man:'#2C3846',manD:'#4E3A26',pull:'#3A4A5E',
 tex:false,rx:14,cardRx:7,rotM:0.3,rail:true,tape:false,pinStyle:'magnet',
 sh:{dx:0,dy:6,bl:9,col:'#000000',op:0.45},pinSh:0.5,
 cardStroke:'rgba(226,233,241,0.16)',cardSW:1,cardSWH:1.5,
 tw:{main:[1.8,0.6],next:[1.8,0.65],fut:[1,0.3]},knotOp:0.6,
 stamp:'single',thread:'#F07A37',qpin:'#F07A37',keypin:'#8E9BAA',ghostPin:'#5B6875',resPin:'#4FB39A',clipCol:'#9DAAB9',gthreads:['#7FA8E8','#54C4A8','#EA8A9B'],
 folderCols:{Career:'#6B9FE0',Strategy:'#A688D0',Investment:'#4FB39A','Team/People':'#C8956A',Product:'#38B5EF',Personal:'#E07788',Other:'#8E9BAA',_:'#F07A37'},ghostOp:0.5}};
var VIBE='modern',V=VIBES[VIBE];
var BD_PARTS=[
{id:'p1',num:'I',name:'The Frame',color:P1,ck:'p1',sections:['problem']},
{id:'p2',num:'II',name:'The Examination',color:P2,ck:'p2',sections:['thecase','biascheck','stress']},
{id:'p3',num:'III',name:'The Call',color:P3,ck:'p3',sections:['provisional','challenge','final','debrief']}];
function applyVibe(){var _dk=(typeof getTheme==='function'&&getTheme()==='dark');V=(_dk&&VIBES[VIBE+'Dark'])?VIBES[VIBE+'Dark']:VIBES[VIBE];
INK=V.ink;BOARD=V.board;REDI=V.red;SLATE=V.slate;GREEN=V.green;BROWN=V.brown;GOLDT=V.goldT;
P1=V.p1;P2=V.p2;P3=V.p3;FMAN=V.man;FMAN_D=V.manD;
BD_PARTS.forEach(function(p){p.color=V[p.ck]});
CARDS.forEach(function(c){c.stock=V.stocks[c.stockK];c.head=V[c.headK]});}
function bdPartOf(id){for(var i=0;i<BD_PARTS.length;i++)if(BD_PARTS[i].sections.indexOf(id)>=0)return BD_PARTS[i];return null}
var ORDER=['problem','thecase','biascheck','stress','provisional','challenge','final','debrief'];
function escS(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
var HELV_W={' ':278,'!':278,'\"':355,"'":191,'(':333,')':333,'*':389,'+':584,',':278,'-':333,'.':278,'/':278,'0':556,'1':556,'2':556,'3':556,'4':556,'5':556,'6':556,'7':556,'8':556,'9':556,':':278,';':278,'?':556,'@':1015,'A':667,'B':667,'C':722,'D':722,'E':667,'F':611,'G':778,'H':722,'I':278,'J':500,'K':667,'L':556,'M':833,'N':722,'O':778,'P':667,'Q':778,'R':722,'S':667,'T':611,'U':722,'V':667,'W':944,'X':667,'Y':667,'Z':611,'a':556,'b':556,'c':500,'d':556,'e':556,'f':278,'g':556,'h':556,'i':222,'j':222,'k':500,'l':222,'m':833,'n':556,'o':556,'p':556,'q':556,'r':333,'s':500,'t':278,'u':556,'v':500,'w':722,'x':500,'y':500,'z':500,'\u2014':1000,'\u2013':556,'\u2019':191,'\u2018':191,'\u201C':333,'\u201D':333,'\u2192':584,'\u2194':584,'\u00B7':278};
function textW(s,size,fam,ls){s=String(s||'');var w=0;for(var i=0;i<s.length;i++){var g=HELV_W[s[i]];if(g===undefined)g=556;w+=(fam===1)?600:g}var f=(fam===2)?0.88:1;return w*size*f/1000+(ls||0)*Math.max(0,s.length-1)}
function wrapText(s,budgetPx,maxLines,size,fam){s=String(s||'');var words=s.split(/\s+/),lines=[],cur='';
for(var i=0;i<words.length;i++){var t=cur?cur+' '+words[i]:words[i];if(textW(t,size,fam)>budgetPx&&cur){lines.push(cur);cur=words[i]}else cur=t;
if(lines.length===maxLines)break}
if(lines.length<maxLines&&cur)lines.push(cur);
if((lines.length===maxLines&&(cur&&lines[maxLines-1]!==cur))||words.join(' ').length>lines.join(' ').length)lines[lines.length-1]=lines[lines.length-1].replace(/\s*\S*$/,'')+' \u2026';
return lines}
var CARDS=[
{key:'description',sec:'problem',letter:'A',label:'THE SITUATION',x:108,y:282,w:205,h:138,rot:-1.2,stockK:'s1',headK:'p1',ruled:true},
{key:'leaning',sec:'problem',letter:'B',label:'INITIAL POSITION',x:108,y:462,w:205,h:120,rot:1.4,voice:true,stockK:'s1',headK:'p1',hub:true},
{key:'options',sec:'problem',letter:'C',label:'THE THIRD OPTION',x:108,y:624,w:205,h:132,rot:-0.7,stockK:'s1',headK:'p1',ruled:true},
{key:'caseFor',sec:'thecase',letter:'D',label:'THE CASE FOR',x:452,y:282,w:210,h:150,rot:-1.4,stockK:'s2',headK:'green',tag:'FOR'},
{key:'caseAgainst',sec:'thecase',letter:'E',label:'THE CASE AGAINST',x:828,y:282,w:210,h:150,rot:1.1,stockK:'s2',headK:'red',tag:'AGAINST'},
{key:'friendTest',sec:'thecase',letter:'F',label:'THE FRIEND TEST',x:640,y:476,w:210,h:126,rot:-0.5,stockK:'s3',headK:'brown'},
{key:'confirmation',sec:'biascheck',letter:'G',label:'BIAS \u00B7 CONFIRMATION',x:452,y:650,w:162,h:112,rot:-1.6,stockK:'s4',headK:'red'},
{key:'sunkCost',sec:'biascheck',letter:'H',label:'BIAS \u00B7 SUNK COST',x:664,y:658,w:162,h:112,rot:1.2,stockK:'s4',headK:'red'},
{key:'anchoring',sec:'biascheck',letter:'I',label:'BIAS \u00B7 ANCHORING',x:876,y:650,w:162,h:112,rot:-0.9,stockK:'s4',headK:'red'},
{key:'wwhbt',sec:'stress',letter:'J',label:'CONDITIONS OF FAILURE',x:391,y:816,w:220,h:124,rot:0.9,stockK:'s5',headK:'slate'}, /* +24w for the title (July 28 ruling) */
{key:'premortem',sec:'stress',letter:'K',label:'THE PRE-MORTEM',x:629,y:826,w:232,h:132,rot:-1.2,stockK:'s6',headK:'pre',report:true},
{key:'earlyWarning',sec:'stress',letter:'L',label:'THE TRIPWIRE',x:891,y:816,w:196,h:124,rot:0.8,stockK:'s5',headK:'slate'},
{key:'provisional',sec:'provisional',letter:'M',label:'PROVISIONAL DECISION',x:1170,y:282,w:230,h:118,rot:1.1,voice:true,stockK:'s7',headK:'p3'},
{key:'challengeAI',sec:'challenge',letter:'N',label:'THE CHALLENGE',x:1138,y:452,w:300,h:180,rot:-0.6,memo:true,stockK:'white',headK:'red',ghostLabel:'AWAITING THE CHALLENGE'},
{key:'challengeResponse',sec:'challenge',letter:'O',label:'RESPONSE TO CHALLENGE',x:1180,y:620,w:214,h:118,rot:-1.6,stockK:'s7',headK:'p3',clip:true},
{key:'finalCall',sec:'final',letter:'P',label:'FINAL CALL',x:1162,y:844,w:250,h:140,rot:0.9,voice:true,verdict:true,stockK:'s8',headK:'p3',heavy:true},
{key:'debriefKnow',sec:'debrief',letter:'Q',label:'WHAT I KNOW NOW',x:420,y:1196,w:180,h:112,rot:-1.3,stockK:'s9',headK:'p3'},
{key:'debriefSurprise',sec:'debrief',letter:'R',label:'WHAT SURPRISED ME',x:660,y:1206,w:180,h:110,rot:1.1,stockK:'s9',headK:'p3'},
{key:'debriefNextTime',sec:'debrief',letter:'S',label:'FOR NEXT TIME',x:900,y:1196,w:180,h:112,rot:-0.6,stockK:'s9',headK:'p3'}];
var PATH_SEQ=(function(){var p=[];for(var i=0;i<CARDS.length-1;i++)p.push([CARDS[i].key,CARDS[i+1].key]);return p})();
function cardByKey(k){for(var i=0;i<CARDS.length;i++)if(CARDS[i].key===k)return CARDS[i];return null}
function pinPt(c){return[c.x+c.w/2,c.y+8]}
function boardDefs(){return '<defs>'
+'<filter id="bgrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.36 0 0 0 0 0.31 0 0 0 0 0.24 0 0 0 0.05 0"/><feComposite operator="over" in2="SourceGraphic"/></filter>'
+'<filter id="weave" x="0" y="0" width="100%" height="100%"><feTurbulence type="turbulence" baseFrequency="0.012 0.11" numOctaves="2" seed="8" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.30 0 0 0 0 0.26 0 0 0 0 0.20 0 0 0 0.045 0"/><feComposite operator="over" in2="SourceGraphic"/></filter>'
+'<filter id="cardsh" x="-30%" y="-30%" width="160%" height="160%">'+(V.tex?'':'<feDropShadow dx="0" dy="1" stdDeviation="1.1" flood-color="#1E2530" flood-opacity="0.18"/>')+'<feDropShadow dx="'+V.sh.dx+'" dy="'+V.sh.dy+'" stdDeviation="'+V.sh.bl+'" flood-color="'+V.sh.col+'" flood-opacity="'+V.sh.op+'"/></filter>'
+'<filter id="pinsh" x="-80%" y="-80%" width="260%" height="260%"><feDropShadow dx="0.8" dy="1.8" stdDeviation="1.4" flood-color="'+V.sh.col+'" flood-opacity="'+V.pinSh+'"/></filter>'
+'<radialGradient id="vign" cx="50%" cy="46%" r="78%"><stop offset="62%" stop-color="#2A241C" stop-opacity="0"/><stop offset="100%" stop-color="#2A241C" stop-opacity="0.15"/></radialGradient>'
+'<pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="13" cy="13" r="1.05" fill="#1E2530" opacity="0.08"/></pattern>'
+'<linearGradient id="toplight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.45"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>' 
+'</defs>'}
function boardSurface(Wd,Ht){var h='<rect width="'+Wd+'" height="'+Ht+'" rx="'+V.rx+'" fill="'+BOARD+'"/>';
if(V.tex){h+='<rect width="'+Wd+'" height="'+Ht+'" fill="'+BOARD+'" filter="url(#weave)" opacity="0.9"/>';
h+='<rect width="'+Wd+'" height="'+Ht+'" fill="'+BOARD+'" filter="url(#bgrain)" opacity="0.7"/>';
h+='<rect width="'+Wd+'" height="'+Ht+'" fill="url(#vign)"/>';
h+='<rect x="16" y="16" width="'+(Wd-32)+'" height="'+(Ht-32)+'" fill="none" stroke="'+INK+'" stroke-width="3"/>';
h+='<rect x="28" y="28" width="'+(Wd-56)+'" height="'+(Ht-56)+'" fill="none" stroke="'+INK+'" stroke-width="0.8" opacity="0.55"/>';}
else{h+='<rect width="'+Wd+'" height="'+Ht+'" rx="'+V.rx+'" fill="url(#dots)"/>';
h+='<rect width="'+Wd+'" height="260" rx="'+V.rx+'" fill="url(#toplight)"/>';
h+='<rect x="16" y="16" width="'+(Wd-32)+'" height="'+(Ht-32)+'" rx="10" fill="none" stroke="rgba(30,37,48,0.30)" stroke-width="1.5"/>';
[[30,30],[Wd-30,30],[30,Ht-30],[Wd-30,Ht-30]].forEach(function(p){h+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="2.6" fill="rgba(30,37,48,0.28)"/><circle cx="'+(p[0]-0.8)+'" cy="'+(p[1]-0.8)+'" r="0.8" fill="#FFFFFF" opacity="0.5"/>'});}
return h}
function boardBase(){var h=boardSurface(W,H);
h+='<line x1="380" y1="232" x2="380" y2="1102" stroke="'+INK+'" stroke-width="0.8" opacity="'+(V.tex?0.14:0.13)+'"/>';
h+='<line x1="1112" y1="232" x2="1112" y2="1102" stroke="'+INK+'" stroke-width="0.8" opacity="'+(V.tex?0.14:0.13)+'"/>';
h+='<line x1="70" y1="1116" x2="'+(W-70)+'" y2="1116" stroke="'+INK+'" stroke-width="0.8" opacity="'+(V.tex?0.14:0.13)+'"/>';
return h}
function bdCardRect(x,y,w,h,fill,heavy){var st=(heavy&&V.rail)?'rgba(30,37,48,0.45)':V.cardStroke;return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+V.cardRx+'" fill="'+fill+'" stroke="'+st+'" stroke-width="'+(heavy?V.cardSWH:V.cardSW)+'"/>'}
/* Rail contouring (July 28 ruling): an accent strip must carry the same
   precise contour as the card edge it fills. A straight rect overshoots the
   card's corner radius, so every corner-touching rail is CLIPPED by its
   card's rounded contour (inset 1u, radius cardRx-1, matching the stroke
   inset). Floating strips that never reach a corner keep their own rounding.
   Ids derive from the call-site coordinates. */
function railClip(id,x,y,w,h,r){return '<clipPath id="'+id+'"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+Math.max(0,r)+'"/></clipPath>'} /* no inset: the colour fills to the edge (July 28 ruling \u2014 the 1u rim removed) */
function railBar(x,y,w,col){if(!V.rail)return '';var id='rb'+Math.round(x)+'x'+Math.round(y);
return '<defs>'+railClip(id,x,y,w,60,V.cardRx)+'</defs><rect x="'+x+'" y="'+y+'" width="'+w+'" height="4" fill="'+col+'" clip-path="url(#'+id+')"/>'}
function railBarV(x,y,h,col,bw,r){var id='rv'+Math.round(x)+'x'+Math.round(y);
return '<defs>'+railClip(id,x,y,60,h,(r==null?V.cardRx:r))+'</defs><rect x="'+x+'" y="'+y+'" width="'+(bw||4)+'" height="'+h+'" fill="'+col+'" clip-path="url(#'+id+')"/>'}
function headerCard(){var x=548,y=44,w=404,hh=78;
var h='<g transform="rotate('+(-0.5*V.rotM)+' '+(x+w/2)+' '+(y+hh/2)+')"><g filter="url(#cardsh)">';
h+=bdCardRect(x,y,w,hh,V.white,false);
h+=railBar(x,y,w,GOLDT);
h+='</g><text x="'+(x+w/2)+'" y="'+(y+24)+'" font-family="DM Mono" font-size="9.5" letter-spacing="2" text-anchor="middle" fill="'+INK+'" >JUDGMENT \u00B7 LEADERSHIP EDGE \u00B7 MODULE I</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+51)+'" font-family="Cormorant Garamond" font-size="25" letter-spacing="6" text-anchor="middle" fill="'+INK+'">THE DECISION BOARD</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+68)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'">The working record of a decision</text>';
h+='</g>';
if(V.tape)h+=tape(x+w/2-30,y-8,60,-1);else h+=pin(x+w/2,y+6,V.keypin,false);
return h}
function questionCard(title){var w=540,x=(W-w)/2,y=134,hh=56;
var h='<g transform="rotate('+(0.4*V.rotM)+' '+(x+w/2)+' '+(y+hh/2)+')"><g filter="url(#cardsh)">';
h+=bdCardRect(x,y,w,hh,V.white,false);
if(V.rail)h+=railBarV(x,y,hh,GOLDT,3.5);
else h+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+hh+'" fill="none" stroke="'+GOLDT+'" stroke-width="2.2" opacity="0.35"/>';
h+='</g><text x="'+(x+w/2)+'" y="'+(y+19)+'" font-family="DM Mono" font-size="9" letter-spacing="3" text-anchor="middle" fill="'+INK+'" opacity="0.85">THE QUESTION</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+43)+'" font-family="Cormorant Garamond" font-style="italic" font-size="22" text-anchor="middle" fill="'+INK+'">'+escS(title)+'</text>';
h+='</g>';
h+=pin(x+w/2,y+7,V.qpin,false);
return h}
function keyCard(){var x=1240,y=1222,w=214,hh=80;
var h='<g transform="rotate('+(1*V.rotM)+' '+(x+w/2)+' '+(y+hh/2)+')"><g filter="url(#cardsh)">';
h+=bdCardRect(x,y,w,hh,V.white,false);
h+='</g><text x="'+(x+11)+'" y="'+(y+19)+'" font-family="DM Mono" font-size="9" letter-spacing="1.6" fill="'+INK+'">READING THE BOARD</text>';
h+='<line x1="'+(x+11)+'" y1="'+(y+25)+'" x2="'+(x+w-11)+'" y2="'+(y+25)+'" stroke="'+INK+'" stroke-width="0.7" opacity="0.5"/>';
h+='<line x1="'+(x+13)+'" y1="'+(y+38)+'" x2="'+(x+37)+'" y2="'+(y+38)+'" stroke="'+INK+'" stroke-width="1.3" opacity="0.55"/><polygon points="-3,-3 -3,3 4,0" transform="translate('+(x+25)+','+(y+38)+')" fill="'+INK+'" opacity="0.7"/><text x="'+(x+44)+'" y="'+(y+41)+'" font-family="Cormorant Garamond" font-style="italic" font-size="11.5" fill="'+INK+'">where you have been</text>';
h+='<line x1="'+(x+13)+'" y1="'+(y+52)+'" x2="'+(x+37)+'" y2="'+(y+52)+'" stroke="'+INK+'" stroke-width="1.3" opacity="0.6" stroke-dasharray="6 4"/><path d="M '+(x+31)+','+(y+48.5)+' l 7,3.5 l -7,3.5 z" fill="'+INK+'" opacity="0.7"/><text x="'+(x+44)+'" y="'+(y+55)+'" font-family="Cormorant Garamond" font-style="italic" font-size="11.5" fill="'+INK+'">your next step</text>';
h+='<line x1="'+(x+13)+'" y1="'+(y+66)+'" x2="'+(x+37)+'" y2="'+(y+66)+'" stroke="'+INK+'" stroke-width="1" opacity="0.25"/><text x="'+(x+44)+'" y="'+(y+69)+'" font-family="Cormorant Garamond" font-style="italic" font-size="11.5" fill="'+INK+'">the road ahead</text>';
h+='</g>';
h+=pin(x+w/2,y+7,V.keypin,false);
return h}
function tape(x,y,len,rot){if(!V.tape)return '';return '<g transform="rotate('+rot+' '+(x+len/2)+' '+(y+9)+')"><rect x="'+x+'" y="'+y+'" width="'+len+'" height="18" fill="#D8CFB6" opacity="0.85" stroke="'+INK+'" stroke-width="0.4" stroke-opacity="0.25"/></g>'}
function paperclip(x,y,rot){return '<g transform="rotate('+rot+' '+x+' '+y+')" opacity="0.9"><path d="M '+x+','+y+' v -8 a 5,5 0 0 1 10,0 v 26 a 7.5,7.5 0 0 1 -15,0 v -22 a 3.2,3.2 0 0 1 6.4,0 v 19" fill="none" stroke="'+V.clipCol+'" stroke-width="2" stroke-linecap="round"/></g>'}
function columnHeader(cx,y,label,color,num){var h='';
h+='<circle cx="'+cx+'" cy="'+(y-34)+'" r="11" fill="'+color+'" opacity="'+(V.rail?1:0.9)+'"/><text x="'+cx+'" y="'+(y-30)+'" font-family="Cormorant Garamond" font-size="14" text-anchor="middle" fill="'+V.white+'">'+num+'</text>';
h+='<rect x="'+(cx-(label.length*7.3+16))+'" y="'+(y-17)+'" width="'+(label.length*14.6+32)+'" height="30" fill="'+BOARD+'"/>'; /* halo: the travel line breaks at the wording (July 28 ruling) */
h+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="4" text-anchor="middle" fill="'+INK+'" opacity="0.85">'+label+'</text>';
h+='<line x1="'+(cx-70)+'" y1="'+(y+9)+'" x2="'+(cx+70)+'" y2="'+(y+9)+'" stroke="'+color+'" stroke-width="2" opacity="0.6" stroke-linecap="round"/>';
return h}
function decidedStamp(cx,cy,r){r=r||24;var k=r/24,
sw=Math.round(220*k)/100,sw2=Math.round(200*k)/100,ir=Math.round(1900*k)/100,iw=Math.round(80*k)/100,
fs=Math.round(900*k)/100,ls=Math.round(100*k)/100,ty=Math.round((cy+3.5*k)*100)/100;
if(V.stamp==='single')return '<g style="pointer-events:none" transform="rotate(-8 '+cx+' '+cy+')" opacity="0.9"><circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="'+REDI+'" stroke-width="'+sw+'"/><text x="'+cx+'" y="'+ty+'" font-family="DM Mono" font-size="'+fs+'" letter-spacing="'+ls+'" text-anchor="middle" fill="'+REDI+'">DECIDED</text></g>';
return '<g style="pointer-events:none" transform="rotate(-10 '+cx+' '+cy+')" opacity="0.9"><circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="'+REDI+'" stroke-width="'+sw2+'"/><circle cx="'+cx+'" cy="'+cy+'" r="'+ir+'" fill="none" stroke="'+REDI+'" stroke-width="'+iw+'"/><text x="'+cx+'" y="'+ty+'" font-family="DM Mono" font-size="'+fs+'" letter-spacing="'+ls+'" text-anchor="middle" fill="'+REDI+'">DECIDED</text></g>'}
function pin(cx,cy,color,pulse,anim){var h;
if(V.pinStyle==='magnet'){h='<g'+(anim?' class="pin-in"':'')+'><g filter="url(#pinsh)"><circle cx="'+cx+'" cy="'+cy+'" r="6" fill="'+color+'"/><circle cx="'+(cx-1.7)+'" cy="'+(cy-1.7)+'" r="1.5" fill="#FFFFFF" opacity="0.7"/></g></g>';}
else{h='<g'+(anim?' class="pin-in"':'')+'><g filter="url(#pinsh)"><circle cx="'+cx+'" cy="'+cy+'" r="6.2" fill="'+color+'"/><circle cx="'+(cx-1.8)+'" cy="'+(cy-1.8)+'" r="1.7" fill="#FFFFFF" opacity="0.55"/><circle cx="'+cx+'" cy="'+cy+'" r="6.2" fill="none" stroke="'+INK+'" stroke-width="0.8" opacity="0.55"/></g></g>';}
if(pulse)h+='<circle class="pin-pulse" cx="'+cx+'" cy="'+cy+'" r="12" fill="none" stroke="'+color+'" stroke-width="1.6"/>';
return h}
function exhibitCard(c,val,state){
var part=bdPartOf(c.sec),color=part.color;
var filled=!!val;
var isCur=state.current===c.sec;
var isAnim=state.anim&&state.anim.indexOf(c.key)>=0;
var g='<g id="card-'+c.key+'" class="bd-click'+(isAnim?' card-in':'')+'" data-sec="'+c.sec+'" data-key="'+c.key+'">';
g+='<rect x="'+(c.x-8)+'" y="'+(c.y-12)+'" width="'+(c.w+16)+'" height="'+(c.h+20)+'" fill="none" pointer-events="all"/>';
g+='<g class="bd-lift">';
var cx=c.x+c.w/2;
if(!filled){
var locked=!isCur&&!state.done[c.sec];
g+='<g opacity="'+(locked?V.ghostOp:0.85)+'">';
g+='<rect x="'+c.x+'" y="'+c.y+'" width="'+c.w+'" height="'+c.h+'" rx="'+(V.cardRx||2)+'" fill="'+(isCur?(V.rail?'rgba(255,255,255,0.55)':'rgba(255,253,246,0.4)'):(V.rail?'rgba(255,255,255,0.30)':'none'))+'" stroke="'+INK+'" stroke-width="1.1" stroke-dasharray="5 5" opacity="'+(V.rail?0.85:0.65)+'"/>';
var gl=c.ghostLabel||c.label,glSmall=(c.w<=180||gl.length>20);
g+='<text x="'+cx+'" y="'+(c.y+c.h/2-2)+'" font-family="Cormorant Garamond" font-size="'+(glSmall?10.5:12.5)+'" font-weight="500" letter-spacing="'+(glSmall?1:1.8)+'" text-anchor="middle" fill="'+INK+'">'+gl+'</text>';
g+='<text x="'+cx+'" y="'+(c.y+c.h/2+16)+'" font-family="Cormorant Garamond" font-style="italic" font-size="12" text-anchor="middle" fill="'+INK+'" opacity="0.8">'+(locked?'opens when the path arrives':'to be filed \u2014 open the log')+'</text>';
if(isCur)g+='<g transform="rotate('+(2*V.rotM)+' '+(c.x+c.w-34)+' '+(c.y+c.h-14)+')"><rect x="'+(c.x+c.w-62)+'" y="'+(c.y+c.h-24)+'" width="52" height="18" rx="'+(V.rail?9:0)+'" fill="'+GOLDT+'" opacity="0.92"/><text x="'+(c.x+c.w-36)+'" y="'+(c.y+c.h-11)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="middle" fill="'+V.white+'">OPEN \u2192</text></g>';
g+='</g>';
g+=pin(cx,c.y+8,isCur?color:V.keypin,isCur);
g+='</g></g>';return g}
g+='<g transform="rotate('+(c.rot*V.rotM)+' '+cx+' '+(c.y+c.h/2)+')"><g filter="url(#cardsh)">';
g+=bdCardRect(c.x,c.y,c.w,c.h,c.stock||V.white,c.heavy);
if(c.heavy&&!V.rail)g+='<rect x="'+(c.x+4)+'" y="'+(c.y+4)+'" width="'+(c.w-8)+'" height="'+(c.h-8)+'" fill="none" stroke="'+INK+'" stroke-width="0.6" opacity="0.6"/>';
if(!V.rail)g+='<rect x="'+c.x+'" y="'+c.y+'" width="'+c.w+'" height="'+c.h+'" fill="none" stroke="'+color+'" stroke-width="2.4" opacity="0.14"/>';
var headCol=c.head||color;
var bodyY;
if(c.memo){
if(V.rail)g+='<path d="M '+c.x+','+(c.y+24)+' v-17 q0,-6 6,-6 h '+(c.w-12)+' q6,0 6,6 v17 z" fill="'+REDI+'"/>';
else g+='<rect x="'+c.x+'" y="'+c.y+'" width="'+c.w+'" height="24" fill="'+REDI+'"/>';
g+='</g><text x="'+(c.x+12)+'" y="'+(c.y+16.5)+'" font-family="Cormorant Garamond" font-size="13" font-weight="500" letter-spacing="1.8" fill="'+V.white+'">'+c.label+'</text>';
bodyY=c.y+42;
}else{
g+=railBar(c.x,c.y,c.w,headCol)+'</g>';
g+='<text x="'+(c.x+12)+'" y="'+(c.y+25)+'" font-family="Cormorant Garamond" font-size="'+(c.w<=180?11.5:13)+'" font-weight="500" letter-spacing="'+(c.w<=180?1:1.4)+'" fill="'+headCol+'">'+c.label+'</text>';
if(!V.rail)g+='<line x1="'+(c.x+12)+'" y1="'+(c.y+32)+'" x2="'+(c.x+c.w-12)+'" y2="'+(c.y+32)+'" stroke="'+headCol+'" stroke-width="0.8" opacity="0.6"/>';
else g+='<line x1="'+(c.x+12)+'" y1="'+(c.y+32)+'" x2="'+(c.x+c.w-12)+'" y2="'+(c.y+32)+'" stroke="rgba(30,37,48,0.12)" stroke-width="0.8"/>';
if(c.hub)g+='<text x="'+(c.x+c.w-12)+'" y="'+(c.y+43)+'" font-family="DM Mono" font-size="7.5" letter-spacing="1.2" text-anchor="end" fill="'+REDI+'">UNDER REVIEW</text>';
bodyY=c.hub?c.y+63:c.y+51;
}
if(c.ruled){for(var r=0;r<4;r++)g+='<line x1="'+(c.x+12)+'" y1="'+(bodyY+4+r*15)+'" x2="'+(c.x+c.w-12)+'" y2="'+(bodyY+4+r*15)+'" stroke="'+P1+'" stroke-width="0.6" opacity="0.28"/>'}
var lines,lineH;
if(c.voice){lines=wrapText(val,c.w-26,3,14.5,2);lineH=19;
lines.forEach(function(ln,i){g+='<text x="'+(c.x+13)+'" y="'+(bodyY+i*lineH)+'" font-family="Cormorant Garamond" font-style="italic" font-size="14.5" fill="'+INK+'">'+escS(ln)+'</text>'})}
else{var maxL=c.memo?6:Math.max(3,Math.floor((c.h-66)/15));lines=wrapText(val,c.w-26,maxL,10.5,0);lineH=15;
lines.forEach(function(ln,i){g+='<text x="'+(c.x+13)+'" y="'+(bodyY+i*lineH)+'" font-family="Helvetica Neue,Arial" font-size="10.5" fill="'+INK+'">'+escS(ln)+'</text>'})}
g+='<text x="'+(c.verdict?(c.x+13):(c.x+c.w-10))+'" y="'+(c.y+c.h-9)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="'+(c.verdict?'start':'end')+'" fill="'+INK+'" opacity="0.7">CARD '+c.letter+'</text>';
if(c.tag){if(V.rail)g+='<g><rect x="'+(c.x+c.w-66)+'" y="'+(c.y-6)+'" width="56" height="17" rx="8.5" fill="'+headCol+'"/><text x="'+(c.x+c.w-38)+'" y="'+(c.y+6)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="middle" fill="'+V.white+'">'+c.tag+'</text></g>';
else g+='<g transform="rotate(5 '+(c.x+c.w-38)+' '+(c.y+4)+')"><rect x="'+(c.x+c.w-66)+'" y="'+(c.y-6)+'" width="56" height="17" fill="'+headCol+'"/><text x="'+(c.x+c.w-38)+'" y="'+(c.y+6)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="middle" fill="'+V.white+'">'+c.tag+'</text></g>'}
if(c.verdict&&val)g+=decidedStamp(c.x+c.w-26,c.y+c.h-24,21);
if(c.memo){g+='<text x="'+(c.x+13)+'" y="'+(c.y+c.h-9)+'" font-family="DM Mono" font-size="8" letter-spacing="1" fill="'+INK+'" opacity="0.65">LIVE AI IN MODULE \u00B7 SAMPLE</text>'}
g+='</g>';
g+=pin(cx,c.y+8,c.hub?V.qpin:color,false,isAnim);
if(c.clip&&filled)g+=paperclip(c.x+16,c.y-14,8);
g+='</g></g>';return g}
function endPt(card){return pinPt(card)}
function procLine(a,b){
var ax,ay,bx,by,d,dir,pts;
if(b.y>=a.y+a.h-10){ax=a.x+a.w/2;ay=a.y+a.h;bx=b.x+b.w/2;by=b.y;dir='down';}
else if(b.x>=a.x+a.w-10){ax=a.x+a.w;ay=a.y+a.h/2;bx=b.x;by=b.y+b.h/2;dir='right';}
else{ax=a.x+a.w/2;ay=a.y;bx=b.x+b.w/2;by=b.y+b.h;dir='up';}
var len=Math.abs(ax-bx)+Math.abs(ay-by);
if(len<=130){if(dir==='right'){ay=by;}else{ax=bx;}d='M '+ax+','+ay+' L '+bx+','+by;pts=[[ax,ay],[bx,by]];}
else if(dir==='right'){var mx=(ax+bx)/2;d='M '+ax+','+ay+' L '+mx+','+ay+' L '+mx+','+by+' L '+bx+','+by;pts=[[ax,ay],[mx,ay],[mx,by],[bx,by]];}
else{var my=(ay+by)/2;d='M '+ax+','+ay+' L '+ax+','+my+' L '+bx+','+my+' L '+bx+','+by;pts=[[ax,ay],[ax,my],[bx,my],[bx,by]];}
var arrow=dir==='down'?('<polygon points="'+(bx-4)+','+(by-7)+' '+(bx+4)+','+(by-7)+' '+bx+','+by+'"'):
(dir==='right'?('<polygon points="'+(bx-7)+','+(by-4)+' '+(bx-7)+','+(by+4)+' '+bx+','+by+'"'):
('<polygon points="'+(bx-4)+','+(by+7)+' '+(bx+4)+','+(by+7)+' '+bx+','+by+'"'));
var mid='';
if(len>130){var tot=0,segs=[],i;for(i=0;i<pts.length-1;i++){var sl=Math.abs(pts[i+1][0]-pts[i][0])+Math.abs(pts[i+1][1]-pts[i][1]);segs.push(sl);tot+=sl}
var half=tot/2,acc=0;
for(i=0;i<segs.length;i++){if(acc+segs[i]>=half){var f=segs[i]?(half-acc)/segs[i]:0;
var px=pts[i][0]+(pts[i+1][0]-pts[i][0])*f,py=pts[i][1]+(pts[i+1][1]-pts[i][1])*f;
var ang=Math.atan2(pts[i+1][1]-pts[i][1],pts[i+1][0]-pts[i][0])*180/Math.PI;
mid='<polygon class="t-mid" points="-3.5,-3.5 -3.5,3.5 4.5,0" transform="translate('+px.toFixed(1)+','+py.toFixed(1)+') rotate('+ang.toFixed(0)+')"';break}
acc+=segs[i]}}
return {d:d,arrow:arrow,mid:mid}}
function buildThreads(state,vals){var h='';
var nextDrawn=false;
PATH_SEQ.forEach(function(t){
var ca=cardByKey(t[0]),cb=cardByKey(t[1]);if(!ca||!cb)return;
var a=vals[t[0]],b=vals[t[1]];
var pl=procLine(ca,cb);
if(a&&b){h+='<path class="t-proc" d="'+pl.d+'" fill="none" stroke="'+INK+'" stroke-width="1.3" opacity="0.34"/>';if(pl.mid)h+=pl.mid+' fill="'+INK+'" opacity="0.42"/>';return}
if(a&&!b&&!nextDrawn){nextDrawn=true;
h+='<path class="t-proc-next" d="'+pl.d+'" fill="none" stroke="'+INK+'" stroke-width="1.3" stroke-dasharray="6 4" opacity="0.5"/>';
h+=pl.arrow+' fill="'+INK+'" opacity="0.5"/>';if(pl.mid)h+=pl.mid+' fill="'+INK+'" opacity="0.5"/>';return}
h+='<path class="t-proc-future" d="'+pl.d+'" fill="none" stroke="'+INK+'" stroke-width="1" opacity="0.18"/>';if(pl.mid)h+=pl.mid+' fill="'+INK+'" opacity="0.2"/>'});
return h}
function loopClosedStamp(){var x=385,y=168;
if(V.stamp==='single')return '<g style="pointer-events:none" transform="rotate(-14 '+x+' '+y+')" opacity="0.9"><rect x="'+(x-280)+'" y="'+(y-52)+'" width="560" height="104" rx="12" fill="none" stroke="'+REDI+'" stroke-width="3.5"/><text x="'+x+'" y="'+(y+15)+'" font-family="DM Mono" font-size="42" letter-spacing="9" text-anchor="middle" fill="'+REDI+'">DECISION CLOSED</text></g>';
return '<g style="pointer-events:none" transform="rotate(-14 '+x+' '+y+')" opacity="0.88"><rect x="'+(x-288)+'" y="'+(y-52)+'" width="576" height="104" fill="none" stroke="'+REDI+'" stroke-width="4"/><rect x="'+(x-277)+'" y="'+(y-42)+'" width="554" height="84" fill="none" stroke="'+REDI+'" stroke-width="1.2"/><text x="'+x+'" y="'+(y+15)+'" font-family="DM Mono" font-size="42" letter-spacing="10" text-anchor="middle" fill="'+REDI+'">DECISION CLOSED</text></g>'}
function startHereMark(){var c=CARDS[0],mx=c.x+c.w/2,my=c.y+c.h/2;
var h='<g style="pointer-events:none" opacity="0.92">';
h+='<ellipse cx="'+mx+'" cy="'+my+'" rx="'+(c.w/2+26)+'" ry="'+(c.h/2+24)+'" fill="none" stroke="'+REDI+'" stroke-width="3" transform="rotate(-3 '+mx+' '+my+')"/>';
h+='<path d="M 432,296 Q 392,308 354,332" fill="none" stroke="'+REDI+'" stroke-width="2.6" stroke-linecap="round"/>';
h+='<polygon points="349,336 365,329 358,318" fill="'+REDI+'"/>';
h+='<text x="392" y="284" font-family="DM Mono" font-size="13" letter-spacing="2" text-anchor="middle" fill="'+REDI+'">START HERE</text>';
h+='</g>';return h}
function buildBoardSVG(state){
var s='<svg viewBox="0 0 '+W+' '+H+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardBase();
s+=headerCard();
s+=questionCard(state.title);
s+='<g id="threads" style="pointer-events:none">'+buildThreads(state,state.vals)+'</g>'; /* layered under headers and cards: the travel line is never visible over a card (July 28 ruling) */
s+=columnHeader(210,244,'THE PROBLEM',P1,'I');
s+=columnHeader(745,244,'THE EXAMINATION',P2,'II');
s+=columnHeader(1285,244,'THE CALL',P3,'III');
s+=columnHeader(750,1166,'CLOSING THE FILE',P3,'\u2713');
CARDS.forEach(function(c){s+=exhibitCard(c,state.vals[c.key],state)});
s+=keyCard();
if(state.closed)s+=loopClosedStamp();
if(bdIntroShow)s+=startHereMark();
s+='</svg>';return s}

/* \u2500\u2500 Narrow board (<700px container): one column, four part groups, titles at readable scale.
   Card bodies remain glance-miniatures by ruling; the focus reel is the reading surface. \u2500\u2500 */
function bdGroupOf(sec){if(sec==='debrief')return {label:'CLOSING THE FILE',color:P3,num:'\u2713'};
var pt=bdPartOf(sec);return pt.id==='p1'?{label:'THE PROBLEM',color:P1,num:'I'}:(pt.id==='p2'?{label:'THE EXAMINATION',color:P2,num:'II'}:{label:'THE CALL',color:P3,num:'III'})}
function buildBoardCompactSVG(state,t){
var mid=t==='mid';
var vb=mid?900:440,cw=400,cols=mid?[30,470]:[20],titleFs=mid?18:16,cx=vb/2;
var hw=mid?420:340,hx=cx-hw/2;
var y=40,s2='',drawn=[],lastLabel=null,colY=[y,y],gi=0;
s2+='<g filter="url(#cardsh)">'+bdCardRect(hx,y,hw,72,V.white,false)+'</g>'+railBar(hx,y,hw,GOLDT);
s2+='<text x="'+cx+'" y="'+(y+22)+'" font-family="DM Mono" font-size="8" letter-spacing="1.1" text-anchor="middle" fill="'+INK+'" >JUDGMENT \u00B7 LEADERSHIP EDGE \u00B7 MODULE I</text>';
s2+='<text x="'+cx+'" y="'+(y+47)+'" font-family="Cormorant Garamond" font-size="22" letter-spacing="4" text-anchor="middle" fill="'+INK+'">THE DECISION BOARD</text>';
s2+='<text x="'+cx+'" y="'+(y+63)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.75">The working record of a decision</text>';
s2+=pin(cx,y+6,V.keypin,false);
y+=96;
var qw=mid?540:400;
s2+='<g filter="url(#cardsh)">'+bdCardRect(cx-qw/2,y,qw,56,V.white,false)+'</g>'+railBar(cx-qw/2,y,qw,GOLDT);
s2+='<text x="'+cx+'" y="'+(y+22)+'" font-family="DM Mono" font-size="9.5" letter-spacing="2" text-anchor="middle" fill="'+INK+'" opacity="0.7">THE QUESTION</text>';
s2+='<text x="'+cx+'" y="'+(y+43)+'" font-family="Cormorant Garamond" font-size="18" text-anchor="middle" fill="'+INK+'">'+escS(truncTitle(state.title,mid?50:36))+'</text>';
y+=84;colY=[y,y];
CARDS.forEach(function(c,ci){
var g=bdGroupOf(c.sec);
if(g.label!==lastLabel){lastLabel=g.label;y=Math.max(colY[0],colY[1])+34;s2+=columnHeader(cx,y,g.label,g.color,g.num);y+=56;colY=[y,y];gi=0}
var val=state.vals[c.key];
var ch=Math.max(96,c.h*0.82)+(c.hub?16:0)+(c.verdict?28:0); /* the DECIDED seal sits inside the card, below the voice body */
var col=mid?(gi%2):0;gi++;
if(mid&&col===0){var ry0=Math.max(colY[0],colY[1]);colY=[ry0,ry0]}
var xx=cols[col],yy=colY[col];
var rot=((ci%3-1)*0.8+(ci%2?0.3:-0.3))*V.rotM;
drawn.push({rect:{x:xx,y:yy,w:cw,h:ch},key:c.key});
var part=bdPartOf(c.sec),pcol=part?part.color:g.color,headCol=c.head||pcol;
var isCur=state.current===c.sec;
s2+='<g id="card-'+c.key+'" class="bd-click" data-sec="'+c.sec+'" data-key="'+c.key+'" style="cursor:pointer">';
s2+='<rect x="'+(xx-8)+'" y="'+(yy-12)+'" width="'+(cw+16)+'" height="'+(ch+20)+'" fill="none" pointer-events="all"/>';
s2+='<g class="bd-lift">';
s2+='<g transform="rotate('+rot+' '+(xx+cw/2)+' '+(yy+ch/2)+')">';
if(val){
var bodyY;
s2+='<g filter="url(#cardsh)">'+bdCardRect(xx,yy,cw,ch,c.stock||V.white,c.heavy);
if(c.memo){
s2+='<path d="M '+xx+','+(yy+26)+' v-19 q0,-6 6,-6 h '+(cw-12)+' q6,0 6,6 v19 z" fill="'+REDI+'"/></g>';
s2+='<text x="'+(xx+14)+'" y="'+(yy+18)+'" font-family="Cormorant Garamond" font-size="'+(titleFs-2)+'" font-weight="500" letter-spacing="1.4" fill="'+V.white+'">'+escS(c.label)+'</text>';
bodyY=yy+46;
}else{
s2+=railBar(xx,yy,cw,headCol)+'</g>';
s2+='<text x="'+(xx+16)+'" y="'+(yy+26)+'" font-family="Cormorant Garamond" font-size="'+(titleFs+2)+'" font-weight="500" letter-spacing="1.2" fill="'+headCol+'">'+escS(c.label)+'</text>';
s2+='<line x1="'+(xx+16)+'" y1="'+(yy+34)+'" x2="'+(xx+cw-16)+'" y2="'+(yy+34)+'" stroke="rgba(30,37,48,0.12)" stroke-width="0.8"/>';
if(c.hub)s2+='<text x="'+(xx+cw-16)+'" y="'+(yy+46)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.2" text-anchor="end" fill="'+REDI+'">UNDER REVIEW</text>';
bodyY=c.hub?yy+64:yy+52;
}
if(c.ruled){for(var rl=0;rl<3;rl++)s2+='<line x1="'+(xx+16)+'" y1="'+(bodyY+5+rl*17)+'" x2="'+(xx+cw-16)+'" y2="'+(bodyY+5+rl*17)+'" stroke="'+P1+'" stroke-width="0.6" opacity="0.28"/>'}
if(c.voice){wrapText(String(val),cw-32,3,14.5,2).forEach(function(ln,li){s2+='<text x="'+(xx+16)+'" y="'+(bodyY+li*19)+'" font-family="Cormorant Garamond" font-style="italic" font-size="14.5" fill="'+INK+'">'+escS(ln)+'</text>'});}
else{wrapText(String(val),cw-32,3,12,0).forEach(function(ln,li){s2+='<text x="'+(xx+16)+'" y="'+(bodyY+li*17)+'" font-family="Helvetica Neue,Arial" font-size="12" fill="'+INK+'">'+escS(ln)+'</text>'});}
if(c.tag)s2+='<g><rect x="'+(xx+cw-66)+'" y="'+(yy-6)+'" width="56" height="17" rx="8.5" fill="'+headCol+'"/><text x="'+(xx+cw-38)+'" y="'+(yy+6)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="middle" fill="'+V.white+'">'+c.tag+'</text></g>';
if(c.verdict)s2+=decidedStamp(xx+cw-26,yy+ch-24,21);
if(c.memo)s2+='<text x="'+(xx+16)+'" y="'+(yy+ch-10)+'" font-family="DM Mono" font-size="8" letter-spacing="1" fill="'+INK+'" opacity="0.65">LIVE AI IN MODULE \u00B7 SAMPLE</text>';
s2+='<text x="'+(c.verdict?(xx+16):(xx+cw-14))+'" y="'+(yy+ch-10)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="'+(c.verdict?'start':'end')+'" fill="'+INK+'" opacity="0.7">CARD '+c.letter+'</text>';
}else{
var locked=!isCur&&!state.done[c.sec];
var gl=c.ghostLabel||c.label;
s2+='<g opacity="'+(locked?V.ghostOp:0.85)+'">';
s2+='<rect x="'+xx+'" y="'+yy+'" width="'+cw+'" height="'+ch+'" rx="'+(V.cardRx||2)+'" fill="'+(isCur?'rgba(255,255,255,0.55)':'rgba(255,255,255,0.30)')+'" stroke="'+INK+'" stroke-width="1.1" stroke-dasharray="5 5" opacity="0.85"/>';
s2+='<text x="'+(xx+cw/2)+'" y="'+(yy+ch/2-4)+'" font-family="Cormorant Garamond" font-size="'+(titleFs+2)+'" font-weight="500" letter-spacing="1.2" text-anchor="middle" fill="'+INK+'">'+escS(gl)+'</text>';
s2+='<text x="'+(xx+cw/2)+'" y="'+(yy+ch/2+18)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.8">'+(locked?'opens when the path arrives':'to be filed \u2014 open the log')+'</text>';
if(isCur)s2+='<g transform="rotate('+(2*V.rotM)+' '+(xx+cw-40)+' '+(yy+ch-18)+')"><rect x="'+(xx+cw-72)+'" y="'+(yy+ch-30)+'" width="58" height="20" rx="10" fill="'+GOLDT+'" opacity="0.92"/><text x="'+(xx+cw-43)+'" y="'+(yy+ch-16)+'" font-family="DM Mono" font-size="9" letter-spacing="1" text-anchor="middle" fill="'+V.white+'">OPEN \u2192</text></g>';
s2+='</g>';
}
s2+='</g>';
s2+=pin(xx+cw/2,yy+6,val?(c.hub?V.qpin:pcol):(isCur?pcol:V.ghostPin),!val&&isCur);
s2+='</g></g>';
colY[col]=yy+ch+26;
if(!mid)colY[1]=colY[0];
});
y=Math.max(colY[0],colY[1]);
var lines='';
for(var di=0;di<drawn.length-1;di++){var a=drawn[di].rect,b=drawn[di+1].rect;
var av=state.vals[drawn[di].key],bv=state.vals[drawn[di+1].key];
var op=av&&bv?0.34:(av?0.5:0.18);
var pl=procLine(a,b);
lines+='<path d="'+pl.d+'" fill="none" stroke="'+INK+'" stroke-width="1.2"'+(av&&!bv?' stroke-dasharray="6 4"':'')+' opacity="'+op+'"/>';
if(av&&!bv)lines+=pl.arrow+' fill="'+INK+'" opacity="0.5"/>';if(pl.mid)lines+=pl.mid+' fill="'+INK+'" opacity="'+op+'"/>'}
s2='<g id="threads" style="pointer-events:none">'+lines+'</g>'+s2;
if(bdIntroShow&&drawn.length){var f=drawn[0].rect;var fcx=f.x+f.w/2;
s2+='<g style="pointer-events:none" opacity="0.92"><ellipse cx="'+fcx+'" cy="'+(f.y+f.h/2)+'" rx="'+(f.w/2+14)+'" ry="'+(f.h/2+20)+'" fill="none" stroke="'+REDI+'" stroke-width="2.6" transform="rotate(-2 '+fcx+' '+(f.y+f.h/2)+')"/>';
s2+='<text x="'+fcx+'" y="'+(f.y-30)+'" font-family="DM Mono" font-size="13" letter-spacing="2" text-anchor="middle" fill="'+REDI+'">START HERE</text>';
s2+='<path d="M '+fcx+','+(f.y-24)+' L '+fcx+','+(f.y-6)+'" stroke="'+REDI+'" stroke-width="2.2"/><polygon points="'+(fcx-5)+','+(f.y-13)+' '+(fcx+5)+','+(f.y-13)+' '+fcx+','+(f.y-4)+'" fill="'+REDI+'"/></g>';}
if(state.closed){s2+='<g style="pointer-events:none" transform="rotate(-6 '+cx+' 248)" opacity="0.9"><rect x="'+(cx-180)+'" y="206" width="360" height="84" rx="10" fill="none" stroke="'+REDI+'" stroke-width="3"/><text x="'+cx+'" y="254" font-family="DM Mono" font-size="24" letter-spacing="4" text-anchor="middle" fill="'+REDI+'">DECISION CLOSED</text></g>';}
var Ht=y+30;
return '<svg viewBox="0 0 '+vb+' '+Ht+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(vb,Ht)+s2+'</svg>'}

/* \u2500\u2500 The Decision Files: Practice front page \u2500\u2500 */
function filesHeaderCard(){var x=548,y=44,w=404,hh=78;
var h='<g transform="rotate('+(-0.5*V.rotM)+' '+(x+w/2)+' '+(y+hh/2)+')"><g filter="url(#cardsh)">';
h+=bdCardRect(x,y,w,hh,V.white,false);
h+=railBar(x,y,w,GOLDT);
h+='</g><text x="'+(x+w/2)+'" y="'+(y+24)+'" font-family="DM Mono" font-size="9.5" letter-spacing="2" text-anchor="middle" fill="'+INK+'" >JUDGMENT \u00B7 LEADERSHIP EDGE \u00B7 MODULE I</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+51)+'" font-family="Cormorant Garamond" font-size="25" letter-spacing="6" text-anchor="middle" fill="'+INK+'">THE DECISION FILES</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+68)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.75">Every decision you have opened, both active and resolved</text>';
h+='</g>';
if(V.tape)h+=tape(x+w/2-30,y-8,60,-1);else h+=pin(x+w/2,y+6,V.keypin,false);
return h}
function newFolder(){var w=520,x=(W-w)/2,y=138,bh=104;
var g='<g id="newFolder" class="bd-click" style="cursor:pointer">';
g+='<g transform="rotate('+(0.3*V.rotM)+' '+(x+w/2)+' '+(y+bh/2)+')"><g filter="url(#cardsh)">';
g+='<path d="M '+x+','+(y+18)+' L '+x+','+y+' L '+(x+150)+','+y+' L '+(x+168)+','+(y+14)+' L '+(x+w)+','+(y+14)+' L '+(x+w)+','+(y+18)+' Z" fill="'+FMAN_D+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+x+'" y="'+(y+18)+'" width="'+w+'" height="30" fill="'+FMAN_D+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+(x+14)+'" y="'+(y+26)+'" width="'+(w-28)+'" height="16" fill="'+V.white+'" stroke="'+(V.rail?'rgba(30,37,48,0.18)':INK)+'" stroke-width="0.6" opacity="0.95"/>';
g+='<rect x="'+x+'" y="'+(y+40)+'" width="'+w+'" height="'+(bh-40)+'" rx="'+(V.rail?5:0)+'" fill="'+FMAN+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+x+'" y="'+(y+40)+'" width="'+w+'" height="'+(bh-40)+'" rx="'+(V.rail?5:0)+'" fill="none" stroke="'+GOLDT+'" stroke-width="'+(V.rail?1.5:2)+'" opacity="'+(V.rail?0.5:0.4)+'"/>';
g+='</g><text x="'+(x+w/2)+'" y="'+(y+68)+'" font-family="DM Mono" font-size="11.5" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">START WORKING THROUGH A NEW DECISION</text>';
g+='<text x="'+(x+w/2)+'" y="'+(y+88)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+(V.rail?'#B34208':INK)+'"'+(V.rail?'':' opacity="0.7"')+'>open a fresh file \u2192</text>';
g+='</g>';
g+=pin(x+w/2,y+6,V.qpin,false);
g+='</g>';return g}
function truncTitle(s,n){s=String(s||'');return s.length>n?s.slice(0,n-1)+'\u2026':s}
function decStatus(d){return d.resolved?'resolved':(d.flow.finalCall?'decided':'active')}
function catColor(d){if(!V.folderCols)return null;return V.folderCols[d.category]||V.folderCols._}
/* Folder-body contour (July 28 ruling): the category tab meets the body with a
   SQUARE top-left corner \u2014 a rounded body corner curves away under the tab's
   square edge and leaves a notch. Top-left square; the other three corners
   keep the folder radius. Returns a path 'd' string. */
function bdFolderBody(x,y,w,h,r){
if(!r||r<=0)return 'M '+x+','+y+' L '+(x+w)+','+y+' L '+(x+w)+','+(y+h)+' L '+x+','+(y+h)+' Z';
return 'M '+x+','+y+' L '+(x+w-r)+','+y+' A '+r+' '+r+' 0 0 1 '+(x+w)+','+(y+r)+' L '+(x+w)+','+(y+h-r)+' A '+r+' '+r+' 0 0 1 '+(x+w-r)+','+(y+h)+' L '+(x+r)+','+(y+h)+' A '+r+' '+r+' 0 0 1 '+x+','+(y+h-r)+' Z'}
function folderSVG(d,idx,x,y){var w=380,tabH=26,bh=118;
var st=decStatus(d);
var C=catColor(d);
var tabFill=C||FMAN,bodyFill=C?V.white:FMAN;
var tabTxt=C?'#FFFFFF':INK;
var fStroke=C?'rgba(30,37,48,0.18)':INK;
var g='<g id="folder-'+idx+'" class="bd-click" data-idx="'+idx+'" style="cursor:pointer">';
g+='<g transform="rotate('+(((idx%3-1)*1.1+(idx%2?0.4:-0.3))*V.rotM)+' '+(x+w/2)+' '+(y+70)+')"><g filter="url(#cardsh)">';
g+='<rect x="'+(x+260)+'" y="'+(y+tabH-11)+'" width="'+(w-260-40)+'" height="9" fill="'+(C?'#F6F8FB':'#FBF6EA')+'" stroke="'+fStroke+'" stroke-width="0.5" opacity="0.8"/>';
g+='<rect x="'+(x+248)+'" y="'+(y+tabH-7)+'" width="'+(w-248-14)+'" height="9" fill="'+(C?'#FFFFFF':'#FFFDF6')+'" stroke="'+fStroke+'" stroke-width="0.5" opacity="0.9"/>';
g+='<path d="M '+x+','+(y+tabH)+' L '+x+','+(y+4)+' Q '+x+','+y+' '+(x+6)+','+y+' L '+(x+218)+','+y+' Q '+(x+230)+','+y+' '+(x+236)+','+(y+tabH)+' Z" fill="'+tabFill+'" stroke="'+fStroke+'" stroke-width="0.9"/>';
g+='<path d="'+bdFolderBody(x,y+tabH,w,bh,(C?6:0))+'" fill="'+bodyFill+'" stroke="'+fStroke+'" stroke-width="0.9"/>';
if(C)g+='<path d="'+bdFolderBody(x,y+tabH,w,bh,6)+'" fill="'+C+'" opacity="0.07"/>';
g+='</g><text x="'+(x+12)+'" y="'+(y+18)+'" font-family="DM Mono" font-size="10" letter-spacing="1.2" fill="'+tabTxt+'">'+escS(d.category.toUpperCase())+'</text>';
wrapText(d.title,w-32,2,15.5,0).forEach(function(ln,li){g+='<text x="'+(x+16)+'" y="'+(y+tabH+24+li*20)+'" font-family="Helvetica Neue,Arial" font-size="15.5" fill="'+INK+'">'+escS(ln)+'</text>'});
g+='<text x="'+(x+w-14)+'" y="'+(y+tabH+bh-7)+'" font-family="DM Mono" font-size="8.5" text-anchor="end" fill="'+INK+'" opacity="0.6">'+escS(d.dateStr||'')+'</text>';
if(st==='active'){var pct=calcPct(d);
g+='<text x="'+(x+16)+'" y="'+(y+tabH+82)+'" font-family="Cormorant Garamond" font-size="34" fill="'+(C||GOLDT)+'">'+pct+'<tspan font-size="17">%</tspan></text>';
g+='<text x="'+(x+90)+'" y="'+(y+tabH+80)+'" font-family="DM Mono" font-size="7.5" letter-spacing="1.5" fill="'+INK+'" opacity="0.55">ANALYSIS DEPTH</text>';
g+='<line x1="'+(x+16)+'" y1="'+(y+tabH+96)+'" x2="'+(x+w-16)+'" y2="'+(y+tabH+96)+'" stroke="'+INK+'" stroke-width="1" opacity="0.15"/>';
g+='<line x1="'+(x+16)+'" y1="'+(y+tabH+96)+'" x2="'+(x+16+(w-32)*pct/100)+'" y2="'+(y+tabH+96)+'" stroke="'+(C||GOLDT)+'" stroke-width="'+(C?2.5:2)+'"'+(C?' stroke-linecap="round"':'')+'/>';
g+='<text x="'+(x+w-16)+'" y="'+(y+tabH+82)+'" font-family="Cormorant Garamond" font-style="italic" font-size="12" text-anchor="end" fill="'+INK+'" opacity="0.6">in progress</text>';
}else if(st==='decided'){
g+='<text x="'+(x+16)+'" y="'+(y+tabH+78)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" fill="'+SLATE+'">AWAITING DEBRIEF</text>';
g+='<text x="'+(x+16)+'" y="'+(y+tabH+95)+'" font-family="Cormorant Garamond" font-style="italic" font-size="12" fill="'+INK+'" opacity="0.6">come back once you have lived with it</text>';
g+=decidedStamp(x+w-58,y+tabH+74);
}else{
if(V.stamp==='single')g+='<g transform="rotate(-5 '+(x+w/2)+' '+(y+tabH+78)+')" opacity="0.88"><rect x="'+(x+w/2-100)+'" y="'+(y+tabH+60)+'" width="200" height="36" rx="7" fill="none" stroke="'+REDI+'" stroke-width="2.2"/><text x="'+(x+w/2)+'" y="'+(y+tabH+83)+'" font-family="DM Mono" font-size="12" letter-spacing="3" text-anchor="middle" fill="'+REDI+'">DECISION CLOSED</text></g>';
else g+='<g transform="rotate(-8 '+(x+w/2)+' '+(y+tabH+78)+')" opacity="0.85"><rect x="'+(x+w/2-102)+'" y="'+(y+tabH+60)+'" width="204" height="36" fill="none" stroke="'+REDI+'" stroke-width="2.2"/><rect x="'+(x+w/2-96)+'" y="'+(y+tabH+65)+'" width="192" height="26" fill="none" stroke="'+REDI+'" stroke-width="0.8"/><text x="'+(x+w/2)+'" y="'+(y+tabH+83)+'" font-family="DM Mono" font-size="12" letter-spacing="3" text-anchor="middle" fill="'+REDI+'">DECISION CLOSED</text></g>';
}
g+='</g>';
g+=pin(x+118,y+5,st==='active'?(C||GOLDT):(st==='decided'?REDI:V.resPin),false);
g+='</g>';return g}
function ghostFolder(x,y){var w=380,tabH=26,bh=118;
var g='<g opacity="0.4">';
g+='<path d="M '+x+','+(y+tabH)+' L '+x+','+(y+4)+' Q '+x+','+y+' '+(x+6)+','+y+' L '+(x+218)+','+y+' Q '+(x+230)+','+y+' '+(x+236)+','+(y+tabH)+' Z" fill="none" stroke="'+INK+'" stroke-width="1" stroke-dasharray="5 5"/>';
g+='<rect x="'+x+'" y="'+(y+tabH)+'" width="'+w+'" height="'+bh+'" rx="'+(V.rail?6:0)+'" fill="'+(V.rail?'rgba(255,255,255,0.30)':'none')+'" stroke="'+INK+'" stroke-width="1" stroke-dasharray="5 5"/>';
g+='<text x="'+(x+w/2)+'" y="'+(y+tabH+62)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.8">awaiting a decision</text>';
g+='</g>'+pin(x+118,y+5,V.ghostPin,false);
return g}
function filesPullTab(n,expanded,y){var w=210,x=(W-w)/2;
return '<g id="filesMore" class="bd-click bd-flat" style="cursor:pointer"><g transform="rotate('+(-0.6*V.rotM)+' '+(x+w/2)+' '+(y+17)+')"><g filter="url(#cardsh)"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="34" rx="'+(V.rail?17:0)+'" fill="'+V.pull+'" stroke="'+(V.rail?'rgba(30,37,48,0.18)':INK)+'" stroke-width="0.9"/></g><text x="'+(x+w/2)+'" y="'+(y+22)+'" font-family="DM Mono" font-size="10.5" letter-spacing="1.8" text-anchor="middle" fill="'+INK+'">'+(expanded?'\u25B4 SHOW FEWER':'\u25BE SHOW ALL ('+n+')')+'</text></g></g>'}
function buildFilesSVG(list,expanded){
var st={active:[],decided:[],resolved:[]};
list.forEach(function(d,i){st[decStatus(d)].push(i)});
var order=st.active.concat(st.decided,st.resolved);
var showN=expanded?order.length:Math.min(6,order.length);
var slots=Math.max(6,Math.ceil(showN/3)*3);
if(expanded)slots=Math.ceil(order.length/3)*3;
var rows=slots/3;
var gy0=352,rowH=196;
var Hf=gy0+rows*rowH+(order.length>6?70:40)+40;
var s='<svg viewBox="0 0 '+W+' '+Hf+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs();
s+=boardSurface(W,Hf);
s+='<line x1="70" y1="308" x2="'+(W-70)+'" y2="308" stroke="'+INK+'" stroke-width="0.8" opacity="'+(V.tex?0.14:0.13)+'"/>';
s+=filesHeaderCard()+newFolder();
var xs=[96,560,1024];
for(var k=0;k<slots;k++){
var col=k%3,row=Math.floor(k/3);
var x=xs[col],y=gy0+row*rowH;
if(k<showN)s+=folderSVG(list[order[k]],order[k],x,y);
else s+=ghostFolder(x,y);
}
if(order.length>6)s+=filesPullTab(order.length,expanded,gy0+rows*rowH+8);
s+='</svg>';return s}

/* ── Assess: intake clipboard (original instrument) ── */
var ASSESS_DIMS=[
{id:'head_gut',left:'Analytical',right:'Intuitive',icon:'\u25CE',ck:'p1'},
{id:'fast_slow',left:'Spontaneous',right:'Deliberate',icon:'\u25C7',ck:'goldT'},
{id:'bold_cautious',left:'Bold',right:'Cautious',icon:'\u25C6',ck:'red'},
{id:'solo_social',left:'Independent',right:'Consultative',icon:'\u25CB',ck:'slate'},
{id:'opt_prag',left:'Optimizer',right:'Pragmatist',icon:'\u25A1',ck:'purple'}];
var ASSESS_QS=[
{scenario:'You\u2019re choosing a restaurant for an important dinner.',optA:'Read reviews, compare menus, check ratings \u2014 then book the best one.',optB:'Ask a friend you trust or go with the place that feels right.',dims:[{d:'head_gut',a:0,b:100}]},
{scenario:'You receive an unexpected job offer that\u2019s genuinely appealing.',optA:'You know within a day or two whether you want it.',optB:'You need at least a week to sit with it before you\u2019re sure.',dims:[{d:'fast_slow',a:0,b:100}]},
{scenario:'A friend pitches you an opportunity with high potential but real uncertainty.',optA:'You\u2019re drawn to the upside; you are comfortable not knowing everything yet.',optB:'You need to understand the downside before you can commit.',dims:[{d:'bold_cautious',a:0,b:100}]},
{scenario:'You\u2019re facing a major life decision \u2014 a move, a career change, a relationship shift.',optA:'You think it through internally, then tell people what you\u2019ve decided.',optB:'You talk it through with people you trust before you land anywhere.',dims:[{d:'solo_social',a:0,b:100}]},
{scenario:'You\u2019re putting together a compensation package for a key hire \u2014 salary, equity, benefits.',optA:'You model three scenarios, benchmark against market data, and optimize the split.',optB:'You put together something fair that meets their expectations and move on to closing them.',dims:[{d:'opt_prag',a:0,b:100}]},
{scenario:'You\u2019re hiring someone. Two finalists are neck-and-neck on paper.',optA:'You design another evaluation to find a measurable difference.',optB:'You go with the person who felt right in the room \u2014 you trust the signal.',dims:[{d:'head_gut',a:0,b:100},{d:'fast_slow',a:100,b:0}]},
{scenario:'You\u2019re considering starting a side project that could become a business.',optA:'You start building now \u2014 you\u2019ll learn by doing.',optB:'You validate the idea with potential customers and advisors first.',dims:[{d:'bold_cautious',a:0,b:100},{d:'solo_social',a:0,b:100}]},
{scenario:'A project deadline just moved up by two weeks. You need to restructure the plan.',optA:'You lock in a revised plan within the hour and start executing.',optB:'You keep things open while you work out the best reallocation of time and people.',dims:[{d:'fast_slow',a:0,b:100},{d:'opt_prag',a:100,b:0}]},
{scenario:'A relationship \u2014 personal or professional \u2014 isn\u2019t working. You need to decide whether to address it or let it go.',optA:'You weigh the evidence \u2014 frequency, trend, cost \u2014 then decide.',optB:'You know in your bones whether it still has life in it.',dims:[{d:'head_gut',a:0,b:100},{d:'bold_cautious',a:100,b:0}]},
{scenario:'You\u2019re offered two roles \u2014 one safe and stable, one exciting but uncertain.',optA:'You make a detailed comparison and decide based on the analysis.',optB:'You talk to people in both worlds, get a feel for the culture, and go where the energy pulls you.',dims:[{d:'solo_social',a:0,b:100},{d:'opt_prag',a:0,b:100}]}];
var ASSESS_NARR={
head_gut:['You\u2019re an analytical thinker. You reach for data, evidence, and structured reasoning. Your strength is thoroughness; your risk is analysis paralysis and dismissing valid intuitions.','You blend analysis and intuition. You gather data but also listen to gut signals. The challenge is knowing which mode to trust in a given situation.','You\u2019re an intuitive decider. You read situations quickly and trust the signal your experience generates. Your strength is speed and pattern recognition; your risk is post-hoc rationalization \u2014 building the case after you\u2019ve already decided.'],
fast_slow:['You decide quickly. Once you see it, you\u2019re ready to move. Your strength is momentum; your risk is that speed can feel like certainty when it\u2019s actually impatience.','Your tempo depends on the stakes. You can move fast when needed and slow down when it matters. The question is whether you\u2019re genuinely matching speed to situation, or defaulting to whatever feels most comfortable.','You\u2019re a deliberate decider. You need time to sit with things, turn them over, let the picture develop. Your strength is considered judgment; your risk is that \u201Cthinking more\u201D becomes a way to avoid committing.'],
bold_cautious:['You lean bold. Uncertainty energizes rather than paralyzes you. You\u2019re comfortable with incomplete information and willing to bet. Your risk is underweighting genuine downside.','You balance risk and caution depending on context. You neither chase nor avoid uncertainty. The question is whether you\u2019re calibrating well, or just averaging out competing impulses.','You\u2019re cautious by nature. You want the downside understood and contained before you commit. Your strength is protecting against catastrophic outcomes; your risk is that excessive caution becomes inaction.'],
solo_social:['You decide independently. You process internally and announce. Your strength is clarity \u2014 you don\u2019t get swayed by committees. Your risk is blind spots that other perspectives would have caught.','You consult selectively. You\u2019re open to input but don\u2019t need consensus. The question is whether you\u2019re choosing the right people to listen to, or just the comfortable ones.','You\u2019re a consultative decider. You think out loud and draw on others\u2019 perspectives. Your strength is diverse input; your risk is decision-by-committee or outsourcing your judgment.'],
opt_prag:['You\u2019re an optimizer. You keep searching, comparing, and refining. You want the best option, not just a good one. Your strength is thoroughness; your risk is that the search never ends.','You calibrate your search to the stakes. Big decisions get more exploration; small ones get resolved quickly. This is healthy \u2014 as long as it\u2019s intentional rather than habitual.','You\u2019re a pragmatist. When something meets the bar, you commit and move on. Your strength is decisiveness and efficiency; your risk is leaving better options undiscovered.']};
function assessGuidanceTips(scores){var tips=[];
if(scores.head_gut>=60)tips.push('Pay extra attention to the Bias Check \u2014 intuitive deciders often arrive at a position before they\u2019ve examined it. The process is designed to slow that down.');
else if(scores.head_gut<=40)tips.push('Watch for analysis paralysis in the Stress Test. Your instinct will be to find more data. At some point, you have to decide with what you have.');
if(scores.fast_slow<=40)tips.push('The Pre-Mortem section is built for you \u2014 it forces the slow, imaginative thinking you are inclined to skip. Don\u2019t rush it.');
else if(scores.fast_slow>=60)tips.push('Set a time limit for the overall process. Your instinct to deliberate is a strength, but it can become avoidance.');
if(scores.bold_cautious<=40)tips.push('The Case Against is the most important question for you. Bold deciders tend to write thin counter-arguments. Make yours substantial.');
else if(scores.bold_cautious>=60)tips.push('Challenge yourself to make your Provisional Decision before you feel completely ready. Waiting for certainty is its own kind of risk.');
if(scores.solo_social<=40)tips.push('The Friend Test is your most important question \u2014 it forces the external perspective you naturally skip.');
else if(scores.solo_social>=60)tips.push('Write your Case For before consulting anyone. This app is about building YOUR judgment muscle, not collecting opinions.');
if(scores.opt_prag<=40)tips.push('The Options Check is where you\u2019ll shine \u2014 but set a limit. Three options is enough. Don\u2019t let the search for more become the decision.');
else if(scores.opt_prag>=60)tips.push('Force yourself to write at least 3\u20134 sentences for each question. Your instinct is to resolve quickly and move on \u2014 depth is where you can earn additional insight.');
if(!tips.length)tips.push('Your balanced profile means no single section is a weak spot \u2014 but watch for the temptation to coast. The sections that feel easiest are often where you\u2019re least challenged.');
return tips}
/* The profile signature, v3: THE HEAT SLAB (Paul's ruling, July 28, from his
   accepted comp). v1 (horizontal tracks) duplicated the WHERE-YOU-SIT rows;
   v2 (separated vertical columns) was rejected as the same anatomy rotated.
   v3: five vertical gradient bands FUSED into one square-cornered slab,
   light tint at the top pole deepening to full colour at the bottom pole,
   an offset shadow for depth, a calibrated inner scale (5 at each pole,
   0 on the dashed balance line) INSET so full-lean nodes sit wholly inside
   the colour (Paul's ruling: nothing half-off the chart), rotated pole
   labels inside the bands, and the accent-haloed white thread with white
   nodes crossing the slab. Ghosts: previous assessments as thin ink
   threads, each DATED at its last node. Original v2 note follows for the
   record: (Paul's re-rule, July 28, same day).
   The radar was categorically wrong for bipolar data (|score-50| from a zero
   center: direction discarded, mirror profiles identical, exact midpoints
   pole-labeled arbitrarily). The FIRST signature (horizontal tracks) was
   rejected the same day: it duplicated the results page's existing
   WHERE-YOU-SIT dimension bars. This form is the ruled one: five VERTICAL
   columns, a shared midline spine, a bold dimension-coloured bar diverging
   up (toward the right pole, score 100) or down (left pole, score 0) to the
   exact score, staggered pole labels above and below (adaptive tiers so
   same-tier neighbours never collide at any tier width), and the signature
   thread walking across the five bar ends. Ghosts: previous assessments,
   most recent first, capped at three, stepped opacity, beneath the bars. */
function bdSignature(cx,cyC,trackW,areaH,scores,ghosts,color,fs,calO){ /* calO: the phone tier sets its own label size (1 Dec 2026) */
fs=fs||1;var dims=ASSESS_DIMS,n=dims.length;
var cal=calO||Math.max(18,Math.round(11.5*fs*10)/10); /* calibration + date tags: floor-clamped */
var x0=cx-trackW/2,y0=cyC-areaH/2,W=trackW,H=areaH,bw=W/n;
/* Pole names (phone fix, 1 Dec 2026): each name is centred on its slice but kept inside the card (at most 14u past the slab),
   and when two names in one band row would touch, the letter-spacing tightens and then the bands go from two staggered rows
   to three. At the 440 tier the long names ran past the card or into each other; wide tiers measure clear and are unchanged.
   Supersedes the 29 Jul hi-row shrink/shift. */
var PL=(function(){var lo=x0-14,hi=x0+W+14;
function place(t,i,rows,ls){var w=t.length*(cal*0.6+ls),c=x0+i*bw+bw/2,l=c-w/2,r=c+w/2,a='middle',x=c;
if(l<lo){a='start';x=lo;l=lo;r=lo+w}else if(r>hi){a='end';x=hi;r=hi;l=hi-w}
return {t:t,x:x,a:a,l:l,r:r,row:i%rows,ls:ls}}
function lay(rows,ls){var top=[],bot=[];for(var i=0;i<n;i++){top.push(place((dims[i].slabLeft||dims[i].left).toUpperCase(),i,rows,ls));bot.push(place(dims[i].right.toUpperCase(),i,rows,ls))}return {rows:rows,top:top,bot:bot}}
function clash(Lb){return [Lb.top,Lb.bot].some(function(b){for(var i=0;i<b.length;i++)for(var j=i+1;j<b.length;j++)if(b[i].row===b[j].row&&b[i].l<b[j].r+12&&b[j].l<b[i].r+12)return true;return false})}
var tries=calO?[[2,0.6],[3,0.6]]:[[2,1.4],[2,0.6],[3,1.4],[3,0.6]];for(var k=0;k<tries.length-1;k++){var Lk=lay(tries[k][0],tries[k][1]);if(!clash(Lk))return Lk}return lay(3,0.6)})();
var lbBand=PL.rows*(cal+6)+10;y0=y0+lbBand;H=H-2*lbBand; /* v4 (ruled July 29): the envelope keeps its box; the slab shrinks to make room for the external pole-label bands */
var pad=7*fs+16; /* inset: full-lean nodes sit wholly inside the colour (Paul's ruling) */
var mid=y0+H/2;
function Y(sc){sc=(sc==null?50:sc);return (y0+pad)+(Math.max(0,Math.min(100,sc))/100)*(H-2*pad)}
function colX(i){return x0+i*bw+bw/2}
var uid='hs'+Math.round(cx)+'x'+Math.round(cyC);
var s='<defs>';
for(var i=0;i<n;i++){s+='<linearGradient id="'+uid+i+'" x1="0" y1="0" x2="0" y2="1">'
+'<stop offset="0" stop-color="'+(V[dims[i].ck]||color)+'" stop-opacity="0.10"/>'
+'<stop offset="0.5" stop-color="'+(V[dims[i].ck]||color)+'" stop-opacity="0.55"/>'
+'<stop offset="1" stop-color="'+(V[dims[i].ck]||color)+'" stop-opacity="1"/></linearGradient>'}
s+='</defs>';
/* depth: offset shadow, then the fused slab */
s+='<rect x="'+(x0+6*fs)+'" y="'+(y0+7*fs)+'" width="'+W+'" height="'+H+'" fill="'+INK+'" opacity="0.16"/>';
for(var i=0;i<n;i++){s+='<rect x="'+(x0+i*bw)+'" y="'+y0+'" width="'+bw+'" height="'+H+'" fill="url(#'+uid+i+')"/>'}
s+='<rect x="'+x0+'" y="'+y0+'" width="'+W+'" height="'+H+'" fill="none" stroke="'+INK+'" stroke-width="1" opacity="0.35"/>';
for(var i=1;i<n;i++){s+='<line x1="'+(x0+i*bw)+'" y1="'+y0+'" x2="'+(x0+i*bw)+'" y2="'+(y0+H)+'" stroke="#FFFFFF" stroke-width="1" opacity="0.5"/>'}
/* the calibrated inner scale: 5 at each pole inset, 0 on the balance line */
s+='<line x1="'+x0+'" y1="'+mid+'" x2="'+(x0+W)+'" y2="'+mid+'" stroke="'+INK+'" stroke-width="1.3" opacity="0.4" stroke-dasharray="4 5"/>';
s+='<line x1="'+x0+'" y1="'+Y(0)+'" x2="'+(x0+9)+'" y2="'+Y(0)+'" stroke="'+INK+'" stroke-width="1.4" opacity="0.5"/>';
s+='<line x1="'+x0+'" y1="'+Y(100)+'" x2="'+(x0+9)+'" y2="'+Y(100)+'" stroke="#FFFFFF" stroke-width="1.4" opacity="0.8"/>';
s+='<text x="'+(x0+14)+'" y="'+(Y(0)+cal*0.34)+'" font-family="DM Mono" font-size="'+cal+'" fill="'+INK+'" opacity="0.55">5</text>';
s+='<text x="'+(x0+14)+'" y="'+(mid-6)+'" font-family="DM Mono" font-size="'+cal+'" fill="'+INK+'" opacity="0.55">0</text>';
s+='<text x="'+(x0+14)+'" y="'+(Y(100)+cal*0.34)+'" font-family="DM Mono" font-size="'+cal+'" fill="#FFFFFF" opacity="0.85">5</text>';
/* v4 pole label bands (ruled July 29): horizontal names ABOVE and BELOW their slices,
   staggered two rows per band. Supersedes the rotated in-slice labels (July 28). */
for(var i=0;i<n;i++){var pt=PL.top[i],pb=PL.bot[i];
s+='<text x="'+pt.x+'" y="'+(y0-8-pt.row*(cal+6))+'" text-anchor="'+pt.a+'" font-family="DM Mono" font-size="'+cal+'" letter-spacing="'+pt.ls+'" fill="'+INK+'" opacity="0.72">'+pt.t+'</text>';
s+='<text x="'+pb.x+'" y="'+(y0+H+cal+4+pb.row*(cal+6))+'" text-anchor="'+pb.a+'" font-family="DM Mono" font-size="'+cal+'" letter-spacing="'+pb.ls+'" fill="'+(V[dims[i].ck]||INK)+'">'+pb.t+'</text>';}
/* v4 ghost threads (ruled July 29): opt-in via the compare legend at the call
   sites, each carrying its slot color (gh.gcol). The right-margin dating and
   leader arrows (July 28) are superseded and excised \u2014 the legend dates them. */
ghosts=ghosts||[];
var mainPts=[];for(var i=0;i<n;i++){mainPts.push([colX(i),Y(scores[dims[i].id])])}
var gPts=[];
for(var g=0;g<ghosts.length;g++){var gs0=(ghosts[g]||{}).scores||{},P0=[];for(var i=0;i<n;i++){P0.push([colX(i),Y(gs0[dims[i].id])])}gPts.push(P0)}
for(var g=ghosts.length-1;g>=0;g--){var gc=(ghosts[g]&&ghosts[g].gcol)||INK,op=(ghosts[g]&&ghosts[g].gcol)?0.8:([0.34,0.22,0.13][g]||0.1),gp='';
for(var i=0;i<n;i++){gp+=(i?' ':'')+gPts[g][i][0]+','+gPts[g][i][1]}
s+='<polyline points="'+gp+'" fill="none" stroke="'+gc+'" stroke-width="'+(1.8*fs)+'" opacity="'+op+'"/>';
for(var i=0;i<n;i++){s+='<circle cx="'+gPts[g][i][0]+'" cy="'+gPts[g][i][1]+'" r="'+(2.8*fs)+'" fill="'+gc+'" opacity="'+op+'"/>'}}
/* the signature thread: accent halo under a white core, white nodes ringed in the accent */
var pp='';for(var i=0;i<n;i++){pp+=(i?' ':'')+mainPts[i][0]+','+mainPts[i][1]}
s+='<polyline points="'+pp+'" fill="none" stroke="'+color+'" stroke-width="'+(4.5*fs)+'" opacity="0.6"/>';
s+='<polyline points="'+pp+'" fill="none" stroke="#FFFFFF" stroke-width="'+(2.6*fs)+'"/>';
for(var i=0;i<n;i++){s+='<circle cx="'+mainPts[i][0]+'" cy="'+mainPts[i][1]+'" r="'+(5.5*fs)+'" fill="#FFFFFF" stroke="'+color+'" stroke-width="2"/>'}
return s;}
/* Previous-assessment score sets for the ghost threads. */
function assessGhosts(excludeCompletedAt){
var h=(data.assessmentHistory||[]).slice().sort(function(a,b){return (b.completedAt||0)-(a.completedAt||0)});
var out=[];for(var i=0;i<h.length&&out.length<3;i++){if(h[i]&&h[i].scores&&h[i].completedAt!==excludeCompletedAt)out.push({scores:h[i].scores,completedAt:h[i].completedAt})}
return out;}
/* The numeric ruler (Paul's ruling, July 28): 0 at the centre, 5 out to each
   pole, instrument ticks, a solid bar from zero toward the leaned pole with
   the value printed at its end; balanced dimensions show a hollow zero. */
function bdDimRuler(x,ty,w,dm,sc,fs,cmp){ /* cmp (phone fix, 1 Dec 2026): the compact tiers draw one 0 under the centre tick, put BALANCED on the number row (it collided with the pole names above), and knock the value out of the ticks */
fs=fs||1;var mid=x+w/2,unit=(w/2)/5,units=Math.abs(sc-50)/10,sign=sc>=50?1:-1;
var num=cmp===2?12.5:Math.max(18,Math.round(11.5*fs*10)/10); /* cmp 2: phone tier */
var s='<line x1="'+x+'" y1="'+ty+'" x2="'+(x+w)+'" y2="'+ty+'" stroke="'+INK+'" stroke-width="1" opacity="0.3"/>';
for(var u=-5;u<=5;u++){var tx=mid+u*unit,major=(u===0);
s+='<line x1="'+tx+'" y1="'+(ty-(major?9:5))+'" x2="'+tx+'" y2="'+(ty+(major?9:5))+'" stroke="'+INK+'" stroke-width="'+(major?2:1)+'" opacity="'+(major?0.6:0.35)+'"/>';}
s+='<text x="'+x+'" y="'+(ty+num+12)+'" font-family="DM Mono" font-size="'+num+'" fill="'+INK+'" opacity="0.45">5</text>';
if(cmp){if(units>0.05)s+='<text x="'+mid+'" y="'+(ty+num+12)+'" text-anchor="middle" font-family="DM Mono" font-size="'+num+'" fill="'+INK+'" opacity="0.5">0</text>'}else{
s+='<text x="'+(mid-16)+'" y="'+(ty+num+12)+'" text-anchor="end" font-family="DM Mono" font-size="'+num+'" fill="'+INK+'" opacity="0.5">0</text>'; /* zeros flank the centre tick (July 28 ruling) */
s+='<text x="'+(mid+16)+'" y="'+(ty+num+12)+'" text-anchor="start" font-family="DM Mono" font-size="'+num+'" fill="'+INK+'" opacity="0.5">0</text>';}
s+='<text x="'+(x+w)+'" y="'+(ty+num+12)+'" text-anchor="end" font-family="DM Mono" font-size="'+num+'" fill="'+INK+'" opacity="0.45">5</text>';
if(units>0.05){
var bx=sign>0?mid:mid+sign*units*unit;
s+='<rect x="'+bx+'" y="'+(ty-6.5)+'" width="'+(units*unit)+'" height="13" fill="'+V[dm.ck]+'"/>';
var vx=mid+sign*units*unit+sign*(cmp?10:14);
s+='<text x="'+vx+'" y="'+(ty+6)+'"'+(cmp?' stroke="'+V.white+'" stroke-width="6" stroke-linejoin="round" paint-order="stroke"':'')+' text-anchor="'+(sign>0?'start':'end')+'" font-family="DM Mono" font-size="'+(cmp===2?14.5:19)+'" font-weight="bold" fill="'+V[dm.ck]+'">'+(Math.round(units*10)/10)+'</text>';
}else{
s+='<circle cx="'+mid+'" cy="'+ty+'" r="5.5" fill="none" stroke="'+V[dm.ck]+'" stroke-width="2.4"/>';
s+='<text x="'+mid+'" y="'+(cmp?(ty+num+12):(ty-15))+'" text-anchor="middle" font-family="DM Mono" font-size="'+(cmp===2?12:18)+'" letter-spacing="'+(cmp===2?0.8:1.5)+'" fill="'+INK+'" opacity="'+(cmp?0.6:0.45)+'">BALANCED</text>'; /* above the zero, below the pole labels, faded (July 28 ruling); 18 is the Part VII floor */}
return s;}


function bdOptBlock(x,y,w,qi,val,key,text,sel,maxL){
var lines=wrapText(text,w-70,maxL||3,18,0),bh=Math.max(64,28+lines.length*24);
var s='<g id="aopt-'+qi+'-'+val+'" class="bd-click bd-flat">'; /* bd-flat: flat hover with the orange rim. THE RULE (July 28): any bd-click whose TEXT sits outside the permanent cardsh filter blurs on hover \u2014 the hover drop-shadow rasterizes the text for the first time. Cards/folders render whole through cardsh and never change. */
s+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+bh+'" rx="6" fill="'+(sel?'#FDE8D8':V.white)+'" stroke="'+(sel?V.goldT:'rgba(30,37,48,0.30)')+'" stroke-width="'+(sel?1.6:1)+'"/>';
s+='<text x="'+(x+18)+'" y="'+(y+28)+'" font-family="DM Mono" font-size="18" letter-spacing="1" fill="'+V.goldT+'">'+key+'</text>';
lines.forEach(function(ln,i){s+='<text x="'+(x+52)+'" y="'+(y+30+i*24)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'" opacity="0.9">'+escS(ln)+'</text>'});
return s+'</g>'}
function buildAssessSVG(st){
if(st.step==='done')return buildAssessResultsSVG(st);
var Ht=720;
var s='<svg viewBox="0 0 1500 '+Ht+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(1500,Ht);
var cx=400,cy=44,cw=700,ch=590;
s+='<g transform="rotate('+(-0.5*V.rotM)+' '+(cx+cw/2)+' '+(cy+ch/2)+')"><g filter="url(#cardsh)">';
s+='<rect x="'+(cx-14)+'" y="'+(cy-14)+'" width="'+(cw+28)+'" height="'+(ch+28)+'" rx="14" fill="#B9C3CF" stroke="rgba(30,37,48,0.35)" stroke-width="1.4"/>';
s+='<rect x="'+(cx+6)+'" y="'+(cy+10)+'" width="'+cw+'" height="'+(ch-16)+'" fill="#F6F8FB" stroke="rgba(30,37,48,0.15)" transform="rotate(0.6 '+(cx+cw/2)+' '+(cy+ch/2)+')"/>';
s+='<rect x="'+cx+'" y="'+(cy+16)+'" width="'+cw+'" height="'+(ch-16)+'" fill="'+V.white+'" stroke="rgba(30,37,48,0.28)"/>';
s+='<rect x="'+(cx+cw/2-90)+'" y="'+(cy-26)+'" width="180" height="46" rx="10" fill="#58656F" stroke="rgba(30,37,48,0.5)"/><rect x="'+(cx+cw/2-60)+'" y="'+(cy-12)+'" width="120" height="18" rx="9" fill="#8E9BAA"/><circle cx="'+(cx+cw/2)+'" cy="'+(cy-3)+'" r="5" fill="#EAEEF4"/>';
s+='</g><text x="'+(cx+40)+'" y="'+(cy+66)+'" font-family="DM Mono" font-size="18" letter-spacing="2.5" fill="#B34208">DECISION STYLE \u00B7 SELF-ASSESSMENT</text>';
s+='<line x1="'+(cx+40)+'" y1="'+(cy+80)+'" x2="'+(cx+cw-40)+'" y2="'+(cy+80)+'" stroke="rgba(30,37,48,0.35)"/>';
if(st.step===0){
s+='<text x="'+(cx+cw/2)+'" y="'+(cy+150)+'" font-family="Cormorant Garamond" font-size="30" text-anchor="middle" fill="'+INK+'">Discover your decision-making style</text>';
s+='<text x="'+(cx+cw/2)+'" y="'+(cy+188)+'" font-family="Cormorant Garamond" font-size="30" text-anchor="middle" fill="'+INK+'">across five dimensions.</text>';
var intro=wrapText('Ten scenarios, each with two legitimate approaches. There are no right answers \u2014 just honest ones. Takes about two minutes.',560,3,18,0);
intro.forEach(function(ln,i){s+='<text x="'+(cx+cw/2)+'" y="'+(cy+236+i*26)+'" font-family="Helvetica Neue,Arial" font-size="18" text-anchor="middle" fill="'+INK+'" opacity="0.7">'+escS(ln)+'</text>'});
s+='<g id="assessBegin" class="bd-click"><rect x="'+(cx+cw/2-140)+'" y="'+(cy+310)+'" width="280" height="60" rx="6" fill="'+V.goldT+'"/><text x="'+(cx+cw/2)+'" y="'+(cy+348)+'" font-family="DM Mono" font-size="18" letter-spacing="2" text-anchor="middle" fill="#FFFFFF">BEGIN ASSESSMENT</text></g>';
(function(){var items=ASSESS_DIMS.map(function(dm){return {t:dm.icon+'  '+dm.left.toUpperCase()+' \u2194 '+dm.right.toUpperCase(),c:V[dm.ck]}});
var maxW=0;items.forEach(function(it){it.w=textW(it.t,18,1,1);if(it.w>maxW)maxW=it.w});
var lx=cx+(cw-maxW)/2;
items.forEach(function(it,ri){var y=cy+424+ri*34;s+='<text x="'+lx+'" y="'+y+'" font-family="DM Mono" font-size="18" letter-spacing="1" fill="'+it.c+'">'+it.t+'</text>'});})();
}else{
var qi=st.step-1,q=ASSESS_QS[qi],cur=st.answers['q'+qi];
var px0=cx+40;
for(var i=0;i<10;i++){var pf=i<qi?V.goldT:(i===qi?'rgba(232,98,26,0.45)':'rgba(30,37,48,0.12)');
s+='<rect x="'+(px0+i*32)+'" y="'+(cy+100)+'" width="24" height="4" rx="2" fill="'+pf+'"/>'}
s+='<text x="'+(cx+cw-40)+'" y="'+(cy+106)+'" font-family="DM Mono" font-size="18" text-anchor="end" fill="'+INK+'" opacity="0.6">QUESTION '+(qi+1)+' OF 10</text>';
var sl=wrapText(q.scenario,cw-80,3,27,2);
sl.forEach(function(ln,i){s+='<text x="'+(cx+40)+'" y="'+(cy+156+i*35)+'" font-family="Cormorant Garamond" font-size="27" fill="'+INK+'">'+escS(ln)+'</text>'});
var oy=cy+156+sl.length*35+22;
var la=wrapText(q.optA,46,3),bhA=Math.max(64,28+la.length*24);
s+=bdOptBlock(cx+40,oy,cw-80,qi,0,'A',q.optA,cur===0);
s+=bdOptBlock(cx+40,oy+bhA+18,cw-80,qi,100,'B',q.optB,cur===100);
s+='<text x="'+(cx+40)+'" y="'+(cy+ch-40)+'" font-family="Cormorant Garamond" font-size="20" fill="'+INK+'" opacity="0.55">Choose the approach that is closer to how you actually decide.</text>';
if(qi>0)s+=bdPageTab('assessPrev',300,662,'\u25C2  PREVIOUS',230,44,18);
}
s+='</g>';
s+=pin(cx+cw/2,cy-26+8,V.goldT,false);
s+=bdSideCard(1180,110,'WHY WE ASK','Understanding your decision|style is the starting point|for recognizing patterns in|your own thinking.',V.slate,1.4);
s+=bdSideCard(1180,300,'WHERE IT GOES','Your style profile joins the|Dashboard, where your|self-perceived results sit|beside what your decisions|actually reveal.',V.green,1.4);

return s+'</svg>'}
function buildAssessResultsSVG(st){
var hist=st.history||[];var viewing=(st.histIdx!==null&&st.histIdx!==undefined&&hist[st.histIdx])?hist[st.histIdx]:null;
var view=viewing||st;var scores=view.scores;
var tips=assessGuidanceTips(scores);
var tipsW=tips.map(function(t){return wrapText(t,588,6,18,0)});
var tipH=0;tipsW.forEach(function(L,ti){tipH+=L.length*30;if(ti<tipsW.length-1)tipH+=16});
var guideH=76+tipH+26;
var histH=(hist.length>=2)?(80+hist.length*56+20):0;
var stackH=guideH+(histH?26+histH:0);
var ry=viewing?170:140,_gN=assessGhosts(viewing?viewing.completedAt:((data.assessment||{}).completedAt)).length,cardH=560+(_gN?30:0),rowStep=242; /* +30 when there is something to compare: the legend takes its own label row (1 Dec 2026) */
var ny=ry+cardH+56,gy=ny+22+2*rowStep+30,fy=gy+stackH+34;
var Ht=fy+(viewing?20:56)+70;
var s='<svg viewBox="0 0 1500 '+Ht+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(1500,Ht);
s+='<text x="750" y="66" font-family="Cormorant Garamond" font-size="38" letter-spacing="5" text-anchor="middle" fill="'+INK+'">YOUR DECISION STYLE</text><line x1="540" y1="84" x2="960" y2="84" stroke="rgba(30,37,48,0.25)"/>';
if(viewing){s+='<g transform="rotate(-0.3 700 118)"><rect x="330" y="96" width="800" height="44" rx="6" fill="#FDE8D8" stroke="rgba(30,37,48,0.2)"/><text x="352" y="124" font-family="DM Mono" font-size="18" letter-spacing="1" fill="#B34208">VIEWING PAST ASSESSMENT \u00B7 '+escS(viewing.dateStr||'')+'</text></g>';
s+=bdPageTab('assessBackLatest',1160,96,'\u25C2  BACK TO LATEST',240,44,18);}
s+='<g transform="rotate('+(-0.4*V.rotM)+' 410 '+(ry+cardH/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(100,ry,620,cardH,V.white,false)+'</g>'+railBar(100,ry,620,V.goldT); /* +100: the date margin (July 28 ruling) */
s+='<text x="126" y="'+(ry+42)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="2.4" fill="'+V.goldT+'">SELF-PERCEIVED STYLE</text>';
var shownAt=viewing?viewing.completedAt:((data.assessment||{}).completedAt);
assessGhostOffer=assessGhosts(shownAt).map(function(g){return g.completedAt});
var selGhosts=assessGhosts(shownAt).filter(function(g){return assessGhostSel[g.completedAt]}).map(function(g){return {scores:g.scores,completedAt:g.completedAt,gcol:V.gthreads[assessGhostOffer.indexOf(g.completedAt)]||INK}});
s+=bdSignature(410,ry+274,568,428,scores,selGhosts,V.goldT,1.6); /* ruled July 29: the slab spans the full card width; ghosts are opt-in below */
if(assessGhostOffer.length){var cbY=ry+cardH-46;
s+='<line x1="126" y1="'+(cbY-42)+'" x2="694" y2="'+(cbY-42)+'" stroke="rgba(30,37,48,0.12)"/><text x="126" y="'+(cbY-12)+'" font-family="DM Mono" font-size="18" letter-spacing="1.5" fill="'+INK+'" opacity="0.6">COMPARE:</text>'; /* label row above the dates: three dates beside the label overran each other (1 Dec 2026) */
assessGhostOffer.forEach(function(at,k){var bx=126+k*190,on=!!assessGhostSel[at],gcol=V.gthreads[k]||INK;
s+='<g id="aghost-'+k+'" class="bd-click bd-flat"><rect x="'+bx+'" y="'+(cbY-6)+'" width="176" height="34" fill="#000" fill-opacity="0"/><rect x="'+bx+'" y="'+cbY+'" width="22" height="22" rx="4" fill="'+(on?gcol:V.white)+'" stroke="'+(on?gcol:'rgba(30,37,48,0.45)')+'" stroke-width="1.4"/>'+(on?'<text x="'+(bx+11)+'" y="'+(cbY+17)+'" text-anchor="middle" font-family="DM Mono" font-size="18" fill="#FFFFFF">\u2713</text>':'')+'<text x="'+(bx+32)+'" y="'+(cbY+17)+'" font-family="DM Mono" font-size="18" letter-spacing="0.2" fill="'+(on?gcol:INK)+'" opacity="'+(on?'1':'0.7')+'">'+escS(fmt(at).toUpperCase().replace(',',''))+'</text></g>'});
}
s+='</g>'+pin(410,ry+7,V.goldT,false);
s+='<g transform="rotate('+(0.4*V.rotM)+' 1060 '+(ry+cardH/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(780,ry,620,cardH,V.white,false)+'</g>'+railBar(780,ry,620,V.p1);
s+='<text x="806" y="'+(ry+42)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="2.4" fill="'+INK+'">WHERE YOU SIT ON EACH DIMENSION</text>';

ASSESS_DIMS.forEach(function(dm,i){var dy=ry+108+i*92,sc=scores[dm.id];
s+='<text x="806" y="'+dy+'" font-family="DM Mono" font-size="19" letter-spacing="1" fill="'+(sc<=40?V[dm.ck]:INK)+'" opacity="'+(sc<=40?1:0.55)+'">'+dm.left.toUpperCase()+'</text>';
s+='<text x="1374" y="'+dy+'" font-family="DM Mono" font-size="19" letter-spacing="1" text-anchor="end" fill="'+(sc>=60?V[dm.ck]:INK)+'" opacity="'+(sc>=60?1:0.55)+'">'+dm.right.toUpperCase()+'</text>';
s+=bdDimRuler(806,dy+28,568,dm,sc,1);
});
s+='</g>'+pin(1060,ry+7,V.p1,false);
s+='<text x="100" y="'+(ny)+'" font-family="Cormorant Garamond" font-size="21" font-weight="500" letter-spacing="2.4" fill="'+INK+'">HOW YOU DECIDE \u2014 IN WORDS</text>';
ASSESS_DIMS.forEach(function(dm,i){var sc=scores[dm.id];
var idx=sc<=33?0:sc>=67?2:1;
var label=sc<=40?dm.left:sc>=60?dm.right:dm.left+' / '+dm.right;
var nx=(i<3)?(100+i*440):(i===3?320:760),nvy=ny+22+(i<3?0:1)*rowStep;
var lines=wrapText(ASSESS_NARR[dm.id][idx],384,7,18,0);
s+='<g transform="rotate('+(((i%2)?0.4:-0.4)*V.rotM)+' '+(nx+210)+' '+(nvy+108)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(nx,nvy,420,218,V.white,false)+'</g>'+railBar(nx,nvy,420,V[dm.ck]);
s+='<text x="'+(nx+18)+'" y="'+(nvy+34)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="1.4" fill="'+V[dm.ck]+'">'+dm.icon+'  '+label.toUpperCase()+'</text>';
lines.forEach(function(ln,li){s+='<text x="'+(nx+18)+'" y="'+(nvy+58+li*26)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'" opacity="0.88">'+escS(ln)+'</text>'});
s+='</g>'+pin(nx+210,nvy+6,V[dm.ck],false)});
s+='<g transform="rotate('+(-0.3*V.rotM)+' 750 '+(gy+guideH/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(430,gy,640,guideH,V.white,false)+'</g>'+railBar(430,gy,640,V.goldT);
s+='<text x="456" y="'+(gy+42)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="2.4" fill="'+V.goldT+'">YOUR JUDGMENT GUIDANCE</text>';
var ty=gy+76;
tipsW.forEach(function(L,ti){L.forEach(function(ln,li){s+='<text x="456" y="'+ty+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'" opacity="0.9">'+escS(ln)+'</text>';ty+=30});if(ti<tipsW.length-1)ty+=16});
s+='</g>'+pin(750,gy+7,V.goldT,false);
if(histH){var hy=gy+guideH+26;
s+='<g transform="rotate(0.3 750 '+(hy+histH/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(440,hy,620,histH,V.white,false)+'</g>'+railBar(440,hy,620,V.slate);
s+='<text x="466" y="'+(hy+42)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="2.4" fill="'+V.slate+'">PAST ASSESSMENTS</text>';
var shownI=hist.length-1;if(viewing)hist.forEach(function(e2,i2){if(e2._at===viewing._at)shownI=i2});
hist.forEach(function(e,i){var ey=hy+86+i*56;var isLatest=(i===hist.length-1),isShown=(i===shownI);
s+='<text x="466" y="'+(ey)+'" font-family="DM Mono" font-size="18" fill="'+INK+'">'+escS(e.dateStr)+(isLatest?'  \u00B7 LATEST':'')+'</text>';
if(isShown)s+='<text x="736" y="'+(ey)+'" font-family="DM Mono" font-size="18" letter-spacing="1" fill="'+INK+'" opacity="0.5">SHOWING NOW</text>'; /* ruled July 29: tags the row actually on screen */
else s+='<g id="ahist-'+(isLatest?'latest':i)+'" class="bd-click bd-flat"><rect x="748" y="'+(ey-24)+'" width="110" height="38" rx="19" fill="'+V.white+'" stroke="rgba(30,37,48,0.3)"/><text x="803" y="'+(ey+1)+'" font-family="DM Mono" font-size="18" letter-spacing="1.5" text-anchor="middle" fill="'+INK+'">VIEW</text></g>';
if(!isLatest)s+='<g id="adel-'+i+'" class="bd-click bd-flat"><rect x="878" y="'+(ey-24)+'" width="150" height="38" rx="19" fill="'+V.white+'" stroke="'+V.red+'" stroke-opacity="0.6"/><text x="953" y="'+(ey+1)+'" font-family="DM Mono" font-size="18" letter-spacing="1.5" text-anchor="middle" fill="'+V.red+'">DELETE</text></g>'; /* ruled July 29: past sittings deletable; the latest is the current result */
if(i<hist.length-1)s+='<line x1="466" y1="'+(ey+16)+'" x2="1034" y2="'+(ey+16)+'" stroke="rgba(30,37,48,0.1)"/>'});
s+='</g>'+pin(750,hy+6,V.slate,false);}
if(!viewing){
s+=bdPageTab('assessRetake',466,fy,'\u21BB  RETAKE ASSESSMENT',280,46,18);
s+='<text x="776" y="'+(fy+29)+'" font-family="DM Mono" font-size="18" letter-spacing="1.5" fill="'+INK+'" opacity="0.6">COMPLETED '+escS(st.dateStr||'')+'</text>';}
return s+'</svg>'}
function bdSideCard(x,y,head,body,col,fs){fs=fs||1;
var s='<g transform="rotate('+(0.8*V.rotM)+' '+(x+130)+' '+(y+70)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(x,y,260,150,V.white,false)+'</g>'+railBar(x,y,260,col);
s+='<text x="'+(x+16)+'" y="'+(y+32)+'" font-family="Cormorant Garamond" font-size="'+(15*fs)+'" font-weight="500" letter-spacing="1.5" fill="'+col+'">'+head+'</text>';
body.split('|').forEach(function(ln,i){s+='<text x="'+(x+16)+'" y="'+(y+56+i*20)+'" font-family="Cormorant Garamond" font-size="'+(14.5*fs)+'" fill="'+INK+'">'+escS(ln)+'</text>'});
s+='</g>'+pin(x+130,y+7,col,false);
return s}
function bdPageTab(id,x,y,label,w,h,fs){
w=w||190;h=h||34;fs=fs||10.5;
return '<g id="'+id+'" class="bd-click bd-flat" style="cursor:pointer"><g transform="rotate('+(-0.6*V.rotM)+' '+(x+w/2)+' '+(y+h/2)+')"><g filter="url(#cardsh)"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+(V.rail?h/2:0)+'" fill="'+V.pull+'" stroke="'+(V.rail?'rgba(30,37,48,0.18)':INK)+'" stroke-width="0.9"/></g><text x="'+(x+w/2)+'" y="'+(y+h*0.65)+'" font-family="DM Mono" font-size="'+fs+'" letter-spacing="1.8" text-anchor="middle" fill="'+INK+'">'+label+'</text></g></g>'}
function buildAssessCompactSVG(st,t){
if(st.step==='done')return buildAssessResultsCompactSVG(st,t);
var L=t==='mid'?{vb:900,cx:60,cw:780,head:26,hpitch:34,scen:24,spitch:32,smax:3,omax:4,tick:24,tp:32,two:true}
:{vb:440,cx:20,cw:400,head:22,hpitch:30,scen:22,spitch:30,smax:5,omax:6,tick:16,tp:22,two:false};
var cx=L.cx,cw=L.cw,cy=44,inx=cx+40,inw=cw-80;
var s2='',yy=cy+66;
if(L.two){s2+='<text x="'+inx+'" y="'+yy+'" font-family="DM Mono" font-size="18" letter-spacing="2.5" fill="#B34208">DECISION STYLE \u00B7 SELF-ASSESSMENT</text>';yy+=14}
else{s2+='<text x="'+inx+'" y="'+yy+'" font-family="DM Mono" font-size="18" letter-spacing="2.5" fill="#B34208">DECISION STYLE \u00B7</text>';yy+=26;
s2+='<text x="'+inx+'" y="'+yy+'" font-family="DM Mono" font-size="18" letter-spacing="2.5" fill="#B34208">SELF-ASSESSMENT</text>';yy+=14}
s2+='<line x1="'+inx+'" y1="'+yy+'" x2="'+(cx+cw-40)+'" y2="'+yy+'" stroke="rgba(30,37,48,0.35)"/>';yy+=48;
if(st.step===0){
var hl=wrapText('Discover your decision-making style across five dimensions.',inw,3,L.head,2);
hl.forEach(function(ln,i){s2+='<text x="'+(cx+cw/2)+'" y="'+(yy+i*L.hpitch)+'" font-family="Cormorant Garamond" font-size="'+L.head+'" text-anchor="middle" fill="'+INK+'">'+escS(ln)+'</text>'});
yy+=hl.length*L.hpitch+14;
var intro=wrapText('Ten scenarios, each with two legitimate approaches. There are no right answers \u2014 just honest ones. Takes about two minutes.',inw,4,18,0);
intro.forEach(function(ln,i){s2+='<text x="'+(cx+cw/2)+'" y="'+(yy+i*26)+'" font-family="Helvetica Neue,Arial" font-size="18" text-anchor="middle" fill="'+INK+'" opacity="0.7">'+escS(ln)+'</text>'});
yy+=intro.length*26+26;
var cardsDef=[['WHY WE ASK','Understanding your decision style is the starting point for recognizing patterns in your own thinking.',V.slate],
['WHERE IT GOES','Your style profile joins the Dashboard, where your self-perceived results sit beside what your decisions actually reveal.',V.green]];
var cwid=L.two?(inw-20)/2:inw;
var wrapped=cardsDef.map(function(c){return wrapText(c[1],cwid-32,6,20,2)});
var chh=56+Math.max(wrapped[0].length,wrapped[1].length)*26+16;
cardsDef.forEach(function(c,i){
var cxp=L.two?inx+i*(cwid+20):inx;
var cyp=L.two?yy:yy+i*(chh+14);
s2+='<g filter="url(#cardsh)">'+bdCardRect(cxp,cyp,cwid,chh,V.white,false)+'</g>'+railBar(cxp,cyp,cwid,c[2]);
s2+='<text x="'+(cxp+16)+'" y="'+(cyp+32)+'" font-family="Cormorant Garamond" font-size="18" font-weight="500" letter-spacing="1.5" fill="'+c[2]+'">'+c[0]+'</text>';
wrapped[i].forEach(function(ln,li){s2+='<text x="'+(cxp+16)+'" y="'+(cyp+58+li*26)+'" font-family="Cormorant Garamond" font-size="20" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+=pin(cxp+cwid/2,cyp+7,c[2],false)});
yy+=(L.two?chh:2*chh+14)+32;
s2+='<g id="assessBegin" class="bd-click"><rect x="'+(cx+cw/2-140)+'" y="'+yy+'" width="280" height="60" rx="6" fill="'+V.goldT+'"/><text x="'+(cx+cw/2)+'" y="'+(yy+38)+'" font-family="DM Mono" font-size="18" letter-spacing="2" text-anchor="middle" fill="#FFFFFF">BEGIN ASSESSMENT</text></g>';
yy+=60+42;
(function(){var items=ASSESS_DIMS.map(function(dm){return {t:dm.icon+'  '+dm.left.toUpperCase()+' \u2194 '+dm.right.toUpperCase(),c:V[dm.ck]}});
/* phone fix (1 Dec 2026): Conscience's BROAD-RESPONSIBILITY \u2194 DEFINED-ROLE is wider than the board, so centring put the list
   off its left edge. A pair that does not fit breaks after the arrow, and the list never starts left of the margin. */
var avail=cw-40,maxW=0;items.forEach(function(it,ri){it.L=[it.t];it.dm=ASSESS_DIMS[ri];it.w=textW(it.t,18,1,1);if(it.w>maxW)maxW=it.w});
if(maxW>avail){maxW=0;items.forEach(function(it){it.L=[it.dm.icon+'  '+it.dm.left.toUpperCase()+' \u2194',it.dm.right.toUpperCase()];it.L.forEach(function(t){var w=textW(t,18,1,1);if(w>maxW)maxW=w})})}
var lx=Math.max(cx+20,cx+(cw-maxW)/2),ly=yy;
items.forEach(function(it){it.L.forEach(function(t,k){s2+='<text x="'+(k?lx+textW(it.dm.icon+'  ',18,1,1):lx)+'" y="'+ly+'" font-family="DM Mono" font-size="18" letter-spacing="1" fill="'+it.c+'">'+t+'</text>';ly+=(k<it.L.length-1?24:34)})});
yy=ly-34;})();
yy+=22;
}else{
var qi=st.step-1,q=ASSESS_QS[qi],cur=st.answers['q'+qi];
for(var i=0;i<10;i++){var pf=i<qi?V.goldT:(i===qi?'rgba(232,98,26,0.45)':'rgba(30,37,48,0.12)');
s2+='<rect x="'+(inx+i*L.tp)+'" y="'+yy+'" width="'+L.tick+'" height="4" rx="2" fill="'+pf+'"/>'}
if(L.two){s2+='<text x="'+(cx+cw-40)+'" y="'+(yy+6)+'" font-family="DM Mono" font-size="18" text-anchor="end" fill="'+INK+'" opacity="0.6">QUESTION '+(qi+1)+' OF 10</text>';yy+=48}
else{yy+=32;s2+='<text x="'+inx+'" y="'+yy+'" font-family="DM Mono" font-size="18" fill="'+INK+'" opacity="0.6">QUESTION '+(qi+1)+' OF 10</text>';yy+=38}
var sl=wrapText(q.scenario,inw,L.smax,L.scen,2);
sl.forEach(function(ln,i){s2+='<text x="'+inx+'" y="'+(yy+i*L.spitch)+'" font-family="Cormorant Garamond" font-size="'+L.scen+'" fill="'+INK+'">'+escS(ln)+'</text>'});
yy+=sl.length*L.spitch+16;
var la=wrapText(q.optA,inw-70,L.omax,18,0),bhA=Math.max(64,28+la.length*24);
var lb=wrapText(q.optB,inw-70,L.omax,18,0),bhB=Math.max(64,28+lb.length*24);
s2+=bdOptBlock(inx,yy,inw,qi,0,'A',q.optA,cur===0,L.omax);
s2+=bdOptBlock(inx,yy+bhA+18,inw,qi,100,'B',q.optB,cur===100,L.omax);
yy+=bhA+18+bhB+38;
var cl=wrapText('Choose the approach that is closer to how you actually decide.',inw,2,20,2);
cl.forEach(function(ln,i){s2+='<text x="'+inx+'" y="'+(yy+i*26)+'" font-family="Cormorant Garamond" font-size="20" fill="'+INK+'" opacity="0.55">'+escS(ln)+'</text>'});
yy+=cl.length*26+16;
if(qi>0){s2+=bdPageTab('assessPrev',inx,yy,'\u25C2  PREVIOUS',230,44,18);yy+=52}
}
var ch=yy-cy+16;
var Ht=cy+ch+40;
var s='<svg viewBox="0 0 '+L.vb+' '+Ht+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(L.vb,Ht);
s+='<g transform="rotate(-0.3 '+(cx+cw/2)+' '+(cy+ch/2)+')"><g filter="url(#cardsh)">';
s+='<rect x="'+(cx-14)+'" y="'+(cy-14)+'" width="'+(cw+28)+'" height="'+(ch+28)+'" rx="14" fill="#B9C3CF" stroke="rgba(30,37,48,0.35)" stroke-width="1.4"/>';
s+='<rect x="'+(cx+6)+'" y="'+(cy+10)+'" width="'+cw+'" height="'+(ch-16)+'" fill="#F6F8FB" stroke="rgba(30,37,48,0.15)" transform="rotate(0.4 '+(cx+cw/2)+' '+(cy+ch/2)+')"/>';
s+='<rect x="'+cx+'" y="'+(cy+16)+'" width="'+cw+'" height="'+(ch-16)+'" fill="'+V.white+'" stroke="rgba(30,37,48,0.28)"/>';
s+='<rect x="'+(cx+cw/2-90)+'" y="'+(cy-26)+'" width="180" height="46" rx="10" fill="#58656F" stroke="rgba(30,37,48,0.5)"/><rect x="'+(cx+cw/2-60)+'" y="'+(cy-12)+'" width="120" height="18" rx="9" fill="#8E9BAA"/><circle cx="'+(cx+cw/2)+'" cy="'+(cy-3)+'" r="5" fill="#EAEEF4"/>';
s+='</g>'+s2+'</g>';
s+=pin(cx+cw/2,cy-18,V.goldT,false);
return s+'</svg>'}
function buildAssessResultsCompactSVG(st,t){
var L=t==='mid'?{vb:900,mx:60,cw:780,title:30,tls:4,two:true,rr:170,rfs:1.4,lift:false}
:{vb:440,mx:20,cw:400,title:20,tls:1.2,two:false,rr:110,rfs:1.25,lift:true};
/* Phone type (1 Dec 2026): the 440 tier sets smaller, lighter text: mono labels 13.5 at 0.5 spacing, serif headings 15,
   body 15.5, chart and scale 12.5-13. fz() rewrites a literal size/spacing on the phone tier and returns it unchanged on the mid tier. */
var PH=!L.two;function fz(fam,sz,ls,fw){if(PH){if(fam==='m'){sz=13.5;if(ls!=null)ls=0.5}else if(fam==='s'){sz=15;if(ls!=null)ls=Math.round(ls*0.58*10)/10}else{sz=15.5}}return 'font-size="'+sz+'"'+(fw?' font-weight="'+fw+'"':'')+(ls==null?'':' letter-spacing="'+ls+'"')}
var TB=PH?15.5:18,TBL=PH?22:26,TTL=PH?24:30,TM=PH?13.5:18;
var hist=st.history||[];var viewing=(st.histIdx!==null&&st.histIdx!==undefined&&hist[st.histIdx])?hist[st.histIdx]:null;
var view=viewing||st;var scores=view.scores;
var mx=L.mx,cw=L.cw,inx=mx+26,iw=cw-52,cx=L.vb/2;
var s2='',y=66;
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.title+'" letter-spacing="'+L.tls+'" text-anchor="middle" fill="'+INK+'">YOUR DECISION STYLE</text><line x1="'+(cx-140)+'" y1="'+(y+16)+'" x2="'+(cx+140)+'" y2="'+(y+16)+'" stroke="rgba(30,37,48,0.25)"/>';
y+=52;
if(viewing){
var bh2=L.two?48:74;
s2+='<g transform="rotate(-0.3 '+cx+' '+(y+bh2/2)+')"><rect x="'+mx+'" y="'+y+'" width="'+cw+'" height="'+bh2+'" rx="6" fill="#FDE8D8" stroke="rgba(30,37,48,0.2)"/>';
if(L.two)s2+='<text x="'+(mx+22)+'" y="'+(y+31)+'" font-family="DM Mono" '+fz('m',18,1,null)+' fill="#B34208">VIEWING PAST ASSESSMENT \u00B7 '+escS(viewing.dateStr||'')+'</text></g>';
else s2+='<text x="'+(mx+22)+'" y="'+(y+30)+'" font-family="DM Mono" '+fz('m',18,1,null)+' fill="#B34208">VIEWING PAST ASSESSMENT</text><text x="'+(mx+22)+'" y="'+(y+58)+'" font-family="DM Mono" '+fz('m',18,1,null)+' fill="#B34208">\u00B7 '+escS(viewing.dateStr||'')+'</text></g>';
y+=bh2+14;
s2+=bdPageTab('assessBackLatest',inx,y,'\u25C2  BACK TO LATEST',240,44,TM);y+=60;
}
var shownAt2=viewing?viewing.completedAt:((data.assessment||{}).completedAt);
assessGhostOffer=assessGhosts(shownAt2).map(function(g){return g.completedAt});
var legH=assessGhostOffer.length?(L.two?52:(56+Math.ceil(assessGhostOffer.length/2)*34)):0;
var rh=52+2*(L.rr+34)+96+26+legH; /* +96: the v4 external label bands live inside the envelope; legH: the compare legend (ruled July 29) */
s2+='<g transform="rotate(-0.3 '+cx+' '+(y+rh/2)+')"><g filter="url(#cardsh)">'+bdCardRect(mx,y,cw,rh,V.white,false)+'</g>'+railBar(mx,y,cw,V.goldT);
s2+='<text x="'+(mx+22)+'" y="'+(y+42)+'" font-family="Cormorant Garamond" '+fz('s',18,2.4,'500')+' fill="'+V.goldT+'">SELF-PERCEIVED STYLE</text>';
var selG2=assessGhosts(shownAt2).filter(function(g){return assessGhostSel[g.completedAt]}).map(function(g){return {scores:g.scores,completedAt:g.completedAt,gcol:V.gthreads[assessGhostOffer.indexOf(g.completedAt)]||INK}});
s2+=bdSignature(cx,y+52+(rh-52-legH)/2+6,cw-44,2*(L.rr+34)+96,scores,selG2,V.goldT,L.rfs,PH?13:0); /* ruled July 29: full card width; opt-in ghosts */
if(assessGhostOffer.length){var cbY2=y+rh-legH+(L.two?8:0);
if(L.two){s2+='<text x="'+(mx+22)+'" y="'+(cbY2+16)+'" font-family="DM Mono" '+fz('m',18,1.2,null)+' fill="'+INK+'" opacity="0.6">COMPARE:</text>';
assessGhostOffer.forEach(function(at,k){var bx=mx+140+k*((cw-160)/3),on=!!assessGhostSel[at],gcol=V.gthreads[k]||INK;
s2+='<g id="aghost-'+k+'" class="bd-click bd-flat"><rect x="'+bx+'" y="'+cbY2+'" width="22" height="22" rx="4" fill="'+(on?gcol:V.white)+'" stroke="'+(on?gcol:'rgba(30,37,48,0.45)')+'" stroke-width="1.4"/>'+(on?'<text x="'+(bx+11)+'" y="'+(cbY2+17)+'" text-anchor="middle" font-family="DM Mono" '+fz('m',18,null,null)+' fill="#FFFFFF">\u2713</text>':'')+'<text x="'+(bx+30)+'" y="'+(cbY2+17)+'" font-family="DM Mono" '+fz('m',18,0.2,null)+' fill="'+(on?gcol:INK)+'" opacity="'+(on?'1':'0.7')+'">'+escS(fmt(at).toUpperCase().replace(',',''))+'</text></g>'});
}else{ /* phone (1 Dec 2026): the legend is ruled off from the chart, the dates sit in two columns with a full-width tap area, and the card keeps room under the last row */
var lgW=(cw-44)/2;
s2+='<line x1="'+(mx+22)+'" y1="'+(cbY2+4)+'" x2="'+(mx+cw-22)+'" y2="'+(cbY2+4)+'" stroke="rgba(30,37,48,0.12)"/>';
s2+='<text x="'+(mx+22)+'" y="'+(cbY2+30)+'" font-family="DM Mono" '+fz('m',18,1.2,null)+' fill="'+INK+'" opacity="0.6">COMPARE:</text>';
assessGhostOffer.forEach(function(at,k){var bx=mx+22+(k%2)*lgW,by=cbY2+44+Math.floor(k/2)*34,on=!!assessGhostSel[at],gcol=V.gthreads[k]||INK;
s2+='<g id="aghost-'+k+'" class="bd-click bd-flat"><rect x="'+bx+'" y="'+(by-6)+'" width="'+(lgW-8)+'" height="32" fill="#000" fill-opacity="0"/><rect x="'+bx+'" y="'+by+'" width="20" height="20" rx="4" fill="'+(on?gcol:V.white)+'" stroke="'+(on?gcol:'rgba(30,37,48,0.45)')+'" stroke-width="1.4"/>'+(on?'<text x="'+(bx+10)+'" y="'+(by+15)+'" text-anchor="middle" font-family="DM Mono" '+fz('m',18,null,null)+' fill="#FFFFFF">\u2713</text>':'')+'<text x="'+(bx+30)+'" y="'+(by+15)+'" font-family="DM Mono" '+fz('m',18,0.2,null)+' fill="'+(on?gcol:INK)+'" opacity="'+(on?'1':'0.75')+'">'+escS(fmt(at).toUpperCase().replace(',',''))+'</text></g>'});
}
}
s2+='</g>'+pin(cx,y+7,V.goldT,false);
y+=rh+28;
var dHead=L.two?['WHERE YOU SIT ON EACH DIMENSION']:['WHERE YOU SIT','ON EACH DIMENSION'];
var dhz=42+(dHead.length-1)*26;
var rowP=PH?68:84,dWide=function(dm){return (dm.left.length+dm.right.length)*(PH?13.5*0.6+0.5:19*0.6+1)+16>iw},dh=dhz+34+ASSESS_DIMS.reduce(function(a,dm){return a+rowP+(dWide(dm)?(PH?20:24):0)},0)+2; /* phone fix (1 Dec 2026): a pole pair too wide for one line puts the right pole on a line of its own */
s2+='<g transform="rotate(0.3 '+cx+' '+(y+dh/2)+')"><g filter="url(#cardsh)">'+bdCardRect(mx,y,cw,dh,V.white,false)+'</g>'+railBar(mx,y,cw,V.p1);
dHead.forEach(function(hln,hi){s2+='<text x="'+(mx+22)+'" y="'+(y+42+hi*26)+'" font-family="Cormorant Garamond" '+fz('s',18,2.4,'500')+' fill="'+INK+'">'+hln+'</text>'});
var dOff=0;ASSESS_DIMS.forEach(function(dm,i){var dy=y+dhz+50+i*rowP+dOff,sc=scores[dm.id],dw2=dWide(dm)?(PH?20:24):0;dOff+=dw2;
s2+='<text x="'+inx+'" y="'+dy+'" font-family="DM Mono" '+fz('m',19,1,null)+' fill="'+(sc<=40?V[dm.ck]:INK)+'" opacity="'+(sc<=40?1:0.55)+'">'+dm.left.toUpperCase()+'</text>';
s2+='<text x="'+(inx+iw)+'" y="'+(dy+dw2)+'" font-family="DM Mono" '+fz('m',19,1,null)+' text-anchor="end" fill="'+(sc>=60?V[dm.ck]:INK)+'" opacity="'+(sc>=60?1:0.55)+'">'+dm.right.toUpperCase()+'</text>';
s2+=bdDimRuler(inx+24,dy+dw2+(PH?20:26),iw-48,dm,sc,1,PH?2:true)});
s2+='</g>'+pin(cx,y+7,V.p1,false);
y+=dh+40;
s2+='<text x="'+mx+'" y="'+y+'" font-family="Cormorant Garamond" '+fz('s',18,2.4,'500')+' fill="'+INK+'">HOW YOU DECIDE \u2014 IN WORDS</text>';
y+=34;
var colW=L.two?(cw-20)/2:cw;
var nitems=ASSESS_DIMS.map(function(dm){var sc=scores[dm.id];
var idx=sc<=33?0:sc>=67?2:1;
var label=sc<=40?dm.left:sc>=60?dm.right:dm.left+' / '+dm.right;
return {dm:dm,label:label,lines:wrapText(ASSESS_NARR[dm.id][idx],colW-36,9,TB,0),head:nHead(dm,label)}});
/* phone fix (1 Dec 2026): a heading wider than the card ("BROAD-RESPONSIBILITY / DEFINED-ROLE") breaks after the slash */
function nHead(dm,label){var t=dm.icon+'  '+label.toUpperCase();return (t.length*(PH?8.6:10.8)>colW-36&&label.indexOf(' / ')>0)?[dm.icon+'  '+dm.left.toUpperCase()+' /',dm.right.toUpperCase()]:[t]}
function ncard(it,cxp,cyp,hh,rot){
var o='<g transform="rotate('+rot+' '+(cxp+colW/2)+' '+(cyp+hh/2)+')"><g filter="url(#cardsh)">'+bdCardRect(cxp,cyp,colW,hh,V.white,false)+'</g>'+railBar(cxp,cyp,colW,V[it.dm.ck]);
it.head.forEach(function(hl,hk){o+='<text x="'+(cxp+18)+'" y="'+(cyp+34+hk*24)+'" font-family="Cormorant Garamond" '+fz('s',18,1.4,'500')+' fill="'+V[it.dm.ck]+'">'+hl+'</text>'});var hx=(it.head.length-1)*24;
it.lines.forEach(function(ln,li){o+='<text x="'+(cxp+18)+'" y="'+(cyp+60+hx+li*TBL)+'" font-family="Helvetica Neue,Arial" '+fz('b',18,null,null)+' fill="'+INK+'" opacity="0.88">'+escS(ln)+'</text>'});
return o+'</g>'+pin(cxp+colW/2,cyp+6,V[it.dm.ck],false)}
if(L.two){
for(var r0=0;r0<3;r0++){var ri=nitems.slice(r0*2,r0*2+2);if(!ri.length)break;
var hh=0;ri.forEach(function(it){hh=Math.max(hh,60+it.lines.length*TBL+18+(it.head.length-1)*24)});
ri.forEach(function(it,ci){var cxp=(ri.length===1)?mx+(cw-colW)/2:mx+ci*(colW+20);
s2+=ncard(it,cxp,y,hh,(ci%2?0.35:-0.35))});
y+=hh+16}
y+=14;
}else{
nitems.forEach(function(it,i){var hh=60+it.lines.length*TBL+(PH?4:18)+(it.head.length-1)*24; /* phone: smaller type left a tall empty foot */
s2+=ncard(it,mx,y,hh,(i%2?0.3:-0.3));y+=hh+16});
y+=14}
var tips=assessGuidanceTips(scores);
var tipsW=tips.map(function(t2){return wrapText(t2,cw-52,8,TB,0)});
var tipH=0;tipsW.forEach(function(Ls,ti){tipH+=Ls.length*TTL;if(ti<tipsW.length-1)tipH+=16});
var gH=76+tipH+(PH?6:26);
s2+='<g transform="rotate(-0.3 '+cx+' '+(y+gH/2)+')"><g filter="url(#cardsh)">'+bdCardRect(mx,y,cw,gH,V.white,false)+'</g>'+railBar(mx,y,cw,V.goldT);
s2+='<text x="'+(mx+22)+'" y="'+(y+42)+'" font-family="Cormorant Garamond" '+fz('s',18,2.4,'500')+' fill="'+V.goldT+'">YOUR JUDGMENT GUIDANCE</text>';
var ty2=y+76;
tipsW.forEach(function(Ls,ti){Ls.forEach(function(ln){s2+='<text x="'+inx+'" y="'+ty2+'" font-family="Helvetica Neue,Arial" '+fz('b',18,null,null)+' fill="'+INK+'" opacity="0.9">'+escS(ln)+'</text>';ty2+=TTL});if(ti<tipsW.length-1)ty2+=16});
s2+='</g>'+pin(cx,y+7,V.goldT,false);
y+=gH+28;
if(hist.length>=2){
var rows=hist.map(function(e,i){var isLatest=(i===hist.length-1);return {e:e,latest:isLatest,h:(!L.two&&isLatest)?66:56}});
var hH=80+rows.reduce(function(a,b){return a+b.h},0)+8;
s2+='<g transform="rotate(0.3 '+cx+' '+(y+hH/2)+')"><g filter="url(#cardsh)">'+bdCardRect(mx,y,cw,hH,V.white,false)+'</g>'+railBar(mx,y,cw,V.slate);
s2+='<text x="'+(mx+22)+'" y="'+(y+42)+'" font-family="Cormorant Garamond" '+fz('s',18,2.4,'500')+' fill="'+V.slate+'">PAST ASSESSMENTS</text>';
var ey=y+86;
var shownI2=rows.length-1;if(viewing)rows.forEach(function(r2,i2){if(r2.e._at===viewing._at)shownI2=i2});
rows.forEach(function(r,i){var isShown=(i===shownI2),vw=L.two?110:84,dw=L.two?130:96;
s2+='<text x="'+inx+'" y="'+ey+'" font-family="DM Mono" '+fz('m',18,null,null)+' fill="'+INK+'">'+escS(r.e.dateStr)+(r.latest?'  \u00B7 LATEST':'')+'</text>';
if(isShown){if(L.two)s2+='<text x="'+(inx+iw)+'" y="'+ey+'" font-family="DM Mono" '+fz('m',18,1,null)+' text-anchor="end" fill="'+INK+'" opacity="0.5">SHOWING NOW</text>';
else s2+='<text x="'+inx+'" y="'+(ey+28)+'" font-family="DM Mono" '+fz('m',18,1,null)+' fill="'+INK+'" opacity="0.5">SHOWING NOW</text>'} /* ruled July 29: tags the row actually on screen */
else s2+='<g id="ahist-'+(r.latest?'latest':i)+'" class="bd-click bd-flat"><rect x="'+(inx+iw-(r.latest?vw:vw+dw+10))+'" y="'+(ey-24)+'" width="'+vw+'" height="38" rx="19" fill="'+V.white+'" stroke="rgba(30,37,48,0.3)"/><text x="'+(inx+iw-(r.latest?vw:vw+dw+10)+vw/2)+'" y="'+(ey+1)+'" font-family="DM Mono" '+fz('m',18,1.5,null)+' text-anchor="middle" fill="'+INK+'">VIEW</text></g>';
if(!r.latest)s2+='<g id="adel-'+i+'" class="bd-click bd-flat"><rect x="'+(inx+iw-dw)+'" y="'+(ey-24)+'" width="'+dw+'" height="38" rx="19" fill="'+V.white+'" stroke="'+V.red+'" stroke-opacity="0.6"/><text x="'+(inx+iw-dw/2)+'" y="'+(ey+1)+'" font-family="DM Mono" '+fz('m',18,1.5,null)+' text-anchor="middle" fill="'+V.red+'">DELETE</text></g>'; /* ruled July 29 */
if(i<rows.length-1)s2+='<line x1="'+inx+'" y1="'+(ey+r.h-40)+'" x2="'+(inx+iw)+'" y2="'+(ey+r.h-40)+'" stroke="rgba(30,37,48,0.1)"/>';
ey+=r.h});
s2+='</g>'+pin(cx,y+7,V.slate,false);
y+=hH+30;
}
if(!viewing){
s2+=bdPageTab('assessRetake',L.two?mx:cx-130,y,'\u21BB  RETAKE ASSESSMENT',L.two?280:260,L.two?46:44,TM); /* phone: centred under the cards (1 Dec 2026) */
if(L.two)s2+='<text x="'+(mx+310)+'" y="'+(y+29)+'" font-family="DM Mono" '+fz('m',18,1.5,null)+' fill="'+INK+'" opacity="0.6">COMPLETED '+escS(st.dateStr||'')+'</text>';
else{y+=64;s2+='<text x="'+cx+'" y="'+(y+8)+'" text-anchor="middle" font-family="DM Mono" '+fz('m',18,1.5,null)+' fill="'+INK+'" opacity="0.6">COMPLETED '+escS(st.dateStr||'')+'</text>';y+=12}
y+=50;
}
var Ht=y+30;
return '<svg viewBox="0 0 '+L.vb+' '+Ht+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(L.vb,Ht)+s2+'</svg>'}
/* ── Dashboard: the practice panel (original component set) ── */
function buildDashboardSVG(m){
var segs=[];var y=96;
function label(txt,yy){return '<text x="100" y="'+yy+'" font-family="DM Mono" font-size="10.5" letter-spacing="2" fill="'+INK+'">'+txt+'</text>'}
var s2='';
s2+='<text x="750" y="60" font-family="Cormorant Garamond" font-size="30" letter-spacing="5" text-anchor="middle" fill="'+INK+'">YOUR DECISION PROFILE</text><line x1="540" y1="76" x2="960" y2="76" stroke="rgba(30,37,48,0.25)"/>';
if(m.cta){
s2+='<g transform="rotate(-0.3 750 '+(y+40)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(100,y,1300,80,V.white,false)+'</g>'+railBarV(100,y,80,V.goldT,4);
s2+='<text x="130" y="'+(y+34)+'" font-family="Cormorant Garamond" font-size="17" fill="'+INK+'">Discover your decision-making style</text>';
s2+='<text x="130" y="'+(y+56)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'">Take the self-assessment to see how you naturally decide \u2014 and how it compares to your actual patterns.</text></g>';
s2+='<g id="ctaAssess" class="bd-click"><g transform="rotate(-0.3 1245 '+(y+40)+')"><g filter="url(#cardsh)"><rect x="1110" y="'+(y+21)+'" width="250" height="38" rx="19" fill="'+V.goldT+'"/></g><text x="1235" y="'+(y+46)+'" font-family="DM Mono" font-size="15" letter-spacing="1" text-anchor="middle" fill="#FFFFFF">TAKE THE ASSESSMENT</text></g></g>';
y+=110;}
var tiles=[[String(m.opened),'DECISIONS OPENED',V.p1],[String(m.closed),'DECISIONS CLOSED',V.green],[String(m.avgDays),'AVG DAYS TO CALL',V.goldT],[String(m.awaiting),'AWAITING DEBRIEF',V.red]];
tiles.forEach(function(t,i){var tx=90+i*350,ty=y;
s2+='<g transform="rotate('+((i%2?0.5:-0.4)*V.rotM)+' '+(tx+150)+' '+(ty+70)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(tx,ty,300,140,V.white,false)+'</g>'+railBar(tx,ty,300,t[2]);
s2+='<text x="'+(tx+150)+'" y="'+(ty+90)+'" font-family="Cormorant Garamond" font-size="64" text-anchor="middle" fill="'+INK+'">'+t[0]+'</text>';
s2+='<text x="'+(tx+150)+'" y="'+(ty+120)+'" font-family="DM Mono" font-size="18" letter-spacing="1.4" text-anchor="middle" fill="'+INK+'">'+t[1]+'</text></g>';
s2+=pin(tx+150,ty+8,t[2],false)});
y+=204;
if(m.self&&m.revealed){
s2+='<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-size="21" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+INK+'">HOW YOU SEE YOURSELF VS. HOW YOU ACTUALLY DECIDE</text>';
s2+='<text x="750" y="'+(y+26)+'" font-family="Cormorant Garamond" font-size="21" text-anchor="middle" fill="'+INK+'">Your self-assessment on the left. Your revealed patterns from actual decisions on the right.</text>';
var ry=y+46;
[[100,'SELF-PERCEIVED',m.self,V.goldT,'rgba(232,98,26,0.14)'],[770,'REVEALED BY DECISIONS',m.revealed,V.green,'rgba(27,107,90,0.12)']].forEach(function(cfg,i){
s2+='<g transform="rotate('+((i?0.4:-0.4)*V.rotM)+' '+(cfg[0]+315)+' '+(ry+215)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(cfg[0],ry,630,430,V.white,false)+'</g>'+railBar(cfg[0],ry,630,cfg[3]);
s2+='<text x="'+(cfg[0]+315)+'" y="'+(ry+36)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="1.5" text-anchor="middle" fill="'+cfg[3]+'">'+cfg[1]+'</text>';
s2+=bdSignature(cfg[0]+285,ry+235,440,332,cfg[2],[],cfg[3],1.4); /* ruled July 29: ghosts are opt-in on the Assess page; the dashboard summary slabs run clean */
s2+='</g>'+pin(cfg[0]+315,ry+7,cfg[3],false)});
y=ry+430+40;}
s2+='<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-size="25" font-weight="500" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">WRITTEN PROFILE</text>';
if(m.profile){
var qLines=wrapText(m.profile.quote,1236,5,22,2);var qh=qLines.length*28+44;
var py=y+16;
s2+='<g transform="rotate(-0.2 750 '+(py+qh/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(100,py,1300,qh,V.stocks.s8,false)+'</g>'+railBarV(100,py,qh,V.goldT,4);
qLines.forEach(function(ln,i){s2+='<text x="132" y="'+(py+36+i*28)+'" font-family="Cormorant Garamond" font-size="22" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+='</g>'+pin(750,py+6,V.goldT,false);
var cy0=py+qh+18;var rowH=[0,0];
var cardLines=m.profile.cards.map(function(c){return wrapText(c.text,594,12,18,0)});
rowH[0]=Math.max(cardLines[0].length,cardLines[1].length)*24+72;
rowH[1]=Math.max(cardLines[2].length,cardLines[3].length)*24+72;
m.profile.cards.forEach(function(c,i){var cxp=100+(i%2)*670,cyp=cy0+(i>1?rowH[0]+16:0);var hh=rowH[i>1?1:0];
s2+='<g transform="rotate('+(((i%2)?0.35:-0.35)*V.rotM)+' '+(cxp+315)+' '+(cyp+hh/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(cxp,cyp,630,hh,V.white,false)+'</g>'+railBar(cxp,cyp,630,V[c.ck]);
s2+='<text x="'+(cxp+18)+'" y="'+(cyp+32)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="1.5" fill="'+V[c.ck]+'">'+c.icon+'  '+c.title+'</text>';
cardLines[i].forEach(function(ln,li){s2+='<text x="'+(cxp+18)+'" y="'+(cyp+60+li*24)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+='</g>'+pin(cxp+315,cyp+6,V[c.ck],false)});
var mby=cy0+rowH[0]+16+rowH[1]+26;
var pst=m.pstate;
var pLine=pst.decisionCount===1?'Your profile sharpens with every decision you add. The biggest jump comes with your second.':'Your profile sharpens with every decision you add.';
s2+='<text x="750" y="'+(mby+14)+'" font-family="Helvetica Neue,Arial" font-size="15" text-anchor="middle" fill="'+INK+'" opacity="0.62">'+pLine+'</text>';
if(pst.generating){
s2+='<text x="750" y="'+(mby+52)+'" font-family="Helvetica Neue,Arial" font-size="16" text-anchor="middle" fill="'+INK+'">Analyzing your decisions\u2026</text>';
}else{
var blabel=pst.stale?('\u21BB UPDATE PROFILE \u2014 NOW '+pst.decided+' DECISIONS'):'REGENERATE PROFILE';
var bw=blabel.length*9.2+52;
s2+='<g id="profileBtn" onclick="generateProfile()" style="cursor:pointer"><rect x="'+(750-bw/2)+'" y="'+(mby+28)+'" width="'+bw+'" height="40" rx="7" fill="'+V.goldT+'"/><text x="750" y="'+(mby+53)+'" font-family="DM Mono" font-size="13" letter-spacing="1.5" text-anchor="middle" fill="#FFFFFF">'+blabel+'</text></g>';
}
if(pst.caption)s2+='<text x="750" y="'+(mby+90)+'" font-family="DM Mono" font-size="11" letter-spacing="1.2" text-anchor="middle" fill="'+INK+'" opacity="0.55">'+pst.caption+'</text>';
if(pst.error)s2+='<text x="750" y="'+(mby+112)+'" font-family="Helvetica Neue,Arial" font-size="14" text-anchor="middle" fill="#9B2D3F">Connection error. Try again.</text>';
y=mby+120+44;}
else{
var eby=y+16,ebh=160;
s2+='<g filter="url(#cardsh)">'+bdCardRect(100,eby,1300,ebh,V.white,false)+'</g>'+railBar(100,eby,1300,V.goldT)+pin(750,eby+6,V.goldT,false);
if(m.pstate.generating){
s2+='<text x="750" y="'+(eby+88)+'" font-family="Helvetica Neue,Arial" font-size="17" text-anchor="middle" fill="'+INK+'">Analyzing your decisions\u2026</text>';
}else if(m.pstate.decided<1){
s2+='<text x="750" y="'+(eby+88)+'" font-family="Helvetica Neue,Arial" font-size="17" text-anchor="middle" fill="'+INK+'" opacity="0.72">Reach your final call on at least one decision to generate your written profile.</text>';
}else{
s2+='<text x="750" y="'+(eby+52)+'" font-family="Helvetica Neue,Arial" font-size="15" text-anchor="middle" fill="'+INK+'" opacity="0.62">An AI reads across all your decided files and writes your profile \u2014 strengths, blind spots, patterns, and what to focus on next.</text>';
var blabel2='GENERATE DECISION PROFILE';var bw2=blabel2.length*9.2+52;
s2+='<g id="profileBtn" onclick="generateProfile()" style="cursor:pointer"><rect x="'+(750-bw2/2)+'" y="'+(eby+72)+'" width="'+bw2+'" height="42" rx="7" fill="'+V.goldT+'"/><text x="750" y="'+(eby+98)+'" font-family="DM Mono" font-size="13" letter-spacing="1.5" text-anchor="middle" fill="#FFFFFF">'+blabel2+'</text></g>';
if(m.pstate.error)s2+='<text x="750" y="'+(eby+138)+'" font-family="Helvetica Neue,Arial" font-size="14" text-anchor="middle" fill="#9B2D3F">Connection error. Try again.</text>';
}
y=eby+ebh+44;}
if(m.playbook.length){
s2+='<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-size="25" font-weight="500" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">YOUR PLAYBOOK</text>';
s2+='<text x="750" y="'+(y+26)+'" font-family="Cormorant Garamond" font-size="21" text-anchor="middle" fill="'+INK+'">Every lesson you\u2019ve written to yourself from a debrief \u2014 your personal decision-making manual.</text>';
var pls=m.playbook.map(function(r){return wrapText('\u201C'+r.text+'\u201D',1196,4,22,2)});
var ehs=pls.map(function(L){return 40+L.length*28+18});
var pby=y+44;var ph=44+ehs.reduce(function(a,b){return a+b},0)+6;
s2+='<g transform="rotate(0.25 750 '+(pby+ph/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(100,pby,1300,ph,V.white,false)+'</g>'+railBar(100,pby,1300,V.goldT);
var pyo=pby+44;
m.playbook.forEach(function(r,i){var ny2=pyo;
s2+='<circle cx="140" cy="'+ny2+'" r="15" fill="none" stroke="'+V.goldT+'" stroke-width="1.6"/><text x="140" y="'+(ny2+4)+'" font-family="DM Mono" font-size="10" text-anchor="middle" fill="'+V.goldT+'">'+r.num+'</text>';
if(i<m.playbook.length-1)s2+='<line x1="140" y1="'+(ny2+15)+'" x2="140" y2="'+(pyo+ehs[i]-15)+'" stroke="rgba(30,37,48,0.18)" stroke-width="1"/>';
s2+='<text x="172" y="'+(ny2-8)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="1" fill="'+INK+'">'+escS(r.title.toUpperCase())+' \u00B7 '+escS(r.dateStr)+'</text>';
pls[i].forEach(function(ln,li){s2+='<text x="172" y="'+(ny2+22+li*28)+'" font-family="Cormorant Garamond" font-size="22" fill="'+INK+'">'+escS(ln)+'</text>'});
pyo+=ehs[i];
});
s2+='</g>'+pin(750,pby+6,V.goldT,false);
y=pby+ph+40;}
/* recent activity + learning loop */
var ax=100,ay=y,aw=630,ah=Math.max(80+m.acts.length*72,240); /* floor: the Learning Loop card shares this height; with sparse activity the centred folders climbed onto the section header (tester report, July 28). 240 clears the header (folder top at +(240-118)/2 = +61 vs the +38 baseline) and the caption zone below. Inert once activity grows. */
s2+='<g transform="rotate('+(0.4*V.rotM)+' '+(ax+aw/2)+' '+(ay+ah/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(ax,ay,aw,ah,V.white,false)+'</g>'+railBar(ax,ay,aw,V.goldT);
s2+='<text x="'+(ax+26)+'" y="'+(ay+38)+'" font-family="Cormorant Garamond" font-size="21" font-weight="500" letter-spacing="2" fill="'+INK+'">RECENT ACTIVITY</text></g>';
m.acts.forEach(function(ac,i){var ry2=ay+80+i*72;
s2+='<g id="act-'+i+'" class="bd-click" data-idx="'+ac.idx+'"><rect x="'+(ax+16)+'" y="'+(ry2-24)+'" width="'+(aw-32)+'" height="58" rx="6" fill="rgba(255,255,255,0.01)"/>';
s2+='<circle cx="'+(ax+34)+'" cy="'+ry2+'" r="5" fill="'+ac.color+'"/>';
s2+='<text x="'+(ax+54)+'" y="'+(ry2+1)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'">'+escS(ac.title)+' \u2014 <tspan fill="#58656F">'+escS(ac.phrase)+'</tspan></text>';
s2+='<text x="'+(ax+54)+'" y="'+(ry2+23)+'" font-family="DM Mono" font-size="14" fill="'+INK+'" opacity="0.8">'+ac.when+'</text>';
if(i<m.acts.length-1)s2+='<line x1="'+(ax+26)+'" y1="'+(ry2+34)+'" x2="'+(ax+aw-26)+'" y2="'+(ry2+34)+'" stroke="rgba(30,37,48,0.1)"/>';
s2+='</g>'});
s2+=pin(ax+aw/2,ay+7,V.goldT,false);
var lx=770,ly=y,lw=630,lh=ah;
s2+='<g transform="rotate('+(-0.4*V.rotM)+' '+(lx+lw/2)+' '+(ly+lh/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(lx,ly,lw,lh,V.white,false)+'</g>'+railBar(lx,ly,lw,V.green);
s2+='<text x="'+(lx+26)+'" y="'+(ly+38)+'" font-family="Cormorant Garamond" font-size="21" font-weight="500" letter-spacing="2" fill="'+INK+'">THE LEARNING LOOP \u00B7 CLOSED FILES</text>';
s2+='<text x="'+(lx+26)+'" y="'+(ly+lh-20)+'" font-family="Cormorant Garamond" font-size="21" fill="'+INK+'">Every closed file adds a lesson to your Playbook.</text></g>';
m.loops.slice(0,3).forEach(function(lp,i){var fx=lx+26+i*206,fy=ly+lh/2-59;
var C=V.folderCols?(V.folderCols[lp.cat]||V.folderCols._):null;
var tabTxt=C?'#FFFFFF':INK;
var tl=wrapText(lp.full,158,3,13.5,0);
s2+='<g id="loop-'+i+'" class="bd-click" data-idx="'+lp.idx+'"><g transform="rotate('+((i%2?0.9:-0.9))+' '+(fx+93)+' '+(fy+59)+')">';
s2+='<path d="M '+fx+','+(fy+18)+' L '+fx+','+(fy+3)+' Q '+fx+','+fy+' '+(fx+4)+','+fy+' L '+(fx+100)+','+fy+' Q '+(fx+108)+','+fy+' '+(fx+112)+','+(fy+18)+' Z" fill="'+(C||FMAN)+'" stroke="rgba(30,37,48,0.2)" stroke-width="0.8"/>';
s2+='<path d="'+bdFolderBody(fx,fy+18,186,100,5)+'" fill="'+V.white+'" stroke="rgba(30,37,48,0.2)" stroke-width="0.8"/>';
if(C)s2+='<path d="'+bdFolderBody(fx,fy+18,186,100,5)+'" fill="'+C+'" opacity="0.07"/>';
s2+='<text x="'+(fx+8)+'" y="'+(fy+13)+'" font-family="DM Mono" font-size="9.5" letter-spacing="0.8" fill="'+tabTxt+'">'+escS((lp.cat||'FILE').toUpperCase())+'</text>';
tl.forEach(function(ln,li){s2+='<text x="'+(fx+12)+'" y="'+(fy+36+li*17)+'" font-family="Helvetica Neue,Arial" font-size="13.5" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+='<g transform="rotate(-5 '+(fx+70)+' '+(fy+101)+')" opacity="0.9"><rect x="'+(fx+12)+'" y="'+(fy+90)+'" width="116" height="22" rx="5" fill="none" stroke="'+V.red+'" stroke-width="1.6"/><text x="'+(fx+70)+'" y="'+(fy+105)+'" font-family="DM Mono" font-size="8" letter-spacing="0.8" text-anchor="middle" fill="'+V.red+'">DECISION CLOSED</text></g>';
s2+='<text x="'+(fx+178)+'" y="'+(fy+111)+'" font-family="DM Mono" font-size="8.5" text-anchor="end" fill="'+INK+'" opacity="0.6">'+escS(lp.mon)+'</text>';
s2+='</g></g>'});
s2+=pin(lx+lw/2,ly+7,V.green,false);
y+=ah+34;
/* all decisions */
s2+='<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-size="25" font-weight="500" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">ALL DECISIONS</text>';
var dy0=y+18;var rows=m.rows;var rH=76;var dH=30+rows.length*rH+14;
s2+='<g transform="rotate(-0.2 750 '+(dy0+dH/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(100,dy0,1300,dH,V.white,false)+'</g>'+railBar(100,dy0,1300,V.p1)+'</g>';
rows.forEach(function(r,i){var ry3=dy0+30+i*rH;
s2+='<g id="dr-'+i+'" class="bd-click" data-idx="'+r.idx+'">';
s2+='<rect x="112" y="'+ry3+'" width="1276" height="'+(rH-8)+'" rx="6" fill="rgba(255,255,255,0.01)"'+(r.nudge?' stroke="'+r.nudge.color+'" stroke-opacity="0.5"':'')+'/>';
if(r.nudge)s2+=railBarV(112,ry3,rH-8,r.nudge.color,3.5,6);
s2+='<text x="132" y="'+(ry3+24)+'" font-family="Cormorant Garamond" font-size="19" fill="'+INK+'">'+escS(truncTitle(r.title,34))+'</text>';
var chx=132+truncTitle(r.title,34).length*8.8+16;
s2+='<rect x="'+chx+'" y="'+(ry3+6)+'" width="'+(r.cat.length*10.8+22)+'" height="25" rx="12.5" fill="none" stroke="'+r.catCol+'"/><text x="'+(chx+11+r.cat.length*5.4)+'" y="'+(ry3+24)+'" font-family="DM Mono" font-size="15" letter-spacing="1" text-anchor="middle" fill="'+r.catCol+'">'+escS(r.cat.toUpperCase())+'</text>';
var tgx=chx+r.cat.length*10.8+36;
if(r.resolved){s2+='<text x="'+tgx+'" y="'+(ry3+24)+'" font-family="DM Mono" font-size="15" letter-spacing="1" fill="'+V.goldT+'">RESOLVED</text>';tgx+=132}
if(r.nudge)s2+='<text x="132" y="'+(ry3+52)+'" font-family="DM Mono" font-size="15" letter-spacing="0.8" fill="'+r.nudge.color+'">'+r.nudge.icon+'  '+escS(r.nudge.btn.toUpperCase())+'</text>';
else s2+='<text x="132" y="'+(ry3+52)+'" font-family="Cormorant Garamond" font-size="20" fill="'+INK+'" opacity="0.85">'+(r.resolved?'Decision Closed':'in the works')+'</text>';
s2+='<text x="1160" y="'+(ry3+24)+'" font-family="DM Mono" font-size="15" text-anchor="end" fill="'+INK+'" opacity="0.85">'+escS(r.dateStr)+'</text>';
s2+='<line x1="1190" y1="'+(ry3+20)+'" x2="1330" y2="'+(ry3+20)+'" stroke="rgba(30,37,48,0.12)" stroke-width="5" stroke-linecap="round"/>';
s2+='<line x1="1190" y1="'+(ry3+20)+'" x2="'+(1190+140*r.done/r.total)+'" y2="'+(ry3+20)+'" stroke="'+(r.catCol)+'" stroke-width="5" stroke-linecap="round"/>';
s2+='<text x="1388" y="'+(ry3+24)+'" font-family="DM Mono" font-size="15" text-anchor="end" fill="'+INK+'">'+r.done+'/'+r.total+'</text>';
s2+='</g>'});
y=dy0+dH+30;

var Ht=y+30;
var s='<svg viewBox="0 0 1500 '+Ht+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(1500,Ht)+s2;
return s+'</svg>'}

/* \u2500\u2500 Responsive tiers: wide \u22651170px container (1500vb) / mid 700\u20131169 (900vb) / narrow <700 (440vb).
   Thresholds derive from the legibility floor: 18u body \u00d7 (container/vb) \u2265 14px. jsdom (clientWidth 0) defaults wide. \u2500\u2500 */
function boardTier(){if(typeof window!=='undefined'&&window.__forceTier)return window.__forceTier;
var iw=(typeof window!=='undefined'&&window.innerWidth)||1500;
var z=appZoom||1;
var lay=Math.min((iw-40)/z,iw>=1560?1472:1280);
var vis=lay*z;
var det=(typeof currentPage!=='undefined'&&currentPage==='detail');
if(det){var diw=iw/z*1;return iw>=1320*z?'wide':(iw>=716*z?'mid':'narrow')}
return vis>=1170?'wide':(vis>=700?'mid':'narrow')}
function buildDashboardCompactSVG(m,t){
var L=t==='mid'?{vb:900,mx:60,cw:780,tw:380,tgx:20,th:150,num:60,desc:18,dls:1.5,lab:20,sub:18,meta:18,body:18,rfs:1.4,rr:190,rh:560,lift:false,pitch:88,fcols:3}
:{vb:440,mx:20,cw:400,tw:206,tgx:10,th:120,num:44,desc:18,dls:0.6,lab:20,sub:18,meta:18,body:18,rfs:1.25,rr:110,rh:380,lift:true,pitch:100,fcols:2};
var cx=L.vb/2,y=70,s2='';
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+(t==='mid'?26:22)+'" letter-spacing="4" text-anchor="middle" fill="'+INK+'">YOUR DECISION PROFILE</text><line x1="'+(cx-140)+'" y1="'+(y+14)+'" x2="'+(cx+140)+'" y2="'+(y+14)+'" stroke="rgba(30,37,48,0.25)"/>';
y+=52;
if(m.cta){
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,y,L.cw,120,V.white,false)+'</g>'+railBarV(L.mx,y,120,V.goldT,4);
s2+='<text x="'+(L.mx+22)+'" y="'+(y+32)+'" font-family="Cormorant Garamond" font-size="19" fill="'+INK+'">Discover your decision-making style</text>';
wrapText('Take the self-assessment to see how you naturally decide \u2014 and how it compares to your actual patterns.',L.cw-44,3,L.body,0).forEach(function(ln,i){s2+='<text x="'+(L.mx+22)+'" y="'+(y+56+i*23)+'" font-family="Helvetica Neue,Arial" font-size="'+L.body+'" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+='<g id="ctaAssess" class="bd-click"><g filter="url(#cardsh)"><rect x="'+(L.mx+L.cw-206)+'" y="'+(y+80)+'" width="190" height="30" rx="15" fill="'+V.goldT+'"/></g><text x="'+(L.mx+L.cw-111)+'" y="'+(y+100)+'" font-family="DM Mono" font-size="11" letter-spacing="1" text-anchor="middle" fill="#FFFFFF">TAKE THE ASSESSMENT</text></g>';
y+=150;}
var tiles=[[String(m.opened),'DECISIONS OPENED',V.p1],[String(m.closed),'DECISIONS CLOSED',V.green],[String(m.avgDays),'AVG DAYS TO CALL',V.goldT],[String(m.awaiting),'AWAITING DEBRIEF',V.red]];
var tx0=(L.vb-2*L.tw-L.tgx)/2;
tiles.forEach(function(tl,i){var tx=tx0+(i%2)*(L.tw+L.tgx),ty=y+Math.floor(i/2)*(L.th+14);
s2+='<g transform="rotate('+((i%2?0.4:-0.4))+' '+(tx+L.tw/2)+' '+(ty+L.th/2)+')"><g filter="url(#cardsh)">'+bdCardRect(tx,ty,L.tw,L.th,V.white,false)+'</g>'+railBar(tx,ty,L.tw,tl[2]);
s2+='<text x="'+(tx+L.tw/2)+'" y="'+(ty+L.th*0.56)+'" font-family="Cormorant Garamond" font-size="'+L.num+'" text-anchor="middle" fill="'+INK+'">'+tl[0]+'</text>';
s2+='<text x="'+(tx+L.tw/2)+'" y="'+(ty+L.th-18)+'" font-family="DM Mono" font-size="'+L.desc+'" letter-spacing="'+L.dls+'" text-anchor="middle" fill="'+INK+'" opacity="0.8">'+tl[1]+'</text></g>';
s2+=pin(tx+L.tw/2,ty+8,tl[2],false)});
y+=2*L.th+14+50;
if(m.self&&m.revealed){
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="1.5" text-anchor="middle" fill="'+INK+'">HOW YOU SEE YOURSELF</text>';
s2+='<text x="'+cx+'" y="'+(y+L.lab+8)+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="1.5" text-anchor="middle" fill="'+INK+'">VS. HOW YOU ACTUALLY DECIDE</text>';
y+=2*(L.lab+8)+16;
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="21" text-anchor="middle" fill="'+INK+'">Self-assessment first, revealed patterns beneath.</text>';
y+=26;
[['SELF-PERCEIVED',m.self,V.goldT,'rgba(232,98,26,0.14)'],['REVEALED BY DECISIONS',m.revealed,V.green,'rgba(27,107,90,0.12)']].forEach(function(cfg){
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,y,L.cw,L.rh+96,V.white,false)+'</g>'+railBar(L.mx,y,L.cw,cfg[2]);
s2+='<text x="'+cx+'" y="'+(y+34)+'" font-family="Cormorant Garamond" font-size="'+L.meta+'" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+cfg[2]+'">'+cfg[0]+'</text>';
s2+=bdSignature(t==='mid'?cx-60:cx,y+(L.rh+96)/2+26,t==='mid'?Math.min(L.cw-230,480):L.cw-44,2*(L.rr+34)+96,cfg[1],[],cfg[2],L.rfs,t==='mid'?0:13); /* phone (1 Dec 2026): the slab was 170u wide, offset left, and its pole names collided; it now spans the card like the Assess results chart */ /* ruled July 29: dashboard slabs run clean */
s2+=pin(cx,y+7,cfg[2],false);
y+=L.rh+96+26});
y+=24;}
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+INK+'">WRITTEN PROFILE</text>';
if(m.profile){
var qLines=wrapText(m.profile.quote,L.cw-58,10,22,2);var qh=qLines.length*28+44;var py=y+16;
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,py,L.cw,qh,V.stocks.s8,false)+'</g>'+railBarV(L.mx,py,qh,V.goldT,4);
qLines.forEach(function(ln,i){s2+='<text x="'+(L.mx+26)+'" y="'+(py+34+i*28)+'" font-family="Cormorant Garamond" font-size="22" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+=pin(cx,py+6,V.goldT,false);
var cyp=py+qh+16;
m.profile.cards.forEach(function(c){
var lines=wrapText(c.text,L.cw-36,14,L.body,0);var hh=lines.length*24+64;
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,cyp,L.cw,hh,V.white,false)+'</g>'+railBar(L.mx,cyp,L.cw,V[c.ck]);
s2+='<text x="'+(L.mx+18)+'" y="'+(cyp+30)+'" font-family="Cormorant Garamond" font-size="'+L.meta+'" font-weight="500" letter-spacing="1.5" fill="'+V[c.ck]+'">'+c.icon+'  '+c.title+'</text>';
lines.forEach(function(ln,li){s2+='<text x="'+(L.mx+18)+'" y="'+(cyp+56+li*24)+'" font-family="Helvetica Neue,Arial" font-size="'+L.body+'" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+=pin(L.mx+L.cw/2,cyp+6,V[c.ck],false);
cyp+=hh+14});
var pst2=m.pstate;
var pl2=wrapText(pst2.decisionCount===1?'Your profile sharpens with every decision you add. The biggest jump comes with your second.':'Your profile sharpens with every decision you add.',L.cw-44,3,15,0);
pl2.forEach(function(ln,i){s2+='<text x="'+cx+'" y="'+(cyp+10+i*20)+'" font-family="Helvetica Neue,Arial" font-size="15" text-anchor="middle" fill="'+INK+'" opacity="0.62">'+escS(ln)+'</text>'});
var by2=cyp+14+pl2.length*20+6;
if(pst2.generating){s2+='<text x="'+cx+'" y="'+(by2+24)+'" font-family="Helvetica Neue,Arial" font-size="16" text-anchor="middle" fill="'+INK+'">Analyzing your decisions\u2026</text>';by2+=40;}
else{var bl3=pst2.stale?('\u21BB UPDATE PROFILE \u2014 NOW '+pst2.decided+' DECISIONS'):'REGENERATE PROFILE';var bw3=Math.min(bl3.length*8.2+44,L.cw-24);
s2+='<g id="profileBtn" onclick="generateProfile()" style="cursor:pointer"><rect x="'+(cx-bw3/2)+'" y="'+by2+'" width="'+bw3+'" height="40" rx="7" fill="'+V.goldT+'"/><text x="'+cx+'" y="'+(by2+25)+'" font-family="DM Mono" font-size="12" letter-spacing="1" text-anchor="middle" fill="#FFFFFF">'+bl3+'</text></g>';by2+=52;}
if(pst2.caption){s2+='<text x="'+cx+'" y="'+(by2+8)+'" font-family="DM Mono" font-size="10.5" letter-spacing="1" text-anchor="middle" fill="'+INK+'" opacity="0.55">'+pst2.caption+'</text>';by2+=22;}
if(pst2.error){s2+='<text x="'+cx+'" y="'+(by2+8)+'" font-family="Helvetica Neue,Arial" font-size="14" text-anchor="middle" fill="#9B2D3F">Connection error. Try again.</text>';by2+=22;}
y=by2+30;}
else{
var eby2=y+16,inner;
if(m.pstate.generating){inner=wrapText('Analyzing your decisions\u2026',L.cw-44,2,17,0);}
else if(m.pstate.decided<1){inner=wrapText('Reach your final call on at least one decision to generate your written profile.',L.cw-44,4,17,0);}
else{inner=wrapText('An AI reads across all your decided files and writes your profile \u2014 strengths, blind spots, patterns, and what to focus on next.',L.cw-44,5,15,0);}
var needBtn=(!m.pstate.generating&&m.pstate.decided>=1);
var ebh2=30+inner.length*22+(needBtn?70:16)+(m.pstate.error?24:0);
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,eby2,L.cw,ebh2,V.white,false)+'</g>'+railBar(L.mx,eby2,L.cw,V.goldT)+pin(cx,eby2+6,V.goldT,false);
inner.forEach(function(ln,i){s2+='<text x="'+cx+'" y="'+(eby2+36+i*22)+'" font-family="Helvetica Neue,Arial" font-size="'+(needBtn?15:17)+'" text-anchor="middle" fill="'+INK+'" opacity="0.72">'+escS(ln)+'</text>'});
if(needBtn){var bl4='GENERATE DECISION PROFILE';var bw4=Math.min(bl4.length*8.2+44,L.cw-24);var by4=eby2+36+inner.length*22+6;
s2+='<g id="profileBtn" onclick="generateProfile()" style="cursor:pointer"><rect x="'+(cx-bw4/2)+'" y="'+by4+'" width="'+bw4+'" height="42" rx="7" fill="'+V.goldT+'"/><text x="'+cx+'" y="'+(by4+26)+'" font-family="DM Mono" font-size="12" letter-spacing="1" text-anchor="middle" fill="#FFFFFF">'+bl4+'</text></g>';
if(m.pstate.error)s2+='<text x="'+cx+'" y="'+(by4+60)+'" font-family="Helvetica Neue,Arial" font-size="14" text-anchor="middle" fill="#9B2D3F">Connection error. Try again.</text>';}
y=eby2+ebh2+30;}
if(m.playbook.length){
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+INK+'">YOUR PLAYBOOK</text>';
var pls=m.playbook.map(function(r){return wrapText('\u201C'+r.text+'\u201D',L.cw-84,10,22,2)});
var ehs=pls.map(function(Ls){return 40+Ls.length*28+18});
var pby=y+20;var ph=40+ehs.reduce(function(a,b){return a+b},0)+6;
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,pby,L.cw,ph,V.white,false)+'</g>'+railBar(L.mx,pby,L.cw,V.goldT);
var pyo=pby+42;
m.playbook.forEach(function(r,i){var ny2=pyo;
s2+='<circle cx="'+(L.mx+26)+'" cy="'+ny2+'" r="13" fill="none" stroke="'+V.goldT+'" stroke-width="1.5"/><text x="'+(L.mx+26)+'" y="'+(ny2+4)+'" font-family="DM Mono" font-size="10" text-anchor="middle" fill="'+V.goldT+'">'+r.num+'</text>';
if(i<m.playbook.length-1)s2+='<line x1="'+(L.mx+26)+'" y1="'+(ny2+13)+'" x2="'+(L.mx+26)+'" y2="'+(pyo+ehs[i]-13)+'" stroke="rgba(30,37,48,0.18)" stroke-width="1"/>';
s2+='<text x="'+(L.mx+52)+'" y="'+(ny2-8)+'" font-family="Cormorant Garamond" font-size="'+L.meta+'" font-weight="500" letter-spacing="0.8" fill="'+INK+'">'+escS(truncTitle(r.title,t==='mid'?32:13).toUpperCase())+' \u00B7 '+escS(r.dateStr)+'</text>';
pls[i].forEach(function(ln,li){s2+='<text x="'+(L.mx+52)+'" y="'+(ny2+22+li*28)+'" font-family="Cormorant Garamond" font-size="22" fill="'+INK+'">'+escS(ln)+'</text>'});
pyo+=ehs[i]});
s2+=pin(cx,pby+6,V.goldT,false);
y=pby+ph+36;}
var ah=64+m.acts.length*74;
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,y,L.cw,ah,V.white,false)+'</g>'+railBar(L.mx,y,L.cw,V.goldT);
s2+='<text x="'+(L.mx+22)+'" y="'+(y+34)+'" font-family="Cormorant Garamond" font-size="'+L.meta+'" font-weight="500" letter-spacing="2" fill="'+INK+'">RECENT ACTIVITY</text>';
m.acts.forEach(function(ac,i){var ry2=y+70+i*74;
s2+='<g id="act-'+i+'" class="bd-click" data-idx="'+ac.idx+'"><rect x="'+(L.mx+12)+'" y="'+(ry2-20)+'" width="'+(L.cw-24)+'" height="60" rx="6" fill="rgba(255,255,255,0.01)"/>';
s2+='<circle cx="'+(L.mx+28)+'" cy="'+ry2+'" r="5" fill="'+ac.color+'"/>';
wrapText(ac.title+' \u2014 '+ac.phrase,L.cw-150,2,L.body,0).forEach(function(ln,li){s2+='<text x="'+(L.mx+46)+'" y="'+(ry2+2+li*22)+'" font-family="Helvetica Neue,Arial" font-size="'+L.body+'" fill="'+(li?'#58656F':INK)+'">'+escS(ln)+'</text>'});
s2+='<text x="'+(L.mx+L.cw-20)+'" y="'+(ry2+2)+'" font-family="DM Mono" font-size="'+L.meta+'" text-anchor="end" fill="'+INK+'" opacity="0.72">'+ac.when+'</text>';
if(i<m.acts.length-1)s2+='<line x1="'+(L.mx+22)+'" y1="'+(ry2+36)+'" x2="'+(L.mx+L.cw-22)+'" y2="'+(ry2+36)+'" stroke="rgba(30,37,48,0.1)"/>';
s2+='</g>'});
s2+=pin(cx,y+7,V.goldT,false);
y+=ah+26;
var frows=Math.ceil(Math.min(3,m.loops.length)/L.fcols)||1;
var lh=96+frows*140+40;
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,y,L.cw,lh,V.white,false)+'</g>'+railBar(L.mx,y,L.cw,V.green);
s2+='<text x="'+(L.mx+22)+'" y="'+(y+34)+'" font-family="Cormorant Garamond" font-size="'+L.meta+'" font-weight="500" letter-spacing="2" fill="'+INK+'">THE LEARNING LOOP \u00B7 CLOSED FILES</text>';
var fx0=(L.vb-L.fcols*186-(L.fcols-1)*20)/2;
m.loops.slice(0,3).forEach(function(lp,i){var fx=fx0+(i%L.fcols)*206,fy=y+58+Math.floor(i/L.fcols)*140;
var C=V.folderCols?(V.folderCols[lp.cat]||V.folderCols._):null;var tabTxt=C?'#FFFFFF':INK;
var tl=wrapText(lp.full,158,3,13.5,0);
s2+='<g id="loop-'+i+'" class="bd-click" data-idx="'+lp.idx+'"><g transform="rotate('+((i%2?0.9:-0.9))+' '+(fx+93)+' '+(fy+59)+')">';
s2+='<path d="M '+fx+','+(fy+18)+' L '+fx+','+(fy+3)+' Q '+fx+','+fy+' '+(fx+4)+','+fy+' L '+(fx+100)+','+fy+' Q '+(fx+108)+','+fy+' '+(fx+112)+','+(fy+18)+' Z" fill="'+(C||FMAN)+'" stroke="rgba(30,37,48,0.2)" stroke-width="0.8"/>';
s2+='<path d="'+bdFolderBody(fx,fy+18,186,100,5)+'" fill="'+V.white+'" stroke="rgba(30,37,48,0.2)" stroke-width="0.8"/>';
if(C)s2+='<path d="'+bdFolderBody(fx,fy+18,186,100,5)+'" fill="'+C+'" opacity="0.07"/>';
s2+='<text x="'+(fx+8)+'" y="'+(fy+13)+'" font-family="DM Mono" font-size="9.5" letter-spacing="0.8" fill="'+tabTxt+'">'+escS((lp.cat||'FILE').toUpperCase())+'</text>';
tl.forEach(function(ln,li){s2+='<text x="'+(fx+12)+'" y="'+(fy+36+li*17)+'" font-family="Helvetica Neue,Arial" font-size="13.5" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+='<g transform="rotate(-5 '+(fx+70)+' '+(fy+101)+')" opacity="0.9"><rect x="'+(fx+12)+'" y="'+(fy+90)+'" width="116" height="22" rx="5" fill="none" stroke="'+V.red+'" stroke-width="1.6"/><text x="'+(fx+70)+'" y="'+(fy+105)+'" font-family="DM Mono" font-size="8" letter-spacing="0.8" text-anchor="middle" fill="'+V.red+'">DECISION CLOSED</text></g>';
s2+='<text x="'+(fx+178)+'" y="'+(fy+111)+'" font-family="DM Mono" font-size="8.5" text-anchor="end" fill="'+INK+'" opacity="0.6">'+escS(lp.mon)+'</text>';
s2+='</g></g>'});
wrapText('Every closed file adds a lesson to your Playbook.',L.cw-44,2,21,2).forEach(function(ln,li){s2+='<text x="'+(L.mx+22)+'" y="'+(y+lh-34+li*22)+'" font-family="Cormorant Garamond" font-size="21" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+=pin(cx,y+7,V.green,false);
y+=lh+34;
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+INK+'">ALL DECISIONS</text>';
var dy0=y+16;var rows=m.rows;var rH=L.pitch;var dH=24+rows.length*rH+12;
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,dy0,L.cw,dH,V.white,false)+'</g>'+railBar(L.mx,dy0,L.cw,V.p1);
rows.forEach(function(r,i){var ry3=dy0+24+i*rH;
s2+='<g id="dr-'+i+'" class="bd-click" data-idx="'+r.idx+'">';
s2+='<rect x="'+(L.mx+10)+'" y="'+ry3+'" width="'+(L.cw-20)+'" height="'+(rH-8)+'" rx="6" fill="rgba(255,255,255,0.01)"'+(r.nudge?' stroke="'+r.nudge.color+'" stroke-opacity="0.5"':'')+'/>';
if(r.nudge)s2+=railBarV(L.mx+10,ry3,rH-8,r.nudge.color,3.5,6);
s2+='<text x="'+(L.mx+26)+'" y="'+(ry3+24)+'" font-family="Cormorant Garamond" font-size="19" fill="'+INK+'">'+escS(truncTitle(r.title,t==='mid'?40:24))+'</text>';
s2+='<rect x="'+(L.mx+26)+'" y="'+(ry3+34)+'" width="'+(r.cat.length*7.5+18)+'" height="19" rx="9.5" fill="none" stroke="'+r.catCol+'"/><text x="'+(L.mx+35+r.cat.length*3.75)+'" y="'+(ry3+47.5)+'" font-family="DM Mono" font-size="10" letter-spacing="1" text-anchor="middle" fill="'+r.catCol+'">'+escS(r.cat.toUpperCase())+'</text>';
var tgx=L.mx+26+r.cat.length*7.5+30;
if(r.resolved){s2+='<text x="'+tgx+'" y="'+(ry3+47.5)+'" font-family="DM Mono" font-size="10" letter-spacing="1" fill="'+V.goldT+'">RESOLVED</text>';tgx+=94}
var bly=ry3+(t==='mid'?66:72);
if(r.nudge)s2+='<text x="'+(L.mx+26)+'" y="'+bly+'" font-family="DM Mono" font-size="'+(L.meta-2)+'" letter-spacing="0.8" fill="'+r.nudge.color+'">'+r.nudge.icon+'  '+escS(r.nudge.btn.toUpperCase())+'</text>';
else s2+='<text x="'+(L.mx+26)+'" y="'+bly+'" font-family="Cormorant Garamond" font-size="20" fill="'+INK+'" opacity="0.85">'+(r.resolved?'Decision Closed':'in the works')+'</text>';
s2+='<text x="'+(L.mx+L.cw-24)+'" y="'+(ry3+24)+'" font-family="DM Mono" font-size="'+(L.meta-2)+'" text-anchor="end" fill="'+INK+'" opacity="0.75">'+escS(r.dateStr)+'</text>';
var bx1=L.mx+L.cw-164,bx2=L.mx+L.cw-64;
s2+='<line x1="'+bx1+'" y1="'+(bly-4)+'" x2="'+bx2+'" y2="'+(bly-4)+'" stroke="rgba(30,37,48,0.12)" stroke-width="5" stroke-linecap="round"/>';
s2+='<line x1="'+bx1+'" y1="'+(bly-4)+'" x2="'+(bx1+(bx2-bx1)*r.done/r.total)+'" y2="'+(bly-4)+'" stroke="'+(r.catCol)+'" stroke-width="5" stroke-linecap="round"/>';
s2+='<text x="'+(L.mx+L.cw-24)+'" y="'+bly+'" font-family="DM Mono" font-size="'+(L.meta-2)+'" text-anchor="end" fill="'+INK+'">'+r.done+'/'+r.total+'</text>';
s2+='</g>'});
y=dy0+dH+40;
var Ht2=y+20;
return '<svg viewBox="0 0 '+L.vb+' '+Ht2+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(L.vb,Ht2)+s2+'</svg>'}

applyVibe();
/*BOARD-BUILDER-END*/

/* ═══ BOARD APP LAYER — ported from the prototype, wired to the module store ═══ */
var bdD=null,currentSec=null,currentSecOwner=null,pendingAnim=[];
var focusSec=null,focusQ=0,openedKey=null,carIdx=0,carUser=null,specOpen=false;
var drawerOpen={},filesExpanded=false;
var bdChallengePending=false,bdChallengeError=false;
var bdIntroShow=false;
/* Focus-card panel state (July 28 ruling): the part video and the step Method
   carousel are MUTUALLY EXCLUSIVE — one open at most. Per signed-in session,
   the FIRST card opened in each part defaults to the video (Method closed);
   every other card in that part defaults to the Method (video closed).
   Closing the video auto-opens the Method; closing the Method leaves both
   closed (workspace clear). Seen-parts live beside the session prefs
   ('dl-vidseen'), cleared at sign-out — the same session class as
   'dl-vidcollapse' (§VIII-15). */
var focusPanel=null;
var vidSeen=(function(){try{return JSON.parse(Store.getPref('vidseen','{}'))||{}}catch(e){return {}}})();
var BD_VIDEOS={"p1": "The Decision Lab - Part I The Frame.mp4", "p2": "The Decision Lab - Part II - THE EXAMINATION.mp4", "p3": "The Decision Lab - PART III THE CALL.mp4"};
var SECTIONS={
problem:{n:1,title:'The Problem',sub:'What are you deciding about, and where are you starting from?',qs:[
{key:'description',dec:true,label:'What are you deciding about? Describe the situation and what\u2019s at stake.',ph:'Describe the decision and what\u2019s at stake\u2026'},
{key:'leaning',dec:true,label:'What decision are you leaning toward \u2014 and why?',ph:'Your initial inclination\u2026'},
{key:'options',label:'Are you choosing between real alternatives, or are you thinking about the issue as \u201CDo it or don\u2019t do it\u201D? Is there a third option you\u2019ve dismissed too quickly?',ph:'Think about whether you\u2019ve framed this too narrowly\u2026'}]},
thecase:{n:2,title:'The Case',sub:'Argue both sides honestly. Then step outside your own head.',qs:[
{key:'caseFor',label:'Make the best case for what you\u2019re leaning toward. Argue it as if you\u2019re trying to convince someone you are right.',ph:'Your strongest argument for\u2026'},
{key:'caseAgainst',label:'Now make the strongest honest case against it. Argue the other side like you mean it.',ph:'Your strongest argument against\u2026'},
{key:'friendTest',label:'If a friend brought you this exact situation \u2014 no personal stakes \u2014 what would you tell them?',ph:'Step outside yourself\u2026'}]},
biascheck:{n:3,title:'Bias Check',sub:'Three biases that consistently distort decisions. Be honest.',qs:[
{key:'confirmation',label:'<strong>Confirmation Bias.</strong> What evidence have you sought out \u2014 and was it mostly to confirm what you already believe, or to challenge it?',ph:'Have you been looking for reasons to think you\u2019re right, or for reasons you might be wrong as well?'},
{key:'sunkCost',label:'<strong>Sunk Cost.</strong> What have you already invested \u2014 time, money, reputation, emotion \u2014 that might be making it harder to walk away?',ph:'What have you already put in that\u2019s making it harder to walk away?'},
{key:'anchoring',label:'<strong>Anchoring.</strong> What was the first number, offer, or piece of information you received in relation to this decision? If it had been dramatically different, would you be thinking about this differently?',ph:'What\u2019s the anchor, and how is it shaping your thinking range?'}]},
stress:{n:4,title:'Stress Test',sub:'Find the conditions that would make you wrong, then imagine failure.',qs:[
{key:'wwhbt',label:'What would have to be true for the decision you favor to be wrong?',ph:'Under what conditions would this be the wrong call?'},
{key:'premortem',label:'It\u2019s six months from now and this decision has failed. Write the story of what went wrong.',ph:'Write the failure narrative\u2026'},
{key:'earlyWarning',label:'In your failure story, what\u2019s the earliest warning sign you\u2019d see, and what can you do now to make sure that you\u2019d catch it if it appears?',ph:'The earliest signal and your protection plan\u2026'}]},
provisional:{n:5,title:'Provisional Decision',sub:'Based on everything so far, make your call. You\u2019ll have a chance to revise it.',snap:['leaning'],qs:[
{key:'provisional',label:'Taking all of this into account, what do you decide? In one additional sentence, explain why?',ph:'Your provisional decision and the reason behind it\u2026'}]},
challenge:{n:6,title:'The Challenge',sub:'An AI reads your full analysis and delivers one sharp, specific challenge.',challenge:true,qs:[
{key:'challengeResponse',label:'Your response to the challenge:',ph:'Address the challenge honestly\u2026'}]},
final:{n:7,title:'Final Call',sub:'You\u2019ve framed it, argued both sides, checked biases, stress-tested, and been challenged. Time to decide.',snap:['leaning','provisional'],qs:[
{key:'finalCall',label:'Do you stand by your provisional decision, or has it changed? What is your final call?',ph:'Your final decision\u2026'}]},
debrief:{n:8,title:'Debrief',sub:'Come back after you\u2019ve lived with this decision. Close the loop.',snap:['finalCall'],qs:[
{key:'debriefKnow',label:'What do you know now that you didn\u2019t know when you made this decision?',ph:'What\u2019s clear now that was invisible then?'},
{key:'debriefSurprise',label:'What surprised you, either about how this situation played out or about yourself?',ph:'What did you not see coming \u2014 about the situation or about yourself?'},
{key:'debriefNextTime',label:'What would you tell yourself next time you face something like this?',ph:'What have you learned for next time?',
hint:'Express the lesson as a principle \u2014 either general or tied to a kind of situation: \u201CIn situations where X, I should always Y,\u201D or simply \u201CI should always X.\u201D A sentence that only makes sense inside this one decision won\u2019t be of value when the next one arrives.'}]}}; /* the hint slot: playbook entries written as portable principles (July 28 ruling) */
function fieldVal(q){return q.dec?(bdD[q.key]||''):(bdD.flow[q.key]||'')}
function setField(q,v){if(q.dec)bdD[q.key]=v;else bdD.flow[q.key]=v;saveData()}
function bdSectionDone(id){var s=SECTIONS[id];if(id==='challenge')return !!(bdD.flow.challengeAI&&bdD.flow.challengeResponse);for(var i=0;i<s.qs.length;i++)if(!fieldVal(s.qs[i]))return false;return true}
function secCounts(sec){var qs=SECTIONS[sec].qs,n=0;qs.forEach(function(q){if(fieldVal(q))n++});return[n,qs.length]}
var DRAWERS=[
{num:'I',name:'The Problem',color:P1,secs:['problem']},
{num:'II',name:'The Examination',color:P2,secs:['thecase','biascheck','stress']},
{num:'III',name:'The Call',color:P3,secs:['provisional','challenge','final']},
{num:'\u2713',name:'Closing the File',color:P3,secs:['debrief']}];
function renderDrawers(){
var host=document.getElementById('drawerList');if(!host||!bdD)return;
var cc=bdD.flow.completed||{};
var h='';
DRAWERS.forEach(function(d,i){
var hasCur=d.secs.indexOf(currentSec)>=0;
var open=(drawerOpen[i]!==undefined)?drawerOpen[i]:hasCur;
var tot=0,fil=0;d.secs.forEach(function(s){var c=secCounts(s);fil+=c[0];tot+=c[1]});
h+='<div class="drawer'+(open?' open':'')+(hasCur?' cur':'')+'">';
h+='<button class="drawer-front" onclick="drawerToggle('+i+')"><span class="drawer-plate"><span class="dnum" style="background:'+d.color+'">'+d.num+'</span>'+d.name+'</span><span class="drawer-pull"></span><span class="drawer-count">'+fil+'/'+tot+'</span></button>';
h+='<div class="drawer-tray">';
d.secs.forEach(function(sec){
var st=cc[sec]?'done':(sec===currentSec?'cur':'');
var c=secCounts(sec);
h+='<button class="dsec '+st+'" style="--pc:'+bdPartOf(sec).color+'" data-sec="'+sec+'" onclick="tryOpen(\''+sec+'\')"><span class="ddot"></span>'+SECTIONS[sec].title+'<span class="dcount">'+c[0]+'/'+c[1]+'</span></button>'});
h+='</div></div>'});
host.innerHTML=h;
}
function drawerToggle(i){var hasCur=DRAWERS[i].secs.indexOf(currentSec)>=0;var cur=(drawerOpen[i]!==undefined)?drawerOpen[i]:hasCur;drawerOpen[i]=!cur;renderDrawers()}
function deriveCurrent(d){var c=d.flow.completed||{};for(var i=0;i<ORDER.length;i++)if(!c[ORDER[i]])return ORDER[i];return null}
function boardState(){
var vals={description:bdD.description,leaning:bdD.leaning};
for(var k in bdD.flow)if(k!=='completed')vals[k]=bdD.flow[k];
return{vals:vals,done:(bdD.flow.completed||{}),current:currentSec,closed:!!bdD.resolved,anim:pendingAnim,title:bdD.title}}
function toggleStage(){var st=document.getElementById('boardStage'),b=document.getElementById('stageBtn');
var on=st.classList.toggle('stage-full');
if(b)b.innerHTML=on?'\u2715\u00A0 Exit full screen':'<svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen';}
document.addEventListener('keydown',function(e){if(e.key==='Escape'){var st=document.getElementById('boardStage');if(st&&st.classList.contains('stage-full'))toggleStage()}});
function bdRenderHint(){var hr=document.getElementById('hintRow');if(!hr)return;
hr.innerHTML='<div class="chart-legend"><span><span class="leg-dot" style="background:'+V.p1+'"></span><b>I</b>&nbsp;The Problem</span><span><span class="leg-dot" style="background:'+V.p2+'"></span><b>II</b>&nbsp;The Examination</span><span><span class="leg-dot" style="background:'+V.p3+'"></span><b>III</b>&nbsp;The Call</span><span style="color:var(--paper)">Click a pinned card to open its log &#183; dashed outlines are cards still to be filed</span></div>';}
function renderBoard(){
var shell=document.getElementById('boardShell');if(!shell||!bdD)return;
var _bt=boardTier();
var _stg=document.getElementById('boardStage');
if(_stg){var _nd=(_bt==='narrow')||((window.innerWidth||1500)<=1080);
_stg.classList.toggle('tier-narrow',_bt==='narrow');
_stg.classList.toggle('no-drawers',_nd);}
shell.innerHTML=_bt==='wide'?buildBoardSVG(boardState()):buildBoardCompactSVG(boardState(),_bt);
pendingAnim=[];
shell.querySelectorAll('.bd-click').forEach(function(g){
g.addEventListener('click',function(){var sec=g.getAttribute('data-sec'),key=g.getAttribute('data-key');tryOpen(sec,key)})});
var gn=document.getElementById('gaugeNum');if(gn)gn.innerHTML=calcPct(bdD)+'<span style="font-size:20px">%</span>';
renderDrawers();
}
function cardRect(key){var g=document.getElementById('card-'+key);if(!g||!g.getBoundingClientRect)return null;var r=g.getBoundingClientRect();return(r&&r.width>4)?r:null}
function reducedMotion(){try{return window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){return false}}
function liftSource(key,on){var g=document.getElementById('card-'+key);if(g){g.style.transition='opacity .3s ease';g.style.opacity=on?0.22:1}}
function flipOpen(fromRect){
var bg=document.getElementById('focusBg'),card=document.getElementById('focusCard'),inner=document.getElementById('focusInner');
if(!fromRect||reducedMotion()){inner.style.opacity=1;bg.classList.add('open');return}
inner.style.transition='none';inner.style.opacity=0;
bg.classList.add('open');
requestAnimationFrame(function(){
var to=card.getBoundingClientRect();
if(!to||!to.width){inner.style.opacity=1;return}
card.style.transformOrigin='top left';card.style.transition='none';
card.style.transform='translate('+(fromRect.left-to.left)+'px,'+(fromRect.top-to.top)+'px) scale('+(fromRect.width/to.width)+','+(fromRect.height/to.height)+')';
void card.offsetWidth;
card.style.transition='transform .42s cubic-bezier(.3,1,.3,1)';
card.style.transform='';
inner.style.transition='opacity .26s ease .14s';inner.style.opacity=1;
setTimeout(function(){card.style.transition='';card.style.transformOrigin=''},450);
});
}
function flipClose(landKey,done){
var bg=document.getElementById('focusBg'),card=document.getElementById('focusCard'),inner=document.getElementById('focusInner');
var to=landKey?cardRect(landKey):null;
if(!to||reducedMotion()){bg.classList.remove('open');if(done)done();return}
var from=card.getBoundingClientRect();
inner.style.transition='opacity .14s ease';inner.style.opacity=0;
card.style.transformOrigin='top left';
card.style.transition='transform .4s cubic-bezier(.5,0,.3,1)';
card.style.transform='translate('+(to.left-from.left)+'px,'+(to.top-from.top)+'px) scale('+(to.width/from.width)+','+(to.height/from.height)+')';
bg.classList.remove('open');
setTimeout(function(){
card.style.transition='';card.style.transform='';card.style.transformOrigin='';
inner.style.transition='none';inner.style.opacity=1;
if(done)done()},420);
}
function tryOpen(sec,key){
if(!sec)return;
/* Module semantics: every section is freely navigable; completion is the
   explicit stamp (gated Mark Complete), not a lock. */
if(sec==='challenge'&&!bdD.flow.challengeAI&&!bdChallengePending){bdChallengeError=false;bdGenerateChallenge()}
bdIntroShow=false;focusSec=sec;focusQ=0;
if(key){var qs=SECTIONS[sec].qs;for(var i=0;i<qs.length;i++)if(qs[i].key===key)focusQ=i}
openedKey=key||SECTIONS[sec].qs[0].key;
var _pt=bdPartOf(sec);
focusPanel=vidSeen[_pt.id]?(((bdD.flow.completed||{})[sec])?null:'car'):'vid'; /* completed-card exception preserved (Paul's veto, July 28): a finished step opens with both panels closed */
if(!vidSeen[_pt.id]){vidSeen[_pt.id]=true;try{Store.setPref('vidseen',JSON.stringify(vidSeen))}catch(e){}}
carIdx=0;specOpen=false;
renderFocus();
var from=cardRect(openedKey);
liftSource(openedKey,true);
flipOpen(from);
}
function closeFocus(){
var key=openedKey;focusSec=null;
flipClose(key,function(){renderBoard()});
}
var CLIP_SVG='<svg width="11" height="18" viewBox="0 0 11 18"><path d="M 2,7 v -3 a 3,3 0 0 1 6,0 v 10 a 4.4,4.4 0 0 1 -8.8,0 v -9 a 1.9,1.9 0 0 1 3.8,0 v 8" fill="none" stroke="#8D8578" stroke-width="1.6" stroke-linecap="round"/></svg>';
function renderFCar(sec){
var slides=CAROUSEL_DATA[sec];if(!slides)return'';
var sl=slides[Math.max(0,Math.min(slides.length-1,carIdx))];
var h='<div class="fcar"><div class="fcar-slide">';
h+='<div class="fcar-cat">'+sl.cat+'</div>';
h+='<div class="fcar-headline">'+sl.headline+'</div>';
h+='<div class="fcar-body">'+sl.body+'</div></div>';
h+='<div class="fcar-foot"><button class="fcar-arr" onclick="carStep(-1)">\u2039</button><div class="fcar-dots">';
for(var i=0;i<slides.length;i++)h+='<div class="fcar-dot'+(i===carIdx?' on':'')+'" onclick="carGo('+i+')"></div>';
h+='</div><button class="fcar-arr" onclick="carStep(1)">\u203A</button></div></div>';
return h}
function carStep(d){var n=CAROUSEL_DATA[focusSec].length;carIdx=(carIdx+d+n)%n;renderFocus()}
function carGo(i){carIdx=i;renderFocus()}
function toggleCar(){focusPanel=(focusPanel==='car')?null:'car';renderFocus()}
function toggleSpec(){specOpen=!specOpen;renderFocus()}
function toggleVid(){focusPanel=(focusPanel==='vid')?'car':'vid';renderFocus()}
function renderFocus(){
var s=SECTIONS[focusSec],part=bdPartOf(focusSec),card=document.getElementById('focusCard');
card.style.setProperty('--part-c',part.color);
var stepIdx=part.sections.indexOf(focusSec)+1;
var eyebrow=part.sections.length===1?('Part '+part.num+' \u00B7 '+part.name):('Part '+part.num+' \u00B7 '+part.name+' \u00B7 Step '+stepIdx+' of '+part.sections.length);
var q=s.qs[focusQ];
var titleParts=s.title.split(' ');if(titleParts.length>=2)titleParts[1]='<em>'+titleParts[1]+'</em>';else titleParts[0]='<em>'+titleParts[0]+'</em>';
var vidShown=focusPanel==='vid';
var carShown=focusPanel==='car';
var h='<button class="focus-close" onclick="closeFocus()">\u2715</button>';
h+='<div class="focus-log-tag">Case file \u00B7 '+s.title.toLowerCase()+'</div>';
h+='<div class="focus-eyebrow">'+eyebrow+'</div>';
h+='<div class="slip-row" style="margin:2px 0 12px"><span class="clip-slip'+(vidShown?' on':'')+'" onclick="toggleVid()">'+(vidShown?'\u25BE':'\u25B8')+' Watch video \u00B7 Part '+part.num+' \u00B7 '+part.name+'</span></div>';
if(vidShown)h+='<div class="overview-video-card" style="margin-bottom:18px"><video class="overview-video" controls preload="metadata" playsinline poster="'+BD_VIDEOS[part.id].replace(/\.mp4$/,'.jpg')+'"><source src="'+BD_VIDEOS[part.id]+'" type="video/mp4">Your browser does not support embedded video.</video></div>';
h+='<div class="focus-title">'+titleParts.join(' ')+'</div>';
h+='<div class="focus-sub">'+s.sub+'</div>';
h+='<div class="slip-row"><span class="clip-slip'+(carShown?' on':'')+'" onclick="toggleCar()">'+(carShown?'\u25BE':'\u25B8')+' Method \u00B7 '+s.title+'</span></div>';
if(carShown)h+=renderFCar(focusSec);
if(specOpen)h+='<div class="spec-box"><div class="spec-stamp">EXAMPLE</div><div class="spec-text">'+esc(SECTION_EXAMPLES[focusSec])+'</div><div class="spec-note">From the module\u2019s worked example \u00B7 another decider\u2019s board, not yours</div></div>';
if(s.snap&&focusQ===0){s.snap.forEach(function(k){var v=k==='leaning'?bdD.leaning:bdD.flow[k];if(!v)return;var lbl=k==='leaning'?'Your Original Leaning':(k==='provisional'?'Your Provisional Decision':'Your Decision');h+='<div class="flow-snapshot"><div class="flow-snapshot-label">'+lbl+'</div><div class="flow-snapshot-text">'+esc(v)+'</div></div>'})}
if(s.challenge){var ch=bdD.flow.challengeAI;
h+='<div class="challenge-box"><div class="challenge-sender">\u2726 The Challenge</div><div class="challenge-text">'+(ch?esc(ch).replace(/\n/g,'<br><br>'):(bdChallengeError?'<span style="color:#9B2D3F">Connection error. Close this card and reopen it to retry.</span>':'<span style="opacity:.75">Analyzing your decision\u2026 The Challenger is reading everything you\u2019ve written.</span>'))+'</div></div>'}
h+='<div class="focus-q-label"><span class="flow-q-num">Q'+(focusQ+1)+'</span>'+q.label+'</div>';
if(q.hint)h+='<div class="focus-q-hint">'+q.hint+'</div>';
h+='<div class="flow-q'+(fieldVal(q)?' answered':'')+'" style="margin-bottom:0"><textarea id="focusTa" placeholder="'+q.ph+'">'+esc(fieldVal(q))+'</textarea></div>';
h+='<div class="focus-nav-row"><button class="focus-arrow" onclick="stepQ(-1)"'+(focusQ===0?' disabled':'')+'>\u2039</button>';
h+='<div class="flow-progress"><div class="flow-progress-dots">';
for(var i=0;i<s.qs.length;i++)h+='<div class="flow-progress-dot'+(fieldVal(s.qs[i])?' filled':'')+(i===focusQ?' current':'')+'" onclick="jumpQ('+i+')"></div>';
h+='</div><div class="flow-progress-text">'+(focusQ+1)+'/'+s.qs.length+'</div></div>';
h+='<button class="focus-arrow" onclick="stepQ(1)"'+(focusQ===s.qs.length-1?' disabled':'')+'>\u203A</button></div>';
var done=!!(bdD.flow.completed||{})[focusSec],ready=bdSectionDone(focusSec);
if(done)h+='<button class="flow-done-btn is-complete" onclick="closeFocus()">\u2713 Complete</button>';
else{h+='<button class="flow-done-btn" id="focusDone" onclick="bdMarkComplete()"'+(ready?'':' disabled')+'>'+(focusSec==='debrief'?'\u2713 Close the Case \u2014 Seal the File':'\u2713 File the Exhibits \u2014 Pin to Board \u2192')+'</button>';
if(!ready)h+='<p class="flow-done-helper">Answer each question to file this section.</p>'}
document.getElementById('focusInner').innerHTML=h;
var ta=document.getElementById('focusTa');
ta.addEventListener('input',function(){setField(q,ta.value);ta.closest('.flow-q').classList.toggle('answered',!!ta.value.trim());refreshFocusChrome()});
if(window.matchMedia&&matchMedia('(max-width:600px)').matches){var _fb=document.getElementById('focusBg');if(_fb&&!_fb.classList.contains('open'))document.getElementById('focusCard').scrollTop=0}else setTimeout(function(){ta.focus()},60); /* phones (1 Dec 2026): open at the top. Focusing the answer box scrolled the sheet down to it and raised the keyboard over the content; the reader taps the box when ready. */
}
function refreshFocusChrome(){var s=SECTIONS[focusSec];var dots=document.querySelectorAll('.flow-progress-dot');s.qs.forEach(function(qq,i){if(dots[i])dots[i].classList.toggle('filled',!!fieldVal(qq))});
var btn=document.getElementById('focusDone');if(btn)btn.disabled=!bdSectionDone(focusSec);
var gn=document.getElementById('gaugeNum');if(gn)gn.innerHTML=calcPct(bdD)+'<span style="font-size:20px">%</span>'}
function stepQ(d){var s=SECTIONS[focusSec];focusQ=Math.max(0,Math.min(s.qs.length-1,focusQ+d));renderFocus()}
function jumpQ(i){focusQ=i;renderFocus()}
function bdMarkComplete(){
if(!bdSectionDone(focusSec))return;
if(!bdD.flow.completed)bdD.flow.completed={};
bdD.flow.completed[focusSec]=true;
SECTIONS[focusSec].qs.forEach(function(q){pendingAnim.push(q.key)});
var idx=ORDER.indexOf(focusSec),sec=focusSec;
var wasDebrief=(sec==='debrief');
var landKey=openedKey||SECTIONS[sec].qs[0].key;
focusSec=null;
if(wasDebrief){bdD.resolved=true;bdD.resolvedAt=Date.now();/* F-6 fix (ruled July 29): app-sealed decisions now carry the timestamp the seed schema always had */currentSec=null}else{currentSec=ORDER[idx+1]}
saveData();
flipClose(landKey,function(){renderBoard()});
}
function bdGenerateChallenge(){
if(bdChallengePending)return;
bdChallengePending=true;
var d=bdD,p=buildChallengePrompt(d);
fetch(CLAUDE_API_URL,{
method:'POST',
headers:{'Content-Type':'application/json'},
body:JSON.stringify({model:'claude-sonnet-4-20250514',max_tokens:1000,messages:[{role:'user',content:p.sys}]})
}).then(function(r){return r.json()}).then(function(j){
var text='';
if(j.content){for(var i=0;i<j.content.length;i++)if(j.content[i].text)text+=j.content[i].text}
if(!text)text='I had trouble generating a challenge. Try again.';
if(!d.flow)d.flow={};
d.flow.challengeAI=text;
pendingAnim.push('challengeAI');
saveData();
bdChallengePending=false;
if(focusSec==='challenge')renderFocus();
else if(currentPage==='detail')renderBoard();
}).catch(function(err){
console.error('Challenge API error:',err);
bdChallengePending=false;bdChallengeError=true;
if(focusSec==='challenge')renderFocus();
});
}
function bnavGo(page){var st=document.getElementById('boardStage');if(st&&st.classList.contains('stage-full'))toggleStage();go(page)}
function bdFilesList(){return data.decisions.map(function(d){return {title:d.title,category:d.category,dateStr:fmt(d.createdAt)+' \u00B7 '+daysSince(d.createdAt)+' days',resolved:!!d.resolved,leaning:d.leaning,flow:d.flow||{}}})}
function buildFilesCompactSVG(list,expanded,t){
var mid=t==='mid';
var vb=mid?900:440,cx=vb/2,cols=mid?[45,475]:[cx-190],perRow=mid?2:1;
var y=40,s2='';
s2+='<g filter="url(#cardsh)">'+bdCardRect(cx-190,y,380,72,V.white,false)+'</g>'+railBar(cx-190,y,380,GOLDT);
s2+='<text x="'+cx+'" y="'+(y+22)+'" font-family="DM Mono" font-size="8" letter-spacing="1.1" text-anchor="middle" fill="'+INK+'" >JUDGMENT \u00B7 LEADERSHIP EDGE \u00B7 MODULE I</text>';
s2+='<text x="'+cx+'" y="'+(y+47)+'" font-family="Cormorant Garamond" font-size="22" letter-spacing="4" text-anchor="middle" fill="'+INK+'">THE DECISION FILES</text>';
s2+='<text x="'+cx+'" y="'+(y+63)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.75">Every decision you have opened, both active and resolved</text>';
s2+=pin(cx,y+6,V.keypin,false);
y+=96;
var nfx=cx-190,nfw=380,nfbh=104;
s2+='<g id="newFolder" class="bd-click" style="cursor:pointer"><g transform="rotate(0.3 '+cx+' '+(y+nfbh/2)+')"><g filter="url(#cardsh)">';
s2+='<path d="M '+nfx+','+(y+18)+' L '+nfx+','+y+' L '+(nfx+110)+','+y+' L '+(nfx+126)+','+(y+14)+' L '+(nfx+nfw)+','+(y+14)+' L '+(nfx+nfw)+','+(y+18)+' Z" fill="'+FMAN_D+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
s2+='<rect x="'+nfx+'" y="'+(y+18)+'" width="'+nfw+'" height="30" fill="'+FMAN_D+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
s2+='<rect x="'+(nfx+14)+'" y="'+(y+26)+'" width="'+(nfw-28)+'" height="16" fill="'+V.white+'" stroke="'+(V.rail?'rgba(30,37,48,0.18)':INK)+'" stroke-width="0.6" opacity="0.95"/>';
s2+='<rect x="'+nfx+'" y="'+(y+40)+'" width="'+nfw+'" height="'+(nfbh-40)+'" rx="'+(V.rail?5:0)+'" fill="'+FMAN+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
s2+='<rect x="'+nfx+'" y="'+(y+40)+'" width="'+nfw+'" height="'+(nfbh-40)+'" rx="'+(V.rail?5:0)+'" fill="none" stroke="'+GOLDT+'" stroke-width="'+(V.rail?1.5:2)+'" opacity="'+(V.rail?0.5:0.4)+'"/>';
s2+='</g><text x="'+cx+'" y="'+(y+68)+'" font-family="DM Mono" font-size="11.5" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">START WORKING THROUGH A NEW DECISION</text>';
s2+='<text x="'+cx+'" y="'+(y+88)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+(V.rail?'#B34208':INK)+'"'+(V.rail?'':' opacity="0.7"')+'>open a fresh file \u2192</text>';
s2+='</g>';
s2+=pin(cx,y+6,V.qpin,false);
s2+='</g>';
y+=nfbh+30;
var st={active:[],decided:[],resolved:[]};
list.forEach(function(d,i){st[decStatus(d)].push(i)});
var order=st.active.concat(st.decided,st.resolved);
var showN=expanded?order.length:Math.min(6,order.length);
for(var k=0;k<showN;k++){
var xx=cols[k%perRow],yy=y+Math.floor(k/perRow)*196;
s2+=folderSVG(list[order[k]],order[k],xx,yy)}
y+=Math.ceil(showN/perRow)*196+10;
if(list.length>6){
s2+='<g id="filesMore" class="bd-click" style="cursor:pointer"><g filter="url(#cardsh)"><rect x="'+(cx-105)+'" y="'+y+'" width="210" height="34" rx="6" fill="'+V.pull+'" stroke="rgba(30,37,48,0.25)"/></g>';
s2+='<text x="'+cx+'" y="'+(y+22)+'" font-family="DM Mono" font-size="11" letter-spacing="1.5" text-anchor="middle" fill="'+INK+'">'+(expanded?'\u25B4 SHOW FEWER':'\u25BE SHOW ALL ('+list.length+')')+'</text></g>';
y+=54}
var Ht=y+30;
return '<svg viewBox="0 0 '+vb+' '+Ht+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(vb,Ht)+s2+'</svg>'}
function bdRenderFiles(){
var shell=document.getElementById('boardShell');if(!shell)return;
var _ft=boardTier();
var _fstg=document.getElementById('boardStage');if(_fstg)_fstg.classList.toggle('tier-narrow',_ft==='narrow');
shell.innerHTML=_ft==='wide'?buildFilesSVG(bdFilesList(),filesExpanded):buildFilesCompactSVG(bdFilesList(),filesExpanded,_ft);
var nf=document.getElementById('newFolder');if(nf)nf.addEventListener('click',function(){openModal('new')});
shell.querySelectorAll('[id^="folder-"]').forEach(function(g){g.addEventListener('click',function(){var i=parseInt(g.getAttribute('data-idx'),10);if(data.decisions[i])go('detail',data.decisions[i].id)})});
var fm=document.getElementById('filesMore');if(fm)fm.addEventListener('click',function(){filesExpanded=!filesExpanded;bdRenderFiles()});
}
(function(){var fb=document.getElementById('focusBg');if(fb)fb.addEventListener('click',function(e){if(e.target===this)closeFocus()})})();
/* ═══ END BOARD APP LAYER ═══ */


function computeAssessScores(ansOpt){ /* F-4/C: optional answers param for the retake-buffer commit; zero-arg callers read the persisted record as before */
var a=ansOpt||(data.assessment&&data.assessment.answers?data.assessment.answers:{});
var sums={},counts={};
for(var i=0;i<ASSESS_DIMS.length;i++){sums[ASSESS_DIMS[i].id]=0;counts[ASSESS_DIMS[i].id]=0}
for(var qi=0;qi<ASSESS_QS.length;qi++){
var ans=a['q'+qi];
if(ans===undefined)continue;
var q=ASSESS_QS[qi];
for(var di=0;di<q.dims.length;di++){
var dm=q.dims[di];
var val=ans===0?dm.a:ans===100?dm.b:Math.round((dm.a+dm.b)/2);
sums[dm.d]+=val;counts[dm.d]++;
}
}
var scores={};
for(var i=0;i<ASSESS_DIMS.length;i++){
var id=ASSESS_DIMS[i].id;
scores[id]=counts[id]>0?Math.round(sums[id]/counts[id]):50;
}
return scores;
}

function archiveAssessment(a){
if(!a||!a.completedAt||!a.scores)return;
if(!data.assessmentHistory)data.assessmentHistory=[];
for(var i=0;i<data.assessmentHistory.length;i++){if(data.assessmentHistory[i].completedAt===a.completedAt)return}
data.assessmentHistory.push({answers:JSON.parse(JSON.stringify(a.answers||{})),scores:JSON.parse(JSON.stringify(a.scores||{})),completedAt:a.completedAt});
}

function answerAssess(qi,val){
if(assessRetakeBuf){ /* F-4 option C (ruled July 29): buffered retake — nothing persists until the set is complete */
assessRetakeBuf.answers['q'+qi]=val;
if(qi<ASSESS_QS.length-1){assessStep=qi+2;bdRenderAssess()}
else{
data.assessment={answers:assessRetakeBuf.answers,scores:computeAssessScores(assessRetakeBuf.answers),completedAt:Date.now()};
archiveAssessment(data.assessment);
assessRetakeBuf=null;assessStep=0;
saveData();bdRenderAssess();
}
return;
}
if(!data.assessment)data.assessment={answers:{},scores:{},completedAt:null};
data.assessment.answers['q'+qi]=val;
if(qi<ASSESS_QS.length-1){assessStep=qi+2;saveData();bdRenderAssess()}
else{
data.assessment.scores=computeAssessScores();
data.assessment.completedAt=Date.now();
archiveAssessment(data.assessment);
assessStep=0;
saveData();bdRenderAssess();
}
}

/* HTML-tier profile signature (July 28 ruling; supersedes the radar \u2014 see
   bdSignature's header for the defect record). Self-contained SVG document. */
function buildSignatureSVG(scores,color,ghosts){
color=color||'var(--gold)';ghosts=ghosts||[];
var dims=ASSESS_DIMS,n=dims.length,W=480,H=330,x0=20,y0=14,SW=W-40,SH=H-28,bw=SW/n,pad=22,mid=y0+SH/2;
function Y(sc){sc=(sc==null?50:sc);return (y0+pad)+(Math.max(0,Math.min(100,sc))/100)*(SH-2*pad)}
function colX(i){return x0+i*bw+bw/2}
var uid='hh'+Math.round(Math.random()*1e6);
var svg='<svg viewBox="0 0 '+W+' '+H+'" xmlns="http://www.w3.org/2000/svg" style="width:100%;max-width:440px"><defs>';
for(var i=0;i<n;i++){svg+='<linearGradient id="'+uid+i+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+color+'" stop-opacity="'+(0.06+i*0.02)+'"/><stop offset="1" stop-color="'+color+'" stop-opacity="'+(0.55+i*0.09)+'"/></linearGradient>'}
svg+='</defs>';
svg+='<rect x="'+(x0+4)+'" y="'+(y0+5)+'" width="'+SW+'" height="'+SH+'" fill="var(--stone)" opacity="0.18"/>';
for(var i=0;i<n;i++){svg+='<rect x="'+(x0+i*bw)+'" y="'+y0+'" width="'+bw+'" height="'+SH+'" fill="url(#'+uid+i+')"/>'}
svg+='<rect x="'+x0+'" y="'+y0+'" width="'+SW+'" height="'+SH+'" fill="none" stroke="var(--stone)" stroke-width="1" opacity="0.4"/>';
for(var i=1;i<n;i++){svg+='<line x1="'+(x0+i*bw)+'" y1="'+y0+'" x2="'+(x0+i*bw)+'" y2="'+(y0+SH)+'" stroke="#FFFFFF" stroke-width="1" opacity="0.55"/>'}
svg+='<line x1="'+x0+'" y1="'+mid+'" x2="'+(x0+SW)+'" y2="'+mid+'" stroke="var(--stone)" stroke-width="1" opacity="0.5" stroke-dasharray="3 4"/>';
svg+='<text x="'+(x0+8)+'" y="'+(Y(0)+3)+'" font-family="DM Mono,monospace" font-size="9.5" fill="var(--stone)">5</text>';
svg+='<text x="'+(x0+8)+'" y="'+(mid-4)+'" font-family="DM Mono,monospace" font-size="9.5" fill="var(--stone)">0</text>';
svg+='<text x="'+(x0+8)+'" y="'+(Y(100)+3)+'" font-family="DM Mono,monospace" font-size="9.5" fill="#FFFFFF">5</text>';
for(var i=0;i<n;i++){var cxi=colX(i)+4;
svg+='<text transform="rotate(90 '+cxi+' '+(y0+8)+')" x="'+cxi+'" y="'+(y0+8)+'" font-family="DM Mono,monospace" font-size="9.5" letter-spacing="1" fill="var(--stone)">'+dims[i].left.toUpperCase()+'</text>';
svg+='<text transform="rotate(90 '+cxi+' '+(y0+SH-8)+')" x="'+cxi+'" y="'+(y0+SH-8)+'" text-anchor="end" font-family="DM Mono,monospace" font-size="9.5" letter-spacing="1" fill="#FFFFFF">'+dims[i].right.toUpperCase()+'</text>';}
for(var g=ghosts.length-1;g>=0;g--){var gh=ghosts[g]||{},gs=gh.scores||{},op=[0.35,0.2,0.12][g]||0.1,gp='';
for(var i=0;i<n;i++){gp+=(i?' ':'')+colX(i)+','+Y(gs[dims[i].id])}
svg+='<polyline points="'+gp+'" fill="none" stroke="var(--stone)" stroke-width="1.2" opacity="'+op+'"/>';}
var pp='';for(var i=0;i<n;i++){pp+=(i?' ':'')+colX(i)+','+Y(scores[dims[i].id])}
svg+='<polyline points="'+pp+'" fill="none" stroke="'+color+'" stroke-width="3.4" opacity="0.6"/>';
svg+='<polyline points="'+pp+'" fill="none" stroke="#FFFFFF" stroke-width="2"/>';
for(var i=0;i<n;i++){svg+='<circle cx="'+colX(i)+'" cy="'+Y(scores[dims[i].id])+'" r="4.5" fill="#FFFFFF" stroke="'+color+'" stroke-width="1.6"/>'}
return svg+'</svg>';}


function buildAssessNarrative(scores){
var h='<div class="assess-narrative">';
for(var i=0;i<ASSESS_DIMS.length;i++){
var dim=ASSESS_DIMS[i],sc=scores[dim.id];
var idx=sc<=33?0:sc>=67?2:1;
var text=ASSESS_NARR[dim.id][idx];
var label=sc<=40?dim.left:sc>=60?dim.right:dim.left+' / '+dim.right;
h+='<div class="assess-narr-card">';
h+='<div class="assess-narr-title">'+dim.icon+' '+label+'</div>';
h+='<div class="assess-narr-body">'+text+'</div>';
h+='</div>';
}
h+='</div>';
return h;
}

function buildAssessGuidance(scores){
var tips=[];
if(scores.head_gut>=60)tips.push('Pay extra attention to the <strong>Bias Check</strong> \u2014 intuitive deciders often arrive at a position before they\u2019ve examined it. The process is designed to slow that down.');
else if(scores.head_gut<=40)tips.push('Watch for analysis paralysis in the <strong>Stress Test</strong>. Your instinct will be to find more data. At some point, you have to decide with what you have.');
if(scores.fast_slow<=40)tips.push('The <strong>Pre-Mortem</strong> section is built for you \u2014 it forces the slow, imaginative thinking you are inclined to skip. Don\u2019t rush it.');
else if(scores.fast_slow>=60)tips.push('Set a time limit for the overall process. Your instinct to deliberate is a strength, but it can become avoidance.');
if(scores.bold_cautious<=40)tips.push('The <strong>Case Against</strong> is the most important question for you. Bold deciders tend to write thin counter-arguments. Make yours substantial.');
else if(scores.bold_cautious>=60)tips.push('Challenge yourself to make your <strong>Provisional Decision</strong> before you feel completely ready. Waiting for certainty is its own kind of risk.');
if(scores.solo_social<=40)tips.push('The <strong>Friend Test</strong> is your most important question \u2014 it forces the external perspective you naturally skip.');
else if(scores.solo_social>=60)tips.push('Write your <strong>Case For</strong> before consulting anyone. This app is about building YOUR judgment muscle, not collecting opinions.');
if(scores.opt_prag<=40)tips.push('The <strong>Options Check</strong> is where you\u2019ll shine \u2014 but set a limit. Three options is enough. Don\u2019t let the search for more become the decision.');
else if(scores.opt_prag>=60)tips.push('Force yourself to write at least 3\u20134 sentences for each question. Your instinct is to resolve quickly and move on \u2014 depth is where you can earn additional insight.');
if(!tips.length)tips.push('Your balanced profile means no single section is a weak spot \u2014 but watch for the temptation to coast. The sections that feel easiest are often where you\u2019re least challenged.');
var h='<div class="assess-guidance">';
h+='<div class="assess-guidance-title">Your Judgment Guidance</div>';
h+='<div class="assess-guidance-body">';
for(var i=0;i<tips.length;i++)h+='<p style="margin-bottom:'+(i<tips.length-1?'12px':'0')+'">'+tips[i]+'</p>';
h+='</div></div>';
return h;
}

// Past Assessments list (store-and-view history). Newest first; the latest is
// marked and not re-viewable (it's already on screen), earlier ones open via assessHistIdx.
function buildAssessHistory(){
var hist=data.assessmentHistory||[];
if(hist.length<2)return'';
// index list sorted by date desc, carrying original index for assessHistIdx
var order=[];
for(var i=0;i<hist.length;i++)order.push(i);
order.sort(function(x,y){return hist[y].completedAt-hist[x].completedAt});
var latestAt=(data.assessment&&data.assessment.completedAt)||hist[order[0]].completedAt;
var h='<div class="reveal" style="margin-top:48px;border-top:1px solid var(--rule);padding-top:32px">';
h+='<div class="section-label" style="margin-bottom:16px">Past Assessments</div>';
h+='<div style="display:flex;flex-direction:column;gap:8px">';
for(var k=0;k<order.length;k++){
var idx=order[k],e=hist[idx],isLatest=(e.completedAt===latestAt);
h+='<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;background:var(--bg-card);border:1px solid var(--rule)">';
h+='<div style="font-family:var(--mono);font-size:16px;color:var(--paper);letter-spacing:.04em">'+fmt(e.completedAt)+(isLatest?' <span style="color:var(--gold)">\u00B7 Latest</span>':'')+'</div>';
if(isLatest)h+='<span style="font-family:var(--mono);font-size:11px;color:var(--stone);letter-spacing:.1em;text-transform:uppercase">Showing now</span>';
else h+='<button class="btn-ghost" onclick="assessHistIdx='+idx+';render();window.scrollTo(0,0)" style="font-size:12px;padding:6px 14px">View</button>';
h+='</div>';
}
h+='</div></div>';
return h;
}

function renderAssess(){
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px"><div class="section-label reveal">Assess</div><div class="section-title reveal" style="margin-bottom:40px">Know <em>Yourself</em></div>';
h+='<details class="video-collapse reveal"'+(vidCollapsed.assess?'':' open')+' ontoggle="vidToggle(\'assess\',this.open)"><summary><span>Watch: How to approach your assessment</span><span class="vc-chevron">\u25BE</span></summary><div class="vc-body"><div class="overview-video-card"><video class="overview-video" controls preload="auto" playsinline poster="The Decision Lab - Assess.jpg"><source src="The Decision Lab - Assess.mp4" type="video/mp4">Your browser does not support embedded video.</video></div></div></details>';
h+='<div class="board-stage view-files" id="boardStage"><div class="board-layout"><div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div></div></div></div>';
h+='</div></div>';
setTimeout(bdRenderAssess,0);
return h;
}

/* Adapter: module assessment store → builder clipboard state */
function bdAssessState(){
var a=assessRetakeBuf||data.assessment||{}; /* F-4/C: a live retake presents the buffer; its missing completedAt keeps the question flow on screen while the persisted diagnostics stay intact underneath */
var completed=!!(a.completedAt&&a.scores);
var hist=(data.assessmentHistory||[]).slice().sort(function(x,y){return x.completedAt-y.completedAt});
var histView=hist.map(function(e){return {scores:e.scores,dateStr:fmt(e.completedAt),_at:e.completedAt}});
var histIdx=null;
if(assessHistIdx!==null&&data.assessmentHistory[assessHistIdx]){
var at=data.assessmentHistory[assessHistIdx].completedAt;
histView.forEach(function(e,i){if(e._at===at)histIdx=i});
}
var step=(completed&&assessStep===0)?'done':assessStep;
return {step:step,answers:(a.answers||{}),scores:a.scores||null,dateStr:a.completedAt?fmt(a.completedAt):'',history:histView,histIdx:histIdx};
}
function bdRenderAssess(){
var shell=document.getElementById('boardShell');if(!shell)return;
var _at=boardTier();
var _astg=document.getElementById('boardStage');if(_astg)_astg.classList.toggle('tier-narrow',_at==='narrow');
shell.innerHTML=_at==='wide'?buildAssessSVG(bdAssessState()):buildAssessCompactSVG(bdAssessState(),_at);
function on(id,fn){var e=document.getElementById(id);if(e)e.addEventListener('click',fn)}
on('assessBegin',function(){assessStep=1;if(!data.assessment)data.assessment={answers:{},scores:{},completedAt:null};bdRenderAssess()});
on('assessPrev',function(){assessStep=Math.max(1,assessStep-1);bdRenderAssess()});
on('assessRetake',function(){assessHistIdx=null;assessStep=1;assessRetakeBuf={answers:{}};bdRenderAssess()}); /* F-4/C: no data mutation, no save — commit happens only on the tenth answer (answerAssess) */
on('assessBackLatest',function(){assessHistIdx=null;bdRenderAssess()});
shell.querySelectorAll('[id^="aopt-"]').forEach(function(g){g.addEventListener('click',function(){
var p=g.id.split('-');answerAssess(parseInt(p[1],10),parseInt(p[2],10));
})});
shell.querySelectorAll('[id^="ahist-"]').forEach(function(g){g.addEventListener('click',function(){
var suf=g.id.split('-')[1];
if(suf==='latest'){assessHistIdx=null;bdRenderAssess();return} /* ruled July 29: the latest row offers VIEW back while a past sitting is showing */
var i=parseInt(suf,10);
var hist=(data.assessmentHistory||[]).slice().sort(function(x,y){return x.completedAt-y.completedAt});
if(!hist[i])return;
var at=hist[i].completedAt;
for(var k=0;k<data.assessmentHistory.length;k++)if(data.assessmentHistory[k].completedAt===at)assessHistIdx=k;
bdRenderAssess();
})});
shell.querySelectorAll('[id^="aghost-"]').forEach(function(g){g.addEventListener('click',function(){
var k=parseInt(g.id.split('-')[1],10),at=assessGhostOffer[k];if(at==null)return;
if(assessGhostSel[at])delete assessGhostSel[at];else assessGhostSel[at]=true; /* ruled July 29: opt-in compare threads */
bdRenderAssess();
})});
shell.querySelectorAll('[id^="adel-"]').forEach(function(g){g.addEventListener('click',function(){
var i=parseInt(g.id.split('-')[1],10);
var hist=(data.assessmentHistory||[]).slice().sort(function(x,y){return x.completedAt-y.completedAt});
if(!hist[i])return;
var at=hist[i].completedAt;
if(!confirm('Delete this assessment from your history?\n\nThis cannot be undone.'))return;
var viewedAt=(assessHistIdx!==null&&data.assessmentHistory[assessHistIdx])?data.assessmentHistory[assessHistIdx].completedAt:null;
data.assessmentHistory=data.assessmentHistory.filter(function(e){return e.completedAt!==at});
delete assessGhostSel[at];
assessHistIdx=null;
if(viewedAt&&viewedAt!==at)for(var k2=0;k2<data.assessmentHistory.length;k2++)if(data.assessmentHistory[k2].completedAt===viewedAt)assessHistIdx=k2;
saveData();bdRenderAssess(); /* ruled July 29: delete a past sitting; the viewed sitting re-locates by stamp after the splice */
})});
}

// ============================================================
// DASHBOARD HELPERS
// ============================================================
function sectionPct(d,secId){
var f=d.flow||{};
var sec=null;for(var i=0;i<FLOW_SECTIONS.length;i++){if(FLOW_SECTIONS[i].id===secId)sec=FLOW_SECTIONS[i]}
if(!sec)return 0;
if(secId==='problem')return(d.leaning?50:0)+(f.options?50:0);
if(secId==='challenge'){var n=0;if(f.challengeAI)n+=50;if(f.challengeResponse)n+=50;return n}
var filled=0;
for(var i=0;i<sec.fields.length;i++){if(f[sec.fields[i]])filled++}
return sec.fields.length?Math.round(filled/sec.fields.length*100):0;
}

function renderProfileStructured(text){
var markers=[
{key:'strengths',regex:/\n\s*STRENGTHS?:?\s*/i},
{key:'blindspots',regex:/\n\s*BLIND[\s_-]*SPOTS?:?\s*/i},
{key:'patterns',regex:/\n\s*PATTERNS?:?\s*/i},
{key:'nexttime',regex:/\n\s*FOR\s*NEXT\s*TIME:?\s*/i}
];
var positions=[];
for(var i=0;i<markers.length;i++){
var m=markers[i],match=text.match(m.regex);
if(match){var idx=text.indexOf(match[0]);positions.push({key:m.key,index:idx,len:match[0].length})}
}
positions.sort(function(a,b){return a.index-b.index});
var parts={};
if(positions.length>0)parts.identity=text.substring(0,positions[0].index).trim();
else parts.identity=text.trim();
for(var i=0;i<positions.length;i++){
var start=positions[i].index+positions[i].len;
var end=i<positions.length-1?positions[i+1].index:text.length;
parts[positions[i].key]=text.substring(start,end).trim();
}
var h='';
// Pull-quote from identity
if(parts.identity){
h+='<div class="profile-pullquote">'+esc(parts.identity)+'</div>';
}
// 2x2 grid: Strengths + Blind Spots, then Patterns + For Next Time
var pairs=[
[{key:'strengths',title:'Strengths',icon:'\u2726',color:'#1B6B5A'},{key:'blindspots',title:'Blind Spots',icon:'\u25C9',color:'#9B2D3F'}],
[{key:'patterns',title:'Patterns',icon:'\u25C8',color:'#2D5A8E'},{key:'nexttime',title:'For Next Time',icon:'\u2192',color:'var(--gold-light)'}]
];
for(var r=0;r<pairs.length;r++){
var row=pairs[r],hasContent=false;
for(var c=0;c<row.length;c++){if(parts[row[c].key])hasContent=true}
if(!hasContent)continue;
h+='<div class="profile-grid">';
for(var c=0;c<row.length;c++){
var s=row[c],content=parts[s.key]||'';
if(!content){h+='<div></div>';continue}
h+='<div class="profile-card" style="border-left-color:'+s.color+'">';
h+='<div class="profile-card-head" onclick="var b=this.nextElementSibling;var t=this.querySelector(\'.profile-card-toggle\');if(b.classList.contains(\'collapsed\')){b.classList.remove(\'collapsed\');t.textContent=\'Collapse\'}else{b.classList.add(\'collapsed\');t.textContent=\'Expand\'}">';
h+='<div class="profile-card-left"><div class="profile-card-icon" style="color:'+s.color+'">'+s.icon+'</div><div class="profile-card-title" style="color:'+s.color+'">'+s.title+'</div></div>';
h+='<div class="profile-card-toggle">Collapse</div>';
h+='</div>';
h+='<div class="profile-card-body">'+esc(content)+'</div>';
h+='</div>';
}
h+='</div>';
}
return h;
}

function buildRevealedScores(){
var decs=data.decisions;if(!decs.length)return null;
var total=decs.length;
var sums={head_gut:0,fast_slow:0,bold_cautious:0,solo_social:0,opt_prag:0};
for(var i=0;i<decs.length;i++){
var f=decs[i].flow||{};
// head_gut: 0=analytical, 100=intuitive. Skipping analysis = intuitive
var biasN=0;if(f.confirmation)biasN++;if(f.sunkCost)biasN++;if(f.anchoring)biasN++;
var stressN=0;if(f.wwhbt)stressN++;if(f.premortem)stressN++;if(f.earlyWarning)stressN++;
sums.head_gut+=100-Math.round((biasN/3*50)+(stressN/3*50));
// fast_slow: 0=spontaneous, 100=deliberate. High completion = deliberate
sums.fast_slow+=calcPct(decs[i]);
// bold_cautious: 0=bold, 100=cautious. Detailed case-against + pre-mortem = cautious
var cfLen=(f.caseFor||'').length,caLen=(f.caseAgainst||'').length;
var caRatio=(cfLen>0&&caLen>0)?Math.min(caLen/cfLen,1):caLen>0?1:0;
var pmScore=(f.premortem&&f.premortem.length>50)?1:(f.premortem?0.5:0);
sums.bold_cautious+=Math.round(caRatio*50+pmScore*50);
// solo_social: 0=independent, 100=consultative. Friend test = external perspective
sums.solo_social+=(f.friendTest&&f.friendTest.length>20)?100:(f.friendTest?50:0);
// opt_prag: 0=optimizer, 100=pragmatist.
var optLen=(f.options||'').length;
var changed=(f.finalCall&&f.provisional&&f.finalCall.trim()!==f.provisional.trim())?1:0;
var optScore=optLen>100?40:(optLen>30?60:80);
if(changed)optScore-=20;
sums.opt_prag+=Math.max(0,Math.min(100,optScore));
}
return{
head_gut:Math.round(sums.head_gut/total),
fast_slow:Math.round(sums.fast_slow/total),
bold_cautious:Math.round(sums.bold_cautious/total),
solo_social:Math.round(sums.solo_social/total),
opt_prag:Math.round(sums.opt_prag/total)
};
}

function buildProfileRadar(){
var scores=buildRevealedScores();
if(!scores)return'';
return buildSignatureSVG(scores,'#1B6B5A',[]);
}

function renderDash(){
var total=data.decisions.length;
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px"><div class="section-label reveal">Dashboard</div><div class="section-title reveal" style="margin-bottom:40px">Your Decision <em>Profile</em></div>';
h+='<details class="video-collapse reveal"'+(vidCollapsed.dashboard?'':' open')+' ontoggle="vidToggle(\'dashboard\',this.open)"><summary><span>Watch: Understanding your dashboard</span><span class="vc-chevron">\u25BE</span></summary><div class="vc-body"><div class="overview-video-card"><video class="overview-video" controls preload="auto" playsinline poster="The Decision Lab - DASHBOARD.jpg"><source src="The Decision Lab - DASHBOARD.mp4" type="video/mp4">Your browser does not support embedded video.</video></div></div></details>';
if(!total){
h+='<div class="card reveal" style="padding:48px;text-align:center"><p style="font-size:16px;color:var(--stone);margin-bottom:24px">No decisions yet. Log your first to start building your profile.</p><button class="btn-gold" onclick="openModal(\'new\')">Log Your First Decision</button></div>';
h+='</div></div>';return h;
}

// === ASSESSMENT CTA (only if not done) ===
var assess=data.assessment||{};
if(!assess.completedAt||!assess.scores){
h+='<div class="reveal" style="margin-bottom:48px"><div class="card" style="padding:24px;display:flex;align-items:center;gap:20px;flex-wrap:wrap;border-left:3px solid var(--gold)"><div style="flex:1;min-width:200px"><div style="font-size:14px;color:var(--paper);margin-bottom:4px">Discover your decision-making style</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Take the self-assessment to see how you naturally decide \u2014 and how it compares to your actual patterns.</div></div><button class="btn-gold" onclick="go(\'assess\')" style="font-size:12px;padding:10px 20px">Take the Assessment</button></div></div>';
}

h+='<div class="board-stage view-files" id="boardStage"><div class="board-layout"><div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div></div></div></div>';

var nudges=buildNudges();
/* Browser-notification layer removed whole (Paul's ruling, July 28). */

h+='</div></div>';
setTimeout(bdRenderDash,0);
return h;
}

/* Written-profile marker parser (ported from the prototype) */
function parseProfileP(text){var markers=[{key:'strengths',re:/\n\s*STRENGTHS?:?\s*/i},{key:'blindspots',re:/\n\s*BLIND[\s_-]*SPOTS?:?\s*/i},{key:'patterns',re:/\n\s*PATTERNS?:?\s*/i},{key:'nexttime',re:/\n\s*FOR\s*NEXT\s*TIME:?\s*/i}];
var pos=[];markers.forEach(function(m){var match=text.match(m.re);if(match){pos.push({key:m.key,index:text.indexOf(match[0]),len:match[0].length})}});
pos.sort(function(a,b){return a.index-b.index});
var parts={};parts.identity=pos.length?text.substring(0,pos[0].index).trim():text.trim();
pos.forEach(function(p,i){var st=p.index+p.len,en=i<pos.length-1?pos[i+1].index:text.length;parts[p.key]=text.substring(st,en).trim()});
return parts}
function bdTitleCase(s){s=String(s||'');return s.charAt(0).toUpperCase()+s.slice(1).toLowerCase()}

/* Module-store dashboard model for the builder SVG */
function bdDashModel(){
var res=[],dec=[],days=[];
data.decisions.forEach(function(d){var f=d.flow||{};
if(d.resolved)res.push(d);else if(f.finalCall)dec.push(d);
if(f.finalCall){var a=daysSince(d.createdAt);if(a)days.push(a)}});
var assess=data.assessment||{};
var hasAssess=!!(assess.completedAt&&assess.scores);
var profile=null;
if(data.profile&&data.profile.text){
var pp=parseProfileP(data.profile.text);
profile={quote:pp.identity,cards:[
{title:'STRENGTHS',icon:'\u2726',ck:'green',text:pp.strengths||''},
{title:'BLIND SPOTS',icon:'\u25C9',ck:'red',text:pp.blindspots||''},
{title:'PATTERNS',icon:'\u25C8',ck:'p1',text:pp.patterns||''},
{title:'FOR NEXT TIME',icon:'\u2192',ck:'goldT',text:pp.nexttime||''}]};
}
var playbook=[];data.decisions.forEach(function(d){var f=d.flow||{};
if(f.debriefNextTime)playbook.push({num:(playbook.length+1<10?'0':'')+(playbook.length+1),title:truncTitle(d.title,32),dateStr:fmt(d.createdAt),text:f.debriefNextTime,idx:d.id})});
var byRecency=data.decisions.slice().sort(function(a,b){return daysSince(a.createdAt)-daysSince(b.createdAt)}).slice(0,4);
var acts=byRecency.map(function(d){var f=d.flow||{};var phrase='Filed Decision Closed';
if(!d.resolved){if(f.finalCall)phrase='Awaiting debrief';else{var last=null;CARDS.forEach(function(c){if(f[c.key])last=c.label});phrase=last?bdTitleCase(last)+' filed':'File opened'}}
return {title:truncTitle(d.title,26),phrase:phrase,when:daysSince(d.createdAt)+'d ago',color:catColor(d)||V.goldT,idx:d.id}});
var loops=res.slice(0,3).map(function(d){return {t:truncTitle(d.title,14).toUpperCase(),full:d.title,mon:fmt(d.createdAt).slice(0,3).toUpperCase(),cat:d.category,idx:d.id}});
var nudges=buildNudges();
var nudgeMap={};
for(var ni=0;ni<nudges.length;ni++){
for(var ndi=0;ndi<data.decisions.length;ndi++){
if(nudges[ni].text.indexOf(esc(data.decisions[ndi].title))>=0)nudgeMap[data.decisions[ndi].id]=nudges[ni];
}
}
var order=data.decisions.slice().sort(function(a,b){var aN=nudgeMap[a.id]?1:0,bN=nudgeMap[b.id]?1:0;return bN-aN||b.createdAt-a.createdAt});
var rows=order.map(function(d){var f=d.flow||{};
return {idx:d.id,title:d.title,cat:d.category,catCol:catColor(d)||V.goldT,resolved:!!d.resolved,

dateStr:fmt(d.createdAt)+' \u00B7 '+daysSince(d.createdAt)+'d',done:Object.keys(f.completed||{}).length,total:8,nudge:nudgeMap[d.id]||null}});
return {opened:data.decisions.length,closed:res.length,awaiting:dec.length,
avgDays:days.length?Math.round(days.reduce(function(a,b){return a+b},0)/days.length):0,
cta:false,self:hasAssess?assess.scores:null,revealed:data.decisions.length?buildRevealedScores():null,
profile:profile,pstate:{decided:decidedCount(),total:data.decisions.length,generating:profileGenerating,error:profileError,decisionCount:(data.profile||{}).decisionCount||0,stale:!!(data.profile&&data.profile.text&&decidedCount()>data.profile.decisionCount),caption:(data.profile&&data.profile.text?'BASED ON '+data.profile.decisionCount+' DECISIONS \u00B7 GENERATED '+fmt(data.profile.generatedAt):'')},playbook:playbook,acts:acts,loops:loops,rows:rows};
}
var __lastTier=null;
var __lastDrw=null;
window.addEventListener('resize',function(){
var t=boardTier();
var dr=(window.innerWidth||1500)<=1080;
if(t===__lastTier&&dr===__lastDrw)return;
var drwOnly=(t===__lastTier);
__lastTier=t;__lastDrw=dr;
if(drwOnly){if(currentPage==='detail')renderBoard();return}
if(currentPage==='dashboard')bdRenderDash();
else if(currentPage==='detail')renderBoard();
else if(currentPage==='lab')bdRenderFiles();
else if(currentPage==='assess')bdRenderAssess();
});
function bdRenderDash(){
var shell=document.getElementById('boardShell');if(!shell)return;
var _t=boardTier();__lastTier=_t;
var _dstg=document.getElementById('boardStage');if(_dstg)_dstg.classList.toggle('tier-narrow',_t==='narrow');
shell.innerHTML=_t==='wide'?buildDashboardSVG(bdDashModel()):buildDashboardCompactSVG(bdDashModel(),_t);
['act','loop','dr'].forEach(function(pf){shell.querySelectorAll('[id^="'+pf+'-"]').forEach(function(el){
el.addEventListener('click',function(){var id=el.getAttribute('data-idx');if(id)go('detail',id)})})});
}





// ============================================================
// MODALS
// ============================================================
function renderModal(){
if(currentModal&&typeof currentModal==='string'&&currentModal.indexOf('video:')===0){
var pid=currentModal.slice(6),part=null;
for(var i=0;i<PARTS.length;i++){if(PARTS[i].id===pid)part=PARTS[i]}
if(part&&part.video&&part.video.src){
return '<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="modal" style="max-width:760px"><h3>Part '+part.num+' \u2014 '+part.name+'</h3><div class="sub">'+esc(part.sub)+'</div><video controls preload="metadata" style="width:100%;display:block;background:#000;border:1px solid var(--rule)" src="'+esc(part.video.src)+'"'+(part.video.poster?' poster="'+esc(part.video.poster)+'"':'')+'></video><div style="text-align:right;margin-top:20px"><button class="btn-ghost" onclick="closeModal()">Close</button></div></div></div>';
}
return '';
}
if(currentModal==='help')return '<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="modal" style="max-width:640px"><h3>Judgment \u2014 Critical Thinking</h3><div class="sub">Leadership Edge \u00B7 Module 1</div><div style="background:rgba(232,98,26,.06);border-left:2px solid var(--gold);padding:16px 20px;margin-bottom:28px;font-family:var(--serif);font-size:17px;font-style:italic;font-weight:300;line-height:1.55;color:var(--gold-pale)">AI makes producing effortless. The skill that matters now is deciding.</div><div style="margin-bottom:24px"><div class="section-label" style="margin-bottom:12px">How It Works</div><p style="font-size:14px;color:var(--stone);line-height:1.75;margin-bottom:12px">The Judgment \u2014 Critical Thinking app guides you through a structured sequence that deliberately slows you down. You\u2019ll frame the problem, argue both sides, check for biases, run a pre-mortem, make a provisional decision, face an AI-generated challenge, then make your final call. When you\u2019ve lived with the decision, you come back to debrief \u2014 and the lesson becomes part of your Playbook.</p><div style="display:grid;gap:12px;margin-top:16px"><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">01</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">The Problem</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Frame what you\u2019re deciding, state your leaning, check if you\u2019ve considered enough options.</div></div></div><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">02</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">The Case</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Build the strongest argument for and against your leaning. Then take the friend test.</div></div></div><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">03</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">Bias Check</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Three targeted checks for confirmation bias, sunk cost, and anchoring.</div></div></div><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">04</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">Stress Test</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Find what would make you wrong, imagine failure, identify the earliest warning sign.</div></div></div><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">05</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">Decide \u2192 Challenge \u2192 Final Call</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Make a provisional decision, face an AI-generated challenge based on everything you wrote, then confirm or change your call.</div></div></div><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">06</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">Debrief</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Come back after you\u2019ve lived with the decision. What you learned closes the loop \u2014 and becomes your Playbook on the Dashboard.</div></div></div></div></div><div style="text-align:center;padding-top:8px"><button class="btn-gold" onclick="closeModal()">Got It</button></div></div></div>';

if(currentModal==='new')return '<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="modal"><h3>New Decision</h3><div class="sub">Give it a name and a category. The real thinking starts on the next screen.</div><div class="field"><div class="field-label">Decision Title</div><input class="field-input" id="f-t" placeholder="e.g., Accept the VP offer at Acme Corp"></div><div class="field"><div class="field-label">Category</div><select class="field-input" id="f-c">'+CATS.map(function(c){return'<option>'+c+'</option>'}).join('')+'</select></div><div style="display:flex;gap:12px;margin-top:8px"><button class="btn-gold" onclick="createDec()">Create Decision</button><button class="btn-ghost" onclick="closeModal()">Cancel</button></div></div></div>';

return '';
}

function createDec(){
var t=$('f-t');
if(!t||!t.value.trim())return;
var cat=$('f-c');
data.decisions.unshift({
id:uid(),title:t.value.trim(),description:'',
category:cat?cat.value:'Other',leaning:'',
createdAt:Date.now(),resolved:false,resolvedAt:null,
flow:{options:'',caseFor:'',caseAgainst:'',friendTest:'',confirmation:'',sunkCost:'',anchoring:'',wwhbt:'',premortem:'',earlyWarning:'',provisional:'',challengeAI:'',challengeResponse:'',finalCall:'',debriefKnow:'',debriefSurprise:'',debriefNextTime:''},
notes:[],_coachMsgs:[]
});
saveData();currentModal=null;go('detail',data.decisions[0].id);
}

// ============================================================
// MIGRATION
// ============================================================
function migrateDecision(d){
if(d.flow&&!d.flow.completed)d.flow.completed={}; // explicit per-section completion flags
if(d.flow)return; // already new format
d.flow={completed:{},options:'',caseFor:'',caseAgainst:'',friendTest:'',confirmation:'',sunkCost:'',anchoring:'',wwhbt:'',premortem:'',earlyWarning:'',provisional:'',challengeAI:'',challengeResponse:'',finalCall:'',debriefKnow:'',debriefSurprise:'',debriefNextTime:''};
// Migrate scorecard data
var sc=d.scorecard||{};
if(sc.decision_q1)d.flow.caseFor=sc.decision_q1+(sc.decision_q2?'\n\nUpsides: '+sc.decision_q2:'');
if(sc.decision_q3)d.flow.caseAgainst=sc.decision_q3;
if(sc.assume_q1||sc.assume_q2)d.flow.wwhbt=[sc.assume_q1,sc.assume_q2,sc.assume_q3].filter(Boolean).join('\n');
if(sc.ignore_q1||sc.ignore_q2)d.flow.confirmation=[sc.ignore_q1,sc.ignore_q2,sc.ignore_q3].filter(Boolean).join('\n');
// Migrate pre-mortem
var rt=d.redTeam;
if(rt&&typeof rt==='object'){
if(rt.failureStory)d.flow.premortem=rt.failureStory;
if(rt.hingePoint)d.flow.earlyWarning=rt.hingePoint+(rt.defense?'\n\nDefense: '+rt.defense:'');
}
// Migrate check-in/debrief
var ci=d.checkIn||{};
if(ci.q0)d.flow.finalCall=ci.q0;
var db=d.debrief||{};
if(db.whatHappened)d.flow.debriefKnow=db.whatHappened;
if(db.mostWrong)d.flow.debriefSurprise=db.mostWrong;
if(db.nextTime)d.flow.debriefNextTime=db.nextTime;
if(!d.notes)d.notes=[];
if(!d._coachMsgs)d._coachMsgs=[];
}

// ============================================================
// DATA TOOLS  (Seed / Reset — surfaced via the nav "More" menu)
// ============================================================
// Seed: clear the storage key and reload, which re-triggers the fresh-install
// demo seed in the INIT block. Reset: clear to an empty database.
// applyDemoSeed is assigned inside INIT (where the demo literals live); declared
// here at top level so seedSampleData can call it reliably (no block-scope hoisting risk).
var applyDemoSeed=null;
function seedSampleData(){
if(!confirm('Load sample data?\n\nThis replaces the current decisions with the demo set.'))return;
if(typeof applyDemoSeed!=='function'){location.reload();return;} // safety fallback
data={decisions:[],rev:(data&&data.rev)||0}; /* F-3 fix (ruled July 29): the rev is a write-ordering token, not user content — it must survive the reseed swap or other tabs' refresh guards read the rollback as "no update" and clobber (F-2) */
applyDemoSeed();
if(data&&data.decisions){for(var i=0;i<data.decisions.length;i++){migrateDecision(data.decisions[i])}}
if(!data.assessmentHistory)data.assessmentHistory=[];
saveData();
currentPage='home';currentModal=null;currentTab='problem';navHistory=[];
render();
window.scrollTo(0,0);
}
function resetAllData(){
if(!confirm('Reset all data?\n\nThis permanently clears every decision. This cannot be undone.'))return;
data={decisions:[],rev:(data&&data.rev)||0}; /* R-DL-8 (ruled July 29): rev continuity across deliberate reset — the reload protects this tab only; a rev rollback would let a second stale tab's next write silently resurrect the cleared record */
saveData(); // through the store seam — a server-backed saveData must see the reset
location.reload();
}

// ============================================================
// INIT
// ============================================================
try{
/* Per-user store (July 28 ruling): the data boot runs at identity adoption
   (remembered-session restore or sign-in), not unconditionally at page boot.
   See bootUserData below, defined after applyDemoSeed. */
// Build and apply the demo data set in memory (used by both fresh-install boot
// and the More-menu "Seed sample data". Mirrors the Architecture app: populate
// data in memory + saveData + render, with NO reload and NO fresh-install gate.)
applyDemoSeed=function(){
var now=Date.now(),DAY=86400000;
data.decisions=[
// 1. Fully resolved, debriefed, mind DID change
{id:'demo01',title:'Accept the VP Engineering offer at Meridian',description:'Offered VP Engineering at Meridian, a Series C fintech startup. 40% pay increase, equity package, but would mean leaving a team I built over 3 years. They want an answer in 10 days.',category:'Career',leaning:'I\u2019m inclined to take it. The comp is significantly better and I\u2019ve been feeling stale. My current company isn\u2019t going to match it.',createdAt:now-90*DAY,resolved:true,resolvedAt:now-60*DAY,
flow:{options:'There\u2019s actually a third option I haven\u2019t explored: I could use the offer as leverage to renegotiate my current role. Not just comp \u2014 scope. I\u2019ve wanted to own the platform team for a year.',caseFor:'The money is real \u2014 40% is not incremental. Series C means the hard infrastructure work is done but there\u2019s still meaningful equity upside. I\u2019d be building a team from 12 to 40, which is exactly the scaling challenge I want on my CV. The CEO is sharp and the product-market fit is proven.',caseAgainst:'I don\u2019t actually know anyone at Meridian except the CEO. The culture could be terrible. Fintech regulation is a minefield and I have zero domain expertise. I\u2019d be giving up 3 years of accumulated trust and credibility for a title bump at a company that might not exist in 18 months.',friendTest:'I\u2019d tell them to slow down. Don\u2019t confuse being flattered with making a good decision. The offer feels exciting but excitement is not evidence. Have you actually talked to anyone who works there? Have you checked Glassdoor? Have you asked yourself why the role is open?',confirmation:'Honestly, mostly confirming. I\u2019ve been reading about fintech growth, talking to people who made similar jumps. Haven\u2019t really dug into the failure cases or talked to anyone who left Meridian.',sunkCost:'Three years of relationship capital. I built this team from scratch. Walking away feels like abandoning something. But the team will be fine without me \u2014 that\u2019s actually the test of whether I built it well.',anchoring:'The 40% number is doing a lot of work. If the offer had been 15% more, I probably wouldn\u2019t even be considering it. The gap is anchoring me to "this is too good to pass up" when the actual question is whether the role is right.',wwhbt:'If the culture is toxic, if the CEO turns out to be a micromanager, if the regulatory environment kills their growth \u2014 any of those would make this a terrible move and I\u2019d have burned my current position for nothing.',premortem:'Six months in, I realise the engineering culture is a mess. The previous VP left because the CEO overrides technical decisions. I\u2019m spending all my time in politics, not building. Meanwhile my old team has shipped the project I designed and someone else got the credit. I\u2019m stuck in a role where the title is great but the actual work is miserable.',earlyWarning:'The earliest sign would be the CEO inserting himself into technical decisions in my first month. I should explicitly ask during the offer process: what happened with the last VP? How much autonomy will I have on architecture decisions? If he hedges, that\u2019s the signal.',provisional:'Take the offer, but negotiate a 30-day start date and use the gap to do proper due diligence on the culture.',challengeAI:'Your pre-mortem is vivid and specific \u2014 the CEO overriding technical decisions, the political mess. But your provisional decision doesn\u2019t actually address any of it. You\u2019re planning to "do due diligence" in a 30-day gap, but what does that mean concretely? You admitted in your confirmation bias check that you haven\u2019t talked to anyone who left Meridian. That\u2019s the single most valuable data source and you\u2019re still not committing to it. Meanwhile, your anchoring answer was revealing: you said the 40% is "doing a lot of work." If you strip the compensation premium out, is this still a role you\u2019d take? Because right now it reads like you\u2019re buying a title with your accumulated credibility and hoping the culture isn\u2019t the reason the seat is empty.',challengeResponse:'That\u2019s fair. I haven\u2019t committed to talking to the previous VP because I\u2019m afraid of what I\u2019ll hear. If I strip the money out \u2014 would I take a lateral move to this company? Honestly, probably not. I don\u2019t know enough about it to make that bet without the financial incentive.',finalCall:'I\u2019m going to decline the Meridian offer and use this as a catalyst to renegotiate scope at my current company. If they won\u2019t give me the platform team, that\u2019s useful information too.',debriefKnow:'The renegotiation worked better than I expected. I got the platform team plus a 15% raise. Not 40%, but I kept my credibility and my team. Meridian laid off 20% of engineering four months after I would have started.',debriefSurprise:'How close I came to making a decision based almost entirely on a number. The 40% had me rationalizing everything else.',debriefNextTime:'When a number is doing most of the convincing, that\u2019s the signal to set the number aside and evaluate everything else on its own merits. If it doesn\u2019t stand up without the headline figure, it doesn\u2019t stand up.'},
notes:[],_coachMsgs:[]},

// 2. Fully resolved, debriefed, mind did NOT change
{id:'demo02',title:'Shut down the consumer product line',description:'Our consumer product has been losing money for 8 months. The team is passionate about it but the unit economics don\u2019t work. Enterprise is carrying the business. Do we kill consumer and go all-in on enterprise?',category:'Strategy',leaning:'Yes, shut it down. The numbers are clear. We\u2019re subsidising a product that isn\u2019t working with revenue from one that is.',createdAt:now-120*DAY,resolved:true,resolvedAt:now-80*DAY,
flow:{options:'Options: 1) Shut down entirely. 2) Spin it out with seed funding. 3) Pivot the consumer product to a freemium funnel for enterprise. I hadn\u2019t considered option 3 seriously.',caseFor:'Eight months of losses. CAC is 4x LTV. The team is burning out trying to make it work. Every dollar we spend on consumer is a dollar we\u2019re not spending on enterprise, which has 85% margins and a growing pipeline. The board is losing patience.',caseAgainst:'The consumer product has 12,000 active users who love it. Some of our best enterprise leads came through consumer first. Shutting it down sends a signal to the market that we\u2019re retreating. The team that built it is our best engineering talent and they might leave.',friendTest:'I\u2019d say: are you keeping this alive because the data supports it, or because you feel guilty about the team? Because those are very different reasons and only one of them is a business decision.',confirmation:'I\u2019ve been building the case to shut it down for weeks. I haven\u2019t seriously modelled the freemium-to-enterprise funnel option. That\u2019s a gap.',sunkCost:'18 months of development and a team of 6 people. Those are real costs but they\u2019re spent either way. The question is whether the NEXT 18 months look different, and I don\u2019t think they do.',anchoring:'The original business plan projected 50k users by now. We have 12k. I keep measuring against that anchor instead of asking whether 12k passionate users is actually an asset we\u2019re undervaluing.',wwhbt:'If there\u2019s a viable path from consumer to enterprise pipeline that I haven\u2019t modelled, shutting down destroys an asset. If the engineering team leaves and we can\u2019t replace them, the enterprise product suffers too.',premortem:'We shut down consumer. Three of the six engineers leave. Two enterprise clients who came through the consumer funnel don\u2019t renew because they valued the consumer product for their own employees. A competitor launches a similar consumer product and starts eating our enterprise pipeline from below.',earlyWarning:'The earliest sign would be the engineering team starting to interview elsewhere within the first two weeks of the announcement. I can get ahead of this by having individual conversations before any announcement and offering retention packages tied to enterprise milestones.',provisional:'Shut down the consumer product but model the freemium funnel option first \u2014 give it one honest week of analysis before making it final.',challengeAI:'You\u2019re being more rigorous than most people in this position, but there\u2019s a tension you haven\u2019t resolved. Your anchoring answer was actually the most interesting thing you wrote: "12k passionate users might be an asset we\u2019re undervaluing." That\u2019s a genuinely important question and your provisional decision essentially says "shut it down but check first." That\u2019s hedging, not deciding. What would it take for the freemium funnel analysis to actually change your mind? If you can\u2019t articulate a specific threshold \u2014 a number, a conversion rate, a timeline \u2014 then the "one honest week" is just a way to feel diligent before doing what you\u2019ve already decided.',challengeResponse:'Fair point. The threshold: if we can show a 5% conversion rate from consumer to enterprise trial within the existing 12k users, and if the pipeline value exceeds the cost of maintaining the product for 12 months, it stays. Anything below that, it goes. I can model that in 3 days, not a week.',finalCall:'Shut down consumer. I ran the model \u2014 conversion was 1.8%, nowhere near the threshold. The decision is the same but now I have the evidence to back it up and explain it to the team.',debriefKnow:'The team handled it better than I expected. Two people left, but four stayed and are now doing their best work on enterprise. Revenue is up 30% in the quarter since the focus shift.',debriefSurprise:'The board told me I should have done it 6 months earlier. I thought they\u2019d push back. I was projecting my own reluctance onto them.',debriefNextTime:'When the data is clear and you\u2019re still hesitating, ask yourself whose feelings you\u2019re protecting. Usually it\u2019s your own.'},
notes:[],_coachMsgs:[]},

// 3. Resolved but NO debrief (triggers nudge)
{id:'demo03',title:'Move the family to Lisbon',description:'Remote work makes it possible. Lower cost of living, better quality of life, kids get a European education. But it means uprooting everything \u2014 schools, friends, family nearby.',category:'Personal',leaning:'I want to do it. I\u2019ve romanticised it for a year. My wife is cautiously open.',createdAt:now-45*DAY,resolved:true,resolvedAt:now-15*DAY,
flow:{options:'There\u2019s also: stay but take extended trips. Or do a 3-month trial before committing. I\u2019ve been framing this as all-or-nothing when it doesn\u2019t have to be.',caseFor:'Cost of living is 40% lower. The kids are young enough to adapt. We\u2019d get EU residency. Quality of life by every measure is better. I can work remotely. We\u2019ve talked about this for years \u2014 the window is now while the kids are small.',caseAgainst:'My wife\u2019s mother is aging and lives 20 minutes away. The kids\u2019 grandparents are a daily presence. Healthcare system is unfamiliar. My professional network is here. The romance of Lisbon from holiday is not the same as living there in February.',friendTest:'I\u2019d tell them to do the 3-month trial first. If they still want it after a Lisbon winter with two kids and no support network, it\u2019s real. If not, they\u2019ve lost nothing.',confirmation:'I\u2019ve been reading expat blogs and Lisbon lifestyle content. I have not once Googled "why people leave Lisbon" or "expat regrets Portugal." That\u2019s telling.',sunkCost:'We\u2019ve already spent \u20AC3,000 on language classes and research trips. Not driving the decision, but it\u2019s made it feel more inevitable than it should.',anchoring:'A friend moved to Porto 2 years ago and posts constantly about how great it is. That one data point is shaping my entire expectation of what life would be like.',wwhbt:'If my wife is miserable. If the kids struggle. If the healthcare system fails us when we need it. If the isolation from family creates resentment.',premortem:'Three months in, my wife is lonely. The kids don\u2019t speak the language and are struggling at school. My mother-in-law\u2019s health declines and my wife can\u2019t get there quickly. I\u2019m fine because I\u2019m working, but my family is falling apart around me and it was my idea.',earlyWarning:'My wife going quiet. Not complaining \u2014 withdrawing. The absence of enthusiasm is the signal, not the presence of complaints.',provisional:'Do the 3-month trial. Start in September so the kids can try a school term. If it works, commit. If not, come home with no damage done.',challengeAI:'Your provisional decision is sensible but it dodges the hardest question in your analysis: your wife. You wrote that the earliest warning sign is her "going quiet" \u2014 which means you already know she\u2019s the person who will sacrifice her own comfort to support your dream. A 3-month trial with a predetermined exit is a safety net for you, but for your wife and kids it\u2019s an uprooting with uncertainty attached. Your friend test answer was "do the trial" but your pre-mortem describes your wife being miserable and you being fine because you\u2019re working. Have you actually asked her what SHE would need to feel safe in this \u2014 not open to it, but genuinely safe?',challengeResponse:'No. I\u2019ve asked if she\u2019s open to it. I haven\u2019t asked what she needs. There\u2019s a difference. I need to have that conversation before we book anything.',finalCall:'Do the trial, but only after a real conversation with my wife about what she needs \u2014 not what she\u2019ll tolerate.',debriefKnow:'',debriefSurprise:'',debriefNextTime:''},
notes:[],_coachMsgs:[]},

// 4. Active, nearly complete (through challenge, no final call)
{id:'demo04',title:'Hire a COO or promote internally',description:'The business has outgrown me as a solo operator. I need someone running day-to-day ops. Two options: hire an experienced COO externally, or promote Sarah (Head of Ops, 4 years, knows everything but never held a C-suite title).',category:'Team/People',leaning:'I want to promote Sarah. She\u2019s earned it and she knows the business better than anyone I could hire.',createdAt:now-20*DAY,resolved:false,resolvedAt:null,
flow:{options:'Third option: hire a COO and make Sarah the deputy with a clear succession timeline. Or hire a fractional COO part-time while Sarah grows into the role.',caseFor:'Sarah knows every client, every process, every quirk of how we operate. External hires take 6+ months to be effective. She\u2019s loyal, the team respects her, and promoting from within sends a powerful signal about our culture.',caseAgainst:'Sarah has never managed managers. She\u2019s never set company-wide strategy. She\u2019s excellent at execution but I\u2019ve never tested her on vision. An external COO brings a network, pattern recognition from other companies, and the credibility to push back on me when I\u2019m wrong \u2014 which Sarah has never done.',friendTest:'I\u2019d ask: are you promoting Sarah because she\u2019s the right person for the role, or because it\u2019s the easier conversation? Hiring externally means admitting your internal team isn\u2019t ready. That\u2019s hard to say out loud.',confirmation:'I\u2019ve been talking mostly to people who promoted internally and loved it. Haven\u2019t talked to anyone who promoted too early and regretted it.',sunkCost:'Four years of investing in Sarah\u2019s development. Feels like it would be wasted if I hire above her. But that\u2019s sunk cost \u2014 the question is whether she\u2019s ready NOW.',anchoring:'Sarah\u2019s salary expectation is 40% of what an external COO would cost. The cost difference is anchoring me toward her when cost shouldn\u2019t be the primary factor.',wwhbt:'If Sarah can\u2019t handle the strategic piece. If she can\u2019t push back on me. If the role overwhelms her and she burns out or leaves \u2014 then I\u2019ve lost both a great Head of Ops AND the COO I didn\u2019t hire.',premortem:'Promoted Sarah. Six months later, the team is struggling because she\u2019s drowning in C-suite responsibilities and neglecting the ops work that was her strength. She\u2019s too proud to admit it\u2019s too much. I\u2019m back to being the de facto COO because she can\u2019t push back on me.',earlyWarning:'Her starting to work weekends within the first month. If the role is sustainable, it shouldn\u2019t require that. I should set explicit check-ins at 30, 60, 90 days with honest conversation about whether the scope is manageable.',provisional:'Promote Sarah to COO with a structured 90-day onboarding, a clear mandate, and an external executive coach. Build in the check-ins. If it\u2019s not working at 90 days, we both agree now that it\u2019s OK to adjust.',challengeAI:'You\u2019ve built a thoughtful case, but your friend test answer is the most honest thing here: "are you promoting Sarah because she\u2019s right, or because it\u2019s easier?" You never actually answered that. Your case-against is strong \u2014 she\u2019s never managed managers, never set strategy, never pushed back on you \u2014 and your provisional decision addresses none of those gaps. An executive coach doesn\u2019t teach someone to challenge their boss. 90-day check-ins don\u2019t create strategic thinking that wasn\u2019t there before. Your pre-mortem specifically says she can\u2019t push back on you. So here\u2019s the real question: before you decide, have you actually had a conversation with Sarah about what SHE thinks the role requires, where her gaps are, and whether she\u2019s ready? Or are you making this decision about her without her?',challengeResponse:'I haven\u2019t asked her. I\u2019ve been treating this as my decision about her, not a conversation with her. She might surprise me \u2014 she might say she\u2019s not ready, or she might name the gaps herself and have a plan. I need to have that conversation first.',finalCall:'',debriefKnow:'',debriefSurprise:'',debriefNextTime:''},
notes:[],_coachMsgs:[]},

// 5. Active, mid-way (case + bias done, no stress test yet)
{id:'demo05',title:'Take on $400K debt to buy the building',description:'Our landlord is selling the building we\u2019ve been in for 6 years. We can buy it at a fair price but it means $400K of debt. Currently debt-free.',category:'Investment',leaning:'I\u2019m drawn to it. We\u2019d own our space, lock in costs, and build equity instead of paying rent.',createdAt:now-12*DAY,resolved:false,resolvedAt:null,
flow:{options:'Could also negotiate a long-term lease instead. Or use this as the trigger to go fully remote. Both are options I dismissed too quickly because buying feels like progress.',caseFor:'Current rent is $3,200/month. Mortgage would be similar. In 15 years we own it outright. Property values in this area have risen 8% annually. We\u2019d have an asset on the balance sheet. No more landlord risk.',caseAgainst:'We\u2019d go from zero debt to $400K overnight. Interest rates could rise. The business could change and we might not need this space. We\u2019d be illiquid \u2014 all our capital tied up in bricks. And I\u2019d be the kind of business owner who\u2019s really a property owner who happens to run a business.',friendTest:'I\u2019d say: are you buying a building or buying certainty? Because if it\u2019s certainty you want, a 10-year lease gives you that without the debt.',confirmation:'I\u2019ve been looking at property appreciation data and talking to other business owners who bought. Haven\u2019t talked to anyone who bought and regretted it, or modelled what happens if property values drop.',sunkCost:'Six years of rent. I keep thinking "all that rent money wasted" but that\u2019s classic sunk cost. The rent bought me flexibility I\u2019m about to give up.',anchoring:'The $400K feels reasonable because comparable buildings are $500K+. But "reasonable compared to more expensive options" isn\u2019t the same as "a good use of $400K."',wwhbt:'',premortem:'',earlyWarning:'',provisional:'',challengeAI:'',challengeResponse:'',finalCall:'',debriefKnow:'',debriefSurprise:'',debriefNextTime:''},
notes:[],_coachMsgs:[]},

// 6. Active, just started (only problem + leaning)
{id:'demo06',title:'Say yes to the board seat at a nonprofit',description:'Asked to join the board of a mental health nonprofit. Meaningful cause, good people. But it\u2019s 8-10 hours per month and I\u2019m already stretched thin.',category:'Personal',leaning:'I want to say yes because I care about the cause and it feels selfish to say no.',createdAt:now-5*DAY,resolved:false,resolvedAt:null,
flow:{options:'',caseFor:'',caseAgainst:'',friendTest:'',confirmation:'',sunkCost:'',anchoring:'',wwhbt:'',premortem:'',earlyWarning:'',provisional:'',challengeAI:'',challengeResponse:'',finalCall:'',debriefKnow:'',debriefSurprise:'',debriefNextTime:''},
notes:[],_coachMsgs:[]},

// 7. Active, has final call, 30+ days old, no debrief (nudge: check in)
{id:'demo07',title:'Switch from AWS to GCP',description:'Our AWS bill is out of control. GCP is offering significant credits and better pricing for our workload. But migration is 3-4 months of engineering time and risk.',category:'Strategy',leaning:'GCP. The credits alone would save us $80K over 2 years.',createdAt:now-50*DAY,resolved:false,resolvedAt:null,
flow:{options:'Also considered: stay on AWS but optimise aggressively. Or go multi-cloud. The optimisation path could get us 30% savings without migration risk.',caseFor:'GCP credits save $80K. Their ML infrastructure is better for our roadmap. Several team members have GCP experience. Pricing is more transparent.',caseAgainst:'3-4 months of migration is 3-4 months not building features. Some services we use have no GCP equivalent. AWS ecosystem is deeper. Vendor lock-in just shifts, it doesn\u2019t disappear.',friendTest:'I\u2019d say: have you actually done the AWS optimisation work first? Because $80K in credits sounds great until you realise you could save $50K by right-sizing instances, which takes a week instead of 4 months.',confirmation:'Mostly researching GCP advantages. Haven\u2019t spent serious time on AWS cost optimisation. The friend test caught this.',sunkCost:'We\u2019ve built a lot of AWS-specific tooling. That investment is gone either way but it makes migration feel more painful than starting fresh would.',anchoring:'The $80K credit number is dominating my thinking. Same pattern as the Meridian salary \u2014 a big number making me rationalise everything else.',wwhbt:'If the migration takes 6 months instead of 4. If key services don\u2019t work as expected. If the credits expire before we\u2019re fully migrated.',premortem:'Migration drags to 6 months. Two critical outages during the transition lose us a client. Team morale drops because they\u2019re doing infrastructure work instead of product work. The GCP credits expire and the savings are less than projected.',earlyWarning:'If the migration plan exceeds the initial estimate by more than 25% in the first month, it\u2019s going to be worse than projected. Set a kill switch at that point.',provisional:'Do the AWS optimisation sprint first (2 weeks). Measure actual savings. Then decide on migration with real baseline numbers.',challengeAI:'Solid pivot. But your provisional decision is really "delay the hard decision by doing something easier first." That\u2019s fine if the AWS optimisation genuinely changes the calculus, but you should define in advance what number makes GCP no longer worth the risk. If AWS optimisation saves $50K, is the remaining $30K of GCP savings worth 4 months of engineering time? Do the math now, not after.',challengeResponse:'Good point. At our engineering cost, 4 months of migration is approximately $120K in opportunity cost. So GCP needs to save at least $120K more than optimised-AWS over 2 years to break even. That changes the threshold significantly.',finalCall:'Do the AWS optimisation first. Set the threshold at $120K incremental savings over 2 years. If GCP clears that bar after optimisation, migrate. If not, stay.',debriefKnow:'',debriefSurprise:'',debriefNextTime:''},
notes:[],_coachMsgs:[]},

// 8. Resolved, debriefed
{id:'demo08',title:'Fire the underperforming senior engineer',description:'Marcus has been underperforming for 6 months. Two PIPs, limited improvement. Good person, wrong role. The team is carrying his weight and starting to resent it.',category:'Team/People',leaning:'I know I need to let him go. I\u2019ve been avoiding it because I like him personally.',createdAt:now-100*DAY,resolved:true,resolvedAt:now-70*DAY,
flow:{options:'Options beyond termination: move him to a different team, reduce scope to IC role, extended leave. I\u2019ve offered the IC transition and he declined \u2014 he sees it as demotion.',caseFor:'Six months of underperformance with support. Two PIPs. The team is suffering. Every week I delay is a week of declining team morale and output. I\u2019m being unfair to the 7 people carrying his work.',caseAgainst:'He\u2019s been here 5 years. He has institutional knowledge nobody else has. Firing a senior engineer in this market sends a signal. He might be struggling with something personal I don\u2019t know about.',friendTest:'I\u2019d say: you\u2019re not firing him because he\u2019s a bad person. You\u2019re releasing him to find a role where he can succeed. Every day you keep him in a role where he\u2019s failing is a day you\u2019re not doing him any favours either.',confirmation:'I\u2019ve been collecting evidence that supports the decision. I haven\u2019t asked Marcus directly what he thinks is going on or whether there\u2019s something I don\u2019t know.',sunkCost:'Five years of his tenure. My investment in his development. The guilt of having hired him into a role that outgrew him.',anchoring:'The two PIPs feel like "due process completed, decision made." But PIPs are a process, not a verdict. I haven\u2019t actually had a human conversation about what\u2019s really going on.',wwhbt:'If there\u2019s a personal issue \u2014 health, family \u2014 that I don\u2019t know about. If the role has changed and the real failure is mine for not supporting the transition.',premortem:'I fire Marcus. He files a claim. The team feels guilty, not relieved. Two other people start questioning their own security. Institutional knowledge walks out the door and causes a production incident 3 weeks later.',earlyWarning:'If the team doesn\u2019t feel relieved within 2 weeks, I misread the situation. If there\u2019s a knowledge gap that causes incidents, I didn\u2019t plan the transition properly.',provisional:'Have one honest, off-the-record conversation with Marcus. No PIP, no HR. Just: what\u2019s going on, and do you want to be here? Then decide based on what he says.',challengeAI:'Your provisional decision is the first time in this analysis you\u2019ve treated Marcus as a person rather than a problem to solve. That conversation should have happened before the first PIP, not after the second. The real question: are you having this conversation to genuinely listen, or to feel better about a decision you\u2019ve already made?',challengeResponse:'Both, if I\u2019m honest. I think I know how it ends. But he deserves the conversation regardless, and if he tells me something that changes the picture, I need to be open to hearing it.',finalCall:'Have the conversation. If nothing changes the picture, proceed with a respectful exit and a generous severance.',debriefKnow:'Marcus was struggling with a divorce he hadn\u2019t told anyone about. The conversation didn\u2019t change the decision but it changed how I handled it. He actually thanked me for being direct. He\u2019s now at a smaller company in a role that suits him better.',debriefSurprise:'How relieved the team was. And how much I\u2019d underestimated the damage his underperformance was doing to everyone else\u2019s motivation.',debriefNextTime:'Don\u2019t let personal affection delay hard decisions about role fit. And always have the human conversation first, before the process.'},
notes:[],_coachMsgs:[]},

// 9. Active, stress test done, no provisional yet
{id:'demo09',title:'Launch the product in the US market',description:'We\u2019ve been UK-only for 3 years. US market is 10x larger but wildly different: regulations, competition, customer expectations. It would consume most of our resources for a year.',category:'Product',leaning:'Yes. The UK ceiling is visible. If we don\u2019t go to the US, we\u2019re a lifestyle business, not a growth company.',createdAt:now-18*DAY,resolved:false,resolvedAt:null,
flow:{options:'Could also expand to EU first \u2014 closer culturally, shared regulatory framework, lower risk. Or partner with a US distributor instead of direct entry.',caseFor:'US TAM is 10x UK. We have 3 US customers who found us organically and are paying 2x our UK rate. Product-market fit exists. First-mover advantage in our niche \u2014 no direct US competitor.',caseAgainst:'We\u2019d need US-based support, US legal entity, US compliance. Our team is 14 people and this would consume 8 of them for a year. If it fails, we\u2019ve damaged the UK business. We have no US network, no brand recognition, no local knowledge.',friendTest:'I\u2019d ask: can your company survive the US launch failing? If yes, it\u2019s a bet worth taking. If the UK business would be damaged beyond recovery, you\u2019re gambling the company, not expanding it.',confirmation:'I\u2019ve been talking to the 3 US customers about why they buy. Haven\u2019t talked to US companies who looked at us and DIDN\u2019T buy. That\u2019s the more valuable data.',sunkCost:'Three years building the UK business. Not sunk cost exactly, but there\u2019s an emotional attachment to the identity of being a UK company that\u2019s separate from the strategic question.',anchoring:'10x market size. That number is intoxicating. But 10x market size with 0.1% penetration is still small, and getting to 0.1% in the US is harder than getting to 5% in the UK.',wwhbt:'If US customer expectations are fundamentally different from UK. If compliance costs eat the margin. If we can\u2019t hire US-based people who understand both our product and their market.',premortem:'Year one in the US: we\u2019ve spent $300K, signed 8 customers (we projected 40), and the UK pipeline has stalled because our best people are on US work. We\u2019re too deep to pull out but too thin to push through.',earlyWarning:'If after 6 months we have fewer than 15 US customers, the trajectory is wrong. That\u2019s the kill criterion. Also: if UK metrics decline by more than 10%, we\u2019re cannibalizing, not expanding.',provisional:'',challengeAI:'',challengeResponse:'',finalCall:'',debriefKnow:'',debriefSurprise:'',debriefNextTime:''},
notes:[],_coachMsgs:[]},

// 10. Very old, barely started (triggers "avoiding?" nudge)
{id:'demo10',title:'Have the equity conversation with my cofounder',description:'We split equity 50/50 three years ago but I\u2019ve been doing 80% of the work. It\u2019s becoming resentful. We need to restructure but the conversation could end the partnership.',category:'Personal',leaning:'I need to raise it. I just don\u2019t want to.',createdAt:now-35*DAY,resolved:false,resolvedAt:null,
flow:{options:'I could also propose a vesting schedule going forward based on contribution, which rebalances over time without a confrontational "I deserve more" conversation.',caseFor:'',caseAgainst:'',friendTest:'',confirmation:'',sunkCost:'',anchoring:'',wwhbt:'',premortem:'',earlyWarning:'',provisional:'',challengeAI:'',challengeResponse:'',finalCall:'',debriefKnow:'',debriefSurprise:'',debriefNextTime:''},
notes:[],_coachMsgs:[]}
];
data.profile={text:'You are a decisive, analytical thinker who builds strong cases for the options you favour \u2014 and you know it. Your cases-for are consistently richer and more detailed than your cases-against, which suggests you arrive at most decisions with a position already forming and then use the process to validate it rather than genuinely test it. That said, when the process does challenge you, you respond well: you changed your mind on the Meridian offer when the challenge exposed that a number was doing most of your thinking.\n\nSTRENGTHS: Your pre-mortems are unusually specific and vivid. You don\u2019t write generic failure stories \u2014 you write scenarios with named people and concrete consequences. That\u2019s a genuine skill. Your friend test answers are consistently more honest than your direct analysis, which means you have strong judgment that you sometimes override with personal attachment.\n\nBLIND SPOTS: You avoid hard conversations. Three of your decisions involve a conversation you haven\u2019t had yet \u2014 with your wife, with Sarah, with Marcus. You tend to make decisions ABOUT people without talking TO them first. You also consistently undervalue your own sunk cost bias: you name it in every analysis but it still influences your initial leaning.\n\nPATTERNS: Numbers anchor you heavily. The 40% salary, the $80K credits, the 10x market size \u2014 in each case a headline number pulled you toward a decision before you\u2019d examined the substance. Your debrief lessons circle the same theme: don\u2019t let a single compelling data point substitute for a full picture.\n\nFOR NEXT TIME: 1) Write your case-against FIRST, before the case-for. 2) Before any decision involving another person, have the conversation with them before you decide. 3) When a number is the main argument, set it aside and ask: would I still lean this way without it?',generatedAt:now-5*DAY,decisionCount:10};
data.assessment={answers:{q0:0,q1:0,q2:0,q3:0,q4:50,q5:100,q6:0,q7:0,q8:50,q9:0},scores:{head_gut:50,fast_slow:0,bold_cautious:17,solo_social:0,opt_prag:50},completedAt:now-12*DAY};
data.assessmentHistory=[
{answers:{},scores:{head_gut:33,fast_slow:17,bold_cautious:33,solo_social:33,opt_prag:67},completedAt:now-120*DAY},
{answers:{},scores:{head_gut:50,fast_slow:0,bold_cautious:25,solo_social:17,opt_prag:50},completedAt:now-60*DAY},
{answers:{q0:0,q1:0,q2:0,q3:0,q4:50,q5:100,q6:0,q7:0,q8:50,q9:0},scores:{head_gut:50,fast_slow:0,bold_cautious:17,solo_social:0,opt_prag:50},completedAt:now-12*DAY}
];
// Derive per-section completion for the demo set from its own filled fields
// (fixes seeds shipping with empty completed{} — dashboards showed 0/8).
data.decisions.forEach(function(d){d.flow.completed={};FLOW_SECTIONS.forEach(function(s){if(sectionPct(d,s.id)===100)d.flow.completed[s.id]=true})});
}
bootUserData=function(){
data={decisions:[]}; // reset the replica: an adopted identity must never inherit the previous user's in-memory data
Store.migrateLegacy(currentUserId); // DL adaptation (4): adopt the pre-per-user blob once
var __fresh=seedIsFresh(); // capture BEFORE loadData or anything writes the key
loadData();
// Legacy dl-v8 adoption (fresh user records only \u2014 a deliberate Reset stays empty)
if(__fresh&&!data.decisions.length){
try{var old=localStorage.getItem('dl-v8');if(old){data=JSON.parse(old)}}catch(e){}
}
// Fresh user record (never existed and nothing loaded) → seed the demo set in memory.
if(__fresh&&!data.decisions.length){applyDemoSeed();}
if(data&&data.decisions){
for(var i=0;i<data.decisions.length;i++){migrateDecision(data.decisions[i])}
}
if(!data.assessmentHistory)data.assessmentHistory=[];
archiveAssessment(data.assessment);
saveData();
};
}catch(e){console.error('LOAD ERROR:',e);document.getElementById('app').innerHTML='<div style="padding:120px 40px;color:#9B2D3F"><h2>Load Error</h2><pre>'+e.message+'</pre></div>'}
var __ru=Auth.rememberedUser();if(__ru&&Auth.findAccount(__ru)){Auth.setSession(true);dlAdoptIdentity(__ru);}
Store.startChangeSignal();
Store.ready(function(){
try{render()}catch(e){console.error('INIT RENDER ERROR:',e);document.getElementById('app').innerHTML='<div style="padding:120px 40px;color:#9B2D3F"><h2>Init Error</h2><pre>'+e.message+'\n'+(e.stack||'')+'</pre></div>'}
});

// ============================================================
// INSIGHTS (curated static page — identical across all modules)
// ============================================================
var insightsTab='latest';

var INSIGHT_SOURCES={
hbr:{label:'Harvard Business Review'},
smr:{label:'MIT Sloan Management Review'},
fastco:{label:'Fast Company'},
imd:{label:'I by IMD'},
psych:{label:'Psychology Today'},
linkedin:{label:'LinkedIn'}
};

var LATEST_THOUGHTS=[
{src:'hbr',title:'Manage Your AI Investments Like a Portfolio',date:'January 2026',url:'https://faisalhoque.com/manage-your-ai-investments-like-a-portfolio/',excerpt:'Why a disciplined, stage-gated portfolio approach is the difference between AI investments that compound and pilots that drain attention and resources.'},
{src:'hbr',title:'Two Frameworks for Balancing AI Innovation and Risk',date:'March 2025',url:'https://faisalhoque.com/two-frameworks-for-balancing-ai-innovation-and-risk/',excerpt:'OPEN and CARE \u2013 the two complementary frameworks for harnessing AI\u2019s potential while guarding against its risks.'},
{src:'smr',title:'Why AI Demands a New Breed of Leaders',date:'April 2025',url:'https://sloanreview.mit.edu/article/why-ai-demands-a-new-breed-of-leaders/',excerpt:'With Thomas H. Davenport and Erik Nelson \u2013 why organizations need a new leadership role to manage the cultural and organizational change that AI adoption brings.'},
{src:'fastco',title:'Boards of Directors Have Critical New Responsibilities in the AI Era',date:'June 11, 2026',url:'https://faisalhoque.com/boards-of-directors-have-critical-new-responsibilities-in-the-ai-era/',excerpt:'If leadership were just analysis, an algorithm could do it. What boards must now own in the AI era \u2013 and how to build the capabilities to own it.'},
{src:'fastco',title:'Culture Is Where AI Strategy Goes to Die. Here\u2019s How to Jump-Start an AI-Ready Culture in 90 Days',date:'May 18, 2026',url:'https://faisalhoque.com/culture-is-where-ai-strategy-goes-to-die-heres-how-to-jump-start-an-ai-ready-culture-in-90-days/',excerpt:'A step-by-step road map for building a culture that supports AI transformation instead of suffocating it.'},
{src:'fastco',title:'The Cost of Hollowing Out Human Accountability',date:'2026',url:'https://faisalhoque.com/the-cost-of-hollowing-out-human-accountability/',excerpt:'Twenty seconds to approve a military strike; 1.2 seconds to deny an insurance claim. What happens when humans are in the loop but humanity is not.'},
{src:'imd',title:'Stop Developing an Obsolete AI Strategy. Part 2: Enterprise Risk',date:'May 31, 2026',url:'https://faisalhoque.com/stop-developing-an-obsolete-ai-strategy-part-2-enterprise-risk/',excerpt:'How to defend against the risks that emerge from what others are doing with AI \u2013 new models, competitor breakthroughs, and shifts in how value is created.'},
{src:'imd',title:'Stop Developing an Obsolete AI Strategy. Part 1: Project Risk',date:'May 20, 2026',url:'https://www.imd.org/ibyimd/brain-circuits/stop-developing-an-obsolete-ai-strategy-part-1-project-risk/',excerpt:'The distinction every leader needs: project risk arises from your own AI implementations, and portfolio discipline is how you manage it.'},
{src:'psych',title:'The Loneliness of Being Needed',date:'May 31, 2026',url:'https://faisalhoque.com/the-loneliness-of-being-needed/',excerpt:'The strongest person you know is running on empty. It might be you.'},
{src:'psych',title:'We All Use AI. Here\u2019s How to Use It Well',date:'May 19, 2026',url:'https://faisalhoque.com/we-all-use-ai-heres-how-to-use-it-well/',excerpt:'The future belongs to people who can think with AI \u2013 without thinking like it.'},
{src:'psych',title:'Only Dead Things Stay the Same',date:'April 22, 2026',url:'https://faisalhoque.com/dead-things-stay-the-sameyour-next-chapter-in-the-age-of-ai/',excerpt:'Most of us live in the waiting room of our own lives, waiting for things to settle. They never do \u2013 and that is the nature of being alive.'},
{src:'linkedin',title:'Faisal on LinkedIn',date:'Updated daily',url:'https://www.linkedin.com/in/faisalhoque/',excerpt:'Daily commentary on AI, leadership, and transformation \u2013 the fastest-moving strand of Faisal\u2019s thinking, posted most days.'}
];

var CONVERGENCE_EPISODES=[
{tag:'Episode 17',title:'How to Jump-Start Your Company\u2019s Responsible AI Governance in 90 Days',yt:'fGxQxBIhOLs',desc:'A step-by-step road map through the essential foundations for managing AI ethics, accountability, and human impact.'},
{tag:'Episode 16',title:'How to Diagnose the Strategic Gap: AI Readiness for Leaders',yt:'BtoHiUeI1D0',desc:'Three critical questions for AI strategy \u2013 identifying business bottlenecks, building a cultural safety net, and the 90-day reality of innovation.'},
{tag:'Episode 15',title:'Is the AI Job Crisis Designed?',yt:'igUJjKHIKEk',desc:'From boardroom decisions that favor short-term margins to the demand desert created when companies automate their own customers out of existence.'},
{tag:'Episode 14',title:'Regenerative Leadership Principles to Scale AI Successfully',yt:'HifjkL3XyiM',desc:'How regenerative leadership fuels innovation, collaboration, and resilience while building teams that last.'}
];

var FEATURED_VIDEOS=[
{tag:'Fast Company',title:'How Companies Can Roll Out AI Without Replacing Employees',yt:'nJAsQANx9yQ',desc:'Fast Company senior editor Bryan Lufkin talks with Faisal about what companies get wrong when rolling out AI \u2013 and how to do it better.'},
{tag:'Yahoo Finance',title:'Balancing Innovation and Security',yt:'18661-i900Y',desc:'Responsible innovation and responsible utilization come first. A conversation about the fundamentals of deploying AI well.'},
{tag:'TRANSCEND',title:'Four Parts to TRANSCEND',yt:'wZnd_WZ3iBs',desc:'The structure behind the book \u2013 including the philosophical grounding that gave rise to the OPEN and CARE frameworks.'},
{tag:'I by IMD Book Club',title:'Navigating Business Transformation in a Hyperdigital Era',yt:'Ow-mnxL2tQM',desc:'The I by IMD Book Club session on REINVENT \u2013 how organizations stay on top of relentless change.'}
];

var WORTH_YOUR_TIME=[
{kind:'Book',cta:'View on Amazon',title:'All In on AI',by:'Thomas H. Davenport and Nitin Mittal \u00b7 Harvard Business Review Press, 2023',url:'https://www.amazon.com/dp/1647824699',desc:'How the most aggressive adopters \u2013 Ping An, Airbus, Capital One \u2013 put AI at the core of everything they do, from the longest-standing authority on enterprise analytics.'},
{kind:'Article',cta:'Read Article',title:'Five Trends in AI and Data Science for 2026',by:'Thomas H. Davenport and Randy Bean \u00b7 MIT Sloan Management Review',url:'https://sloanreview.mit.edu/article/five-trends-in-ai-and-data-science-for-2026/',desc:'Their annual reading of where enterprise AI is actually heading \u2013 the investment bubble, the move to AI factories, agentic AI\u2019s slow road to value, and who should own the AI agenda.'},
{kind:'Video',cta:'Watch Video',title:'AI Trends in 2026: Key Insights for Leaders',by:'Thomas H. Davenport and Randy Bean \u00b7 MIT Sloan Management Review \u00b7 13 min',url:'https://sloanreview.mit.edu/video/ai-trends-in-2026-key-insights-for-leaders/',desc:'The companion conversation to the trends column: why most AI investments are not paying off yet, and what leading companies do differently.'},
{kind:'Newsletter',cta:'Visit Newsletter',title:'One Useful Thing',by:'Ethan Mollick \u00b7 Wharton School',url:'https://www.oneusefulthing.org/',desc:'A free newsletter on working with AI in practice \u2013 grounded in research, hands-on, and updated as fast as the technology moves.'},
{kind:'Report',cta:'Read Report',title:'The 2026 AI Index Report',by:'Stanford Institute for Human-Centered AI',url:'https://hai.stanford.edu/ai-index/2026-ai-index-report',desc:'The most comprehensive annual data on AI\u2019s technical progress, economic footprint, and adoption \u2013 a standard reference for scanning the horizon.'},
{kind:'Book',cta:'View on Amazon',title:'Competing in the Age of AI',by:'Marco Iansiti and Karim R. Lakhani \u00b7 Harvard Business Review Press, 2020',url:'https://www.amazon.com/dp/1633697622',desc:'The Harvard Business School case for why AI-driven operating models change the rules of scale, scope, and learning.'},
{kind:'Book',cta:'View on Amazon',title:'The Coming Wave',by:'Mustafa Suleyman with Michael Bhaskar \u00b7 Crown, 2023',url:'https://www.amazon.com/Coming-Wave-Power-Our-Future/dp/0593593979',desc:'The DeepMind co-founder \u2013 now chief executive of Microsoft AI \u2013 on the containment problem: keeping control of technologies that spread faster than the institutions meant to govern them.'},
{kind:'Podcast',cta:'Listen to Podcast',title:'Me, Myself, and AI',by:'Sam Ransbotham and Shervin Khodabandeh \u00b7 MIT Sloan Management Review and Boston Consulting Group',url:'https://sloanreview.mit.edu/audio-series/me-myself-and-ai/',desc:'What separates AI success from AI hype \u2013 episode-by-episode conversations with the people running AI inside companies like YouTube, Cisco, Sony, and ExxonMobil.'}
];

function getTheme(){return document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light'}
function themeNavBtn(){return '<button class="btn-ghost pad-chip-md nav-action" onclick="toggleTheme()" title="Switch theme">\u25d0 '+(getTheme()==='dark'?'Light Mode':'Dark Mode')+'</button>'}
function toggleTheme(){var t=getTheme()==='dark'?'light':'dark';document.documentElement.setAttribute('data-theme',t);try{localStorage.setItem('dl-theme',t)}catch(e){}applyVibe();render()}
function renderInsights(){
var h='<div class="ins-page">';
h+='<div class="ins-hero">';
h+='<div class="section-label">Insights</div>';
h+='<div class="ins-hero-row">';
h+='<div>';
h+='<h1 class="section-title ins-hero-title">Ideas &amp; <em>Conversations</em></h1>';
h+='<p class="ins-hero-sub">Faisal Hoque\u2019s latest writing across six outlets, the CONVERGENCE podcast and interview appearances, and a shelf of work by people we admire.</p>';
h+='</div>';
h+='</div>';
h+='<div class="ins-tabbar">';
h+=insightsTabBtn('latest','Latest Thoughts');
h+=insightsTabBtn('conversations','Conversations');
h+=insightsTabBtn('worth','Worth Your Time');
h+='</div>';
h+='</div>';
h+='<div class="ins-body">';
h+='<div id="insights-latest" class="insights-section">';
h+='<div class="section-title insights-section-title">Latest <em>Thoughts</em></div>';
h+=insightsLatestHtml();
h+='</div>';
h+='<div id="insights-conversations" class="insights-section" style="margin-top:56px">';
h+='<div class="section-title insights-section-title">Conversations</div>';
h+=insightsConversationsHtml();
h+='</div>';
h+='<div id="insights-worth" class="insights-section" style="margin-top:56px">';
h+='<div class="section-title insights-section-title">Worth Your <em>Time</em></div>';
h+=insightsWorthHtml();
h+='</div>';
h+='</div>';
h+='</div>';
return h;
}

function insightsTabBtn(id,label){
return '<button class="insight-filter'+(insightsTab===id?' active':'')+'" data-itab="'+id+'" onclick="setInsightsTab(\''+id+'\')">'+label+'</button>';
}

function setInsightsTab(t){
insightsTab=t;
var btns=document.querySelectorAll('.insight-filter[data-itab]');
for(var i=0;i<btns.length;i++){btns[i].classList.toggle('active',btns[i].getAttribute('data-itab')===t);}
var sec=document.getElementById('insights-'+t);
if(sec)sec.scrollIntoView({behavior:'smooth',block:'start'});
}

function insightsLatestHtml(){
var h='<p class="ins-note">The most recent pieces from each outlet, refreshed as new work appears. Articles open on faisalhoque.com.</p>';
h+='<div class="ins-grid">';
for(var i=0;i<LATEST_THOUGHTS.length;i++){
var it=LATEST_THOUGHTS[i];var s=INSIGHT_SOURCES[it.src];
h+='<div class="insight-card" onclick="window.open(\''+it.url+'\',\'_blank\')">';
h+='<div class="insight-card-header">';
h+='<span class="insight-badge insight-badge--mono">'+s.label+'</span>';
h+='<span class="insight-date">'+esc(it.date)+'</span>';
h+='</div>';
h+='<div class="insight-title">'+esc(it.title)+'</div>';
h+='<div class="insight-excerpt">'+esc(it.excerpt)+'</div>';
h+='<div class="insight-card-foot"><span class="insight-cta">Read \u2192</span></div>';
h+='</div>';
}
h+='</div>';
return h;
}

function insightsConversationsHtml(){
var h='<div class="section-label" style="margin-top:4px">The CONVERGENCE Podcast</div>';
h+='<p class="ins-note" style="margin:6px 0 14px">The latest four episodes of the signature series with Faisal Hoque and Lauren Hawker Zafer. Click any episode to play it here.</p>';
h+='<div class="conv-grid">';
for(var i=0;i<CONVERGENCE_EPISODES.length;i++)h+=insightsYtCard(CONVERGENCE_EPISODES[i]);
h+='</div>';
h+='<div class="section-label" style="margin-top:36px">Interviews &amp; Appearances</div>';
h+='<p class="ins-note" style="margin:6px 0 14px">A selection of Faisal\u2019s conversations from his video archive.</p>';
h+='<div class="conv-grid">';
for(var i=0;i<FEATURED_VIDEOS.length;i++)h+=insightsYtCard(FEATURED_VIDEOS[i]);
h+='</div>';
return h;
}

function insightsYtCard(v){
var h='<div class="conv-card">';
h+='<div class="overview-video-yt yt-facade" data-yt="'+v.yt+'" role="button" tabindex="0" aria-label="Play: '+esc(v.title)+'">';
h+='<img class="yt-poster" src="https://i.ytimg.com/vi/'+v.yt+'/hqdefault.jpg" alt="" loading="lazy"/>';
h+='<div class="yt-play"></div>';
h+='</div>';
h+='<div class="conv-card-tag">'+esc(v.tag)+'</div>';
h+='<div class="serif-sub">'+esc(v.title)+'</div>';
h+='<div class="t-stone">'+esc(v.desc)+'</div>';
h+='</div>';
return h;
}

function insightsWorthHtml(){
var h='<p class="ins-note">Books, articles, and videos by people we admire \u2013 relevant to the work, written by others.</p>';
h+='<div class="ins-grid">';
for(var i=0;i<WORTH_YOUR_TIME.length;i++){
var it=WORTH_YOUR_TIME[i];
h+='<div class="insight-card" onclick="window.open(\''+it.url+'\',\'_blank\')">';
h+='<div class="insight-card-header">';
h+='<span class="insight-badge insight-badge--mono">'+esc(it.kind)+'</span>';
h+='</div>';
h+='<div class="insight-title">'+esc(it.title)+'</div>';
h+='<div class="insight-date" style="white-space:normal">'+esc(it.by)+'</div>';
h+='<div class="insight-excerpt">'+esc(it.desc)+'</div>';
h+='<div class="insight-card-foot"><span class="insight-cta">'+esc(it.cta)+' \u2192</span></div>';
h+='</div>';
}
h+='</div>';
return h;
}

// ============================================================
// VOICE
// ============================================================
var voiceActive=false,recognition=null,voiceTimeout=null;
function toggleVoice(){
if(voiceActive){voiceActive=false;if(recognition){try{recognition.stop()}catch(e){}}updateVoiceUI();return}
var SR=window.SpeechRecognition||window.webkitSpeechRecognition;
if(!SR){showVoiceToast('Voice not supported','Use Chrome, Edge, or Safari');return}
recognition=new SR();recognition.continuous=false;recognition.interimResults=true;recognition.lang='en-US';recognition.maxAlternatives=1;
recognition.onstart=function(){voiceActive=true;updateVoiceUI();showVoiceToast('Listening\u2026','Try: "insights" \u00b7 "new decision" \u00b7 "coach"')};
recognition.onresult=function(e){var final='',interim='';for(var i=0;i<e.results.length;i++){if(e.results[i].isFinal)final+=e.results[i][0].transcript;else interim+=e.results[i][0].transcript}var display=final||interim;if(display){var t=$('voiceToast');if(t){t.innerHTML='<div class="voice-transcript">\u201c'+display.trim()+'\u201d</div>';t.classList.add('show')}}if(final)processVoice(final.trim().toLowerCase())};
recognition.onerror=function(e){if(e.error==='not-allowed')showVoiceToast('Microphone blocked','Allow mic access');else if(e.error!=='no-speech'&&e.error!=='aborted')showVoiceToast('Error: '+e.error,'')};
recognition.onend=function(){voiceActive=false;recognition=null;updateVoiceUI();clearTimeout(voiceTimeout);voiceTimeout=setTimeout(function(){var t=$('voiceToast');if(t)t.classList.remove('show')},4000)};
try{recognition.start()}catch(e){showVoiceToast('Could not start mic',''+e.message);voiceActive=false;updateVoiceUI()}
}
function updateVoiceUI(){var fab=$('voiceFab'),lbl=$('voiceLabel');if(!fab)return;if(voiceActive){fab.classList.add('listening');if(lbl)lbl.textContent='Listening\u2026'}else{fab.classList.remove('listening');if(lbl)lbl.textContent='Voice'}}
function showVoiceToast(msg,sub){var t=$('voiceToast');if(!t)return;t.innerHTML='<div>'+msg+'</div>'+(sub?'<div class="voice-cmd">'+sub+'</div>':'');t.classList.add('show');clearTimeout(voiceTimeout);voiceTimeout=setTimeout(function(){t.classList.remove('show')},6000)}
function processVoice(text){
var matched=true;
if(text.match(/\b(overview|home|go home|main)\b/))go('home');
else if(text.match(/\b(insight|insights|feed|news)\b/))go('insights');
else if(text.match(/\b(learn|read|research|library)\b/))go('learn');
else if(text.match(/\b(assess|style|profile|self)\b/))go('assess');
else if(text.match(/\b(practice|lab|decisions?|analyze)\b/))go('lab');
else if(text.match(/\b(dashboard|score|progress|track)\b/))go('dashboard');
else if(text.match(/new decision|create.*decision|add.*decision|log.*decision/)){openModal('new');showVoiceToast('\u2713 Opening new decision','')}
else if(text.match(/\b(help)\b/)){openModal('help');showVoiceToast('\u2713 Opening help','')}
else if(text.match(/\b(coach)\b|ask.*coach|open.*coach/)){if(!coachOpen)toggleCoach();showVoiceToast('\u2713 Opening AI Guide','')}
else if(text.match(/\b(notes?)\b|open.*note/)){if(!notesOpen)toggleNotes();showVoiceToast('\u2713 Opening notes','')}
else if(text.match(/\b(close|stop|cancel|dismiss)\b/)){closeModal();if(coachOpen)toggleCoach();if(notesOpen)toggleNotes();showVoiceToast('Closed','')}
else{matched=false;showVoiceToast('Didn\u2019t catch that','Try: "insights" \u00b7 "new decision" \u00b7 "coach"')}
if(matched&&!text.match(/close|stop|cancel/))showVoiceToast('\u2713 '+text,'');
}

/* YouTube facade for Insights "Conversations" cards: click swaps poster for player.
   On file:// the embed is blocked, so open on youtube.com instead. Delegated. */
(function(){
  function playFacade(el){
    var id=el.getAttribute('data-yt'); if(!id)return;
    if(location.protocol==='file:'){window.open('https://www.youtube.com/watch?v='+id,'_blank','noopener');return;}
    var src='https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&rel=0&playsinline=1';
    el.innerHTML='<iframe src="'+src+'" title="YouTube video player" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
    el.classList.remove('yt-facade'); el.removeAttribute('role'); el.removeAttribute('tabindex');
  }
  document.addEventListener('click',function(e){var el=e.target.closest&&e.target.closest('.yt-facade[data-yt]');if(el)playFacade(el);});
  document.addEventListener('keydown',function(e){if(e.key!=='Enter'&&e.key!==' '&&e.key!=='Spacebar')return;var el=e.target.closest&&e.target.closest('.yt-facade[data-yt]');if(el){e.preventDefault();playFacade(el);}});
})();



