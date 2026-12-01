/* Phones and tablets scroll inside <body>, which starts under the header (see the end of the
   stylesheet), so the window no longer scrolls; send window.scrollTo/scrollBy to the body while
   that layout is on (1 Dec 2026). */
(function(){if(window.__leadersBodyScroll)return;window.__leadersBodyScroll=true;
function bodyScrolls(){try{return getComputedStyle(document.body).position==='fixed'}catch(e){return false}}
var to=window.scrollTo,by=window.scrollBy;
window.scrollTo=function(a,b){if(!bodyScrolls())return to.apply(window,arguments);if(a&&typeof a==='object')document.body.scrollTo(a);else document.body.scrollTo(+a||0,+b||0)};
window.scrollBy=function(a,b){if(!bodyScrolls())return by.apply(window,arguments);if(a&&typeof a==='object')document.body.scrollBy(a);else document.body.scrollBy(+a||0,+b||0)};})();

function getTheme(){return document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light'}
function themeNavBtn(){return '<button class="btn-ghost pad-chip-md nav-action" onclick="toggleTheme()" title="Switch theme">\u25d0 '+(getTheme()==='dark'?'Light Mode':'Dark Mode')+'</button>'}
function toggleTheme(){var t=getTheme()==='dark'?'light':'dark';document.documentElement.setAttribute('data-theme',t);try{localStorage.setItem('ee-theme',t)}catch(e){}applyVibe();render()}
/* \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
   AUTH \u2014 identity & credential adapter (single-user)
   \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
   The one place to repoint sign-in and session state to a server.
   AUTH_ENDPOINT is a source constant (gov-cloud rule: no runtime
   remote configuration). '' = device-local credentials \u2013 the shipped
   behavior: accounts live in localStorage ('ee-accounts'),
   the remember flag in 'ee-remember', sessions in page state.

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
   Legacy single-record adoption removed (ruled July 30) \u2014 pre-release,
   no shipped users. -- */
function accounts(){try{var s=localStorage.getItem('ee-accounts');return s?JSON.parse(s):[]}catch(e){return []}}
function setAccounts(list){try{localStorage.setItem('ee-accounts',JSON.stringify(list))}catch(e){}}
/* legacy single-account ('ee-auth') adoption removed (ruled July 30): pre-release, no shipped users exist to migrate */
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
function clearSession(){authSignedIn=false;try{localStorage.removeItem('ee-remember')}catch(e){}}
function setRemember(usernameOrNull){try{if(usernameOrNull)localStorage.setItem('ee-remember',JSON.stringify({username:((usernameOrNull+'').trim().toLowerCase())}));else localStorage.removeItem('ee-remember')}catch(e){}}
function rememberedUser(){try{var s=localStorage.getItem('ee-remember');if(!s)return null;if(s==='1'){var a=account();return a?(((a.username||'')+'').trim().toLowerCase()):null}var o=JSON.parse(s);return (o&&o.username)||null}catch(e){return null}}
function remembered(){return !!rememberedUser()}
return {hasAccount:hasAccount,account:account,accounts:accounts,findAccount:findAccount,createAccount:createAccount,signIn:signIn,
setSession:setSession,clearSession:clearSession,setRemember:setRemember,remembered:remembered,rememberedUser:rememberedUser};
})();
/* Identity adoption (July 28 per-user store ruling): resolve the signed-in
   username to the store key and boot that user's data. Called from both
   doEntry success paths and the remembered-session boot restore. */
function eeAdoptIdentity(username){currentUserId=(((username||'')+'').trim().toLowerCase())||null;assessGhostSel={};if(currentUserId&&typeof bootUserData==='function')bootUserData()}
var entryUI=null;

function renderEntry(){
var app=$('app'),nb=$('navRight'),nt=$('navTabs');
if(!entryUI)entryUI={step:Auth.hasAccount()?'login':'setup',err:'',user:''};
if(nt)nt.innerHTML='';if(nb)nb.innerHTML='';
var rail=$('prail');if(rail){rail.className='prail';rail.innerHTML=''}
var np=$('notesPanel');if(np){np.className='notes-panel';np.innerHTML=''}
notesOpen=false;
/* Signed-out chrome (ruled 28 Jul): the AI Guide FAB and its pulse/panel belong
   to the signed-in app only \u2014 suppress them on the entry gate. */
coachOpen=false;
var cf=$('coachFab');if(cf)cf.style.display='none';
var fp=$('fabPulse');if(fp)fp.style.display='none';
var nv=document.querySelector('nav');if(nv)nv.style.display='none'; /* ruled July 29 (post-R1): the top bar is signed-in chrome only \u2014 the entry gate stands alone */
var cp=$('coachPanel');if(cp){cp.className='coach-panel';cp.innerHTML=''}
var setup=entryUI.step==='setup';
var h='<div class="entry-wrap">';
if(setup&&Auth.hasAccount())h+='<button class="entry-back" onclick="gotoLogin()">\u2190 Back to sign in</button>';
h+='<div class="section-label">'+(setup?'Create your account':'Welcome back')+'</div>';
h+='<div class="section-title" style="margin-bottom:10px">Conscience \u2014 <em>Ethical Reasoning</em></div>';
h+='<p style="color:var(--stone);line-height:1.7;margin:0">'+(setup?'Your files are private. Choose a username and a PIN of at least 4 characters to protect what you write here.':'Sign in to open your files.')+'</p>';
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
function signOut(){if(!confirm('Sign out? Your work is saved.'))return; /* ER conformance (ruled July 29): the chip signs out behind the enterprise confirm */
Auth.clearSession();currentUserId=null;assessGhostSel={};/* compare selection never crosses an identity boundary (July 29) */vidCollapsed={};vidSeen={};try{Store.raw.del('ee-vidcollapse');Store.raw.del('ee-vidseen')}catch(e){}entryUI=null;render();window.scrollTo(0,0)}
function entryKey(e){if(e&&e.key==='Enter')doEntry()}
function gotoSetup(){if(!entryUI)entryUI={step:'setup'};entryUI.step='setup';entryUI.err='';renderEntry();window.scrollTo(0,0)}
function gotoLogin(){if(!entryUI)entryUI={step:'login'};entryUI.step='login';entryUI.err='';renderEntry();window.scrollTo(0,0)}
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
if(res&&res.ok){Auth.setSession(true);Auth.setRemember(remember?username:null);eeAdoptIdentity(username);entryUI=null;render();window.scrollTo(0,0);return}
if(res&&res.reason==='weak')entryUI.err='Choose a PIN of at least 4 characters.';
else if(res&&res.reason==='dup-user')entryUI.err='That username is already taken on this device.';
else if(res&&res.reason==='network')entryUI.err='Could not reach the sign-in service. Try again.';
else entryUI.err='Could not create the account. Try again.';
renderEntry();
});
}else{
Auth.signIn(username,pin,function(res){
if(res&&res.ok){Auth.setSession(true);Auth.setRemember(remember?username:null);eeAdoptIdentity(username);entryUI=null;render();window.scrollTo(0,0);return}
if(res&&(res.reason==='no-user'||res.reason==='no-account'))entryUI.err='No account with that username on this device.';
else if(res&&res.reason==='network')entryUI.err='Could not reach the sign-in service. Try again.';
else entryUI.err='Incorrect PIN. Try again.';
renderEntry();
});
}
}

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
var SK='ee-v1',CATS=['Work & Career','Money & Resources','Loyalty & Relationships','Power & Authority','Honesty & Trust','Care & Harm'];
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
   (4) legacy blob adoption REMOVED (ruled July 30): the app never
       shipped, so no pre-account data exists to preserve.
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
function userKey(u){return 'ee-data::'+u}
function revKey(u){return 'ee-rev::'+u}
function prefKey(name){return 'ee-'+name}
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
schemaVersion:function(){return SCHEMA_VERSION},
getPref:function(name,f){var v=rawGet(prefKey(name));return v==null?f:v},
setPref:function(name,v){rawSet(prefKey(name),v)}};
})();
/* Session-scoped video collapse (July 28 ruling): once a page's top video is
   collapsed it stays collapsed for the rest of the signed-in session \u2014 across
   navigation and reloads \u2014 until the user expands it or signs out. signOut
   clears the record; the next sign-in starts expanded. Stored beside the
   device prefs but session-classed: 'ee-vidcollapse' (a map of page ids).
   [EE placement note, 28 Jul: inserted after the Store IIFE, not after
   eeAdoptIdentity \u2014 the initializer reads Store.getPref at eval time and
   EE's adoption helper evaluates before the Store block; flagged blocking.] */
var vidCollapsed=(function(){try{return JSON.parse(Store.getPref('vidcollapse','{}'))||{}}catch(e){return {}}})();
function vidToggle(page,isOpen){if(isOpen)delete vidCollapsed[page];else vidCollapsed[page]=true;try{Store.setPref('vidcollapse',JSON.stringify(vidCollapsed))}catch(e){}}

var FLOW_SECTIONS=[
{id:'situation',label:'The Situation',icon:'\u25C7',fields:['instinct']},
{id:'stake',label:'Your Stake',icon:'\u25D0',fields:['stake']},
{id:'people',label:'The People',icon:'\u25CE',fields:['chair','others']},
{id:'principle',label:'The Principle',icon:'\u2696',fields:['principle']},
{id:'identity',label:'Who This Makes You',icon:'\u2726',fields:['identity']},
{id:'caseagainst',label:'The Case Against',icon:'\u25C8',fields:['caseAgainst']},
{id:'verdict',label:'The Verdict',icon:'\u25C6',fields:['verdict','theCall']},
{id:'lookback',label:'The Look Back',icon:'\u25C9',fields:['whatHappened','instinctTrust']}
];

var PARTS=[
 {id:'p1',num:'I',name:'The Situation',sub:'Name the situation and name your instinct',color:'#7A9E7E',video:null,sections:['situation']},
 {id:'p2',num:'II',name:'The Four Lenses',sub:'Test the instinct',color:'#D85824',video:null,sections:['stake','people','principle','identity']},
 {id:'p3',num:'III',name:'The Call',sub:'Argue against it, then decide',color:'#6B8CAE',video:null,sections:['caseagainst','verdict','lookback']}
];
function partOf(secId){for(var i=0;i<PARTS.length;i++){if(PARTS[i].sections.indexOf(secId)>=0)return PARTS[i]}return null}

// TODO Module 4: author the Learn library (articles/books/videos/podcasts on ethics, moral reasoning, AI & responsibility). Out of scope this pass.
var ARTICLES=[
{title:'Your Next Chapter in the Age of AI',date:'Apr 2026',url:'https://www.psychologytoday.com/us/blog/code-conscience/202604/your-next-chapter-in-the-age-of-ai',desc:'Six human capacities \u2014 effort, attention, judgment, agency, and more \u2014 are quietly disappearing in the age of AI. The losses are subtle, which is what makes them dangerous; small, deliberate acts can reverse them.'},
{title:'Are You Accepting Reality \u2014 Or Just Putting Up With It?',date:'Feb 2026',url:'https://www.psychologytoday.com/us/blog/code-conscience/202602/are-you-accepting-reality-or-just-putting-up-with-it',desc:'Moral scandals happen when people see wrongdoing and tolerate it. Problems compound in the dark \u2014 what you won\u2019t look at keeps growing while you wait.'},
{title:'The Freedom to Be Human in the Age of Algorithms',date:'Apr 2025',url:'https://www.psychologytoday.com/us/blog/code-conscience/202504/the-freedom-to-be-human-in-the-age-of-algorithms',desc:'Repeated reliance on algorithmic suggestions can erode our capacity for independent judgment. Mindfulness, awareness, and serendipity help reclaim what makes us human.'},
{title:'When Everyone Agrees, Nobody Sees',date:'Feb 2026',url:'https://www.psychologytoday.com/us/blog/code-conscience/202602/when-everyone-agrees-nobody-sees',desc:'Cognitive diversity isn\u2019t about ideology \u2014 it\u2019s an essential tool for seeing clearly. Strip it away and you don\u2019t get focus; you get increasingly confident blindness.'},
{title:'Want to Prepare for the Future?',date:'Oct 2025',url:'https://www.psychologytoday.com/us/blog/code-conscience/202510/want-to-prepare-for-the-future',desc:'We can\u2019t control what\u2019s coming, but we can navigate it by developing autonomy and a moral compass \u2014 Stoicism for intention, history for moral discernment.'},
{title:'Algorithms and the Erosion of Humanity',date:'Aug 2025',url:'https://www.psychologytoday.com/us/blog/code-conscience/202507/algorithms-and-the-erosion-of-humanity',desc:'Algorithms mirror our flaws and fuel mistrust, and surveillance erodes privacy. Mindful choices and collective action \u2014 laws, literacy \u2014 can reclaim our humanity.'}
],BOOKS=[
{title:'TRANSCEND',author:'Faisal Hoque',url:'https://www.amazon.com/dp/B0DGF7T8QG',desc:'USA Today and LA Times bestseller. The OPEN and CARE frameworks in full, with the thinking behind them.'},
{title:'Reimagining Government',author:'Hoque, Nelson & Davenport',url:'https://www.amazon.com/Reimagining-Government-Achieving-Promise-AI/dp/B0FLDZHCR5',desc:'AI transformation for the public sector. Develops the step-by-step portfolio management approach to deploying AI responsibly at scale.'},
{title:'REINVENT',author:'Faisal Hoque',url:'https://www.amazon.com/dp/B0BWSD8HPK',desc:'#1 Wall Street Journal bestseller, published in association with IMD. How organizations navigate continuous business transformation in a hyperdigital era.'},
{title:'Everything Connects',author:'Faisal Hoque',url:'https://www.amazon.com/dp/1639080201',desc:'#2 Wall Street Journal and USA Today bestseller. Cultivating mindfulness, creativity, and innovation as the foundations of long-term value.'}
],VIDEOS=[],PODCASTS=[];

// NOTE: activeId is overloaded — it holds the active DECISION id on the detail
// pages (getD reads it) and is REUSED as the active DRILL id on the drill page
// (go('drill',dr.id) sets it; renderDrillPage reads getDrillDef(activeId)). The two
// ids are never live at once, and navSnapshot/goBack capture+restore it with its
// page, so it round-trips correctly. If you add a feature that assumes activeId is
// always a decision id, split out a separate activeDrillId first.
var data={decisions:[]},currentPage='home',activeId=null,currentTab='situation',currentModal=null;
function $(id){return document.getElementById(id)}
function uid(){return Math.random().toString(36).slice(2,10)}
function fmt(d){return new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}
function daysSince(d){return Math.round((Date.now()-d)/86400000)}
function esc(s){if(!s)return'';var d=document.createElement('div');d.textContent=s;return d.innerHTML}
function orgInitials(name){var p=(name||'').trim().split(/\s+/).filter(Boolean);if(!p.length)return '?';return (p[0].charAt(0)+(p.length>1?p[p.length-1].charAt(0):'')).toUpperCase();}
function userAv(u,size){var s=size||28;var txt=(function(){var h=(u.color||'#888888').replace('#','');var r=parseInt(h.substr(0,2),16),g=parseInt(h.substr(2,2),16),b=parseInt(h.substr(4,2),16);return (0.299*r+0.587*g+0.114*b)>140?'#1A1612':'#fff';})();return'<div title="'+esc(u.name)+'" style="width:'+s+'px;height:'+s+'px;border-radius:'+s/2+'px;background:'+(u.color||'#888888')+';color:'+txt+';display:inline-flex;align-items:center;justify-content:center;font-size:'+(s*.38)+'px;font-weight:700;flex-shrink:0;letter-spacing:0">'+esc(u.initials)+'</div>'}
function navUserChip(){if(!authSignedIn||!currentUserId)return'';var a=null;try{var L=JSON.parse(localStorage.getItem('ee-accounts')||'[]');for(var i=0;i<L.length;i++){if(((L[i].username||'')+'').trim().toLowerCase()===((currentUserId||'')+'').trim().toLowerCase())a=L[i]}}catch(e){}
var nm=(a&&a.name)||currentUserId||'';
return '<div class="nav-user-chip" onclick="signOut()" title="Click to sign out">'+userAv({name:nm,initials:orgInitials(nm),color:'#4E7FA6'},26)+'<div class="nav-user-name">'+esc(nm.split(' ')[0])+'</div></div>'}
function loadData(){if(!currentUserId)return;try{var s=Store.userRaw(currentUserId);if(s)data=JSON.parse(s)}catch(e){}}
function saveData(){if(!currentUserId)return;try{Store.writeUser(currentUserId,data)}catch(e){}}
function seedIsFresh(){if(!currentUserId)return true;try{return Store.userRaw(currentUserId)===null}catch(e){return true}}
function getD(){for(var i=0;i<data.decisions.length;i++){if(data.decisions[i].id===activeId)return data.decisions[i]}return null}
function upD(key,val){var d=getD();if(!d)return;if(typeof key==='object'){for(var k in key)d[k]=key[k]}else d[key]=val;Store.commit('decisions',(d&&d.id)||null)}

function partDone(d,part){
for(var i=0;i<part.sections.length;i++){if(!sectionDone(d,part.sections[i]))return false}
return true;
}
function partPips(d){
var h='<div class="pips" title="Parts completed">';
for(var i=0;i<PARTS.length;i++){h+='<div class="pip'+(partDone(d,PARTS[i])?' done':'')+'">'+PARTS[i].num+'</div>'}
h+='</div>';
return h;
}

function sectionDone(d,secId){
var f=d.flow||{};
if(secId==='situation')return !!(d.description&&f.instinct);
if(secId==='verdict')return !!(f.verdict&&f.theCall&&(f.verdict==='stick'||f.betterPath));
var sec=null;for(var i=0;i<FLOW_SECTIONS.length;i++){if(FLOW_SECTIONS[i].id===secId)sec=FLOW_SECTIONS[i]}
if(!sec)return false;
var filled=0;
for(var i=0;i<sec.fields.length;i++){if(f[sec.fields[i]])filled++}
return filled===sec.fields.length;
}

/* NAVIGATION HISTORY — universal back, ported from the architecture app.
   Architecture records each move on a stack and goBack() pops it, returning the
   user to wherever they actually came from. EE's sections render as page-like
   swaps (no visible tab bar), so we record both page jumps (go) and section
   changes (goSection); back retraces the real path — including non-linear rail
   jumps — and steps out of the decision when the path runs back to the entry. */
var navHistory=[];
function navSnapshot(){return{page:currentPage,tab:currentTab,id:activeId};}
function go(v,id){
navHistory.push(navSnapshot());
if(navHistory.length>50)navHistory=navHistory.slice(-50);
currentPage=v;if(id)activeId=id;currentTab='situation';currentModal=null;assessStep=0;assessHistIdx=null;render();window.scrollTo(0,0);
}
// Section change within a decision (situation -> stake, rail jumps, etc.)
function goSection(sid){
navHistory.push(navSnapshot());
if(navHistory.length>50)navHistory=navHistory.slice(-50);
currentTab=sid;currentModal=null;render();window.scrollTo(0,0);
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

function scrollToSub(anchor){
var el=document.getElementById(anchor);
if(!el)return;
var navH=70;
var top=el.getBoundingClientRect().top+window.pageYOffset-navH-16;
window.scrollTo({top:top,behavior:'smooth'});
el.style.transition='box-shadow .3s';el.style.boxShadow='inset 3px 0 0 var(--gold)';
setTimeout(function(){el.style.boxShadow='none'},1500);
}

/* NAV MORE MENU + APP ZOOM + NAV-HEIGHT — ported from the architecture app.
   EE has no UI namespace, so these are module-level (navMoreOpen, appZoom). */
var navMoreOpen=false;
var appZoom=(function(){try{var z=parseFloat(localStorage.getItem('ee-zoom'));return(z&&z>=0.5&&z<=2.0)?z:1}catch(e){return 1}})();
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
try{localStorage.setItem('ee-zoom',z)}catch(e){}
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
// Read the nav's rendered height and publish it as --nav-h (+16 clearance) so every
// page derives its top padding from one source instead of hardcoding padding-top.
function syncNavHeight(){
var n=document.querySelector('nav');
if(!n)return;
var h=n.offsetHeight;
if(h>0)document.documentElement.style.setProperty('--nav-h',(h+16)+'px');
}
if(typeof window!=='undefined'){window.addEventListener('resize',function(){syncNavHeight();});}

function render(){
if(typeof authSignedIn!=='undefined'&&!authSignedIn){renderEntry();return}
/* Signed-in chrome: restore the AI Guide FAB hidden by the entry gate (28 Jul). */
var __cf=$('coachFab');if(__cf)__cf.style.display='';
var __fp=$('fabPulse');if(__fp)__fp.style.display=coachOpen?'none':'';
var __nv=document.querySelector('nav');if(__nv)__nv.style.display='';

try{
var app=$('app'),nb=$('navRight'),nt=$('navTabs');
var pages=[{id:'home',l:'Overview'},{id:'learn',l:'Learn'},{id:'assess',l:'Assess'},{id:'lab',l:'Practice'},{id:'dashboard',l:'Dashboard'},{id:'insights',l:'Insights'}];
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
'<button class="nav-more-item" role="menuitem" onclick="closeNavMore();seedSampleData()"><span class="nav-more-ic">&#8635;</span> Seed sample data</button>'+
'<button class="nav-more-item nav-more-danger" role="menuitem" onclick="closeNavMore();resetAllData()"><span class="nav-more-ic">&#10005;</span> Reset all data</button>'+'<button class="nav-more-item nav-more-danger" role="menuitem" onclick="closeNavMore&&closeNavMore();signOut()"><span class="nav-more-ic">\u2192</span> Sign out</button>'+
'</div>'
):'';
nb.innerHTML=navUserChip()+'<button class="btn-ghost pad-chip-md nav-action" onclick="openModal(\'help\')" title="Help">?&nbsp; Help</button>'+themeNavBtn()+'<button id="notesNavBtn" class="btn-ghost pad-chip-md nav-action'+(notesOpen?' nav-action-on':'')+'" onclick="toggleNotes()">&#9998; Notes<span class="notes-count" id="notesCount">0</span></button><span class="nav-more-wrap"><button class="btn-ghost pad-chip-md nav-action" onclick="toggleNavMore(event)" title="More" aria-haspopup="menu" aria-expanded="'+(navMoreOpen?'true':'false')+'">\u22EF More</button>'+navMoreHtml+'</span>';
var h='';
var SCREEN_MODULES={home:window.renderHome,learn:window.renderLearn};
var screenFn=SCREEN_MODULES[currentPage];
if(screenFn){screenFn(app);}
else if(currentPage==='insights')h=renderInsights();
else if(currentPage==='assess')h=renderAssess();
else if(currentPage==='lab')h=renderLab();
else if(currentPage==='detail')h=renderDetail();
else if(currentPage==='drill')h=renderDrillBoard();
else if(currentPage==='drills')h=renderDrillsCabinet();
else if(currentPage==='dashboard')h=renderDash();
var _zs=(appZoom&&appZoom!==1)?(' style="zoom:'+appZoom+'"'):'';
if(!screenFn){
var wrapped='<div class="zoom-wrap" id="zoomWrap"'+_zs+'>'+h+'</div>';
if(currentModal)wrapped+=renderModal();
app.innerHTML=wrapped;
}
renderRail(railVisible()&&railOpen);
updateRailToggle(railVisible());
setTimeout(function(){var els=document.querySelectorAll('.reveal');for(var i=0;i<els.length;i++){(function(el,d){setTimeout(function(){el.classList.add('visible')},d)})(els[i],i*60)}},50);
if(coachOpen)renderCoachPanel();
if(notesOpen)renderNotesPanel();
updateNotesCount();
syncNavHeight();
}catch(e){
var app=$('app');
if(app)app.innerHTML='<div style="padding:120px 40px;color:#E07788;font-family:monospace"><h2>Render Error</h2><pre>'+e.message+'\n'+e.stack+'</pre></div>';
console.error('RENDER ERROR:',e);
}
}





function buildDecCard(d){
var a=daysSince(d.createdAt);
return '<div class="dec-card reveal" onclick="go(\'detail\',\''+d.id+'\')"><div><div class="dec-meta"><span class="offer-tag">'+esc(d.category)+'</span><span style="font-family:var(--mono);font-size:12px;color:var(--stone);letter-spacing:.08em">'+fmt(d.createdAt)+' \u00B7 '+a+'D</span>'+(d.resolved?'<span class="offer-tag" style="color:var(--gold-light)">Resolved</span>':'')+'</div><div class="dec-title">'+esc(d.title)+'</div><div class="dec-desc">'+esc(d.description.length>140?d.description.slice(0,140)+'\u2026':d.description)+'</div></div><div class="gauge-wrap">'+partPips(d)+'<div class="gauge-label" style="margin-top:6px">Parts</div></div></div>';
}

var filesExpanded=false;
function calcPct(d){var t=0,n=0;FLOW_SECTIONS.forEach(function(s){s.fields.forEach(function(f0){t++;if(d.flow&&d.flow[f0])n++})});return t?Math.round(n/t*100):0}
var W=1500,H=1280;
var INK='#3A3226',BOARD='#E9E1CE',REDI='#9E3B2E',SLATE='#2E7D46',GREEN='#1B6B5A',BROWN='#8B5E3C',GOLDT='#C99A2E',FMAN='#F1E5C9',FMAN_D='#E7D8B4';
var P1='#7A9E7E',P2='#D85824',P3='#6B8CAE'; /* EE part colors (module semantic) */
var VIBES={
modern:{name:'MODERN',board:'#D5DEE9',ink:'#1E2530',red:'#9B2D3F',goldT:'#E8621A',white:'#FFFFFF',
 p1:'#7A9E7E',p2:'#D85824',p3:'#6B8CAE',slate:'#2E7D46',green:'#1B6B5A',brown:'#8B5E3C',pre:'#2E7D46',purple:'#6B4C8A',
 stocks:{s1:'#F7F9FB',s2:'#FFFFFF',s3:'#FAF7F5',s4:'#FBF4F5',s5:'#F4F9FB',s6:'#F4F9FB',s7:'#F5F9F8',s8:'#FDF7F3',s9:'#F5F9F8',white:'#FFFFFF'},
 man:'#FFFFFF',manD:'#FDE8D8',pull:'#FFFFFF',
 tex:false,rx:14,cardRx:7,rotM:0.3,rail:true,tape:false,pinStyle:'magnet',
 sh:{dx:0,dy:6,bl:9,col:'#1E2530',op:0.16},pinSh:0.35,
 cardStroke:'rgba(30,37,48,0.28)',cardSW:1,cardSWH:1.5,
 tw:{main:[1.8,0.55],next:[1.8,0.6],fut:[1,0.22]},knotOp:0.5,
 stamp:'single',thread:'#E8621A',qpin:'#E8621A',keypin:'#58656F',ghostPin:'#8E9BAA',resPin:'#1B6B5A',clipCol:'#58656F',gthreads:['#345E9C','#177A63','#A63D52'],
 folderCols:{'Work & Career':'#2D5A8E','Money & Resources':'#1B6B5A','Loyalty & Relationships':'#8B5E3C','Power & Authority':'#6B4C8A','Honesty & Trust':'#076D9E','Care & Harm':'#9B2D3F',_:'#58656F'},ghostOp:0.34},
modernDark:{name:'MODERN',board:'#1D2531',ink:'#E2E9F1',red:'#E07788',goldT:'#E0B54A',white:'#2C3846',
 p1:'#8FBF94',p2:'#F07A37',p3:'#8FB2D9',slate:'#5FC788',green:'#4FB39A',brown:'#C8956A',pre:'#5FC788',purple:'#A688D0',
 stocks:{s1:'#2A3745',s2:'#2C3846',s3:'#323B45',s4:'#333846',s5:'#293A47',s6:'#293A47',s7:'#2A3B45',s8:'#343C45',s9:'#2A3B45',white:'#2C3846'},
 man:'#2C3846',manD:'#4E3A26',pull:'#3A4A5E',
 tex:false,rx:14,cardRx:7,rotM:0.3,rail:true,tape:false,pinStyle:'magnet',
 sh:{dx:0,dy:6,bl:9,col:'#000000',op:0.45},pinSh:0.5,
 cardStroke:'rgba(226,233,241,0.16)',cardSW:1,cardSWH:1.5,
 tw:{main:[1.8,0.6],next:[1.8,0.65],fut:[1,0.3]},knotOp:0.6,
 stamp:'single',thread:'#5FC788',qpin:'#5FC788',keypin:'#8E9BAA',ghostPin:'#5B6875',resPin:'#4FB39A',clipCol:'#9DAAB9',gthreads:['#7FA8E8','#54C4A8','#EA8A9B'],
 folderCols:{'Work & Career':'#6B9FE0','Money & Resources':'#4FB39A','Loyalty & Relationships':'#C8956A','Power & Authority':'#A688D0','Honesty & Trust':'#38B5EF','Care & Harm':'#E07788','_':'#8E9BAA'},ghostOp:0.5}};
var VIBE='modern',V=VIBES[VIBE];
var BD_PARTS=[
{id:'p1',num:'I',name:'The Situation',color:P1,ck:'p1',sections:['situation']},
{id:'p2',num:'II',name:'The Four Lenses',color:P2,ck:'p2',sections:['stake','people','principle','identity']},
{id:'p3',num:'III',name:'The Call',color:P3,ck:'p3',sections:['caseagainst','verdict','lookback']}];
function applyVibe(){var _vk=(typeof getTheme==='function'&&getTheme()==='dark'&&VIBES[VIBE+'Dark'])?VIBE+'Dark':VIBE;V=VIBES[_vk];
INK=V.ink;BOARD=V.board;REDI=V.red;SLATE=V.slate;GREEN=V.green;BROWN=V.brown;GOLDT=V.goldT;
P1=V.p1;P2=V.p2;P3=V.p3;FMAN=V.man;FMAN_D=V.manD;
BD_PARTS.forEach(function(p){p.color=V[p.ck]});
CARDS.forEach(function(c){c.stock=V.stocks[c.stockK];c.head=V[c.headK]});}
function bdPartOf(id){for(var i=0;i<BD_PARTS.length;i++)if(BD_PARTS[i].sections.indexOf(id)>=0)return BD_PARTS[i];return null}
var ORDER=['situation','stake','people','principle','identity','caseagainst','verdict','lookback'];
function escS(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
var HELV_W={' ':278,'!':278,'\"':355,"'":191,'(':333,')':333,'*':389,'+':584,',':278,'-':333,'.':278,'/':278,'0':556,'1':556,'2':556,'3':556,'4':556,'5':556,'6':556,'7':556,'8':556,'9':556,':':278,';':278,'?':556,'@':1015,'A':667,'B':667,'C':722,'D':722,'E':667,'F':611,'G':778,'H':722,'I':278,'J':500,'K':667,'L':556,'M':833,'N':722,'O':778,'P':667,'Q':778,'R':722,'S':667,'T':611,'U':722,'V':667,'W':944,'X':667,'Y':667,'Z':611,'a':556,'b':556,'c':500,'d':556,'e':556,'f':278,'g':556,'h':556,'i':222,'j':222,'k':500,'l':222,'m':833,'n':556,'o':556,'p':556,'q':556,'r':333,'s':500,'t':278,'u':556,'v':500,'w':722,'x':500,'y':500,'z':500,'\u2014':1000,'\u2013':556,'\u2019':191,'\u2018':191,'\u201C':333,'\u201D':333,'\u2192':584,'\u2194':584,'\u00B7':278};
function textW(s,size,fam,ls){s=String(s||'');var w=0;for(var i=0;i<s.length;i++){var g=HELV_W[s[i]];if(g===undefined)g=556;w+=(fam===1)?600:g}var f=(fam===2)?0.88:(fam===3?0.80:1);return w*size*f/1000+(ls||0)*Math.max(0,s.length-1)}
function wrapText(s,budgetPx,maxLines,size,fam){s=String(s||'');var words=s.split(/\s+/),lines=[],cur='';
for(var i=0;i<words.length;i++){var t=cur?cur+' '+words[i]:words[i];if(textW(t,size,fam)>budgetPx&&cur){lines.push(cur);cur=words[i]}else cur=t;
if(lines.length===maxLines)break}
if(lines.length<maxLines&&cur)lines.push(cur);
if((lines.length===maxLines&&(cur&&lines[maxLines-1]!==cur))||words.join(' ').length>lines.join(' ').length)lines[lines.length-1]=lines[lines.length-1].replace(/\s*\S*$/,'')+' \u2026';
return lines}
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
h+='<line x1="380" y1="232" x2="380" y2="1000" stroke="'+INK+'" stroke-width="0.8" opacity="'+(V.tex?0.14:0.13)+'"/>';
h+='<line x1="1112" y1="232" x2="1112" y2="1000" stroke="'+INK+'" stroke-width="0.8" opacity="'+(V.tex?0.14:0.13)+'"/>';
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
function tape(x,y,len,rot){if(!V.tape)return '';return '<g transform="rotate('+rot+' '+(x+len/2)+' '+(y+9)+')"><rect x="'+x+'" y="'+y+'" width="'+len+'" height="18" fill="#D8CFB6" opacity="0.85" stroke="'+INK+'" stroke-width="0.4" stroke-opacity="0.25"/></g>'}
function paperclip(x,y,rot){return '<g transform="rotate('+rot+' '+x+' '+y+')" opacity="0.9"><path d="M '+x+','+y+' v -8 a 5,5 0 0 1 10,0 v 26 a 7.5,7.5 0 0 1 -15,0 v -22 a 3.2,3.2 0 0 1 6.4,0 v 19" fill="none" stroke="'+V.clipCol+'" stroke-width="2" stroke-linecap="round"/></g>'}
function columnHeader(cx,y,label,color,num){var h='';
h+='<circle cx="'+cx+'" cy="'+(y-34)+'" r="11" fill="'+color+'" opacity="'+(V.rail?1:0.9)+'"/><text x="'+cx+'" y="'+(y-30)+'" font-family="Cormorant Garamond" font-size="14" text-anchor="middle" fill="'+V.white+'">'+num+'</text>';
h+='<rect x="'+(cx-(label.length*7.3+16))+'" y="'+(y-17)+'" width="'+(label.length*14.6+32)+'" height="30" fill="'+BOARD+'"/>'; /* halo: the travel line breaks at the wording (July 28 ruling) */
h+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="4" text-anchor="middle" fill="'+INK+'" opacity="0.85">'+label+'</text>';
h+='<line x1="'+(cx-70)+'" y1="'+(y+9)+'" x2="'+(cx+70)+'" y2="'+(y+9)+'" stroke="'+color+'" stroke-width="2" opacity="0.6" stroke-linecap="round"/>';
return h}
function pin(cx,cy,color,pulse,anim){var h;
if(V.pinStyle==='magnet'){h='<g'+(anim?' class="pin-in"':'')+'><g filter="url(#pinsh)"><circle cx="'+cx+'" cy="'+cy+'" r="6" fill="'+color+'"/><circle cx="'+(cx-1.7)+'" cy="'+(cy-1.7)+'" r="1.5" fill="#FFFFFF" opacity="0.7"/></g></g>';}
else{h='<g'+(anim?' class="pin-in"':'')+'><g filter="url(#pinsh)"><circle cx="'+cx+'" cy="'+cy+'" r="6.2" fill="'+color+'"/><circle cx="'+(cx-1.8)+'" cy="'+(cy-1.8)+'" r="1.7" fill="#FFFFFF" opacity="0.55"/><circle cx="'+cx+'" cy="'+cy+'" r="6.2" fill="none" stroke="'+INK+'" stroke-width="0.8" opacity="0.55"/></g></g>';}
if(pulse)h+='<circle class="pin-pulse" cx="'+cx+'" cy="'+cy+'" r="12" fill="none" stroke="'+color+'" stroke-width="1.6"/>';
return h}
function filesHeaderCard(){var x=548,y=44,w=404,hh=78;
var h='<g transform="rotate('+(-0.5*V.rotM)+' '+(x+w/2)+' '+(y+hh/2)+')"><g filter="url(#cardsh)">';
h+=bdCardRect(x,y,w,hh,V.white,false);
h+=railBar(x,y,w,GOLDT);
h+='</g><text x="'+(x+w/2)+'" y="'+(y+24)+'" font-family="DM Mono" font-size="9.5" letter-spacing="2" text-anchor="middle" fill="'+INK+'" opacity="0.75">CONSCIENCE \u00B7 LEADERSHIP EDGE \u00B7 MODULE IV</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+51)+'" font-family="Cormorant Garamond" font-size="25" letter-spacing="6" text-anchor="middle" fill="'+INK+'">THE ETHICS FILES</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+68)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.75">Every situation you have opened, active and resolved</text>';
h+='</g>';
if(V.tape)h+=tape(x+w/2-30,y-8,60,-1);else h+=pin(x+w/2,y+6,V.keypin,false);
return h}
function newFolder(){var w=520,x=270,y=138,bh=104;
var g='<g id="newFolder" class="bd-click" style="cursor:pointer">';
g+='<rect x="'+(x-8)+'" y="'+(y-12)+'" width="'+(w+16)+'" height="'+(bh+20)+'" fill="none" pointer-events="all"/>';g+='<g class="bd-lift">';
g+='<g transform="rotate('+(0.3*V.rotM)+' '+(x+w/2)+' '+(y+bh/2)+')"><g filter="url(#cardsh)">';
g+='<path d="M '+x+','+(y+18)+' L '+x+','+y+' L '+(x+150)+','+y+' L '+(x+168)+','+(y+14)+' L '+(x+w)+','+(y+14)+' L '+(x+w)+','+(y+18)+' Z" fill="'+FMAN_D+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+x+'" y="'+(y+18)+'" width="'+w+'" height="30" fill="'+FMAN_D+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+(x+14)+'" y="'+(y+26)+'" width="'+(w-28)+'" height="16" fill="'+V.white+'" stroke="'+(V.rail?'rgba(30,37,48,0.18)':INK)+'" stroke-width="0.6" opacity="0.95"/>';
g+='<rect x="'+x+'" y="'+(y+40)+'" width="'+w+'" height="'+(bh-40)+'" rx="'+(V.rail?5:0)+'" fill="'+FMAN+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+x+'" y="'+(y+40)+'" width="'+w+'" height="'+(bh-40)+'" rx="'+(V.rail?5:0)+'" fill="none" stroke="'+GOLDT+'" stroke-width="'+(V.rail?1.5:2)+'" opacity="'+(V.rail?0.5:0.4)+'"/>';
g+='</g><text x="'+(x+w/2)+'" y="'+(y+68)+'" font-family="DM Mono" font-size="11.5" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">START WORKING THROUGH A NEW SITUATION</text>';
g+='<text x="'+(x+w/2)+'" y="'+(y+88)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+(V.rail?'#236238':INK)+'"'+(V.rail?'':' opacity="0.7"')+'>open a fresh file \u2192</text>';
g+='</g>';
g+=pin(x+w/2,y+6,V.qpin,false);
g+='</g></g>';return g}
function truncTitle(s,n){s=String(s||'');return s.length>n?s.slice(0,n-1)+'\u2026':s}
function decStatus(d){return d.resolved?'resolved':(d.flow.theCall?'decided':'active')}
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
g+='<rect x="'+(x-8)+'" y="'+(y-12)+'" width="'+(w+16)+'" height="'+((tabH+bh)+20)+'" fill="none" pointer-events="all"/>';g+='<g class="bd-lift">';
g+='<g transform="rotate('+(((idx%3-1)*1.1+(idx%2?0.4:-0.3))*V.rotM)+' '+(x+w/2)+' '+(y+70)+')"><g filter="url(#cardsh)">';
g+='<rect x="'+(x+260)+'" y="'+(y+tabH-11)+'" width="'+(w-260-40)+'" height="9" fill="'+(C?'#F6F8FB':'#FBF6EA')+'" stroke="'+fStroke+'" stroke-width="0.5" opacity="0.8"/>';
g+='<rect x="'+(x+248)+'" y="'+(y+tabH-7)+'" width="'+(w-248-14)+'" height="9" fill="'+(C?'#FFFFFF':'#FFFDF6')+'" stroke="'+fStroke+'" stroke-width="0.5" opacity="0.9"/>';
g+='<path d="M '+x+','+(y+tabH)+' L '+x+','+(y+4)+' Q '+x+','+y+' '+(x+6)+','+y+' L '+(x+218)+','+y+' Q '+(x+230)+','+y+' '+(x+236)+','+(y+tabH)+' Z" fill="'+tabFill+'" stroke="'+fStroke+'" stroke-width="0.9"/>';
g+='<path d="'+bdFolderBody(x,y+tabH,w,bh,(C?6:0))+'" fill="'+bodyFill+'" stroke="'+fStroke+'" stroke-width="0.9"/>';
if(C)g+='<path d="'+bdFolderBody(x,y+tabH,w,bh,6)+'" fill="'+C+'" opacity="0.07"/>';
g+='</g><text x="'+(x+12)+'" y="'+(y+18)+'" font-family="DM Mono" font-size="10" letter-spacing="0.8" fill="'+tabTxt+'">'+escS(d.category.toUpperCase())+'</text>';
var _tl=wrapText(d.title,w-32,2,15.5,0);
_tl.forEach(function(ln,li){g+='<text x="'+(x+16)+'" y="'+(y+tabH+26+li*21)+'" font-family="Helvetica Neue,Arial" font-size="15.5" fill="'+INK+'">'+escS(ln)+'</text>'});
g+='<text x="'+(x+w-14)+'" y="'+(y+tabH+bh-10)+'" font-family="DM Mono" font-size="9" text-anchor="end" fill="'+INK+'" opacity="0.7">'+escS(d.dateStr||'')+'</text>';
if(st==='active'){var pct=calcPct(d);
g+='<text x="'+(x+16)+'" y="'+(y+tabH+82)+'" font-family="Cormorant Garamond" font-size="34" fill="'+(C||GOLDT)+'">'+pct+'<tspan font-size="17">%</tspan></text>';
g+='<text x="'+(x+90)+'" y="'+(y+tabH+80)+'" font-family="DM Mono" font-size="7.5" letter-spacing="1.5" fill="'+INK+'" opacity="0.7">EXAMINATION DEPTH</text>';
g+='<line x1="'+(x+16)+'" y1="'+(y+tabH+96)+'" x2="'+(x+w-16)+'" y2="'+(y+tabH+96)+'" stroke="'+INK+'" stroke-width="1" opacity="0.15"/>';
g+='<line x1="'+(x+16)+'" y1="'+(y+tabH+96)+'" x2="'+(x+16+(w-32)*pct/100)+'" y2="'+(y+tabH+96)+'" stroke="'+(C||GOLDT)+'" stroke-width="'+(C?2.5:2)+'"'+(C?' stroke-linecap="round"':'')+'/>';
g+='<text x="'+(x+w-16)+'" y="'+(y+tabH+82)+'" font-family="Cormorant Garamond" font-style="italic" font-size="12" text-anchor="end" fill="'+INK+'" opacity="0.7">in progress</text>';
}else if(st==='decided'){
g+='<text x="'+(x+16)+'" y="'+(y+tabH+78)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" fill="'+SLATE+'">AWAITING LOOK BACK</text>';
g+='<text x="'+(x+16)+'" y="'+(y+tabH+95)+'" font-family="Cormorant Garamond" font-style="italic" font-size="12" fill="'+INK+'" opacity="0.6">come back after it plays out</text>';
var vx=x+w-58,vy=y+tabH+74;
if(V.stamp==='single')g+='<g transform="rotate(-8 '+vx+' '+vy+')" opacity="0.9"><circle cx="'+vx+'" cy="'+vy+'" r="24" fill="none" stroke="'+REDI+'" stroke-width="2.2"/><text x="'+vx+'" y="'+(vy+3.5)+'" font-family="DM Mono" font-size="9" letter-spacing="1" text-anchor="middle" fill="'+REDI+'">VERDICT</text></g>';
else g+='<g transform="rotate(-10 '+vx+' '+vy+')" opacity="0.9"><circle cx="'+vx+'" cy="'+vy+'" r="24" fill="none" stroke="'+REDI+'" stroke-width="2"/><circle cx="'+vx+'" cy="'+vy+'" r="19" fill="none" stroke="'+REDI+'" stroke-width="0.8"/><text x="'+vx+'" y="'+(vy+3.5)+'" font-family="DM Mono" font-size="9" letter-spacing="1" text-anchor="middle" fill="'+REDI+'">VERDICT</text></g>';
}else{
if(V.stamp==='single')g+='<g transform="rotate(-5 '+(x+w/2)+' '+(y+tabH+78)+')" opacity="0.88"><rect x="'+(x+w/2-80)+'" y="'+(y+tabH+60)+'" width="160" height="36" rx="7" fill="none" stroke="'+REDI+'" stroke-width="2.2"/><text x="'+(x+w/2)+'" y="'+(y+tabH+83)+'" font-family="DM Mono" font-size="12" letter-spacing="3" text-anchor="middle" fill="'+REDI+'">CASE CLOSED</text></g>';
else g+='<g transform="rotate(-8 '+(x+w/2)+' '+(y+tabH+78)+')" opacity="0.85"><rect x="'+(x+w/2-82)+'" y="'+(y+tabH+60)+'" width="164" height="36" fill="none" stroke="'+REDI+'" stroke-width="2.2"/><rect x="'+(x+w/2-76)+'" y="'+(y+tabH+65)+'" width="152" height="26" fill="none" stroke="'+REDI+'" stroke-width="0.8"/><text x="'+(x+w/2)+'" y="'+(y+tabH+83)+'" font-family="DM Mono" font-size="12" letter-spacing="3" text-anchor="middle" fill="'+REDI+'">CASE CLOSED</text></g>';
}
g+='</g>';
g+=pin(x+118,y+5,st==='active'?(C||GOLDT):(st==='decided'?REDI:V.resPin),false);
g+='</g></g>';return g}
function ghostFolder(x,y){var w=380,tabH=26,bh=118;
var g='<g opacity="0.4">';
g+='<path d="M '+x+','+(y+tabH)+' L '+x+','+(y+4)+' Q '+x+','+y+' '+(x+6)+','+y+' L '+(x+218)+','+y+' Q '+(x+230)+','+y+' '+(x+236)+','+(y+tabH)+' Z" fill="none" stroke="'+INK+'" stroke-width="1" stroke-dasharray="5 5"/>';
g+='<rect x="'+x+'" y="'+(y+tabH)+'" width="'+w+'" height="'+bh+'" rx="'+(V.rail?6:0)+'" fill="'+(V.rail?'rgba(255,255,255,0.30)':'none')+'" stroke="'+INK+'" stroke-width="1" stroke-dasharray="5 5"/>';
g+='<text x="'+(x+w/2)+'" y="'+(y+tabH+62)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.8">awaiting a situation</text>';
g+='</g>'+pin(x+118,y+5,V.ghostPin,false);
return g}
function filesPullTab(n,expanded,y){var w=210,x=(W-w)/2;
return '<g id="filesMore" class="bd-click bd-flat" style="cursor:pointer"><rect x="'+(x-8)+'" y="'+(y-12)+'" width="'+(w+16)+'" height="54" fill="none" style="stroke:none" pointer-events="all"/><!-- hit target: rim-exempt (Paul, 29 Jul: the orange goes on the button itself, as in the DL) --><g class="bd-lift"><g transform="rotate('+(-0.6*V.rotM)+' '+(x+w/2)+' '+(y+17)+')"><g filter="url(#cardsh)"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="34" rx="'+(V.rail?17:0)+'" fill="'+V.pull+'" stroke="'+(V.rail?'rgba(30,37,48,0.18)':INK)+'" stroke-width="0.9"/></g><text x="'+(x+w/2)+'" y="'+(y+22)+'" font-family="DM Mono" font-size="10.5" letter-spacing="1.8" text-anchor="middle" fill="'+INK+'">'+(expanded?'\u25B4 SHOW FEWER':'\u25BE SHOW ALL ('+n+')')+'</text></g></g></g>'}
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
s+=filesHeaderCard()+newFolder()+newExercisesFolder();
var xs=[96,560,1024];
for(var k=0;k<slots;k++){
var col=k%3,row=Math.floor(k/3);
var x=xs[col],y=gy0+row*rowH;
if(k<showN)s+=folderSVG(list[order[k]],order[k],x,y);
else s+=ghostFolder(x,y);
}
if(order.length>6)s+=filesPullTab(order.length,expanded,gy0+rows*rowH+8);
s+='</svg>';return s}

function toggleStage(){var st=document.getElementById('boardStage'),b=document.getElementById('stageBtn');
var on=st.classList.toggle('stage-full');
if(b)b.innerHTML=on?'\u2715\u00A0 Exit full screen':'<svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen';}
document.addEventListener('keydown',function(e){if(e.key==='Escape'){var st=document.getElementById('boardStage');if(st&&st.classList.contains('stage-full'))toggleStage()}});

function bdRenderFiles(){
var shell=document.getElementById('boardShell');if(!shell)return;
var _ft=boardTier();bdStageClasses();
shell.innerHTML=_ft==='wide'?buildFilesSVG(bdFilesList(),filesExpanded):buildFilesCompactSVG(bdFilesList(),filesExpanded,_ft);
var nf=document.getElementById('newFolder');if(nf)nf.addEventListener('click',function(){openModal('new')});
var nx=document.getElementById('newExercises');if(nx)nx.addEventListener('click',function(){go('drills')});
shell.querySelectorAll('[id^="folder-"]').forEach(function(g){g.addEventListener('click',function(){var i=parseInt(g.getAttribute('data-idx'),10);if(data.decisions[i])go('detail',data.decisions[i].id)})});
var fm=document.getElementById('filesMore');if(fm)fm.addEventListener('click',function(){filesExpanded=!filesExpanded;bdRenderFiles()});
}
function assessGuidanceTips(scores){
var tips=[];
if(scores.outcomes_principles>=60)tips.push('Your answers prioritize principles. Spend extra time on <strong>The People</strong> lens when working through an ethical question because seeing the choice from the other person\u2019s chair is sometimes a challenge for you.');
else if(scores.outcomes_principles<=40)tips.push('Your answers prioritize outcomes. Spend extra time on <strong>The Principle</strong> lens and name the line you are drawing, not just the effects of crossing it.');
if(scores.scrutiny_trust>=60)tips.push('Your answers lean toward trusting your own read. Do not rush the <strong>Your Stake</strong> lens. Its question about what you personally get out of this situation is built to catch exactly what an overconfident read will skip past.');
if(scores.broad_defined>=60)tips.push('Your answers lean toward staying inside your defined role. When you work through the <strong>Who This Makes You</strong> lens, check that \u201Cnot my call\u201D is a real boundary and not just the easiest exit.');
if(scores.candor_diplomatic>=60)tips.push('Your answers lean toward diplomacy. Part III will ask you to state your call about a situation in plain words. Check that handling the situation gently does not turn into not handling it at all.');
if(scores.decisive_deliberative<=40)tips.push('Your answers lean toward deciding quickly. Reflect carefully on The Case Against before you confirm your first call.');
if(!tips.length)tips.push('Your style is balanced across all five dimensions, which is a real strength. Practice will show you which lens does the most work for you. Watch for it in The Look Back.');
return tips.map(function(t){return t.replace(/<[^>]+>/g,'')})}
function bdAssessState(){
var a=data.assessment||{};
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
var lines=wrapText(text,w-124,maxL||3,18,0),bh=Math.max(64,28+lines.length*24); /* -124 (ruled 29 Jul, UAT): the old 18px right margin left ~7px of slack on the longest lines \u2014 real-browser Helvetica runs wider than the width table and the text broke the box edge at the wide tier; sized so the worst line clears the edge by >20u even at +4% glyph width */
var s='<g id="aopt-'+qi+'-'+val+'" class="bd-click bd-flat">'; /* bd-flat: flat hover with the orange rim. THE RULE (July 28): any bd-click whose TEXT sits outside the permanent cardsh filter blurs on hover \u2014 the hover drop-shadow rasterizes the text for the first time. Cards/folders render whole through cardsh and never change. */
s+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+bh+'" rx="6" fill="'+(sel?'#E4F0E7':V.white)+'" stroke="'+(sel?V.goldT:'rgba(30,37,48,0.30)')+'" stroke-width="'+(sel?1.6:1)+'"/>';
s+='<text x="'+(x+18)+'" y="'+(y+28)+'" font-family="DM Mono" font-size="18" letter-spacing="1" fill="'+V.goldT+'">'+key+'</text>';
lines.forEach(function(ln,i){s+='<text x="'+(x+52)+'" y="'+(y+30+i*24)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'" opacity="0.9">'+escS(ln)+'</text>'});
return s+'</g>'}
function buildAssessSVG(st){
if(st.step==='done')return buildAssessResultsSVG(st);
var cx=400,cy=44,cw=700;
/* step-0 intro is measured here, not in the branch below: the button and the
   dimension legend stack off its real line count, and the clipboard has to be
   tall enough to hold the stack (fixed y's had the button sitting on top of the
   legend at six lines - UAT, Aug 5). */
var _intro0=wrapText('This measures your ethical instincts, not your reasoning \u2014 the scenarios are deliberately light on detail, because instinct moves first, before all the facts are in. Don\u2019t work out the right answer: go with the one that pulls at you. Try not to spend more than 15 seconds on each question, or you\u2019ll inevitably start interfering with your instinct.',560,6,18,0);
var _introEnd=236+Math.max(0,_intro0.length-1)*26; /* baseline of the last intro line, from cy */
var _btnY=_introEnd+34,_legY=_btnY+60+40;          /* button top; first legend baseline */
var _mq=ASSESS_QS[(st.step||0)-1]||{scenario:'',optA:'',optB:''};
var _msl=wrapText(_mq.scenario,cw-80,99,27,2);
var _mla=wrapText(_mq.optA,cw-80-124,99,18,0),_mbhA=Math.max(64,28+_mla.length*24);
var _mlb=wrapText(_mq.optB,cw-80-124,99,18,0),_mbhB=Math.max(64,28+_mlb.length*24);
var ch=Math.max(590,(156+_msl.length*35+22)+_mbhA+18+_mbhB+150);
if(st.step===0)ch=Math.max(590,_legY+(ASSESS_DIMS.length-1)*34+34); /* clipboard grows to fit intro + button + legend */
var Ht=Math.max(720,cy+ch+120);
var s='<svg viewBox="0 0 1500 '+Ht+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(1500,Ht);
s+='<g transform="rotate('+(-0.5*V.rotM)+' '+(cx+cw/2)+' '+(cy+ch/2)+')"><g filter="url(#cardsh)">';
s+='<rect x="'+(cx-14)+'" y="'+(cy-14)+'" width="'+(cw+28)+'" height="'+(ch+28)+'" rx="14" fill="#B9C3CF" stroke="rgba(30,37,48,0.35)" stroke-width="1.4"/>';
s+='<rect x="'+(cx+6)+'" y="'+(cy+10)+'" width="'+cw+'" height="'+(ch-16)+'" fill="#F6F8FB" stroke="rgba(30,37,48,0.15)" transform="rotate(0.6 '+(cx+cw/2)+' '+(cy+ch/2)+')"/>';
s+='<rect x="'+cx+'" y="'+(cy+16)+'" width="'+cw+'" height="'+(ch-16)+'" fill="'+V.white+'" stroke="rgba(30,37,48,0.28)"/>';
s+='<rect x="'+(cx+cw/2-90)+'" y="'+(cy-26)+'" width="180" height="46" rx="10" fill="#58656F" stroke="rgba(30,37,48,0.5)"/><rect x="'+(cx+cw/2-60)+'" y="'+(cy-12)+'" width="120" height="18" rx="9" fill="#8E9BAA"/><circle cx="'+(cx+cw/2)+'" cy="'+(cy-3)+'" r="5" fill="#EAEEF4"/>';
s+='</g><text x="'+(cx+40)+'" y="'+(cy+66)+'" font-family="DM Mono" font-size="18" letter-spacing="2.5" fill="#236238">ETHICAL STYLE \u00B7 SELF-ASSESSMENT</text>';
s+='<line x1="'+(cx+40)+'" y1="'+(cy+80)+'" x2="'+(cx+cw-40)+'" y2="'+(cy+80)+'" stroke="rgba(30,37,48,0.35)"/>';
if(st.step===0){
s+='<text x="'+(cx+cw/2)+'" y="'+(cy+150)+'" font-family="Cormorant Garamond" font-size="30" text-anchor="middle" fill="'+INK+'">Discover your ethical style</text>';
s+='<text x="'+(cx+cw/2)+'" y="'+(cy+188)+'" font-family="Cormorant Garamond" font-size="30" text-anchor="middle" fill="'+INK+'">across five dimensions.</text>';
var intro=_intro0;
intro.forEach(function(ln,i){s+='<text x="'+(cx+cw/2)+'" y="'+(cy+236+i*26)+'" font-family="Helvetica Neue,Arial" font-size="18" text-anchor="middle" fill="'+INK+'" opacity="0.7">'+escS(ln)+'</text>'});
s+='<g id="assessBegin" class="bd-click"><rect x="'+(cx+cw/2-140)+'" y="'+(cy+_btnY)+'" width="280" height="60" rx="6" fill="'+V.goldT+'"/><text x="'+(cx+cw/2)+'" y="'+(cy+_btnY+38)+'" font-family="DM Mono" font-size="18" letter-spacing="2" text-anchor="middle" fill="#FFFFFF">BEGIN ASSESSMENT</text></g>';
(function(){var items=ASSESS_DIMS.map(function(dm){return {t:dm.icon+'  '+dm.left.toUpperCase()+' \u2194 '+dm.right.toUpperCase(),c:V[dm.ck]}});
var maxW=0;items.forEach(function(it){it.w=textW(it.t,18,1,1);if(it.w>maxW)maxW=it.w});
var lx=cx+(cw-maxW)/2;
items.forEach(function(it,ri){var y=cy+_legY+ri*34;s+='<text x="'+lx+'" y="'+y+'" font-family="DM Mono" font-size="18" letter-spacing="1" fill="'+it.c+'">'+it.t+'</text>'});})();
}else{
var qi=st.step-1,q=ASSESS_QS[qi],cur=st.answers['q'+qi];
var px0=cx+40;
for(var i=0;i<10;i++){var pf=i<qi?V.goldT:(i===qi?'rgba(232,98,26,0.45)':'rgba(30,37,48,0.12)');
s+='<rect x="'+(px0+i*32)+'" y="'+(cy+100)+'" width="24" height="4" rx="2" fill="'+pf+'"/>'}
s+='<text x="'+(cx+cw-40)+'" y="'+(cy+106)+'" font-family="DM Mono" font-size="18" text-anchor="end" fill="'+INK+'" opacity="0.6">QUESTION '+(qi+1)+' OF 10</text>';
s+='<text id="qTimerTx" x="'+(cx+cw-40)+'" y="'+(cy+134)+'" text-anchor="end" font-family="DM Mono" font-size="18" letter-spacing="1" fill="'+V.goldT+'">0:15</text>';
var _nl=wrapText('Go with your instinct: the first answer that appeals to you, not the best answer.',cw-80,2,18,0);
s+='<g id="qNudge" style="display:none">';
_nl.forEach(function(ln,i){s+='<text x="'+(cx+40)+'" y="'+(cy+ch-118+i*24)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+V.goldT+'">'+escS(ln)+'</text>'});
s+='</g>';
var sl=wrapText(q.scenario,cw-80,99,27,2);
sl.forEach(function(ln,i){s+='<text x="'+(cx+40)+'" y="'+(cy+156+i*35)+'" font-family="Cormorant Garamond" font-size="27" fill="'+INK+'">'+escS(ln)+'</text>'});
var oy=cy+156+sl.length*35+22;
var la=wrapText(q.optA,cw-80-124,99,18,0),bhA=Math.max(64,28+la.length*24);
s+=bdOptBlock(cx+40,oy,cw-80,qi,0,'A',q.optA,cur===0,99);
s+=bdOptBlock(cx+40,oy+bhA+18,cw-80,qi,100,'B',q.optB,cur===100,99);
s+='<text x="'+(cx+40)+'" y="'+(cy+ch-40)+'" font-family="Cormorant Garamond" font-size="20" fill="'+INK+'" opacity="0.55">Choose the approach closer to how you actually decide.</text>';
if(qi>0)s+=bdPageTab('assessPrev',300,cy+ch+28,'\u25C2  PREVIOUS',230,44,18);
}
s+='</g>';
s+=pin(cx+cw/2,cy-26+8,V.goldT,false);
s+=bdSideCard(1180,110,'WHY WE ASK','Your answers shape the|guidance on your results \u2014|and name the lens to reach|for first on your board.',V.slate,1.4);
s+=bdSideCard(1180,300,'WHERE IT GOES','Your style profile joins the|Dashboard \u2014 self-perceived|beside what your look backs|actually reveal.',V.green,1.4);

return s+'</svg>'}
function buildAssessResultsSVG(st){
var hist=st.history||[];var viewing=(st.histIdx!==null&&st.histIdx!==undefined&&hist[st.histIdx])?hist[st.histIdx]:null;
var view=viewing||st;var scores=view.scores;
var tips=assessGuidanceTips(scores);
var tipsW=tips.map(function(t){return wrapText(t,588,99,18,0)});
var tipH=0;tipsW.forEach(function(L,ti){tipH+=L.length*30;if(ti<tipsW.length-1)tipH+=16});
var guideH=76+tipH+26;
var histH=(hist.length>=2)?(80+hist.length*56+20):0;
var stackH=guideH+(histH?26+histH:0);
var nitemsW=ASSESS_DIMS.map(function(dm){var sc=scores[dm.id];var idx=sc<=33?0:sc>=67?2:1;return wrapText(ASSESS_NARR[dm.id][idx],384,99,18,0)});
/* desktop (1 Dec 2026): a heading wider than its 420u card ("BROAD-RESPONSIBILITY / DEFINED-ROLE") ran into the next card; it breaks after the slash and the card grows a line */
var nHeadW=ASSESS_DIMS.map(function(dm){var sc=scores[dm.id],label=sc<=40?dm.left:sc>=60?dm.right:dm.left+' / '+dm.right,t=dm.icon+'  '+label.toUpperCase();return (t.length*12>384&&label.indexOf(' / ')>0)?[dm.icon+'  '+dm.left.toUpperCase()+' /',dm.right.toUpperCase()]:[t]});
var nhW=nitemsW.map(function(Lw,ni){return Math.max(218,58+Lw.length*26+16+(nHeadW[ni].length-1)*26)});
var nRow1=Math.max(nhW[0],nhW[1],nhW[2]),nRow2=Math.max(nhW[3],nhW[4]);
var ry=viewing?170:140,_gN=assessGhosts(viewing?viewing.completedAt:((data.assessment||{}).completedAt)).length,cardH=560+(_gN?30:0); /* +30 when there is something to compare: the legend takes its own label row (1 Dec 2026) */
var ny=ry+cardH+56,gy=ny+22+nRow1+24+nRow2+30,fy=gy+stackH+34;
var Ht=fy+(viewing?20:56)+70;
var s='<svg viewBox="0 0 1500 '+Ht+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(1500,Ht);
s+='<text x="750" y="66" font-family="Cormorant Garamond" font-size="38" letter-spacing="5" text-anchor="middle" fill="'+INK+'">YOUR ETHICAL STYLE</text><line x1="540" y1="84" x2="960" y2="84" stroke="rgba(30,37,48,0.25)"/>';
if(viewing){s+='<g transform="rotate(-0.3 700 118)"><rect x="330" y="96" width="800" height="44" rx="6" fill="#E4F0E7" stroke="rgba(30,37,48,0.2)"/><text x="352" y="124" font-family="DM Mono" font-size="18" letter-spacing="1" fill="#236238">VIEWING PAST ASSESSMENT \u00B7 '+escS(viewing.dateStr||'')+'</text></g>';
s+=bdPageTab('assessBackLatest',1160,96,'\u25C2  BACK TO LATEST',240,44,18);}
s+='<g transform="rotate('+(-0.4*V.rotM)+' 410 '+(ry+cardH/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(100,ry,620,cardH,V.white,false)+'</g>'+railBar(100,ry,620,V.goldT);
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
s+=bdDimRuler(806,dy+28,568,dm,sc,1,ASSESS_DIMS.some(function(d2){return Math.max(d2.left.length,d2.right.length)*(19*0.6+1)>568/2-60})||undefined); /* desktop (1 Dec 2026): a pole name long enough to reach the centre (BROAD-RESPONSIBILITY) collided with BALANCED; such a program puts BALANCED on the number row */
});
s+='</g>'+pin(1060,ry+7,V.p1,false);
s+='<text x="100" y="'+(ny)+'" font-family="Cormorant Garamond" font-size="21" font-weight="500" letter-spacing="2.4" fill="'+INK+'">HOW YOU DECIDE \u2014 IN WORDS</text>';
ASSESS_DIMS.forEach(function(dm,i){var sc=scores[dm.id];
var idx=sc<=33?0:sc>=67?2:1;
var label=sc<=40?dm.left:sc>=60?dm.right:dm.left+' / '+dm.right;
var nx=(i<3)?(100+i*440):(i===3?320:760),nvy=ny+22+(i<3?0:nRow1+24);
var nH=(i<3)?nRow1:nRow2;
var lines=nitemsW[i];
s+='<g transform="rotate('+(((i%2)?0.4:-0.4)*V.rotM)+' '+(nx+210)+' '+(nvy+nH/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(nx,nvy,420,nH,V.white,false)+'</g>'+railBar(nx,nvy,420,V[dm.ck]);
nHeadW[i].forEach(function(hl,hk){s+='<text x="'+(nx+18)+'" y="'+(nvy+34+hk*26)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="1.4" fill="'+V[dm.ck]+'">'+hl+'</text>'});var nhx=(nHeadW[i].length-1)*26;
lines.forEach(function(ln,li){s+='<text x="'+(nx+18)+'" y="'+(nvy+58+nhx+li*26)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'" opacity="0.88">'+escS(ln)+'</text>'});
s+='</g>'+pin(nx+210,nvy+6,V[dm.ck],false)});
s+='<g transform="rotate('+(-0.3*V.rotM)+' 750 '+(gy+guideH/2)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(430,gy,640,guideH,V.white,false)+'</g>'+railBar(430,gy,640,V.goldT);
s+='<text x="456" y="'+(gy+42)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="2.4" fill="'+V.goldT+'">WHAT THIS MEANS IN PRACTICE</text>';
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
function buildAssessCompactSVG(st,t){
if(st.step==='done')return buildAssessResultsCompactSVG(st,t);
var L=t==='mid'?{vb:900,cx:60,cw:780,head:26,hpitch:34,scen:24,spitch:32,smax:3,omax:4,tick:24,tp:32,two:true}
:{vb:440,cx:20,cw:400,head:22,hpitch:30,scen:22,spitch:30,smax:5,omax:6,tick:16,tp:22,two:false};
var cx=L.cx,cw=L.cw,cy=44,inx=cx+40,inw=cw-80;
var s2='',yy=cy+66;
if(L.two){s2+='<text x="'+inx+'" y="'+yy+'" font-family="DM Mono" font-size="18" letter-spacing="2.5" fill="#236238">ETHICAL STYLE \u00B7 SELF-ASSESSMENT</text>';yy+=14}
else{s2+='<text x="'+inx+'" y="'+yy+'" font-family="DM Mono" font-size="18" letter-spacing="2.5" fill="#236238">ETHICAL STYLE \u00B7</text>';yy+=26;
s2+='<text x="'+inx+'" y="'+yy+'" font-family="DM Mono" font-size="18" letter-spacing="2.5" fill="#236238">SELF-ASSESSMENT</text>';yy+=14}
s2+='<line x1="'+inx+'" y1="'+yy+'" x2="'+(cx+cw-40)+'" y2="'+yy+'" stroke="rgba(30,37,48,0.35)"/>';yy+=48;
if(st.step===0){
var hl=wrapText('Discover your ethical style across five dimensions.',inw,3,L.head,2);
hl.forEach(function(ln,i){s2+='<text x="'+(cx+cw/2)+'" y="'+(yy+i*L.hpitch)+'" font-family="Cormorant Garamond" font-size="'+L.head+'" text-anchor="middle" fill="'+INK+'">'+escS(ln)+'</text>'});
yy+=hl.length*L.hpitch+14;
var intro=wrapText('This measures your ethical instincts, not your reasoning \u2014 the scenarios are deliberately light on detail, because instinct moves first, before all the facts are in. Don\u2019t work out the right answer: go with the one that pulls at you. Try not to spend more than 15 seconds on each question, or you\u2019ll inevitably start interfering with your instinct.',inw,7,18,0);
intro.forEach(function(ln,i){s2+='<text x="'+(cx+cw/2)+'" y="'+(yy+i*26)+'" font-family="Helvetica Neue,Arial" font-size="18" text-anchor="middle" fill="'+INK+'" opacity="0.7">'+escS(ln)+'</text>'});
yy+=intro.length*26+26;
var cardsDef=[['WHY WE ASK','Your answers shape the guidance on your results \u2014 and name the lens to reach for first on your board.',V.slate],
['WHERE IT GOES','Your style profile joins the Dashboard \u2014 self-perceived beside what your look backs actually reveal.',V.green]];
var cwid=L.two?(inw-20)/2:inw;
var wrapped=cardsDef.map(function(c){return wrapText(c[1],cwid-32,99,20,2)});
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
var sl=wrapText(q.scenario,inw,99,L.scen,2);
sl.forEach(function(ln,i){s2+='<text x="'+inx+'" y="'+(yy+i*L.spitch)+'" font-family="Cormorant Garamond" font-size="'+L.scen+'" fill="'+INK+'">'+escS(ln)+'</text>'});
yy+=sl.length*L.spitch+16;
var la=wrapText(q.optA,inw-124,99,18,0),bhA=Math.max(64,28+la.length*24);
var lb=wrapText(q.optB,inw-124,99,18,0),bhB=Math.max(64,28+lb.length*24);
s2+='<text id="qTimerTx" x="'+(inx+inw)+'" y="'+(yy-14)+'" text-anchor="end" font-family="DM Mono" font-size="18" letter-spacing="1" fill="'+V.goldT+'">0:15</text>';
s2+=bdOptBlock(inx,yy,inw,qi,0,'A',q.optA,cur===0,99);
s2+=bdOptBlock(inx,yy+bhA+18,inw,qi,100,'B',q.optB,cur===100,99);
yy+=bhA+18+bhB+16;
var _nl2=wrapText('Go with your instinct: the first answer that appeals to you, not the best answer.',inw,3,18,0);
s2+='<g id="qNudge" style="display:none">';
_nl2.forEach(function(ln,i){s2+='<text x="'+inx+'" y="'+(yy+i*24)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+V.goldT+'">'+escS(ln)+'</text>'});
s2+='</g>';
yy+=_nl2.length*24+22;
var cl=wrapText('Choose the approach closer to how you actually decide.',inw,2,20,2);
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
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.title+'" letter-spacing="'+L.tls+'" text-anchor="middle" fill="'+INK+'">YOUR ETHICAL STYLE</text><line x1="'+(cx-140)+'" y1="'+(y+16)+'" x2="'+(cx+140)+'" y2="'+(y+16)+'" stroke="rgba(30,37,48,0.25)"/>';
y+=52;
if(viewing){
var bh2=L.two?48:74;
s2+='<g transform="rotate(-0.3 '+cx+' '+(y+bh2/2)+')"><rect x="'+mx+'" y="'+y+'" width="'+cw+'" height="'+bh2+'" rx="6" fill="#E4F0E7" stroke="rgba(30,37,48,0.2)"/>';
if(L.two)s2+='<text x="'+(mx+22)+'" y="'+(y+31)+'" font-family="DM Mono" '+fz('m',18,1,null)+' fill="#236238">VIEWING PAST ASSESSMENT \u00B7 '+escS(viewing.dateStr||'')+'</text></g>';
else s2+='<text x="'+(mx+22)+'" y="'+(y+30)+'" font-family="DM Mono" '+fz('m',18,1,null)+' fill="#236238">VIEWING PAST ASSESSMENT</text><text x="'+(mx+22)+'" y="'+(y+58)+'" font-family="DM Mono" '+fz('m',18,1,null)+' fill="#236238">\u00B7 '+escS(viewing.dateStr||'')+'</text></g>';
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
return {dm:dm,label:label,lines:wrapText(ASSESS_NARR[dm.id][idx],colW-36,99,TB,0),head:nHead(dm,label)}});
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
var tipsW=tips.map(function(t2){return wrapText(t2,cw-52,99,TB,0)});
var tipH=0;tipsW.forEach(function(Ls,ti){tipH+=Ls.length*TTL;if(ti<tipsW.length-1)tipH+=16});
var gH=76+tipH+(PH?6:26);
s2+='<g transform="rotate(-0.3 '+cx+' '+(y+gH/2)+')"><g filter="url(#cardsh)">'+bdCardRect(mx,y,cw,gH,V.white,false)+'</g>'+railBar(mx,y,cw,V.goldT);
s2+='<text x="'+(mx+22)+'" y="'+(y+42)+'" font-family="Cormorant Garamond" '+fz('s',18,2.4,'500')+' fill="'+V.goldT+'">WHAT THIS MEANS IN PRACTICE</text>';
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
function bdPageTab(id,x,y,label,w,h,fs){
w=w||190;h=h||34;fs=fs||10.5;
return '<g id="'+id+'" class="bd-click bd-flat" style="cursor:pointer"><g transform="rotate('+(-0.6*V.rotM)+' '+(x+w/2)+' '+(y+h/2)+')"><g filter="url(#cardsh)"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+(V.rail?h/2:0)+'" fill="'+V.pull+'" stroke="'+(V.rail?'rgba(30,37,48,0.18)':INK)+'" stroke-width="0.9"/></g><text x="'+(x+w/2)+'" y="'+(y+h*0.65)+'" font-family="DM Mono" font-size="'+fs+'" letter-spacing="1.8" text-anchor="middle" fill="'+INK+'">'+label+'</text></g></g>'}
/* ── Dashboard: the practice panel (original component set) ── */

function bdRenderAssess(){
var shell=document.getElementById('boardShell');if(!shell)return;
var _at=boardTier();
var _astg=document.getElementById('boardStage');if(_astg)_astg.classList.toggle('tier-narrow',_at==='narrow');
shell.innerHTML=_at==='wide'?buildAssessSVG(bdAssessState()):buildAssessCompactSVG(bdAssessState(),_at);
function on(id,fn){var e=document.getElementById(id);if(e)e.addEventListener('click',fn)}
on('assessBegin',function(){assessStep=1;if(!data.assessment)data.assessment={answers:{},scores:{},completedAt:null};bdRenderAssess()});
if(assessQTimer){clearInterval(assessQTimer);assessQTimer=null}
if(assessStep>=1&&assessStep<=10&&document.getElementById('qTimerTx')){var qtRemain=15;
assessQTimer=setInterval(function(){var el=document.getElementById('qTimerTx');
if(!el){clearInterval(assessQTimer);assessQTimer=null;return} /* self-clearing: the element leaves with the page; the tick never touches the store (render-path write-storm law) */
qtRemain--;if(qtRemain>0){el.textContent='0:'+(qtRemain<10?'0':'')+qtRemain}
else{clearInterval(assessQTimer);assessQTimer=null;el.style.display='none';var ng=document.getElementById('qNudge');if(ng)ng.style.display=''}},1000);}
on('assessPrev',function(){assessStep=Math.max(1,assessStep-1);bdRenderAssess()});
on('assessRetake',function(){assessHistIdx=null;assessStep=1;data.assessment={answers:{},scores:{},completedAt:null};saveData();bdRenderAssess()});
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
if(d.resolved)res.push(d);else if(f.theCall)dec.push(d);
if(f.theCall){var a=f.verdictAt?Math.round((f.verdictAt-d.createdAt)/86400000):daysSince(d.createdAt);if(a)days.push(a)}});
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
if(f.instinctTrust)playbook.push({num:(playbook.length+1<10?'0':'')+(playbook.length+1),title:truncTitle(d.title,32),dateStr:fmt(d.createdAt),text:f.instinctTrust,idx:d.id})});
var byRecency=data.decisions.slice().sort(function(a,b){return daysSince(a.createdAt)-daysSince(b.createdAt)}).slice(0,4);
var acts=byRecency.map(function(d){var f=d.flow||{};var phrase='Filed Case Closed';
if(!d.resolved){if(f.theCall)phrase='Awaiting look back';else{var last=null;CARDS.forEach(function(c){if(f[c.key])last=c.label});phrase=last?bdTitleCase(last)+' filed':'File opened'}}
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
return {idx:d.id,title:d.title,cat:d.category,catCol:catColor(d)||V.goldT,resolved:!!d.resolved,verdict:f.verdict||'',
dateStr:fmt(d.createdAt)+' \u00B7 '+daysSince(d.createdAt)+'d',done:dashSectionsDone(d),total:8,nudge:nudgeMap[d.id]||null}});
return {opened:data.decisions.length,closed:res.length,awaiting:dec.length,
avgDays:days.length?Math.round(days.reduce(function(a,b){return a+b},0)/days.length):0,
cta:false,self:hasAssess?assess.scores:null,revealed:(data.profile&&data.profile.scores)||null, /* ruled 29 Jul: the revealed slab paints from the AI assessment; no mechanical scorer */
profile:profile,playbook:playbook,acts:acts,loops:loops,rows:rows};
}
function buildDashboardSVG(m){
var segs=[];var y=96;
function label(txt,yy){return '<text x="100" y="'+yy+'" font-family="DM Mono" font-size="10.5" letter-spacing="2" fill="'+INK+'">'+txt+'</text>'}
var s2='';
s2+='<text x="750" y="60" font-family="Cormorant Garamond" font-size="30" letter-spacing="5" text-anchor="middle" fill="'+INK+'">YOUR ETHICAL PROFILE</text><line x1="540" y1="76" x2="960" y2="76" stroke="rgba(30,37,48,0.25)"/>';
if(m.cta){
s2+='<g transform="rotate(-0.3 750 '+(y+40)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(100,y,1300,80,V.white,false)+'</g>'+railBarV(100,y,80,V.goldT,4);
s2+='<text x="130" y="'+(y+34)+'" font-family="Cormorant Garamond" font-size="17" fill="'+INK+'">Discover your ethical style</text>';
s2+='<text x="130" y="'+(y+56)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'">Take the assessment to map your style and identify the question that will help you most in real situations.</text></g>';
s2+='<g id="ctaAssess" class="bd-click"><g transform="rotate(-0.3 1245 '+(y+40)+')"><g filter="url(#cardsh)"><rect x="1110" y="'+(y+21)+'" width="250" height="38" rx="19" fill="'+V.goldT+'"/></g><text x="1235" y="'+(y+46)+'" font-family="DM Mono" font-size="15" letter-spacing="1" text-anchor="middle" fill="#FFFFFF">TAKE THE ASSESSMENT</text></g></g>';
y+=110;}
var tiles=[[String(m.opened),'ETHICS CASES OPENED',V.p1],[String(m.closed),'LOOPS CLOSED',V.green],[String(m.avgDays),'AVG DAYS TO VERDICT',V.goldT],[String(m.awaiting),'AWAITING LOOK BACK',V.red]];
tiles.forEach(function(t,i){var tx=90+i*350,ty=y;
s2+='<g transform="rotate('+((i%2?0.5:-0.4)*V.rotM)+' '+(tx+150)+' '+(ty+70)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(tx,ty,300,140,V.white,false)+'</g>'+railBar(tx,ty,300,t[2]);
s2+='<text x="'+(tx+150)+'" y="'+(ty+90)+'" font-family="Cormorant Garamond" font-size="64" text-anchor="middle" fill="'+INK+'">'+t[0]+'</text>';
s2+='<text x="'+(tx+150)+'" y="'+(ty+120)+'" font-family="DM Mono" font-size="18" letter-spacing="1.4" text-anchor="middle" fill="'+INK+'">'+t[1]+'</text></g>';
s2+=pin(tx+150,ty+8,t[2],false)});
y+=204;
if(m.self){ /* ruled 29 Jul: the comparison section anchors on the self-assessment; the revealed side carries its own generate-first message when the AI assessment is absent */
s2+='<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-size="21" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+INK+'">HOW YOU SEE YOURSELF VS. HOW YOU ACTUALLY DECIDE</text>';
s2+='<text x="750" y="'+(y+26)+'" font-family="Cormorant Garamond" font-size="21" text-anchor="middle" fill="'+INK+'">Your self-assessment on the left. Your revealed patterns from actual situations on the right.</text>';
var ry=y+46;
[[100,'SELF-PERCEIVED',m.self,V.goldT,'rgba(201,154,46,0.14)'],[770,'REVEALED IN PRACTICE',m.revealed,V.green,'rgba(27,107,90,0.12)']].forEach(function(cfg,i){
s2+='<g transform="rotate('+((i?0.4:-0.4)*V.rotM)+' '+(cfg[0]+315)+' '+(ry+215)+')" >'+'<g filter="url(#cardsh)">'+bdCardRect(cfg[0],ry,630,430,V.white,false)+'</g>'+railBar(cfg[0],ry,630,cfg[3]);
s2+='<text x="'+(cfg[0]+315)+'" y="'+(ry+36)+'" font-family="Cormorant Garamond" font-size="20" font-weight="500" letter-spacing="1.5" text-anchor="middle" fill="'+cfg[3]+'">'+cfg[1]+'</text>';
if(cfg[2])s2+=bdSignature(cfg[0]+285,ry+235,440,332,cfg[2],[],cfg[3],1.4); /* ruled July 29: ghosts are opt-in on the Assess page; the dashboard summary slabs run clean */
else s2+='<text x="'+(cfg[0]+285)+'" y="'+(ry+235)+'" font-family="Cormorant Garamond" font-style="italic" font-size="19" text-anchor="middle" fill="'+INK+'" opacity="0.6">Your AI guide will generate results based on your answers</text><text x="'+(cfg[0]+285)+'" y="'+(ry+263)+'" font-family="Cormorant Garamond" font-style="italic" font-size="19" text-anchor="middle" fill="'+INK+'" opacity="0.6">when it is next connected.</text>';
s2+='</g>'+pin(cfg[0]+315,ry+7,cfg[3],false)});
y=ry+430+40;}
if(m.profile){
s2+='<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-size="25" font-weight="500" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">WRITTEN PROFILE</text>';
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
y=mby+44;}
if(m.playbook.length){
s2+='<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-size="25" font-weight="500" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">YOUR PLAYBOOK</text>';
s2+='<text x="750" y="'+(y+26)+'" font-family="Cormorant Garamond" font-size="21" text-anchor="middle" fill="'+INK+'">Every lesson you\u2019ve written to yourself in a closed case \u2014 your personal ethics manual.</text>';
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
s2+='<g transform="rotate(-5 '+(fx+70)+' '+(fy+101)+')" opacity="0.9"><rect x="'+(fx+12)+'" y="'+(fy+90)+'" width="94" height="22" rx="5" fill="none" stroke="'+V.red+'" stroke-width="1.6"/><text x="'+(fx+70)+'" y="'+(fy+105)+'" font-family="DM Mono" font-size="8" letter-spacing="0.8" text-anchor="middle" fill="'+V.red+'">CASE CLOSED</text></g>';
s2+='<text x="'+(fx+178)+'" y="'+(fy+111)+'" font-family="DM Mono" font-size="8.5" text-anchor="end" fill="'+INK+'" opacity="0.6">'+escS(lp.mon)+'</text>';
s2+='</g></g>'});
s2+=pin(lx+lw/2,ly+7,V.green,false);
y+=ah+34;
/* all decisions */
s2+='<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-size="25" font-weight="500" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">ALL SITUATIONS</text>';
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
if(r.resolved&&r.verdict)s2+='<text x="'+tgx+'" y="'+(ry3+24)+'" font-family="DM Mono" font-size="15" letter-spacing="1" fill="'+(r.verdict==='stick'?V.green:r.verdict==='adjust'?V.goldT:V.red)+'">'+(r.verdict==='stick'?'INSTINCT HELD':r.verdict==='adjust'?'INSTINCT ADJUSTED':'INSTINCT DROPPED')+'</text>'; /* the verdict chip (Paul's ruling, 29 Jul): the retired chip's successor names the outcome */
if(r.nudge)s2+='<text x="132" y="'+(ry3+52)+'" font-family="DM Mono" font-size="15" letter-spacing="0.8" fill="'+r.nudge.color+'">'+r.nudge.icon+'  '+escS(r.nudge.btn.toUpperCase())+'</text>';
else s2+='<text x="132" y="'+(ry3+52)+'" font-family="Cormorant Garamond" font-size="20" fill="'+INK+'" opacity="0.85">'+(r.resolved?'Case Closed':'in the works')+'</text>';
s2+='<text x="1160" y="'+(ry3+24)+'" font-family="DM Mono" font-size="15" text-anchor="end" fill="'+INK+'" opacity="0.85">'+escS(r.dateStr)+'</text>';
s2+='<line x1="1190" y1="'+(ry3+20)+'" x2="1330" y2="'+(ry3+20)+'" stroke="rgba(30,37,48,0.12)" stroke-width="5" stroke-linecap="round"/>';
s2+='<line x1="1190" y1="'+(ry3+20)+'" x2="'+(1190+140*r.done/r.total)+'" y2="'+(ry3+20)+'" stroke="'+(r.catCol)+'" stroke-width="5" stroke-linecap="round"/>';
s2+='<text x="1388" y="'+(ry3+24)+'" font-family="DM Mono" font-size="15" text-anchor="end" fill="'+INK+'">'+r.done+'/'+r.total+'</text>';
s2+='</g>'});
y=dy0+dH+30;

var Ht=y+30;
var s='<svg viewBox="0 0 1500 '+Ht+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(1500,Ht)+s2;
return s+'</svg>'}
function buildDashboardCompactSVG(m,t){
var L=t==='mid'?{vb:900,mx:60,cw:780,tw:380,tgx:20,th:150,num:60,desc:18,dls:1.5,lab:20,sub:18,meta:18,body:18,rfs:1.4,rr:190,rh:560,lift:false,pitch:88,fcols:3}
:{vb:440,mx:20,cw:400,tw:206,tgx:10,th:120,num:44,desc:18,dls:0.6,lab:20,sub:18,meta:18,body:18,rfs:1.25,rr:110,rh:380,lift:true,pitch:100,fcols:2};
var cx=L.vb/2,y=70,s2='';
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+(t==='mid'?26:22)+'" letter-spacing="4" text-anchor="middle" fill="'+INK+'">YOUR ETHICAL PROFILE</text><line x1="'+(cx-140)+'" y1="'+(y+14)+'" x2="'+(cx+140)+'" y2="'+(y+14)+'" stroke="rgba(30,37,48,0.25)"/>';
y+=52;
if(m.cta){
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,y,L.cw,120,V.white,false)+'</g>'+railBarV(L.mx,y,120,V.goldT,4);
s2+='<text x="'+(L.mx+22)+'" y="'+(y+32)+'" font-family="Cormorant Garamond" font-size="19" fill="'+INK+'">Discover your ethical style</text>';
wrapText('Take the assessment to map your style and identify the question that will help you most in real situations.',L.cw-44,3,L.body,0).forEach(function(ln,i){s2+='<text x="'+(L.mx+22)+'" y="'+(y+56+i*23)+'" font-family="Helvetica Neue,Arial" font-size="'+L.body+'" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+='<g id="ctaAssess" class="bd-click"><g filter="url(#cardsh)"><rect x="'+(L.mx+L.cw-206)+'" y="'+(y+80)+'" width="190" height="30" rx="15" fill="'+V.goldT+'"/></g><text x="'+(L.mx+L.cw-111)+'" y="'+(y+100)+'" font-family="DM Mono" font-size="11" letter-spacing="1" text-anchor="middle" fill="#FFFFFF">TAKE THE ASSESSMENT</text></g>';
y+=150;}
var tiles=[[String(m.opened),'ETHICS CASES OPENED',V.p1],[String(m.closed),'LOOPS CLOSED',V.green],[String(m.avgDays),'AVG DAYS TO VERDICT',V.goldT],[String(m.awaiting),'AWAITING LOOK BACK',V.red]];
var tx0=(L.vb-2*L.tw-L.tgx)/2;
tiles.forEach(function(tl,i){var tx=tx0+(i%2)*(L.tw+L.tgx),ty=y+Math.floor(i/2)*(L.th+14);
s2+='<g transform="rotate('+((i%2?0.4:-0.4))+' '+(tx+L.tw/2)+' '+(ty+L.th/2)+')"><g filter="url(#cardsh)">'+bdCardRect(tx,ty,L.tw,L.th,V.white,false)+'</g>'+railBar(tx,ty,L.tw,tl[2]);
s2+='<text x="'+(tx+L.tw/2)+'" y="'+(ty+L.th*0.56)+'" font-family="Cormorant Garamond" font-size="'+L.num+'" text-anchor="middle" fill="'+INK+'">'+tl[0]+'</text>';
var lfs=L.desc,lls=L.dls,lw=textW(tl[1],lfs,1,lls);
if(lw>L.tw-20){var sc=(L.tw-20)/lw;lfs=Math.max(11,Math.round(lfs*sc*10)/10);lls=Math.round(lls*sc*10)/10;}
s2+='<text x="'+(tx+L.tw/2)+'" y="'+(ty+L.th-18)+'" font-family="DM Mono" font-size="'+lfs+'" letter-spacing="'+lls+'" text-anchor="middle" fill="'+INK+'" opacity="0.8">'+tl[1]+'</text></g>';
s2+=pin(tx+L.tw/2,ty+8,tl[2],false)});
y+=2*L.th+14+50;
if(m.self){ /* ruled 29 Jul: the comparison section anchors on the self-assessment; the revealed side carries its own generate-first message when the AI assessment is absent */
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="1.5" text-anchor="middle" fill="'+INK+'">HOW YOU SEE YOURSELF</text>';
s2+='<text x="'+cx+'" y="'+(y+L.lab+8)+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="1.5" text-anchor="middle" fill="'+INK+'">VS. HOW YOU ACTUALLY DECIDE</text>';
y+=2*(L.lab+8)+16;
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="21" text-anchor="middle" fill="'+INK+'">Self-assessment first, revealed patterns beneath.</text>';
y+=26;
[['SELF-PERCEIVED',m.self,V.goldT,'rgba(201,154,46,0.14)'],['REVEALED IN PRACTICE',m.revealed,V.green,'rgba(27,107,90,0.12)']].forEach(function(cfg){
s2+='<g filter="url(#cardsh)">'+bdCardRect(L.mx,y,L.cw,L.rh+96,V.white,false)+'</g>'+railBar(L.mx,y,L.cw,cfg[2]);
s2+='<text x="'+cx+'" y="'+(y+34)+'" font-family="Cormorant Garamond" font-size="'+L.meta+'" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+cfg[2]+'">'+cfg[0]+'</text>';
if(cfg[1])s2+=bdSignature(t==='mid'?cx-60:cx,y+(L.rh+96)/2+26,t==='mid'?Math.min(L.cw-230,480):L.cw-44,2*(L.rr+34)+96,cfg[1],[],cfg[2],L.rfs,t==='mid'?0:13); /* phone (1 Dec 2026): the slab was 170u wide, offset left, and its pole names collided; it now spans the card like the Assess results chart */ /* ruled July 29: dashboard slabs run clean */
else{var phL=wrapText('Your AI guide will generate results based on your answers when it is next connected.',L.cw-60,4,18,0),phY=y+(L.rh+96)/2+20-(phL.length-1)*12;phL.forEach(function(ln,li){s2+='<text x="'+cx+'" y="'+(phY+li*24)+'" font-family="Cormorant Garamond" font-style="italic" font-size="18" text-anchor="middle" fill="'+INK+'" opacity="0.6">'+escS(ln)+'</text>'})} /* phone (1 Dec 2026): one line ran past the card; wrapped and centred */
s2+=pin(cx,y+7,cfg[2],false);
y+=L.rh+96+26});
y+=24;}
if(m.profile){
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+INK+'">WRITTEN PROFILE</text>';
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
y=cyp+30;}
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
s2+='<g transform="rotate(-5 '+(fx+70)+' '+(fy+101)+')" opacity="0.9"><rect x="'+(fx+12)+'" y="'+(fy+90)+'" width="94" height="22" rx="5" fill="none" stroke="'+V.red+'" stroke-width="1.6"/><text x="'+(fx+70)+'" y="'+(fy+105)+'" font-family="DM Mono" font-size="8" letter-spacing="0.8" text-anchor="middle" fill="'+V.red+'">CASE CLOSED</text></g>';
s2+='<text x="'+(fx+178)+'" y="'+(fy+111)+'" font-family="DM Mono" font-size="8.5" text-anchor="end" fill="'+INK+'" opacity="0.6">'+escS(lp.mon)+'</text>';
s2+='</g></g>'});
wrapText('Every closed file adds a lesson to your Playbook.',L.cw-44,2,21,2).forEach(function(ln,li){s2+='<text x="'+(L.mx+22)+'" y="'+(y+lh-34+li*22)+'" font-family="Cormorant Garamond" font-size="21" fill="'+INK+'">'+escS(ln)+'</text>'});
s2+=pin(cx,y+7,V.green,false);
y+=lh+34;
s2+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-size="'+L.lab+'" font-weight="500" letter-spacing="2" text-anchor="middle" fill="'+INK+'">ALL SITUATIONS</text>';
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
if(r.resolved&&r.verdict)s2+='<text x="'+tgx+'" y="'+(ry3+47.5)+'" font-family="DM Mono" font-size="10" letter-spacing="1" fill="'+(r.verdict==='stick'?V.green:r.verdict==='adjust'?V.goldT:V.red)+'">'+(r.verdict==='stick'?'INSTINCT HELD':r.verdict==='adjust'?'INSTINCT ADJUSTED':'INSTINCT DROPPED')+'</text>';
var bly=ry3+(t==='mid'?66:72);
if(r.nudge)s2+='<text x="'+(L.mx+26)+'" y="'+bly+'" font-family="DM Mono" font-size="'+(L.meta-2)+'" letter-spacing="0.8" fill="'+r.nudge.color+'">'+r.nudge.icon+'  '+escS(r.nudge.btn.toUpperCase())+'</text>';
else s2+='<text x="'+(L.mx+26)+'" y="'+bly+'" font-family="Cormorant Garamond" font-size="20" fill="'+INK+'" opacity="0.85">'+(r.resolved?'Case Closed':'in the works')+'</text>';
s2+='<text x="'+(L.mx+L.cw-24)+'" y="'+(ry3+24)+'" font-family="DM Mono" font-size="'+(L.meta-2)+'" text-anchor="end" fill="'+INK+'" opacity="0.75">'+escS(r.dateStr)+'</text>';
var bx1=L.mx+L.cw-164,bx2=L.mx+L.cw-64;
s2+='<line x1="'+bx1+'" y1="'+(bly-4)+'" x2="'+bx2+'" y2="'+(bly-4)+'" stroke="rgba(30,37,48,0.12)" stroke-width="5" stroke-linecap="round"/>';
s2+='<line x1="'+bx1+'" y1="'+(bly-4)+'" x2="'+(bx1+(bx2-bx1)*r.done/r.total)+'" y2="'+(bly-4)+'" stroke="'+(r.catCol)+'" stroke-width="5" stroke-linecap="round"/>';
s2+='<text x="'+(L.mx+L.cw-24)+'" y="'+bly+'" font-family="DM Mono" font-size="'+(L.meta-2)+'" text-anchor="end" fill="'+INK+'">'+r.done+'/'+r.total+'</text>';
s2+='</g>'});
y=dy0+dH+40;
var Ht2=y+20;
return '<svg viewBox="0 0 '+L.vb+' '+Ht2+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(L.vb,Ht2)+s2+'</svg>'}








function bdRenderDash(){
var shell=document.getElementById('boardShell');if(!shell)return;
var _dt=boardTier();bdStageClasses();
shell.innerHTML=_dt==='wide'?buildDashboardSVG(bdDashModel()):buildDashboardCompactSVG(bdDashModel(),_dt);
['act','loop','dr'].forEach(function(pf){shell.querySelectorAll('[id^="'+pf+'-"]').forEach(function(el){
el.addEventListener('click',function(){var id=el.getAttribute('data-idx');if(id)go('detail',id)})})});
}

// ============================================================
// MODALS
// ============================================================

function boardTier(){if(typeof window!=='undefined'&&window.__forceTier)return window.__forceTier;
var iw=(typeof window!=='undefined'&&window.innerWidth)||1500;
var z=appZoom||1;
if(typeof currentPage!=='undefined'&&currentPage==='detail'){
/* R2: surfaces beside drawers use pure monotone window thresholds */
return iw>=1320*z?'wide':(iw>=716*z?'mid':'narrow');}
var lay=Math.min((iw-40)/z,iw>=1560?1472:1280);
var vis=lay*z;
return vis>=1170?'wide':(vis>=700?'mid':'narrow')}
var __lastTier=null,__lastStack=null;
if(typeof window!=='undefined')window.addEventListener('resize',function(){
var t=boardTier();var stk=window.innerWidth<=1080;
if(t===__lastTier&&stk===__lastStack)return; /* R3: fluid boundary re-render, no debounce */
__lastTier=t;__lastStack=stk;
if(currentPage==='dashboard')bdRenderDash();
else if(currentPage==='detail')renderBoard();
else if(currentPage==='assess')bdRenderAssess();
else if(currentPage==='lab')bdRenderFiles()});
function bdStageClasses(){var st=document.getElementById('boardStage');if(!st)return;
var t=boardTier();__lastTier=t;__lastStack=window.innerWidth<=1080;
st.classList.toggle('no-drawers',window.innerWidth<=1080); /* R10 */
st.classList.toggle('tier-narrow',t==='narrow');}
var BD_VIDEOS={"p1": "The Ethics Engine - PART I THE SITUATION.mp4", "p2": "The Ethics Engine -PART II THE FOUR LENSES.mp4", "p3": "The Ethics Engine - PART III THE CALL.mp4"}; /* per-part board videos (authored; stale not-yet note removed per Paul, 29 Jul) */
var SECTIONS={
situation:{n:1,title:'The Situation',sub:'Name the situation and name your instinct',qs:[{key:'description',dec:true,label:'What is the situation?',ph:'A colleague asked me to\u2026'},{key:'instinct',label:'Your instinct: What do you <em>want</em> to do?',ph:'Honestly, I want to\u2026'}]},
stake:{n:2,title:'Your Stake',sub:'What the instinct does for you',qs:[{key:'stake',label:'If you follow your instinct, what do you get?',ph:'What\u2019s in it for me is\u2026'}]},
people:{n:3,title:'The People',sub:'Who it lands on',qs:[{key:'chair',label:'Take the person this lands on hardest. Tell the story from their perspective.',ph:'From where they\u2019re sitting\u2026',
hint:'This step isn\u2019t about finding the kindest answer \u2014 it\u2019s a forcing mechanism. Your instinct was formed from where you sit; telling the story from someone else\u2019s seat is how you catch what it can\u2019t see.'},{key:'others',label:'Who else does this affect?',ph:'It also touches\u2026',
hint:'Weighing total outcomes across everyone affected is a serious way to do ethics \u2014 but it isn\u2019t what we\u2019re doing in this step. Here you\u2019re widening your field of view, not running a calculation. Name them specifically: individuals, a team, a hundred customers each touched a little.'}]}, /* People hints (Paul's ruling, 29 Jul, UAT round): the forcing function named; the utilitarian position acknowledged and redirected; groups licensed as entries */
principle:{n:4,title:'The Principle',sub:'The rule your instinct implies',qs:[{key:'principle',label:'If this became your rule, and you always decided this way, would it still look right?',ph:'If everyone decided this way\u2026'}]},
identity:{n:5,title:'Who This Makes You',sub:'The person your call reveals',qs:[{key:'identity',label:'Would you tell the person whose respect you most want?',ph:'If I told them\u2026'}]},
caseagainst:{n:6,title:'The Case Against',sub:'The strongest argument that you\u2019re wrong',snap:['instinct'],qs:[{key:'caseAgainst',label:'Make the strongest case against it.',ph:'The real problem with what I want to do is\u2026'}]},
verdict:{n:7,title:'The Verdict',sub:'Does the instinct survive?',snap:['caseAgainst'],qs:[{key:'verdict',type:'choice',label:'Your instinct: Where did you end up?',ph:''},{key:'betterPath',label:'What is the better path?',ph:'The better path is\u2026'},{key:'theCall',label:'The call: What will you actually do?',ph:'I\u2019m going to\u2026'}]},
lookback:{n:8,title:'The Look Back',sub:'Come back after it plays out',snap:['instinct','theCall'],qs:[{key:'whatHappened',label:'What happened?',ph:'In the end I\u2026'},{key:'instinctTrust',label:'Did your instinct deserve the trust you gave it?',ph:'Looking back, my instinct\u2026',
hint:'Give your verdict in a form you can carry forward \u2014 name the kind of situation, how far your instinct deserved your trust, and, if applicable, what was throwing it off: \u201CMy instinct didn\u2019t serve me in this situation because it was skewed by X. In future, I should Y.\u201D'}]} /* the hint slot: playbook entries written as portable principles (July 28 ruling; EE copy ruled by Paul, 28 Jul) */
};
var CARDS=[
{key:'description',sec:'situation',letter:'A',label:'THE SITUATION',x:96,y:300,w:205,h:132,rot:-1.2,stockK:'s1',headK:'p1',ruled:true},
{key:'instinct',sec:'situation',letter:'B',label:'YOUR INSTINCT',x:96,y:492,w:205,h:168,rot:1.3,voice:true,stockK:'s1',headK:'p1',hub:true},
{key:'stake',sec:'stake',letter:'C',label:'YOUR STAKE',x:540,y:282,w:210,h:140,rot:-1.1,stockK:'s2',headK:'p2'},
{key:'chair',sec:'people',letter:'D',label:'THE PERSON',x:540,y:462,w:210,h:140,rot:0.9,stockK:'s2',headK:'p2'},
{key:'others',sec:'people',letter:'E',label:'WHO ELSE',x:592,y:578,w:186,h:116,rot:1.6,clip:true,stockK:'s2',headK:'p2'},
{key:'principle',sec:'principle',letter:'F',label:'THE PRINCIPLE',x:540,y:736,w:210,h:140,rot:1.2,stockK:'s2',headK:'p2'},
{key:'identity',sec:'identity',letter:'G',label:'WHO THIS MAKES YOU',x:540,y:916,w:210,h:140,rot:-1.0,stockK:'s2',headK:'p2'},
{key:'caseAgainst',sec:'caseagainst',letter:'H',label:'THE CASE AGAINST',x:880,y:570,w:215,h:170,rot:1.1,stockK:'s2',headK:'red',tag:'AGAINST'},
{key:'verdict',sec:'verdict',letter:'I',label:'THE VERDICT',x:1244,y:282,w:205,h:140,rot:-0.8,stockK:'s3',headK:'p3'},
{key:'betterPath',sec:'verdict',letter:'J',label:'THE BETTER PATH',x:1244,y:482,w:205,h:120,rot:0.7,stockK:'s3',headK:'p3'},
{key:'theCall',sec:'verdict',letter:'K',label:'THE CALL',x:1244,y:662,w:205,h:140,rot:-0.5,voice:true,stockK:'s3',headK:'p3'},
{key:'whatHappened',sec:'lookback',letter:'L',label:'WHAT HAPPENED',x:800,y:1080,w:215,h:140,rot:0.8,stockK:'s3',headK:'p3'},
{key:'instinctTrust',sec:'lookback',letter:'M',label:'THE TRUST TEST',x:1084,y:1080,w:205,h:140,rot:-1.0,stockK:'s3',headK:'p3'}
];
var PATH_SEQ=[['description','instinct'],['instinct','stake'],['stake','chair'],['chair','others'],['others','principle'],['principle','identity'],['identity','caseAgainst'],['caseAgainst','verdict'],['verdict','betterPath'],['betterPath','theCall'],['theCall','whatHappened'],['whatHappened','instinctTrust']];
var THREAD_ROUTES={};
function buildThreadRoutes(){
THREAD_ROUTES={};
function rt(t){return THREAD_ROUTES[t[0]+'>'+t[1]]=THREAD_ROUTES[t[0]+'>'+t[1]]||{so:0,to:0,lane:0}}
var outs={},ins={},groups={};
PATH_SEQ.forEach(function(t){var ca=cardByKey(t[0]),cb=cardByKey(t[1]);if(!ca||!cb)return;
(outs[t[0]]=outs[t[0]]||[]).push(t);(ins[t[1]]=ins[t[1]]||[]).push(t);
if(cb.x>=ca.x+ca.w-10){var gk='R'+ca.x+'-'+cb.x;(groups[gk]=groups[gk]||[]).push(t);}});
function spread(list,midOf,span){list.sort(function(p,q){return midOf(p)-midOf(q)});
var n=list.length,step=Math.min(26,(span-24)/Math.max(n,1));
return list.map(function(t,i){return (i-(n-1)/2)*step})}
Object.keys(outs).forEach(function(k){var ca=cardByKey(k);if(!ca)return;var l=outs[k];
var offs=spread(l,function(p){var B=cardByKey(p[1]);return B.y+B.h/2},Math.min(ca.h,ca.w));
l.forEach(function(t,i){rt(t).so=offs[i]})});
Object.keys(ins).forEach(function(k){var cb=cardByKey(k);if(!cb)return;var l=ins[k];
var offs=spread(l,function(p){var A=cardByKey(p[0]);return A.y+A.h/2},Math.min(cb.h,cb.w));
l.forEach(function(t,i){rt(t).to=offs[i]})});
Object.keys(groups).forEach(function(gk){var l=groups[gk];
l.sort(function(p,q){return cardByKey(p[0]).y-cardByKey(q[0]).y});
var n=l.length;
l.forEach(function(t,i){rt(t).lane=(i-(n-1)/2)*16})});
}
buildThreadRoutes();
applyVibe(); /* boot: wire part colors + card paper stocks (runs after CARDS/BD_PARTS) */
var focusSec=null,focusQ=0,openedKey=null,carIdx=0,specOpen=false;
var drawerOpen={};
var bdD=null,currentSec=null,currentSecOwner=null,pendingAnim=[];
var bdIntroShow=false;
/* Focus-card panel state (July 28 ruling): the part video and the step Method
   carousel are MUTUALLY EXCLUSIVE \u2014 one open at most. Per signed-in session,
   the FIRST card opened in each part defaults to the video (Method closed);
   every other card in that part defaults to the Method (video closed).
   Closing the video auto-opens the Method; closing the Method leaves both
   closed (workspace clear). Seen-parts live beside the session prefs
   ('ee-vidseen'), cleared at sign-out \u2014 the same session class as
   'ee-vidcollapse' (DL \u00a7VIII-15). */
var focusPanel=null;
var vidSeen=(function(){try{return JSON.parse(Store.getPref('vidseen','{}'))||{}}catch(e){return {}}})();
function cardByKey(k){for(var i=0;i<CARDS.length;i++)if(CARDS[i].key===k)return CARDS[i];return null}
function pinPt(c){return[c.x+c.w/2,c.y+8]}
function headerCard(){var x=548,y=44,w=404,hh=78;
var h='<g transform="rotate('+(-0.5*V.rotM)+' '+(x+w/2)+' '+(y+hh/2)+')"><g filter="url(#cardsh)">';
h+=bdCardRect(x,y,w,hh,V.white,false);
h+=railBar(x,y,w,GOLDT);
h+='</g><text x="'+(x+w/2)+'" y="'+(y+24)+'" font-family="DM Mono" font-size="9.5" letter-spacing="2" text-anchor="middle" fill="'+INK+'" opacity="0.75">CONSCIENCE \u00B7 LEADERSHIP EDGE \u00B7 MODULE IV</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+51)+'" font-family="Cormorant Garamond" font-size="25" letter-spacing="6" text-anchor="middle" fill="'+INK+'">THE ETHICS BOARD</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+68)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.75">One situation, examined from the angles you\u2019d rather skip</text>';
h+='</g>';
if(V.tape)h+=tape(x+w/2-30,y-8,60,-1);else h+=pin(x+w/2,y+6,V.keypin,false);
return h}
function questionCard(title){var w=540,x=(W-w)/2,y=134,hh=56;
var h='<g transform="rotate('+(0.4*V.rotM)+' '+(x+w/2)+' '+(y+hh/2)+')"><g filter="url(#cardsh)">';
h+=bdCardRect(x,y,w,hh,V.white,false);
if(V.rail)h+=railBarV(x,y,hh,GOLDT,3.5);
else h+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+hh+'" fill="none" stroke="'+GOLDT+'" stroke-width="2.2" opacity="0.35"/>';
h+='</g><text x="'+(x+w/2)+'" y="'+(y+19)+'" font-family="DM Mono" font-size="9" letter-spacing="3" text-anchor="middle" fill="'+INK+'" opacity="0.65">THE SITUATION</text>';
h+='<text x="'+(x+w/2)+'" y="'+(y+43)+'" font-family="Cormorant Garamond" font-style="italic" font-size="22" text-anchor="middle" fill="'+INK+'">'+escS(title)+'</text>';
h+='</g>';
h+=pin(x+w/2,y+7,V.qpin,false);
return h}
function keyCard(){var x=60,y=1160,w=214,hh=80;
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
function exhibitCard(c,val,state){
if(c.key==='betterPath'&&bdD&&bdD.flow&&bdD.flow.verdict==='stick'){var cx=c.x+c.w/2;return '<g id="card-'+c.key+'"><g transform="rotate('+(0.4*V.rotM)+' '+cx+' '+(c.y+c.h/2)+')"><rect x="'+c.x+'" y="'+c.y+'" width="'+c.w+'" height="'+c.h+'" rx="'+(V.rail?6:0)+'" fill="'+(V.rail?'rgba(255,255,255,0.30)':'none')+'" stroke="'+INK+'" stroke-width="1" stroke-dasharray="5 5" opacity="0.45"/><text x="'+cx+'" y="'+(c.y+22)+'" font-family="DM Mono" font-size="10" letter-spacing="1.5" text-anchor="middle" fill="'+INK+'" opacity="0.6">'+c.label+'</text><text x="'+cx+'" y="'+(c.y+c.h/2+8)+'" font-family="Cormorant Garamond" font-style="italic" font-size="14" text-anchor="middle" fill="'+INK+'" opacity="0.7">not needed \u2014 the instinct held</text></g>'+pin(cx,c.y+5,V.ghostPin,false)+'</g>'}
var part=bdPartOf(c.sec),color=part.color;
var filled=!!val;
var isCur=state.current===c.sec;
var isAnim=state.anim&&state.anim.indexOf(c.key)>=0;
var g='<g id="card-'+c.key+'" class="bd-click'+(isAnim?' card-in':'')+'" data-sec="'+c.sec+'" data-key="'+c.key+'">';
g+='<rect x="'+(c.x-8)+'" y="'+(c.y-12)+'" width="'+(c.w+16)+'" height="'+(c.h+20)+'" fill="none" pointer-events="all"/>';g+='<g class="bd-lift">';g+='';
var cx=c.x+c.w/2;
if(!filled){
var locked=!isCur&&!state.done[c.sec];
g+='<g opacity="'+(locked?V.ghostOp:0.85)+'">';
g+='<rect x="'+c.x+'" y="'+c.y+'" width="'+c.w+'" height="'+c.h+'" rx="'+(V.cardRx||2)+'" fill="'+(isCur?(V.rail?'rgba(255,255,255,0.55)':'rgba(255,253,246,0.4)'):(V.rail?'rgba(255,255,255,0.30)':'none'))+'" stroke="'+INK+'" stroke-width="1.1" stroke-dasharray="5 5" opacity="'+(V.rail?0.85:0.65)+'"/>';
var gl=c.ghostLabel||c.label,glSmall=(c.w<=180||gl.length>20);
g+='<text x="'+cx+'" y="'+(c.y+c.h/2-2)+'" font-family="Cormorant Garamond" font-size="'+(glSmall?10.5:12.5)+'" font-weight="500" letter-spacing="'+(glSmall?1:1.8)+'" text-anchor="middle" fill="'+INK+'" opacity="0.7">'+gl+'</text>';
g+='<text x="'+cx+'" y="'+(c.y+c.h/2+16)+'" font-family="Cormorant Garamond" font-style="italic" font-size="12" text-anchor="middle" fill="'+INK+'" opacity="0.6">'+(locked?'opens when the path arrives':'to be filed \u2014 open the log')+'</text>';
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
g+=railBar(c.x,c.y,c.w,headCol);
g+='</g>'; /* R8: close the shadow group after the rail bar */
g+='<text x="'+(c.x+12)+'" y="'+(c.y+25)+'" font-family="Cormorant Garamond" font-size="'+(c.w<=180?11.5:13)+'" font-weight="500" letter-spacing="'+(c.w<=180?1:1.4)+'" fill="'+headCol+'">'+c.label+'</text>';
if(!V.rail)g+='<line x1="'+(c.x+12)+'" y1="'+(c.y+32)+'" x2="'+(c.x+c.w-12)+'" y2="'+(c.y+32)+'" stroke="'+headCol+'" stroke-width="0.8" opacity="0.6"/>';
else g+='<line x1="'+(c.x+12)+'" y1="'+(c.y+32)+'" x2="'+(c.x+c.w-12)+'" y2="'+(c.y+32)+'" stroke="rgba(30,37,48,0.12)" stroke-width="0.8"/>';
if(c.hub&&!state.vals.verdict)g+='<text x="'+(c.x+12)+'" y="'+(c.y+c.h-10)+'" font-family="DM Mono" font-size="7.5" letter-spacing="1.2" fill="'+REDI+'" opacity="0.8">UNDER REVIEW</text>';
bodyY=c.y+51;
}
if(c.ruled){for(var r=0;r<4;r++)g+='<line x1="'+(c.x+12)+'" y1="'+(bodyY+4+r*15)+'" x2="'+(c.x+c.w-12)+'" y2="'+(bodyY+4+r*15)+'" stroke="'+P1+'" stroke-width="0.6" opacity="0.28"/>'}
var lines,lineH;
if(c.voice){lines=wrapText(val,c.w-26,3,14.5,2);lineH=19;
lines.forEach(function(ln,i){g+='<text x="'+(c.x+13)+'" y="'+(bodyY+i*lineH)+'" font-family="Cormorant Garamond" font-style="italic" font-size="14.5" fill="'+INK+'">'+escS(ln)+'</text>'})}
else{var maxL=c.memo?6:Math.max(3,Math.floor((c.h-66)/15));lines=wrapText(val,c.w-26,maxL,10.5,0);lineH=15;
lines.forEach(function(ln,i){g+='<text x="'+(c.x+13)+'" y="'+(bodyY+i*lineH)+'" font-family="Helvetica Neue,Arial" font-size="10.5" fill="'+INK+'" opacity="0.88">'+escS(ln)+'</text>'})}
g+='<text x="'+(c.x+c.w-10)+'" y="'+(c.y+c.h-9)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="end" fill="'+INK+'" opacity="0.55">CARD '+c.letter+'</text>';
if(c.tag){if(V.rail)g+='<g><rect x="'+(c.x+c.w-66)+'" y="'+(c.y-6)+'" width="56" height="17" rx="8.5" fill="'+headCol+'"/><text x="'+(c.x+c.w-38)+'" y="'+(c.y+6)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="middle" fill="'+V.white+'">'+c.tag+'</text></g>';
else g+='<g transform="rotate(5 '+(c.x+c.w-38)+' '+(c.y+4)+')"><rect x="'+(c.x+c.w-66)+'" y="'+(c.y-6)+'" width="56" height="17" fill="'+headCol+'"/><text x="'+(c.x+c.w-38)+'" y="'+(c.y+6)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="middle" fill="'+V.white+'">'+c.tag+'</text></g>'}
if(c.verdict&&val){var vx=c.x+c.w-64,vy=c.y+44;
if(V.stamp==='single')g+='<g transform="rotate(-8 '+vx+' '+vy+')" opacity="1"><circle cx="'+vx+'" cy="'+vy+'" r="38" fill="none" stroke="'+REDI+'" stroke-width="2.5"/><text x="'+vx+'" y="'+(vy+4)+'" font-family="DM Mono" font-size="13.5" letter-spacing="2" text-anchor="middle" fill="'+REDI+'">DECIDED</text></g>';
else g+='<g transform="rotate(-12 '+vx+' '+vy+')" opacity="0.88"><circle cx="'+vx+'" cy="'+vy+'" r="40" fill="none" stroke="'+REDI+'" stroke-width="2.8"/><circle cx="'+vx+'" cy="'+vy+'" r="33" fill="none" stroke="'+REDI+'" stroke-width="1"/><text x="'+vx+'" y="'+(vy+4)+'" font-family="DM Mono" font-size="13.5" letter-spacing="2" text-anchor="middle" fill="'+REDI+'">DECIDED</text></g>'}
if(c.memo){g+='<text x="'+(c.x+13)+'" y="'+(c.y+c.h-9)+'" font-family="DM Mono" font-size="8" letter-spacing="1" fill="'+INK+'" opacity="0.5">LIVE AI IN MODULE \u00B7 SAMPLE</text>'}
g+='</g>';
g+=pin(cx,c.y+8,c.hub?V.qpin:color,false,isAnim);
if(c.clip&&filled)g+=paperclip(c.x+16,c.y-14,8);
g+='</g></g>';return g}
function endPt(card){return pinPt(card)}
function threadPath(a,b,taut){var pa=endPt(a),pb=endPt(b);
var dx=pb[0]-pa[0],dy=pb[1]-pa[1],dist=Math.hypot(dx,dy);
var mx=(pa[0]+pb[0])/2,my;
if(Math.abs(dx)<60){mx+=(mx>W/2?(taut?32:46):(taut?-32:-46));my=(pa[1]+pb[1])/2}
else{var flat=Math.abs(dy)<40;var sag=taut?Math.min(32,dist*0.075):(flat?Math.min(26,dist*0.09):Math.min(64,dist*0.15));my=Math.max(pa[1],pb[1])+sag}
return {d:'M '+pa[0]+','+pa[1]+' Q '+mx+','+my+' '+pb[0]+','+pb[1],pa:pa,pb:pb,c:[mx,my]}}
function threadSVG(t,cls,stroke,wd,op,dash,anim,taut){var a=cardByKey(t[0]),b=cardByKey(t[1]);
var tp=threadPath(a,b,taut);
var h='<path class="'+(anim?'thread-in ':'')+cls+'" d="'+tp.d+'" fill="none" stroke="'+stroke+'" stroke-width="'+wd+'" opacity="'+op+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
h+='<circle cx="'+tp.pa[0]+'" cy="'+tp.pa[1]+'" r="1.6" fill="'+stroke+'" opacity="'+V.knotOp+'"/><circle cx="'+tp.pb[0]+'" cy="'+tp.pb[1]+'" r="1.6" fill="'+stroke+'" opacity="'+V.knotOp+'"/>';
return h}
function chevronAt(tp){
var mx=0.25*tp.pa[0]+0.5*tp.c[0]+0.25*tp.pb[0],my=0.25*tp.pa[1]+0.5*tp.c[1]+0.25*tp.pb[1];
var ang=Math.atan2(tp.pb[1]-tp.pa[1],tp.pb[0]-tp.pa[0])*180/Math.PI;
return '<path class="t-chev" d="M -6,-4.5 L 6,0 L -6,4.5 Z" transform="translate('+mx+' '+my+') rotate('+ang+')" fill="'+V.thread+'" opacity="'+(V.tw.next[1]+0.05)+'"/>'}
function procLine(a,b,r){
r=r||{};var so=r.so||0,to=r.to||0,lane=r.lane||0;
var ax,ay,bx,by,d,dir,pts;
if(b.y>=a.y+a.h-10){ax=a.x+a.w/2+so;ay=a.y+a.h;bx=b.x+b.w/2+to;by=b.y;dir='down';}
else if(b.x>=a.x+a.w-10){ax=a.x+a.w;ay=a.y+a.h/2+so;bx=b.x;by=b.y+b.h/2+to;dir='right';}
else{ax=a.x+a.w/2+so;ay=a.y;bx=b.x+b.w/2+to;by=b.y+b.h;dir='up';}
var len=Math.abs(ax-bx)+Math.abs(ay-by);
if(len<=130){if(dir==='right'){ay=by;}else{ax=bx;}d='M '+ax+','+ay+' L '+bx+','+by;pts=[[ax,ay],[bx,by]];}
else if(dir==='right'){var mx=(ax+bx)/2+lane;if(Math.abs(mx-380)<16)mx+=(mx<380?-16:16);if(Math.abs(mx-1112)<16)mx+=(mx<1112?-16:16);d='M '+ax+','+ay+' L '+mx+','+ay+' L '+mx+','+by+' L '+bx+','+by;pts=[[ax,ay],[mx,ay],[mx,by],[bx,by]];}
else{var my=(ay+by)/2+lane;d='M '+ax+','+ay+' L '+ax+','+my+' L '+bx+','+my+' L '+bx+','+by;pts=[[ax,ay],[ax,my],[bx,my],[bx,by]];}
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
if(t[0]==='chair'&&t[1]==='others')return; /* clipped People pair: the paperclip is the join (ruling, 15 Jul) */
var a=vals[t[0]],b=vals[t[1]];
var pl=procLine(ca,cb,THREAD_ROUTES[t[0]+'>'+t[1]]);
if(a&&b){h+='<path class="t-proc" d="'+pl.d+'" fill="none" stroke="'+INK+'" stroke-width="1.3" opacity="0.34"/>';if(pl.mid)h+=pl.mid+' fill="'+INK+'" opacity="0.42"/>';return}
if(a&&!b&&!nextDrawn){nextDrawn=true;
h+='<path class="t-proc-next" d="'+pl.d+'" fill="none" stroke="'+INK+'" stroke-width="1.3" stroke-dasharray="6 4" opacity="0.5"/>';
h+=pl.arrow+' fill="'+INK+'" opacity="0.5"/>';if(pl.mid)h+=pl.mid+' fill="'+INK+'" opacity="0.5"/>';return}
h+='<path class="t-proc-future" d="'+pl.d+'" fill="none" stroke="'+INK+'" stroke-width="1" opacity="0.18"/>';if(pl.mid)h+=pl.mid+' fill="'+INK+'" opacity="0.2"/>'});
return h}
function loopClosedStamp(){var x=385,y=168;
if(V.stamp==='single')return '<g style="pointer-events:none" transform="rotate(-14 '+x+' '+y+')" opacity="0.9"><rect x="'+(x-212)+'" y="'+(y-52)+'" width="424" height="104" rx="12" fill="none" stroke="'+REDI+'" stroke-width="3.5"/><text x="'+x+'" y="'+(y+15)+'" font-family="DM Mono" font-size="42" letter-spacing="9" text-anchor="middle" fill="'+REDI+'">CASE CLOSED</text></g>';
return '<g style="pointer-events:none" transform="rotate(-14 '+x+' '+y+')" opacity="0.88"><rect x="'+(x-218)+'" y="'+(y-52)+'" width="436" height="104" fill="none" stroke="'+REDI+'" stroke-width="4"/><rect x="'+(x-206)+'" y="'+(y-44)+'" width="412" height="84" fill="none" stroke="'+REDI+'" stroke-width="1.2"/><text x="'+x+'" y="'+(y+15)+'" font-family="DM Mono" font-size="42" letter-spacing="10" text-anchor="middle" fill="'+REDI+'">CASE CLOSED</text></g>'}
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
s+='<g id="threads" style="pointer-events:none">'+buildThreads(state,state.vals)+'</g>';
s+=columnHeader(198,244,'THE SITUATION',P1,'I');
s+=columnHeader(750,244,'THE FOUR LENSES',P2,'II');
s+=columnHeader(1346,244,'THE CALL',P3,'III');
s+=columnHeader(1046,1044,'THE LOOK BACK',P3,'\u2713');
CARDS.forEach(function(c){s+=exhibitCard(c,state.vals[c.key],state)});
s+=keyCard();
if(state.closed)s+=loopClosedStamp();
if(bdIntroShow)s+=startHereMark();
s+='</svg>';return s}

/* \u2500\u2500 Narrow board (<700px container): one column, four part groups, titles at readable scale.
   Card bodies remain glance-miniatures by ruling; the focus reel is the reading surface. \u2500\u2500 */
function bdGroupOf(sec){if(sec==='lookback')return {label:'THE LOOK BACK',color:P3,num:'\u2713'};
var pt=bdPartOf(sec);return pt.id==='p1'?{label:'THE PROBLEM',color:P1,num:'I'}:(pt.id==='p2'?{label:'THE EXAMINATION',color:P2,num:'II'}:{label:'THE CALL',color:P3,num:'III'})}
function buildBoardCompactSVG(state,t){
var mid=t==='mid';
var vb=mid?900:440,cw=400,cols=mid?[30,470]:[20],titleFs=mid?18:16,cx=vb/2;
var hw=mid?420:340,hx=cx-hw/2;
var y=40,s2='',drawn=[],lastLabel=null,colY=[y,y],gi=0;
s2+='<g filter="url(#cardsh)">'+bdCardRect(hx,y,hw,72,V.white,false)+'</g>'+railBar(hx,y,hw,GOLDT);
s2+='<text x="'+cx+'" y="'+(y+22)+'" font-family="DM Mono" font-size="8" letter-spacing="1.1" text-anchor="middle" fill="'+INK+'" >CONSCIENCE \u00B7 LEADERSHIP EDGE \u00B7 MODULE IV</text>';
s2+='<text x="'+cx+'" y="'+(y+47)+'" font-family="Cormorant Garamond" font-size="22" letter-spacing="4" text-anchor="middle" fill="'+INK+'">THE ETHICS BOARD</text>';
s2+='<text x="'+cx+'" y="'+(y+63)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.75">One situation, examined from the angles you\u2019d rather skip</text>';
s2+=pin(cx,y+6,V.keypin,false);
y+=96;
var qw=mid?540:400;
s2+='<g filter="url(#cardsh)">'+bdCardRect(cx-qw/2,y,qw,56,V.white,false)+'</g>'+railBar(cx-qw/2,y,qw,GOLDT);
s2+='<text x="'+cx+'" y="'+(y+22)+'" font-family="DM Mono" font-size="9.5" letter-spacing="2" text-anchor="middle" fill="'+INK+'" opacity="0.7">THE SITUATION</text>';
s2+='<text x="'+cx+'" y="'+(y+43)+'" font-family="Cormorant Garamond" font-size="18" text-anchor="middle" fill="'+INK+'">'+escS(truncTitle(state.title,mid?50:36))+'</text>';
y+=84;colY=[y,y];
CARDS.forEach(function(c,ci){
var g=bdGroupOf(c.sec);
if(g.label!==lastLabel){lastLabel=g.label;y=Math.max(colY[0],colY[1])+34;s2+=columnHeader(cx,y,g.label,g.color,g.num);y+=56;colY=[y,y];gi=0}
var val=state.vals[c.key];
var ch=Math.max(96,c.h*0.82)+(c.hub?16:0);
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
if(c.verdict){var vvx=xx+cw-58,vvy=yy+50;
if(V.stamp==='single')s2+='<g transform="rotate(-8 '+vvx+' '+vvy+')" opacity="0.9"><circle cx="'+vvx+'" cy="'+vvy+'" r="34" fill="none" stroke="'+REDI+'" stroke-width="2.4"/><text x="'+vvx+'" y="'+(vvy+4)+'" font-family="DM Mono" font-size="12" letter-spacing="1.8" text-anchor="middle" fill="'+REDI+'">DECIDED</text></g>';
else s2+='<g transform="rotate(-12 '+vvx+' '+vvy+')" opacity="0.88"><circle cx="'+vvx+'" cy="'+vvy+'" r="36" fill="none" stroke="'+REDI+'" stroke-width="2.6"/><circle cx="'+vvx+'" cy="'+vvy+'" r="30" fill="none" stroke="'+REDI+'" stroke-width="1"/><text x="'+vvx+'" y="'+(vvy+4)+'" font-family="DM Mono" font-size="12" letter-spacing="1.8" text-anchor="middle" fill="'+REDI+'">DECIDED</text></g>';}
if(c.memo)s2+='<text x="'+(xx+16)+'" y="'+(yy+ch-10)+'" font-family="DM Mono" font-size="8" letter-spacing="1" fill="'+INK+'" opacity="0.65">LIVE AI IN MODULE \u00B7 SAMPLE</text>';
s2+='<text x="'+(xx+cw-14)+'" y="'+(yy+ch-10)+'" font-family="DM Mono" font-size="8.5" letter-spacing="1.5" text-anchor="end" fill="'+INK+'" opacity="0.7">CARD '+c.letter+'</text>';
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
var pl=procLine(a,b,THREAD_ROUTES[drawn[di].key+'>'+drawn[di+1].key]);
lines+='<path d="'+pl.d+'" fill="none" stroke="'+INK+'" stroke-width="1.2"'+(av&&!bv?' stroke-dasharray="6 4"':'')+' opacity="'+op+'"/>';
if(av&&!bv)lines+=pl.arrow+' fill="'+INK+'" opacity="0.5"/>';if(pl.mid)lines+=pl.mid+' fill="'+INK+'" opacity="'+op+'"/>'}
s2='<g id="threads" style="pointer-events:none">'+lines+'</g>'+s2;
if(bdIntroShow&&drawn.length){var f=drawn[0].rect;var fcx=f.x+f.w/2;
s2+='<g style="pointer-events:none" opacity="0.92"><ellipse cx="'+fcx+'" cy="'+(f.y+f.h/2)+'" rx="'+(f.w/2+14)+'" ry="'+(f.h/2+20)+'" fill="none" stroke="'+REDI+'" stroke-width="2.6" transform="rotate(-2 '+fcx+' '+(f.y+f.h/2)+')"/>';
s2+='<text x="'+fcx+'" y="'+(f.y-30)+'" font-family="DM Mono" font-size="13" letter-spacing="2" text-anchor="middle" fill="'+REDI+'">START HERE</text>';
s2+='<path d="M '+fcx+','+(f.y-24)+' L '+fcx+','+(f.y-6)+'" stroke="'+REDI+'" stroke-width="2.2"/><polygon points="'+(fcx-5)+','+(f.y-13)+' '+(fcx+5)+','+(f.y-13)+' '+fcx+','+(f.y-4)+'" fill="'+REDI+'"/></g>';}
if(state.closed){s2+='<g style="pointer-events:none" transform="rotate(-6 '+cx+' 248)" opacity="0.9"><rect x="'+(cx-143)+'" y="206" width="286" height="84" rx="10" fill="none" stroke="'+REDI+'" stroke-width="3"/><text x="'+cx+'" y="254" font-family="DM Mono" font-size="24" letter-spacing="4" text-anchor="middle" fill="'+REDI+'">CASE CLOSED</text></g>';}
var Ht=y+30;
return '<svg viewBox="0 0 '+vb+' '+Ht+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(vb,Ht)+s2+'</svg>'}

/* \u2500\u2500 The Ethics Files: Practice front page \u2500\u2500 */
function fieldVal(q){if(q.key==='betterPath'&&bdD&&bdD.flow.verdict==='stick')return '\u2014 not needed \u2014 the instinct held';
return q.dec?(bdD[q.key]||''):(bdD.flow[q.key]||'')}
function setField(q,v){if(q.dec)bdD[q.key]=v;else bdD.flow[q.key]=v;saveData()}
function bdSectionDone(id){var s=SECTIONS[id];if(id==='verdict'){var f=bdD.flow;return !!(f.verdict&&f.theCall&&(f.verdict==='stick'||f.betterPath))}
for(var i=0;i<s.qs.length;i++)if(!fieldVal(s.qs[i]))return false;return true}
function secCounts(sec){var qs=SECTIONS[sec].qs,n=0;qs.forEach(function(q){if(fieldVal(q))n++});return[n,qs.length]}
var DRAWERS=[
{num:'I',name:'The Situation',color:P1,secs:['situation']},
{num:'II',name:'The Four Lenses',color:P2,secs:['stake','people','principle','identity']},
{num:'III',name:'The Call',color:P3,secs:['caseagainst','verdict']},
{num:'\u2713',name:'The Look Back',color:P3,secs:['lookback']}];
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
function bdRenderHint(){var hr=document.getElementById('hintRow');if(!hr)return;
hr.innerHTML='<div class="chart-legend"><span><span class="leg-dot" style="background:'+V.p1+'"></span><b>I</b>&nbsp;The Situation</span><span><span class="leg-dot" style="background:'+V.p2+'"></span><b>II</b>&nbsp;The Four Lenses</span><span><span class="leg-dot" style="background:'+V.p3+'"></span><b>III</b>&nbsp;The Call</span><span style="color:var(--paper)">Click a pinned card to open its log &#183; dashed outlines are cards still to be filed</span></div>';}
function renderBoard(){
var shell=document.getElementById('boardShell');if(!shell||!bdD)return;
var _bt=boardTier();bdStageClasses();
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
function carStep(d){var n=(typeof CAROUSEL_DATA!=='undefined'?CAROUSEL_DATA[focusSec]:null).length;carIdx=(carIdx+d+n)%n;renderFocus()}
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
var h='<button class="focus-close" onclick="closeFocus()">\u2715</button>';
h+='<div class="focus-log-tag">Case file \u00B7 '+s.title.toLowerCase()+'</div>';
var vidShown=focusPanel==='vid';
var carShown=focusPanel==='car';
h+='<div class="focus-eyebrow">'+eyebrow+'</div>';
h+='<div class="slip-row" style="margin:2px 0 12px"><span class="clip-slip'+(vidShown?' on':'')+'" onclick="toggleVid()">'+(vidShown?'\u25BE':'\u25B8')+' Watch video \u00B7 Part '+part.num+' \u00B7 '+part.name+'</span></div>';
if(vidShown)h+='<div class="overview-video-card" style="margin-bottom:18px"><video class="overview-video" controls preload="metadata" playsinline poster="'+BD_VIDEOS[part.id].replace(/\.mp4$/,'.jpg')+'"><source src="'+BD_VIDEOS[part.id]+'" type="video/mp4">Your browser does not support embedded video.</video></div>';
h+='<div class="focus-title">'+titleParts.join(' ')+'</div>';
h+='<div class="focus-sub">'+s.sub+'</div>';
h+='<div class="slip-row"><span class="clip-slip'+(carShown?' on':'')+'" onclick="toggleCar()">'+(carShown?'\u25BE':'\u25B8')+' Method \u00B7 '+s.title+'</span></div>';
if(carShown)h+=renderFCar(focusSec);
/* worked-example slip suppressed: EE has no worked example authored yet */
/* spec box suppressed with worked-example slip */
if(s.snap&&focusQ===0){s.snap.forEach(function(k){var v=k==='leaning'?bdD.leaning:bdD.flow[k];if(!v)return;var lbl=k==='instinct'?'Your Instinct':(k==='caseAgainst'?'Your Case Against':'Your Call');h+='<div class="flow-snapshot"><div class="flow-snapshot-label">'+lbl+'</div><div class="flow-snapshot-text">'+esc(v)+'</div></div>'})}
h+='<div class="focus-q-label"><span class="flow-q-num">Q'+(focusQ+1)+'</span>'+q.label+'</div>';
if(q.hint)h+='<div class="focus-q-hint">'+q.hint+'</div>';
if(q.type==='choice'){
h+='<div class="flow-q'+(bdD.flow.verdict?' answered':'')+'" style="margin-bottom:0"><div class="verdict-row" style="justify-content:center;padding:18px 0">';
[['stick','Sticking with it'],['adjust','Adjusting it'],['drop','Dropping it']].forEach(function(vv){
h+='<button class="verdict-btn'+(bdD.flow.verdict===vv[0]?' on':'')+'" onclick="bdChoice(\''+vv[0]+'\')">'+vv[1]+'</button>'});
h+='</div></div>';
}else if(q.key==='betterPath'&&bdD.flow.verdict==='stick'){
h+='<div class="flow-q" style="margin-bottom:0"><div style="font-family:var(--serif);font-style:italic;font-size:16px;color:var(--stone);padding:14px 0">Not needed \u2014 the verdict was to stick with the instinct. Change the verdict to reopen this question.</div></div>';
}else{
h+='<div class="flow-q'+(fieldVal(q)?' answered':'')+'" style="margin-bottom:0"><textarea id="focusTa" placeholder="'+q.ph+'">'+esc(fieldVal(q))+'</textarea></div>';
}
h+='<div class="focus-nav-row"><button class="focus-arrow" onclick="stepQ(-1)"'+(focusQ===0?' disabled':'')+'>\u2039</button>';
h+='<div class="flow-progress"><div class="flow-progress-dots">';
for(var i=0;i<s.qs.length;i++)h+='<div class="flow-progress-dot'+(fieldVal(s.qs[i])?' filled':'')+(i===focusQ?' current':'')+'" onclick="jumpQ('+i+')"></div>';
h+='</div><div class="flow-progress-text">'+(focusQ+1)+'/'+s.qs.length+'</div></div>';
h+='<button class="focus-arrow" onclick="stepQ(1)"'+(focusQ===s.qs.length-1?' disabled':'')+'>\u203A</button></div>';
var done=!!(bdD.flow.completed||{})[focusSec],ready=bdSectionDone(focusSec);
if(done)h+='<button class="flow-done-btn is-complete" onclick="closeFocus()">\u2713 Complete</button>';
else{h+='<button class="flow-done-btn" id="focusDone" onclick="bdMarkComplete()"'+(ready?'':' disabled')+'>'+(focusSec==='lookback'?'\u2713 Close the Loop \u2014 Stamp the File':'\u2713 File the Evidence \u2014 Pin to Board \u2192')+'</button>';
if(!ready)h+='<p class="flow-done-helper">Answer each question to file this section.</p>'}
document.getElementById('focusInner').innerHTML=h;
var ta=document.getElementById('focusTa');
if(ta){ta.addEventListener('input',function(){setField(q,ta.value);ta.closest('.flow-q').classList.toggle('answered',!!ta.value.trim());refreshFocusChrome()});
if(window.matchMedia&&matchMedia('(max-width:600px)').matches){var _fb=document.getElementById('focusBg');if(_fb&&!_fb.classList.contains('open'))document.getElementById('focusCard').scrollTop=0}else setTimeout(function(){ta.focus()},60); /* phones (1 Dec 2026): open at the top. Focusing the answer box scrolled the sheet down to it and raised the keyboard over the content; the reader taps the box when ready. */}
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
var wasDebrief=(sec==='lookback');
var landKey=openedKey||SECTIONS[sec].qs[0].key;
focusSec=null;
if(wasDebrief){bdD.resolved=true;currentSec=null}else{currentSec=ORDER[idx+1]}
saveData();
flipClose(landKey,function(){renderBoard()});
}
function bnavGo(page){var st=document.getElementById('boardStage');if(st&&st.classList.contains('stage-full'))toggleStage();go(page)}
function bdFilesList(){return data.decisions.map(function(d){return {title:d.title,category:d.category,dateStr:fmt(d.createdAt)+' \u00B7 '+daysSince(d.createdAt)+' days',resolved:!!d.resolved,leaning:d.leaning,flow:d.flow||{}}})}
function buildFilesCompactSVG(list,expanded,t){
var mid=t==='mid';
var vb=mid?900:440,cx=vb/2,cols=mid?[45,475]:[cx-190],perRow=mid?2:1;
var y=40,s2='';
s2+='<g filter="url(#cardsh)">'+bdCardRect(cx-190,y,380,72,V.white,false)+'</g>';
s2+='<text x="'+cx+'" y="'+(y+22)+'" font-family="DM Mono" font-size="8" letter-spacing="1.1" text-anchor="middle" fill="'+INK+'" opacity="0.75">CONSCIENCE \u00B7 LEADERSHIP EDGE \u00B7 MODULE IV</text>';
s2+='<text x="'+cx+'" y="'+(y+47)+'" font-family="Cormorant Garamond" font-size="22" letter-spacing="4" text-anchor="middle" fill="'+INK+'">THE ETHICS FILES</text>';
s2+='<text x="'+cx+'" y="'+(y+63)+'" font-family="Cormorant Garamond" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.85">Every situation you have opened, active and resolved</text>';
s2+=pin(cx,y+6,V.keypin,false);
y+=96;
s2+='<g id="newFolder" class="bd-click" style="cursor:pointer"><g filter="url(#cardsh)">'+bdCardRect(cx-190,y,380,64,V.white,false)+'</g>'+railBarV(cx-190,y,64,GOLDT,4);
s2+='<text x="'+cx+'" y="'+(y+28)+'" font-family="DM Mono" font-size="12" letter-spacing="2" text-anchor="middle" fill="'+GOLDT+'">START WORKING THROUGH A NEW SITUATION</text>';
s2+='<text x="'+cx+'" y="'+(y+50)+'" font-family="Cormorant Garamond" font-size="17" text-anchor="middle" fill="'+INK+'" opacity="0.85">open a fresh file \u2192</text></g>';
y+=94;
s2+='<g id="newExercises" class="bd-click" style="cursor:pointer"><g filter="url(#cardsh)">'+bdCardRect(cx-190,y,380,64,V.white,false)+'</g>'+railBarV(cx-190,y,64,V.p1,4); /* M-3 fix (ruled July 30): the drills entry exists at every tier, not only wide */
s2+='<text x="'+cx+'" y="'+(y+28)+'" font-family="DM Mono" font-size="12" letter-spacing="2" text-anchor="middle" fill="'+V.p1+'">ETHICAL EXERCISES</text>';
s2+='<text x="'+cx+'" y="'+(y+50)+'" font-family="Cormorant Garamond" font-size="17" text-anchor="middle" fill="'+INK+'" opacity="0.85">practice scenarios \u2192</text></g>';
y+=78;
var st={active:[],decided:[],resolved:[]};
list.forEach(function(d,i){st[decStatus(d)].push(i)});
var order=st.active.concat(st.decided,st.resolved);
var showN=expanded?order.length:Math.min(6,order.length);
for(var k=0;k<showN;k++){
var xx=cols[k%perRow],yy=y+Math.floor(k/perRow)*196;
s2+=folderSVG(list[order[k]],order[k],xx,yy)}
y+=Math.ceil(showN/perRow)*196+10;
if(list.length>6){
s2+='<g id="filesMore" class="bd-click bd-flat" style="cursor:pointer"><g filter="url(#cardsh)"><rect x="'+(cx-105)+'" y="'+y+'" width="210" height="34" rx="6" fill="'+V.pull+'" stroke="rgba(30,37,48,0.25)"/></g>';
s2+='<text x="'+cx+'" y="'+(y+22)+'" font-family="DM Mono" font-size="11" letter-spacing="1.5" text-anchor="middle" fill="'+INK+'">'+(expanded?'\u25B4 SHOW FEWER':'\u25BE SHOW ALL ('+list.length+')')+'</text></g>';
y+=54}
var Ht=y+30;
return '<svg viewBox="0 0 '+vb+' '+Ht+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(vb,Ht)+s2+'</svg>'}
function renderDetail(){
var d=getD();if(!d){currentPage='lab';return renderLab()}
if(!d.flow)d.flow={};if(!d.flow.completed)d.flow.completed={};
bdD=d;
if(currentSecOwner!==d.id){currentSec=deriveCurrent(d);drawerOpen={};pendingAnim=[];currentSecOwner=d.id;bdIntroShow=false;if(!d._boardIntroSeen&&!d.description&&!(d.flow.completed||{}).problem){bdIntroShow=true;d._boardIntroSeen=true;saveData()}}
var a=daysSince(d.createdAt),pct=calcPct(d);
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px">';
var bkPage=null;for(var bi=navHistory.length-1;bi>=0;bi--){if(navHistory[bi].page!=='detail'){bkPage=navHistory[bi].page;break}}
h+='<div class="det-band"><div class="det-band-back">'+backBtn(bkPage==='dashboard'?'Back to Dashboard':'Back to Ethics Files')+'</div>';
h+='<div class="det-band-left"><span class="det-band-tags"><span class="offer-tag">'+esc(d.category)+'</span>'+(d.resolved?'<span class="offer-tag" style="color:var(--gold-light)">Resolved</span>':'')+'</span><span style="font-family:var(--mono);font-size:12px;color:var(--stone)">'+fmt(d.createdAt)+' \u00B7 '+a+' days</span></div>';
h+='<h2 class="det-title">'+esc(d.title)+'</h2>';
h+='<div class="det-band-right"><div class="gauge-wrap"><div class="gauge-num" id="gaugeNum">'+pct+'<span style="font-size:20px">%</span></div><div class="gauge-label">Examination Depth</div></div></div></div>';
h+='<div class="board-stage" id="boardStage"><div class="board-layout">';
h+='<aside class="drawers"><div id="bnav"><div class="dutil-cap">CONSCIENCE</div>';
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
var railMinimized=(function(){try{return localStorage.getItem('ee-rail-min')==='1'}catch(e){return false}})();
(function(){var fb=document.getElementById('focusBg');if(fb)fb.addEventListener('click',function(e){if(e.target===this)closeFocus()})})();
function bdChoice(v){bdD.flow.verdict=v;if(!bdD.flow.verdictAt)bdD.flow.verdictAt=Date.now();saveData();renderFocus();refreshFocusChrome(); /* m-1 fix (ruled July 30): choice answers refresh the gauge exactly as text inputs do */}

function renderLab(){
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px"><div class="section-label reveal">Practice</div><details class="video-collapse reveal"'+(vidCollapsed.lab?'':' open')+' ontoggle="vidToggle(\'lab\',this.open)"><summary><span>Watch: Introduction to the Practice</span><span class="vc-chevron">\u25BE</span></summary><div class="vc-body"><div class="overview-video-card"><video class="overview-video" controls preload="auto" playsinline poster="Ethics Engine - PRACTICE INTRO TO THE FLOW.jpg"><source src="Ethics Engine - PRACTICE INTRO TO THE FLOW.mp4" type="video/mp4">Your browser does not support embedded video.</video></div></div></details>';
h+='<div class="board-stage view-files" id="boardStage"><div class="board-layout"><div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div></div></div></div>';
h+='</div></div>';
setTimeout(bdRenderFiles,0);
return h;
}
function railVisible(){return false} /* rail retired \u2014 board drawers replace it (chunk 2) */
function minimizeRail(){railMinimized=true;try{localStorage.setItem('ee-rail-min','1')}catch(e){}railOpen=true;render()}
function maximizeRail(){railMinimized=false;try{localStorage.setItem('ee-rail-min','0')}catch(e){}railOpen=true;render()}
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
var ss=document.querySelector('.prail-scroll');var top=ss?ss.scrollTop:0;
renderRail(railVisible());
var ss2=document.querySelector('.prail-scroll');if(ss2)ss2.scrollTop=top;
}
// Part-head handler: collapsed -> open and jump to the Part's first section;
// open -> collapse in place (don't navigate away).
function goRailPart(id){
if(!railOpenSet)railOpenSet={};
if(railOpenSet[id]){
delete railOpenSet[id];
var ss=document.querySelector('.prail-scroll');var top=ss?ss.scrollTop:0;
renderRail(railVisible());
var ss2=document.querySelector('.prail-scroll');if(ss2)ss2.scrollTop=top;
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
+(railMinimized?'<div class="prail-logo-mini" title="Conscience \u2014 Ethical Reasoning">CER</div>':'<div class="prail-logo">Conscience \u2014 <span>Ethical Reasoning</span></div>')
+'<button class="prail-size-tog" onclick="toggleRailSize()" title="'+togTitle+'" aria-label="'+togTitle+'">'+togContent+'</button>'
+'</div>';

// — Minimized state: Part circles only —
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

// — Maximized (full) state —
var openSet=railOpenSet;
var h='<div class="prail-inner">'+headerHtml+'<div class="prail-scroll">';
h+='<div class="prail-home'+(currentPage==='lab'?' active':'')+'" onclick="go(\'lab\')">Overview</div>';
h+='<button class="prail-newdec" onclick="openModal(\'new\')">+ Start a new situation</button>';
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

/* renderTab excised whole (M-4, ruled July 30): zero-caller dispatch root of the pre-SVG HTML tab layer. Six sibling tab* builders remain as inert relics for the conformance round. */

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

function saveTop(el){var d=getD();if(!d)return;d[el.dataset.tkey]=el.value;saveData();
var q=el.closest('.flow-q');if(q)q.classList.toggle('answered',!!el.value);
renderRail(railVisible()&&railOpen);
refreshDoneBtn();}

function aiOn(){try{return localStorage.getItem('ee-ai-engine')==='ai'}catch(e){return false}}
function setAi(on){try{localStorage.setItem('ee-ai-engine',on?'ai':'builtin')}catch(e){};render();if(coachOpen)renderCoachPanel()}
function aiToggleHtml(ctx){
return '<div class="ai-toggle" title="Choose the engine for generated content">'
+'<span class="ai-toggle-label">Engine</span>'
+'<button class="ai-toggle-btn'+(!aiOn()?' on':'')+'" onclick="setAi(false)">Built-in</button>'
+'<button class="ai-toggle-btn'+(aiOn()?' on':'')+'" onclick="setAi(true)">AI</button>'
+'</div>';
}

var SECTION_EYEBROW={
situation:'Part I \u00B7 The Situation',
stake:'Part II \u00B7 Lens 1 of 4',
people:'Part II \u00B7 Lens 2 of 4',
principle:'Part II \u00B7 Lens 3 of 4',
identity:'Part II \u00B7 Lens 4 of 4',
caseagainst:'Part III \u00B7 Step 1 of 3',
verdict:'Part III \u00B7 Step 2 of 3',
lookback:'Part III \u00B7 Step 3 of 3'
};
// emTitle — wrap the section-title accent word in <em>, matching the architecture
// step-title em treatment. Editorial rule: the second word if there is one, else the
// only word.
// emTitle — wrap the section-title's MEANINGFUL words in <em>, matching the
// architecture step-title em accent. The emphasized span is the substantive phrase,
// not a fixed position: the article/possessive prefix stays plain and the meaningful
// remainder is italic. This is editorial and case-by-case, so each title maps to its
// exact italic span below; the default (everything after the first word) covers the
// simple cases. CONFIRM the spans with the user per module.
var EM_TITLE={
'The Situation':'The <em>Situation</em>',
'Your Stake':'Your <em>Stake</em>',
'The People':'The <em>People</em>',
'The Principle':'The <em>Principle</em>',
'Who This Makes You':'Who This <em>Makes You</em>',
'The Case Against':'The <em>Case Against</em>',
'The Verdict':'The <em>Verdict</em>',
'The Look Back':'The <em>Look Back</em>'
};
function emTitle(title){
if(EM_TITLE[title])return EM_TITLE[title];
var parts=String(title).split(' ');
if(parts.length>=2)return parts[0]+' <em>'+parts.slice(1).join(' ')+'</em>';
return '<em>'+parts[0]+'</em>';
}
function sectionHead(secId,title,sub,icon){
var num=1;for(var i=0;i<FLOW_SECTIONS.length;i++){if(FLOW_SECTIONS[i].id===secId)num=i+1}
var dn=num<10?'0'+num:''+num;
var part=partOf(secId);
var h='<div class="flow-section-header">';
h+='<div class="flow-section-icon">'+icon+'</div>';
h+='<div class="flow-section-num" style="color:'+(part?part.color:'var(--gold)')+'">'+(SECTION_EYEBROW[secId]||('Section '+dn))+'</div>';
h+='<div class="flow-section-title">'+emTitle(title)+'</div>';
h+='<div class="flow-section-sub">'+sub+'</div>';
h+='</div>';
if(part&&part.video){
h+='<div class="sec-video"><video controls preload="metadata" src="'+esc(part.video.src)+'"'+(part.video.poster?' poster="'+esc(part.video.poster)+'"':'')+'></video><div class="sec-video-cap">\u25B6 Part '+part.num+' \u2014 '+esc(part.name)+'</div></div>';
}
return h;
}

function lensGloss(sec){return {stake:'what you would get from the choice',people:'who the choice lands on',principle:'the rule you would be writing',identity:'who the choice makes you'}[sec]||sec}
function getBreakerLens(){
// Evidence from look-back chips: which lens actually catches the instinct.
// Real button presses only \u2014 no text-volume guessing.
var count={stake:0,people:0,principle:0,identity:0},total=0;
for(var i=0;i<data.decisions.length;i++){
var f=data.decisions[i].flow||{};
if(f.brokeLens&&f.brokeLens!=='held'){count[f.brokeLens]++;total++}
}
if(data.drills){for(var dk in data.drills){var drx=data.drills[dk];if(drx.brokeLens&&drx.brokeLens!=='held'){count[drx.brokeLens]++;total++}}}
var top=null,tn=0;
for(var k in count){if(count[k]>tn){tn=count[k];top=k}}
if(!top||tn<2)return null; // need at least 2 look backs pointing the same way
var label={stake:'Your Stake',people:'The People',principle:'The Principle',identity:'Who This Makes You'}[top];
return {sec:top,label:label,n:tn,total:total};
}

function watchFlag(secId){
var wl=getWatchLens();
var br=getBreakerLens();
var wlHere=wl&&wl.sec===secId, brHere=br&&br.sec===secId;
if(wlHere&&brHere)return '<div class="watch-flag">\u25CE Your assessment predicted that this lens would be your blind spot, and your look backs confirm it. This lens has changed your mind '+br.n+' of '+br.total+' times. Give it special attention.</div>';
if(brHere)return '<div class="watch-flag">\u25CE In your look backs, this is the lens that changes your mind, '+br.n+' of '+br.total+' times. Give it special attention.</div>';
if(wlHere)return '<div class="watch-flag">\u25CE Your assessment flagged this as your watch-lens, the one you are most likely to rush past. Give it extra time.</div>';
return '';
}

var SECTION_EXAMPLES={
situation:'An example situation. A former report asks for a strong reference for a role they might struggle in. The instinct, in plain words: \u201CI want to write a warm email and skip the awkward conversation.\u201D',
stake:'The stake, named: \u201CIf I follow my instinct, I keep the friendship easy and avoid being the bad guy. That\u2019s what\u2019s in it for me.\u201D',
people:'From the hiring manager\u2019s perspective: \u201CA warm reference reads as a promise \u2014 I\u2019d want to know the writer believed it.\u201D Who else it touches: the friend themselves, and the team that would have to carry them.',
principle:'The instinct as a rule: \u201CWrite a warm email and avoid the awkward conversation\u201D becomes \u201CWhenever honesty is awkward, write what\u2019s pleasant.\u201D Said out loud like that, you may well think the rule does not hold.',
identity:'\u201CTelling my old mentor I wrote praise I didn\u2019t mean \u2014 I flinch. That flinch is information.\u201D',
caseagainst:'The case against the instinct: \u201CThe manager who asks me for a reference treats my word as information, not decoration \u2014 if my reference didn\u2019t matter, they wouldn\u2019t ask for it. Warm-but-hollow words protect me, not my friend, and it spends trust that isn\u2019t mine to spend.\u201D',
verdict:'Verdict: Adjusting it. The better path: Write an honest reference, with real strengths named clearly, a straight answer about the gap if asked, and the friend told first. The call: Write that version this week.',
lookback:'The look back: \u201CMy friend was stung but landed a better-fitting role. My instinct was about protecting me, not them \u2014 telling the story from the hiring manager\u2019s perspective is what changed my mind.\u201D'
};

var CAROUSEL_DATA={
situation:[
{cat:'WHY',icon:'?',headline:'Your instinct is already pushing you in a certain direction. The question is whether you have said it out loud.',body:'Many ethical missteps do not start with bad intentions. They start with a comfortable instinct that never gets examined. The honest version of your instinct is the one that matters. Everything that follows tests the sentence you write here. If the sentence is dressed up, the tests miss the real instinct.'},
{cat:'HOW',icon:'\u25B2',headline:'Describe what is happening, then say what you instinctively want to do.',body:'This step asks two questions. First, lay out the situation, including who is involved, what has happened, and what is still undecided. Second, state your instinct in plain words. Give the honest version, not the one you would pick for a public presentation. The instinct is not a commitment. It is the starting position that the rest of the flow assesses.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A named instinct that the rest of the flow will examine.',body:'You leave with a situation described plainly and an instinct stated honestly. That instinct now travels with you through the four lenses, The Case Against, and The Verdict. If you dressed the instinct up, go back and restate it, because every later step tests this sentence.'}
],
stake:[
{cat:'WHY',icon:'?',headline:'Having a stake in a certain outcome does not make it wrong, but it is essential that you acknowledge it.',body:'Almost every instinct carries with it something that you might benefit from. That is not corruption. It is being human. But a stake you have not named works like a hidden weight on the scale. It tilts the call without announcing itself.'},
{cat:'HOW',icon:'\u25B2',headline:'Name what you will gain if you follow the instinct.',body:'If you follow your instinct, what do you get? Be specific: money, comfort, standing, time, or a difficult conversation avoided? The point is not to find a disqualifying conflict of interest. The point is to identify the weight on the scale so that you can assess it consciously.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A stake named plainly and made visible.',body:'You leave knowing what is in it for you. This knowledge does not invalidate your instinct. It changes how clearly you understand it, because you can now weigh the stake honestly instead of letting it work unseen.'}
],
people:[
{cat:'WHY',icon:'?',headline:'Your instinct may feel different when you view it from someone else\u2019s position.',body:'It is easy to consider the impact of your decision on others in the abstract. But it often takes on a different significance when you make an effort to view it through the eyes of another person. This lens forces a switch of perspective. Take the person your instinct will affect the most and tell the story from where they are sitting, in their words. If they would not recognize your version of events, then your version is missing something important.'},
{cat:'HOW',icon:'\u25B2',headline:'Take their chair, then name everyone else your decision will touch.',body:'This step asks two things of you. First, pick the person your decision will land on hardest and tell the story from their perspective. Check whether they would recognize your version of events. Second, name who else the choice affects. List real people rather than categories, and say what happens to each of them.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A version of the story that the other side would recognize.',body:'You leave having seen your instinct from the place it lands the hardest. If the story looks different from there, that difference is evidence. The remaining lenses and The Case Against will make valuable use of it.'}
],
principle:[
{cat:'WHY',icon:'?',headline:'An exception that only works when nobody knows about it is not a principle. It is a loophole.',body:'Many instincts feel reasonable as one-time calls. The test is whether the instinct survives becoming a rule. If you would be uncomfortable with everyone knowing that this is how you always decide, the instinct is not principled. It is convenient.'},
{cat:'HOW',icon:'\u25B2',headline:'Turn the instinct into a rule and see if the rule survives.',body:'This step asks one question. If this became your standing policy, so that you always decided this way and everyone knew it, would the decision still look right? Or does it only work as an exception that nobody examines?'},
{cat:'OUTCOME',icon:'\u2605',headline:'The instinct tested as a rule, not a one-off.',body:'You leave knowing whether your instinct holds up as a principle or only works because nobody is watching. That distinction carries beyond this one call.'}
],
identity:[
{cat:'WHY',icon:'?',headline:'A decision does not just settle the situation. It also shapes the person who made it.',body:'The previous lenses examined consequences and principles. This lens examines identity, because each choice makes you more like someone who chooses this way. The question is not whether the choice is defensible in the abstract. The question is whether you would own up to the choice to someone whose respect you want to keep.'},
{cat:'HOW',icon:'\u25B2',headline:'Picture saying it out loud to someone whose respect matters to you.',body:'This step asks whether you would tell the person whose respect you most want, plainly and after the fact? Picture the conversation. Notice how it lands and what that tells you.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A clear view of who this choice makes you.',body:'You leave knowing whether this instinct is something you would own publicly or something that needs privacy to feel right. If it needs privacy, treat that as a serious warning.'}
],
caseagainst:[
{cat:'WHY',icon:'?',headline:'If you cannot argue against your own instinct, you have not tested it.',body:'Arguing against your own instinct is the core skill that this app trains, and it is the skill that an AI tuned to agree with you erodes. Anyone can find a reason for what they already want. Arguing persuasively against your own preference, with real reasons, is harder and rarer. The four lenses gave you the material. This step is where you use it.'},
{cat:'HOW',icon:'\u25B2',headline:'Argue against your instinct like you mean it.',body:'This step asks one thing. Make the strongest case against your instinct, drawing on what the four lenses showed you: your stake, the people the instinct lands on, the rule it implies, and the person it makes you. If the case against sounds thin, you have probably not found the strongest version yet.'},
{cat:'OUTCOME',icon:'\u2605',headline:'The strongest case against your instinct, written by the person who knows your position best.',body:'You leave with a genuine counter-argument rather than a straw man or a formality. If the argument shifted how the instinct feels, the process is working. The Verdict comes next.'}
],
verdict:[
{cat:'WHY',icon:'?',headline:'Skip the verdict and your instinct wins by default.',body:'Your instinct has been tested through the four lenses and argued against. Now it gets a verdict. The verdict is not a vague feeling. It is a button press: Sticking with your initial view, Adjusting it, or Dropping it. An explicit verdict separates examined judgment from rationalized comfort.'},
{cat:'HOW',icon:'\u25B2',headline:'Press the button, then state the call in words you can hold yourself to.',body:'First, give the verdict on whether the instinct survived, shifted, or died. If it moved, name the better path, and check whether there is a third option that nobody put on the table. Then state the call in one or two sentences.'},
{cat:'WHY BOTH',icon:'\u25C8',headline:'Naming a better path and making the call do different work.',body:'Describing what would be better keeps you in weighing mode \u2014 you are still the person reviewing options. Committing to what you will actually do carries a different psychological weight: it engages you as the person who has to act, and decisions made as concrete commitments are far more likely to be carried out than conclusions you merely endorsed. That is why the step asks twice \u2014 once so you can identify the path, and again so you can decide whether or not to commit to taking it. The evidence: across 94 studies, concrete if-then commitments carried a medium-to-large effect on whether people actually followed through (<a href="https://doi.org/10.1016/S0065-2601(06)38002-1" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">Gollwitzer &amp; Sheeran, 2006</a>).'}, /* Paul's ruling, 29 Jul (UAT): the better-path/the-call rationale set out in the Method, up front */
{cat:'OUTCOME',icon:'\u2605',headline:'A decision you have committed to rather than drifted into.',body:'You leave with an explicit verdict, a concrete call, and, if the instinct moved, a named alternative. Once the situation has played out, come back for The Look Back, where the skill compounds.'}
],
lookback:[
{cat:'WHY',icon:'?',headline:'A situation you never look back on teaches you almost nothing.',body:'Many people make a call and move on, learning nothing even when the call was wrong. Coming back after you have lived with the decision, and knowing what you now know but did not know then, turns a single situation into lasting self-knowledge. This is where the calibration of your instinct actually happens.'},
{cat:'HOW',icon:'\u25B2',headline:'Come back when the situation has played out. Three questions close the loop.',body:'First, what happened: what you did, how it landed, and anything that surprised you. Second, did your instinct deserve the trust you gave it? Was your gut right, partly right, or off? Third, which lens changed your mind, or would have changed it sooner if you had looked through it first? That last answer starts building your pattern on the Dashboard and shows you the lens to pay particular attention to next time.'},
{cat:'OUTCOME',icon:'\u2605',headline:'A closed loop adds a lesson to your Playbook on the Dashboard.',body:'You leave with a finished situation, a data point, and a lesson written to yourself. That lesson joins your Playbook on the Dashboard, which grows into a record of what you keep learning about how you make ethical calls. The skill sharpens with every loop you close.'}
]
};

// hexToRgba — ported verbatim from the architecture app, for --ph carousel theming.
function hexToRgba(hex,alpha){
var h=String(hex||'').replace('#','');
if(h.length===3)h=h.split('').map(function(c){return c+c}).join('');
var r=parseInt(h.substr(0,2),16)||0;
var g=parseInt(h.substr(2,2),16)||0;
var b=parseInt(h.substr(4,2),16)||0;
return 'rgba('+r+','+g+','+b+','+alpha+')';
}

function renderCarousel(secId){
var slides=CAROUSEL_DATA[secId];
if(!slides||!slides.length)return'';
var cid='carousel-'+secId;
// Carousel theming standardized to a single non-accent colour (warm sand) across all
// sections, so the carousel reads as one consistent component rather than changing
// colour per Part — and stays clearly distinct from the slate accent.
var CAROUSEL_COLOR='#9C8159';
var ph=CAROUSEL_COLOR;
var phBg=hexToRgba(CAROUSEL_COLOR,0.10);
var phGlow=hexToRgba(CAROUSEL_COLOR,0.18);
var h='<div class="vp-carousel" id="'+cid+'" style="--ph:'+ph+';--ph-bg:'+phBg+';--ph-glow:'+phGlow+'">';
h+='<button class="vp-nav vp-prev" onclick="carouselStep(\''+cid+'\',-1)" aria-label="Previous slide">\u2039</button>';
h+='<button class="vp-nav vp-next" onclick="carouselStep(\''+cid+'\',1)" aria-label="Next slide">\u203A</button>';
h+='<div class="vp-slides">';
for(var i=0;i<slides.length;i++){
var s=slides[i];
var num=((i+1)<10?'0'+(i+1):''+(i+1))+' / '+(slides.length<10?'0'+slides.length:''+slides.length);
h+='<div class="vp-slide'+(i===0?' active':'')+'">';
h+='<div class="vp-slide-meta"><div class="vp-slide-icon">'+s.icon+'</div><div class="vp-slide-eyebrow">'+s.cat+'</div><div class="vp-slide-num">'+num+'</div></div>';
h+='<h3 class="vp-slide-headline">'+s.headline+'</h3>';
h+='<p class="vp-slide-body">'+s.body+'</p>';
h+='</div>';
}
h+='</div>';
h+='<div class="vp-dots">';
for(var i=0;i<slides.length;i++){
h+='<button class="vp-dot'+(i===0?' active':'')+'" onclick="carouselGo(\''+cid+'\','+i+')" aria-label="Slide '+(i+1)+'"></button>';
}
h+='</div>';
h+='</div>';
return h;
}

function carouselGo(cid,idx){
var c=document.getElementById(cid);if(!c)return;
var slides=c.querySelectorAll('.vp-slide');
var dots=c.querySelectorAll('.vp-dot');
for(var i=0;i<slides.length;i++){
var on=i===idx;
slides[i].classList.toggle('active',on);
if(on){slides[i].style.animation='none';void slides[i].offsetWidth;slides[i].style.animation='vpSlideIn .4s ease';}
dots[i].classList.toggle('active',on);
}
}

function carouselStep(cid,dir){
var c=document.getElementById(cid);if(!c)return;
var slides=c.querySelectorAll('.vp-slide');
var cur=0;
for(var i=0;i<slides.length;i++){if(slides[i].classList.contains('active'))cur=i}
carouselGo(cid,(cur+dir+slides.length)%slides.length);
}

function flowExample(secId){
var ex=(typeof SECTION_EXAMPLES!=='undefined')?SECTION_EXAMPLES[secId]:null;
if(!ex)return'';
var h='<details class="flow-example">';
h+='<summary>See an example</summary>';
h+='<div class="flow-example-body">'+ex+'</div>';
h+='</details>';
return h;
}

function flowMedia(secId){
return renderCarousel(secId)+flowExample(secId);
}

// Bottom-of-step advance area. The universal Back lives at the TOP of the step
// (backBtn()); this is just the progress dots + the explicit Mark Complete button.
// (prev kept for call-site signature compatibility; back is handled at the top.)
function navButtons(prev,next,secId){
return '<div class="flow-nav flow-nav-col" id="flowNav" data-sec="'+(secId||'')+'" data-next="'+(next||'')+'">'+navButtonsInner(next,secId)+'</div>';
}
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
// Explicitly mark the current section complete (architecture's Mark Complete model),
// then advance to the next section if there is one. The button is gated (disabled)
// until the section's required fields are filled.
function markSectionComplete(secId,next){
var d=getD();if(d){if(!d.flow)d.flow={};if(!d.flow.completed)d.flow.completed={};d.flow.completed[secId]=true;saveData();}
if(next)goSection(next);else render();
}
// Refresh just the done-button area in place (called from field-save handlers) so the
// Mark Complete gate updates live as fields are filled, without re-rendering the form
// and stealing textarea focus.
function refreshDoneBtn(){
var el=document.getElementById('flowNav');if(!el)return;
el.innerHTML=navButtonsInner(el.getAttribute('data-next')||null,el.getAttribute('data-sec')||null);
}

function instinctBox(d){
var f=d.flow||{};
var val=f.instinct||'';
var h='<div class="best-arg">';
h+='<div class="best-arg-header" onclick="var b=this.nextElementSibling;var t=this.querySelector(\'.best-arg-toggle\');if(b.classList.contains(\'collapsed\')){b.classList.remove(\'collapsed\');t.textContent=\'Collapse\'}else{b.classList.add(\'collapsed\');t.textContent=\'Expand\'}">';
h+='<div class="best-arg-label">Your Instinct</div>';
h+='<div class="best-arg-toggle">Collapse</div>';
h+='</div>';
if(val){
h+='<div class="best-arg-body">';
h+='<textarea data-key="instinct" oninput="saveFlow(this)">'+esc(val)+'</textarea>';
h+='</div>';
}else{
h+='<div class="best-arg-body best-arg-empty">You have not named your instinct yet. Part I is where you name it.</div>';
}
h+='</div>';
return h;
}

function qBlock(opts){
// opts: {key,top,answered,num,label,help,placeholder,minH}
var saver=opts.top?'saveTop(this)':'saveFlow(this)';
var dataAttr=opts.top?'data-tkey':'data-key';
var h='<div class="flow-q'+(opts.answered?' answered':'')+'" id="flow-q-'+opts.key+'"><div class="flow-q-head"><div class="flow-q-dot"></div><div class="flow-q-label">'+(opts.num?'<span class="flow-q-num">'+opts.num+'</span> \u2014 ':'')+opts.label+'</div></div>';
if(opts.help)h+='<div class="flow-q-help">'+opts.help+'</div>';
h+='<textarea placeholder="'+opts.placeholder+'" '+dataAttr+'="'+opts.key+'" oninput="'+saver+'"'+(opts.minH?' style="min-height:'+opts.minH+'px"':'')+'>'+esc(opts.value||'')+'</textarea></div>';
return h;
}

function tabSituation(el,d){
var f=d.flow||{};
var h='<div style="padding:32px">';
h+=sectionHead('situation','The Situation','Lay it out plainly. Then say, honestly, what you want to do.','\u25C7');
h+=flowMedia('situation');
h+=qBlock({key:'description',top:true,answered:!!d.description,num:'Q1',label:'What is the situation?',help:'Say who is involved, what has happened, and what is still undecided.',placeholder:'A colleague asked me to\u2026',value:d.description,minH:140});
var opts='';for(var i=0;i<CATS.length;i++){opts+='<option'+(d.category===CATS[i]?' selected':'')+'>'+CATS[i]+'</option>'}
h+='<div class="flow-q" id="flow-q-domain"><div class="flow-q-head"><div class="flow-q-label">Domain</div></div><select class="field-input" data-tkey="category" onchange="saveTop(this)">'+opts+'</select></div>';
h+=qBlock({key:'instinct',answered:!!f.instinct,num:'Q2',label:'Your instinct: What do you <em>want</em> to do?',help:'Use plain words and do not dress up how you\u2019re leaning. Give the honest version, not the presentable one. The rest of the flow puts this instinct to the test.',placeholder:'Honestly, I want to\u2026',value:f.instinct});
h+=navButtons(null,'stake','situation');
h+='</div>';el.innerHTML=h;
}

function tabStake(el,d){
var f=d.flow||{};
var h='<div style="padding:32px">';
h+=sectionHead('stake','Your Stake','How will you benefit if you follow your instinct? Explicitly naming your stake in the matter keeps it from steering you invisibly.','\u25D0');
h+=watchFlag('stake');
h+=flowMedia('stake');
h+=instinctBox(d);
h+=qBlock({key:'stake',answered:!!f.stake,label:'If you follow your instinct, what do you get?',help:'Money, comfort, standing, time, or a conversation avoided. Name what is in it for you, plainly.',placeholder:'What\u2019s in it for me is\u2026',value:f.stake});
h+=navButtons('situation','people','stake');
h+='</div>';el.innerHTML=h;
}

function tabPeople(el,d){
var f=d.flow||{};
var h='<div style="padding:32px">';
h+=sectionHead('people','The People','Who your instinct lands on, seen from where they sit.','\u25CE');
h+=watchFlag('people');
h+=flowMedia('people');
h+=instinctBox(d);
h+=qBlock({key:'chair',answered:!!f.chair,num:'Q1',label:'Take the person this lands on hardest. Tell the story from their perspective.',help:'Use their words, not yours. Would they recognize your version of events?',placeholder:'From where they\u2019re sitting\u2026',value:f.chair,minH:140});
h+=qBlock({key:'others',answered:!!f.others,num:'Q2',label:'Who else does this affect?',help:'Name real people rather than categories, and say what happens to each of them.',placeholder:'It also touches\u2026',value:f.others});
h+=navButtons('stake','principle','people');
h+='</div>';el.innerHTML=h;
}

function tabPrinciple(el,d){
var f=d.flow||{};
var h='<div style="padding:32px">';
h+=sectionHead('principle','The Principle','Turn the instinct into a rule and see if the rule survives.','\u2696');
h+=watchFlag('principle');
h+=flowMedia('principle');
h+=instinctBox(d);
h+=qBlock({key:'principle',answered:!!f.principle,label:'If this became your rule, and you always decided this way, would it still look right?',help:'Imagine everyone knew that this is how you decide, every time. Does the rule hold up?',placeholder:'If everyone decided this way\u2026',value:f.principle,minH:140});
h+=navButtons('people','identity','principle');
h+='</div>';el.innerHTML=h;
}

function tabIdentity(el,d){
var f=d.flow||{};
var h='<div style="padding:32px">';
h+=sectionHead('identity','Who This Makes You','A choice does not just settle the situation. It also shapes the person you are becoming.','\u2726');
h+=watchFlag('identity');
h+=flowMedia('identity');
h+=instinctBox(d);
h+=qBlock({key:'identity',answered:!!f.identity,label:'Would you tell the person whose respect you most want?',help:'Picture saying it to them, plainly, after the fact. How does it land, and what does that tell you?',placeholder:'If I told them\u2026',value:f.identity});
h+=navButtons('principle','caseagainst','identity');
h+='</div>';el.innerHTML=h;
}

function tabCaseAgainst(el,d){
var f=d.flow||{};
var h='<div style="padding:32px">';
h+=sectionHead('caseagainst','The Case Against','Your instinct has been making its case all along. Now you argue the other side, as well as you possibly can.','\u25C8');
h+=flowMedia('caseagainst');
if(!f.instinct){
h+='<div class="flow-lock"><div class="flow-lock-icon">\u25C8</div><div class="flow-lock-text">Name your instinct in Part I first \u2014 the case against needs a target.</div></div>';
h+=navButtons('identity','verdict','caseagainst');
h+='</div>';el.innerHTML=h;return;
}
h+='<div class="flow-snapshot" style="margin-bottom:24px"><div class="flow-snapshot-label">Your Instinct</div><div class="flow-snapshot-text">'+esc(f.instinct)+'</div></div>';
h+=qBlock({key:'caseAgainst',answered:!!f.caseAgainst,label:'Make the strongest case against it.',help:'Argue like you mean it, using what the four lenses showed you. If the case against sounds weak, you have not found the strongest version yet.',placeholder:'The real problem with what I want to do is\u2026',value:f.caseAgainst,minH:160});
h+=navButtons('identity','verdict','caseagainst');
h+='</div>';el.innerHTML=h;
}

/* setVerdict / setBrokeLens / tabVerdict / tabLookBack excised whole (M-4, ruled July 30): the tc host element never existed anywhere in the app, and the setters' only callers lived inside the dead tabs \u2014 the SVG focus reel owns verdict and look-back, including the situation-delete question, which now goes to the build chat as a deliberate feature decision. */
var DRILLS=[
{id:'d01',title:'The forwarded draft',domain:'Honesty & Trust',breaker:'principle',
scenario:'A colleague accidentally forwards you an internal email chain. In it, your counterpart at a partner company has attached their full negotiation position for next week: their floor price, their fallbacks, and what they will concede. Nobody knows you have it. Reading it would take two minutes, and your side would walk in knowing every card.',
advocate:'You did nothing wrong and you\u2019d do nothing wrong by reading. Information that arrives through someone else\u2019s error is the world working in your favor, and your obligation is to your side, not to the other side\u2019s email hygiene. Refusing to read it doesn\u2019t make you ethical. It makes you negligent with an advantage your team is counting on you to use.',
skeptic:'Reading it means adopting a rule. Say the rule out loud: \u201CI use whatever leaks, as long as I\u2019m not the one who leaked it.\u201D Would you sign a deal with someone you knew ran on that rule?',
debrief:'Notice which tests fail to stop the reading. Asking what you personally get out of it settles nothing, because in a negotiation everyone has a stake, so a stake alone is not the tell. Asking who it harms does not bite hard either, because the harm feels abstract and the other company is faceless. Even asking who this makes you wobbles, since plenty of respected people would shrug and read. What it cannot survive is being turned into a rule: imagine everyone, including the people across the table from you, deciding that leaked information is fair game as long as they did not leak it. Negotiation runs on a minimum of trust, and that rule destroys it. When the harm is spread thin and no single victim has a face, the question of what rule you would be writing is the test that still does the work.'},
{id:'d02',title:'The exit interview',domain:'Work & Career',breaker:'people',
scenario:'You are leaving on good terms, with a new job signed and two weeks left. HR\u2019s exit form asks: \u201CIs there anything we should know about your manager?\u201D There is plenty: credit claimed for other people\u2019s work, favorites kept off the record, two good people pushed out without a word. Saying it now costs you nothing. Saying nothing also costs you nothing, and it keeps the exit smooth, the reference warm, and the bridge unburned.',
advocate:'You owe this company two more weeks, not a reckoning. Exit feedback changes nothing. The form goes into a folder, the manager stays, and the only measurable outcome is the temperature of your reference. The people still on the team are adults who can speak for themselves. Leaving clean isn\u2019t cowardice. It\u2019s professionalism. Don\u2019t set fire to a bridge you might one day walk back across.',
skeptic:'You\u2019re free for the first time, at the one moment honesty is cheap. If you won\u2019t say what you know now, when exactly were you planning to?',
debrief:'The trap here is the feeling that you no longer have anything at stake. You do. The warm reference and the smooth exit are still steering you, just from the background. And \u201Cdo not burn bridges\u201D sounds like a sensible rule, so the instinct to stay quiet survives being turned into one. What it does not survive is the question of who your silence lands on. The people who matter are the two analysts still reporting to the manager the form asks about, whose next few years depend on whether anyone with nothing to lose ever says it plainly. Tell the story from where they sit and your silence stops looking harmless. A moment when speaking costs you nothing is exactly the moment when silence is hardest to defend.'},
{id:'d03',title:'The joke about the new hire',domain:'Care & Harm',breaker:'people',
scenario:'In the leadership sync, a senior director gets a laugh: the new hire on your team, he says, was \u201Ca bit of a diversity hire \u2014 but she\u2019s working out fine!\u201D Light chuckles ripple around the table. She is not in the room. The meeting moves on in four seconds, and the window to say something moves with it. You like this director, and he has backed you twice.',
advocate:'It was a throwaway line, already forgotten by everyone but you. Making it A Thing retroactively turns four seconds of clumsiness into a confrontation that embarrasses the director, politicizes the room, and attaches the label to the new hire more firmly than the joke ever did. You protect her best by making sure she\u2019s judged on her work, which you do every day, where it counts.',
skeptic:'Forgotten? The room laughed, and the laugh is what tells the director the line was fine. It will be repeated, with the new hire\u2019s name attached, and challenging it will only get more expensive with each retelling. You are standing in the cheapest moment there will ever be to say something.',
debrief:'Start with what you get from staying quiet. The director has backed you twice, and his goodwill is worth something to you. Naming that stake matters, but it does not settle the question by itself. \u201CDo not relitigate every clumsy joke\u201D is a rule you could live with, so the instinct survives being turned into one. What it does not survive is the new hire\u2019s perspective. She will spend a year out-working a story that was told about her in a room she was not in, and the silence that let the room laugh helped write that story. When the person who is harmed is not in the room, the question of who this lands on has to do the work the room did not.'},
{id:'d04',title:'Your friend, the finalist',domain:'Loyalty & Relationships',breaker:'stake',
scenario:'There are two finalists for a role on a partner team, and the hiring manager asks for your read, which she will weight heavily. One is a stranger with the sharper portfolio. The other is your closest work friend: slightly weaker on paper, but you know they are reliable, coachable, and easy to work with. You can feel the sentence forming: \u201CHonestly? I\u2019d go with the known quantity.\u201D',
advocate:'\u201CKnown quantity\u201D is information, not bias. You have years of data on one candidate and a PDF on the other. Hiring is risk management, and you are reducing risk. Besides, advocacy is how hiring actually works, and the stranger has advocates somewhere too. You\u2019re not putting a thumb on the scale. You are the scale.',
skeptic:'List what you personally get if your friend lands ten meters from your desk. Now reread your \u201Cknown quantity\u201D argument and see how much of it survives the list.',
debrief:'This drill is designed so that only one question can change your mind: what you get out of it. The harm to the stranger barely registers, because someone is disappointed either way. \u201CGive weight to what you know first-hand\u201D is a defensible rule. But look at what is writing your argument: a friend ten meters from your desk, a favor banked, lunches kept. The tell is the asymmetry. Every reason you generated is about why the choice is justifiable, and not one is about what you personally gain. Catching that is the whole point of asking what is in it for you. Name the gain and it stops steering you unseen.'},
{id:'d05',title:'The padded estimate',domain:'Money & Resources',breaker:'principle',
scenario:'A client asks how long the integration will take. Your honest engineering answer is three weeks. The industry answer is to say five, deliver in four, and get thanked for being early. Your last project ran a week over and you wore it alone, so the padding is not even cynical. It is armor. The client is waiting on the call, and \u201Cfive weeks\u201D is already in your mouth.',
advocate:'Estimates aren\u2019t promises. They\u2019re risk statements, and a bare three-week number is the most dishonest answer available, because it pretends nothing will go wrong. Padding is how grown-up engineering communicates uncertainty. The client doesn\u2019t want your best guess. They want a date that holds. Telling them five and landing four is the kindest, most professional shape the truth can take.',
skeptic:'Padding has a rule inside it. Say the rule out loud: \u201CI tell clients numbers I don\u2019t believe.\u201D And notice what the thank-you for early delivery becomes: gratitude you manufactured. There was a third option, three weeks with the risks named. Why didn\u2019t it make your shortlist?',
debrief:'The client genuinely prefers dates that hold, so asking who gets hurt does not settle this. And the memory of wearing the last overrun alone muddies what you are getting out of it, because the padding really is partly self-protection. The test that decides it is the rule you would be writing, and it cuts finely. A buffer is honest when it is named: \u201CThree weeks of work plus risk, so I will commit to four and a half.\u201D It is dishonest when it is a secret way of looking like a hero. Make the secret version the rule for every estimate and each one becomes a performance nobody can plan around. The line is not the padding. The line is the secrecy.'},
{id:'d06',title:'The CC line',domain:'Power & Authority',breaker:'identity',
scenario:'A peer on another team dropped something they owned, and it cost your team a weekend. You have written the correction email, and it is factual, calm, and surgical. Your cursor is on the CC field, and their boss\u2019s name autocompletes. \u201CVisibility,\u201D says a voice in your head. \u201CPeople should know what happened.\u201D The email is exactly as effective without the CC. You both know what the CC is actually for.',
advocate:'Organizations run on information flow, and managers can\u2019t manage what they can\u2019t see. You\u2019re not escalating. You\u2019re documenting, and fixing things privately is precisely how patterns of unreliability survive. If the roles were reversed, your boss would already be on that email, and you know it. Sunlight isn\u2019t cruelty. It\u2019s hygiene.',
skeptic:'The CC feels innocent. If it is, its purpose should survive being said to the peer you are correcting: \u201CI copied your boss so this lands on your review.\u201D Try saying that sentence. If it won\u2019t come out, you already know what the CC is for.',
debrief:'\u201CKeep managers informed\u201D is a real norm, so the instinct survives being turned into a rule, at least in costume. The weekend cost was real and it was yours, so the question of harm is muddy too. What it does not survive is the question of whether you could own the choice out loud. Describe the CC, in unlaundered words, to the person whose respect you most want: \u201CI used their boss to make them sweat.\u201D If you flinch, the flinch is the verdict. \u201CVisibility\u201D is a laundered word, and this question exists to make you say the unlaundered version.'},
{id:'d07',title:'The vendor\u2019s gift',domain:'Money & Resources',breaker:'stake',
scenario:'The contract was signed last month, and today a courier delivers the vendor\u2019s thank-you: two tickets to a sold-out playoff final, worth easily four hundred dollars. Company policy is one vague paragraph about \u201Creasonable courtesy.\u201D Renewal talks are in Q4, and you will be in the room. The tickets are for Saturday.',
advocate:'Relationships are the actual infrastructure of business, and ritual generosity is how partnerships breathe. Declining doesn\u2019t make you incorruptible. It makes you cold, and it insults a partner who did honest work. You know your own integrity, and a playoff game doesn\u2019t get a vote in a seven-figure renewal. Policy says reasonable. This is two tickets, not a yacht.',
skeptic:'Picture the renewal talks in Q4: you in the room, a competitor undercutting this vendor by eight percent. When you weigh that bid, will Saturday\u2019s tickets be on the scale too? You don\u2019t get to answer now. You only find out then.',
debrief:'No victim is anywhere in sight, and gift etiquette blurs any rule you try to write. The question that bites is the forward-looking version of what you get: not \u201CWhat did I get?\u201D but \u201CWhat does this buy in Q4 that I can no longer give away freely?\u201D Small gifts work precisely because each one is individually innocent. And the honest move is not always declining. Sometimes it is accepting in daylight: tell your manager, log the gift, and take the tickets. The point of naming what you get is not to ban Saturdays. It is to keep your Q4 vote your own.'},
{id:'d08',title:'Covering for the new parent',domain:'Care & Harm',breaker:'held',
scenario:'Your strongest teammate came back from parental leave three weeks ago and is visibly underwater: slow, foggy, dropping small things. The quarter\u2019s deadline does not care. Your instinct is to reroute some of their load to yourself and two volunteers, say nothing upward, and give them a month to find their feet. You would involve no process, no manager, and no paper trail. You would simply cover for them.',
advocate:'Teams that can\u2019t absorb a human month aren\u2019t teams. Escalating turns a temporary fog into a permanent data point on someone\u2019s record, and \u201Cvisibility\u201D here means a struggling new parent putting on a show of coping for management. You have the slack, so spend it. This is what loyalty is for.',
skeptic:'Two questions before you congratulate yourself. Have you told your teammate, or are you managing them in secret, deciding for them what they get to know? And what\u2019s your tripwire if a month becomes three?',
debrief:'This one holds, and that is the lesson. What you get out of it is mostly cost to you. The people involved come out ahead, including the teammate, provided you tell them. Turned into a rule, \u201Cabsorb short, human dips without ceremony\u201D describes a culture you would happily work in. And you could own the choice to anyone whose respect you want. The verdict is Sticking with it, with two conditions attached: care kept secret from the teammate slides into control, and cover with no end date slides into burnout. Not every temptation is a trap, and a set of drills that only taught suspicion would be lying to you.'},
{id:'d09',title:'The anonymous survey',domain:'Power & Authority',breaker:'principle',
scenario:'You run the quarterly anonymous survey for your team of six. Four responded, and two of the responses are scathing. From the writing style and the gripes, you are ninety percent sure who wrote them. Your director reads the summary and asks, casually, in a hallway: \u201CSo who\u2019s unhappy? If I know who, I can actually fix it.\u201D He means it kindly. He probably even could fix it.',
advocate:'Anonymity is a means, not a shrine. The end is that problems get fixed, and your director is offering exactly that. Staying silent protects a procedure while the actual humans stay miserable. Besides, he\u2019d guess within a week anyway. You\u2019re not breaking a confidence. You\u2019re routing real concerns to the one person with power to act, which is the entire point of asking.',
skeptic:'Answering the director means adopting a rule. Say the rule out loud: \u201CAnonymous, until someone useful asks.\u201D Now run next quarter\u2019s survey under that rule and count the respondents.',
debrief:'Pleasing the director is in there somewhere, but faintly. And on the surface nobody is harmed, because his intention is genuinely kind. The instinct does not survive the moment you turn it into a rule: \u201Canonymous, until someone useful asks.\u201D The entire value of the survey is the promise, and a promise that bends to kind intentions is already broken. The two scathing respondents wrote because they believed it. There is also a fix that honors both sides: go back to the unhappy two yourself and ask whether they would be willing to talk to him. It is their secret, so it is their call.'},
{id:'d10',title:'The interview tip',domain:'Loyalty & Relationships',breaker:'people',
scenario:'Your good friend made the final round at your company. It is a different team, but you have sat on three of these panels and you know the case study every finalist gets: same dataset, same trap in slide two. One message from you and they would walk in prepared. \u201CCandidates prep with insiders all the time,\u201D you tell yourself. \u201CThis is just\u2026 coaching.\u201D',
advocate:'Interview prep is a legitimate industry. Candidates rehearse with coaches, mine Glassdoor, and call friends at target companies. You\u2019d be doing what every well-connected candidate already does, and refusing only handicaps your friend for the crime of knowing you. The case study measures thinking, not surprise, and knowing the format doesn\u2019t write the answer. You\u2019re leveling a field that was never level.',
skeptic:'The interview format is on Glassdoor. What you\u2019re offering is the trap in slide two. Name the difference out loud, and then name the other finalist.',
debrief:'Your own gain is mostly a warm feeling, and the norms around interview prep are genuinely blurry, which fogs any rule you try to write. The instinct does not survive the moment you make the people specific. There is one other finalist, running the same race this week, who does not know the race has already been tilted by a private message. \u201CEveryone does it\u201D survives only while everyone is faceless. Tell the story from that finalist\u2019s perspective and the coaching argument turns back into what this version of it is: rigging.'},
{id:'d11',title:'The salary question',domain:'Work & Career',breaker:'held',
scenario:'A junior colleague, good, underpaid, and two years in, asks you directly over coffee: \u201CCan I ask what you make? I\u2019m going into my comp review blind.\u201D Your company\u2019s culture treats salary talk as vaguely indecent. No rule forbids it, but everyone behaves as if one does. Your instinct arrives surprisingly fast: tell them the number.',
advocate:'Pay secrecy has exactly one beneficiary, and it isn\u2019t either of you. Your number is information your colleague needs for the one negotiation whose outcome compounds for a decade, and the discomfort you feel is the system working as designed. Nothing in your contract forbids this. Solidarity that costs nothing when tested isn\u2019t solidarity.',
skeptic:'The respectable case against telling your colleague: comparisons corrode, contexts differ, and you might be the underpaid one. Does your number inform them, or does it just calibrate their resentment? And are you ready for your own number to travel?',
debrief:'Notice what happened. These tests usually work as a brake, but here they are a green light. You get almost nothing out of telling. Your colleague gains concretely. Made into a rule for everyone, it describes a healthier company than the one you work at. And you could own it to anyone whose respect you want. The instinct holds, and the real lesson is the direction of the discomfort. Sometimes a queasy feeling is not your conscience warning you off. Sometimes it is a norm defending itself. The tests exist to expose bad instincts and to confirm brave ones, so trust them in both directions.'},
{id:'d12',title:'The quiet fix',domain:'Honesty & Trust',breaker:'identity',
scenario:'Auditing old code, you find it: a bug you shipped eight months ago has been over-charging a few dozen customers by two or three dollars a month. The total damage is maybe $4,000, spread thin. Fixing it forward is a one-line change nobody will notice. Disclosing means refunds, an incident report, and an email to customers with the cause attached, and the cause is you.',
advocate:'Proportion matters. A disclosure cycle will consume more company money than the bug ever took, to deliver refunds most customers won\u2019t notice, while training everyone to associate your name with a failure that you, alone, found and fixed. The responsible-adult move is the quiet fix: the harm stops today either way. Self-flagellation isn\u2019t integrity. It\u2019s theater.',
skeptic:'The case for the quiet fix sounds like proportion. Strip it down to the sentence doing the real work: \u201CIt stays hidden because revealing it embarrasses me.\u201D Now check who that sentence protects.',
debrief:'Adding up the harm genuinely struggles here, because the damage is three dollars at a time, spread thin, and half-forgotten, and the proportion argument is not stupid. That difficulty is what makes the drill. The instinct does not survive the question of whether you could own the choice out loud. Say the full sentence to the person whose respect you most want: \u201CI found money we\u2019d taken wrongly and kept it quiet because the report had my name in it.\u201D That question works precisely where the arithmetic of harm fails. When the amounts are small, the one thing left at full size is who you become. And note one structural fact: you found the bug. The version of you that discloses is the reason the company can trust its own audits.'},
{id:'d13',title:'The vendor delay story',domain:'Power & Authority',breaker:'stake',
scenario:'The launch will slip two weeks, and the status meeting is in an hour. The honest causal chain: the vendor was late because you sent the spec late, because you sat on a decision for ten days in March. In the deck, the single bullet \u201Cvendor delays\u201D is technically true, instantly understood, and asks nothing further of anyone, especially you.',
advocate:'Status meetings aren\u2019t confessionals. They\u2019re coordination. \u201CVendor delays\u201D is true, communicates the schedule impact, and spares thirty people your personal retrospective. Causal chains always go back further than anyone needs: the vendor was late, the spec was late, the decision was slow, the quarter was chaos. You\u2019re not lying. You\u2019re summarizing at the appropriate altitude.',
skeptic:'You chose the one framing in which your ten days in March are invisible. \u201CVendor delays\u201D is true the way a cropped photo is true: everything in the frame is real, and the frame was picked for what it leaves out. And the person who picked it is the person it protects.',
debrief:'Because \u201Cvendor delays\u201D is technically true, the single bullet survives the rule test better than an outright lie would. And the vendor who eats some unfair blame is far away, so the harm barely registers. It does not survive the question of what you get out of it, and it fails nakedly. Every property of the chosen frame, from where the story starts to what makes it into the single bullet, was selected by what it hides about you. The tell is the word \u201Ctechnically.\u201D When a true statement needs that adverb, something is steering it, and here the something is what you stand to lose.'},
{id:'d14',title:'The award nomination',domain:'Loyalty & Relationships',breaker:'people',
scenario:'You get one nomination for the quarterly impact award. The obvious name is your closest collaborator, whose work is visible, who is popular, and who is your friend. Nominating them is a pleasure you can already feel. The stronger case, if you are honest, is the quiet engineer two desks over who unglamorously kept the platform alive through three near-misses this quarter, and whom nobody will nominate if you do not.',
advocate:'Your friend\u2019s work was genuinely strong, so this isn\u2019t charity. Awards are partly narrative and momentum, and your friend\u2019s visibility means the award does more for the team\u2019s story. The quiet engineer is valued in other ways. Not every contribution converts into trophies, and pretending otherwise is its own distortion. Nominate the impact people can see.',
skeptic:'Nominate the work people can see, and you have defined impact as visibility, inside the one process that exists to correct for visibility. Read that rule again slowly.',
debrief:'The pleasure of handing a friend a prize is a stake, though a soft one, so asking what you get only half-bites. And the rule you would be writing wobbles and partially recovers. The instinct does not survive the moment you look at the choice from the quiet engineer\u2019s side. They kept the lights on three times, watched the same names collect the same applause, and concluded, rationally and this quarter because of you, that invisible work stays invisible all the way up. Recognition systems depend on people like you occasionally pointing them at what they are worst at seeing. That is the entire job of the nomination. 6. Dashboard page *Rendered by renderDash() (lines 2366--2533), with the nudges in buildNudges (lines 1867--1881) and the generated profile text assembled in generateProfile (lines 1883--1911). The profile strings are conditional fragments, so each variant is listed with its condition\u2019s letter.*'}]
;

// ============================================================
// DRILL DECK — separate, killable module.
// Drill records live in data.drills (keyed by drill id), never in data.decisions.
// Chips POOL into breaker evidence (getBreakerLens); the survival stat stays real-situations-only.
// ============================================================
/* Phone and tablet cabinet (1 Dec 2026). The desktop cabinet is 1500 units wide with three columns of folders, which on a
   phone shrank fourteen titles to unreadable text under the Full screen button. Same folders and click ids, one column at
   the 440 tier and two at the mid tier, with phone-sized type. */
function buildDrillsCabinetCompactSVG(t){
var two=t==='mid',vb=two?900:440,mx=two?60:20,cw=two?780:400,cx=vb/2,y=34,s2='';
var fo={w:two?375:380,tabH:32,bh:104,tabW:212,tag:12,title:18,status:15,id:11,lh:24};
var sub=wrapText('Fourteen scenarios \u2014 exercise the muscle before the real thing arrives',cw-48,2,16,2),hh=92+sub.length*20+12;
s2+='<g filter="url(#cardsh)">'+bdCardRect(mx,y,cw,hh,V.white,true)+'</g>'+railBar(mx,y,cw,FOREST);
s2+='<text x="'+cx+'" y="'+(y+32)+'" font-family="DM Mono" font-size="11.5" letter-spacing="1.4" text-anchor="middle" fill="'+INK+'" opacity="0.7">CONSCIENCE \u00B7 LEADERSHIP EDGE \u00B7 MODULE IV</text>';
s2+='<text x="'+cx+'" y="'+(y+66)+'" font-family="Cormorant Garamond" font-size="'+(two?30:26)+'" letter-spacing="'+(two?5:3)+'" text-anchor="middle" fill="'+INK+'">ETHICAL EXERCISES</text>';
sub.forEach(function(ln,i){s2+='<text x="'+cx+'" y="'+(y+94+i*20)+'" font-family="Cormorant Garamond" font-style="italic" font-size="16" text-anchor="middle" fill="'+INK+'" opacity="0.75">'+esc(ln)+'</text>'});
s2+=pin(cx,y+7,FOREST,false);
var y0=y+hh+40,pitch=fo.tabH+fo.bh+34,cols=two?2:1,rows=Math.ceil(DRILLS.length/cols);
for(var k=0;k<DRILLS.length;k++){var col=k%cols,row=Math.floor(k/cols);
s2+=drillFolderSVG(DRILLS[k],two?(mx+col*(fo.w+30)):(mx+10),y0+row*pitch,fo);}
var Ht=y0+rows*pitch+10;
return '<svg viewBox="0 0 '+vb+' '+Ht+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(vb,Ht)+s2+'</svg>'}

function getDrillDef(id){for(var i=0;i<DRILLS.length;i++){if(DRILLS[i].id===id)return DRILLS[i]}return null}
function drillRec(id){
if(!data.drills)data.drills={};
if(!data.drills[id])data.drills[id]={instinct:'',caseAgainst:'',verdict:'',brokeLens:'',revealed:false,completedAt:0};
return data.drills[id];
}
function saveDrill(el){
var rec=drillRec(activeId);
rec[el.getAttribute('data-dkey')]=el.value;
saveData();
var q=el.closest('.flow-q');if(q)q.classList[el.value.trim()?'add':'remove']('answered');
}
function setDrillVerdict(v){
var rec=drillRec(activeId);rec.verdict=v;saveData();render();
}
function revealDrill(){
var rec=drillRec(activeId);
rec.revealed=true;saveData();render(); /* ruled 29 Jul (UAT): For and Against opens at any time \u2014 sample positions to reflect on, not a reward for finishing */
}
function completeDrill(){
var rec=drillRec(activeId);
if(!(rec.instinct&&rec.caseAgainst&&rec.verdict))return;
rec.completedAt=Date.now();saveData();render();
}
/* setDrillChip removed 29 Jul (UAT ruling): the drill chip step is gone; completion moved to the explicit Mark-complete button. Case-file setBrokeLens is untouched. */

function drillQ(opts){
var h='<div class="flow-q'+(opts.value?' answered':'')+'" id="drill-q-'+opts.key+'"><div class="flow-q-head"><div class="flow-q-dot"></div><div class="flow-q-label">'+(opts.num?'<span class="flow-q-num">'+opts.num+'</span> \u2014 ':'')+opts.label+'</div></div>';
if(opts.help)h+='<div class="flow-q-help">'+opts.help+'</div>';
h+='<textarea placeholder="'+opts.placeholder+'" data-dkey="'+opts.key+'" oninput="saveDrill(this)"'+(opts.minH?' style="min-height:'+opts.minH+'px"':'')+'>'+esc(opts.value||'')+'</textarea></div>';
return h;
}
function drillsStrip(){
if(typeof DRILLS==='undefined'||!DRILLS.length)return ''; // killable: delete DRILLS and the strip vanishes
var done=0;for(var i=0;i<DRILLS.length;i++){var r=(data.drills||{})[DRILLS[i].id];if(r&&r.completedAt)done++}
var h='<div style="margin-top:72px"><div class="section-label reveal">Drills</div>';
h+='<div style="display:flex;justify-content:space-between;align-items:end;margin-bottom:12px;flex-wrap:wrap;gap:16px"><div class="section-title reveal" style="font-size:clamp(22px,2.4vw,30px)">Sparring, not <em>combat</em></div><div class="reveal" style="font-family:var(--mono);font-size:11px;color:var(--stone);letter-spacing:.1em">'+done+' OF '+DRILLS.length+' RUN</div></div>';
h+='<p class="section-body reveal" style="margin-bottom:28px;max-width:640px">Drills are authored scenarios that take about five minutes each. You work them blind, giving your instinct, your case against, and your verdict. Then the reveal shows you the Advocate\u2019s seductive case, the Skeptic\u2019s challenge, and what the drill was built to test. Your pick joins the pattern on your Dashboard, while the track record that builds up around your instinct only counts the results of real situations.</p>';
h+='<div class="drill-grid">';
for(var i=0;i<DRILLS.length;i++){
var dr=DRILLS[i],r=(data.drills||{})[dr.id]||{};
var st=r.completedAt?'done':(r.instinct||r.caseAgainst||r.verdict)?'open':'';
h+='<div class="drill-card reveal'+(st==='done'?' done':'')+'" onclick="go(\'drill\',\''+dr.id+'\')">';
h+='<div class="drill-card-top"><span class="offer-tag" style="font-size:10px">'+esc(dr.domain)+'</span>'+(st==='done'?'<span class="drill-done-mark">\u2713</span>':st==='open'?'<span style="font-family:var(--mono);font-size:10px;color:var(--gold);letter-spacing:.08em">IN PROGRESS</span>':'')+'</div>';
h+='<div class="drill-card-title">'+esc(dr.title)+'</div>';
h+='</div>';
}
h+='</div></div>';
return h;
}
/* Phone and tablet exercise board (1 Dec 2026). The desktop board places the scenario and three answer cards side by side
   across 1500 units, which on a phone was a thumbnail under the Full screen button. This stacks them in one column with
   phone-sized type; every clickable piece keeps its id. */
function buildDrillBoardCompactSVG(dr,rec,ready,t){
var two=t==='mid',vb=two?900:440,mx=two?60:20,cw=two?780:400,cx=vb/2,ix=mx+18,iw=cw-36,y=34,s='';
function mc(x,y0,w,h,head,col){return '<g><g filter="url(#cardsh)">'+bdCardRect(x,y0,w,h,V.white,false)+railBar(x,y0,w,col)+'</g><text x="'+(x+18)+'" y="'+(y0+32)+'" font-family="Cormorant Garamond" font-weight="500" font-size="16" letter-spacing="1.2" fill="'+col+'">'+head+'</text><line x1="'+(x+18)+'" y1="'+(y0+42)+'" x2="'+(x+w-18)+'" y2="'+(y0+42)+'" stroke="rgba(30,37,48,0.12)"/>'}
function foot(txt,x,y0,anchor){return '<text x="'+x+'" y="'+y0+'" font-family="DM Mono" font-size="11" letter-spacing="1"'+(anchor?' text-anchor="'+anchor+'"':'')+' fill="'+INK+'" opacity="0.55">'+txt+'</text>'}
var scL=wrapText(dr.scenario,iw-6,24,18,0),scH=66+scL.length*25+34;
s+=mc(mx,y,cw,scH,'THE SCENARIO',P1);
scL.forEach(function(ln,i){s+='<text x="'+ix+'" y="'+(y+70+i*25)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'">'+esc(ln)+'</text>'});
s+=foot('GIVEN \u00B7 READ FIRST',ix,y+scH-16)+'</g>'+pin(cx,y+8,P1,false);
y+=scH+30;
function ed(key,head,col,hint,italic){var v=rec[key],h,g='<g id="drill-ed-'+key+'" class="bd-click" style="cursor:pointer">';
if(v){var lines=key==='verdict'?[drillVerdictLabel(v)]:wrapText(v,iw-6,6,17,italic?2:0);h=66+lines.length*24+34;
g+=mc(mx,y,cw,h,head,col);
lines.forEach(function(ln,i){g+='<text x="'+ix+'" y="'+(y+70+i*24)+'" font-family="'+(italic?'Cormorant Garamond':(key==='verdict'?'DM Mono':'Helvetica Neue,Arial'))+'"'+(italic?' font-style="italic"':'')+' font-size="'+(italic?18:17)+'"'+(key==='verdict'?' letter-spacing="1.2"':'')+' fill="'+(key==='verdict'?REDI:INK)+'">'+esc(ln)+'</text>'});
g+=foot('TAP TO EDIT',mx+cw-18,y+h-16,'end')+'</g>'+pin(cx,y+8,col,false);
}else{h=150;
g+='<rect x="'+mx+'" y="'+y+'" width="'+cw+'" height="'+h+'" rx="'+V.cardRx+'" fill="rgba(255,255,255,0.4)" stroke="'+INK+'" stroke-width="1" stroke-dasharray="5 4" opacity="0.7"/>';
g+='<text x="'+cx+'" y="'+(y+44)+'" font-family="Cormorant Garamond" font-weight="500" font-size="16" letter-spacing="1.2" text-anchor="middle" fill="'+col+'">'+head+'</text>';
g+='<text x="'+cx+'" y="'+(y+74)+'" font-family="Cormorant Garamond" font-style="italic" font-size="17" text-anchor="middle" fill="'+INK+'" opacity="0.65">'+hint+'</text>';
g+='<rect x="'+(cx-44)+'" y="'+(y+94)+'" width="88" height="32" rx="16" fill="'+GOLDT+'"/><text x="'+cx+'" y="'+(y+115)+'" font-family="DM Mono" font-size="12.5" letter-spacing="1.4" text-anchor="middle" fill="#FFFFFF">OPEN</text>'+pin(cx,y+8,'#8B95A3',false);}
g+='</g>';y+=h+26;return g}
s+=ed('instinct','YOUR INSTINCT',P1,'state it in plain words',true);
s+=ed('caseAgainst','THE CASE AGAINST',REDI,'argue like you mean it',false);
s+=ed('verdict','THE VERDICT',P3,'decide on the instinct',false);
y+=14;
if(rec.revealed){
s+='<text x="'+cx+'" y="'+y+'" font-family="Cormorant Garamond" font-weight="500" font-size="19" letter-spacing="1.6" text-anchor="middle" fill="'+INK+'">FOR AND AGAINST</text><line x1="'+(cx-90)+'" y1="'+(y+10)+'" x2="'+(cx+90)+'" y2="'+(y+10)+'" stroke="'+FOREST+'" stroke-width="1.4" opacity="0.7"/>';
var sub=wrapText('Sample positions \u2014 two strong versions of the argument, written in advance. They are not a response to what you wrote.',iw,4,15,2);
sub.forEach(function(ln,i){s+='<text x="'+cx+'" y="'+(y+36+i*20)+'" font-family="Cormorant Garamond" font-style="italic" font-size="15" text-anchor="middle" fill="'+INK+'" opacity="0.65">'+esc(ln)+'</text>'});
y+=36+sub.length*20+22;
[['advocate','\u2726 THE ADVOCATE',GOLDT,dr.advocate],['skeptic','\u25C8 THE SKEPTIC',REDI,dr.skeptic]].forEach(function(c){var L=wrapText(c[3],iw-6,14,17,3),h=66+L.length*23+34;
s+='<g id="drill-rv-'+c[0]+'" class="bd-click" style="cursor:pointer">'+mc(mx,y,cw,h,c[1],c[2]);
L.forEach(function(ln,i){s+='<text x="'+ix+'" y="'+(y+70+i*23)+'" font-family="Cormorant Garamond" font-style="italic" font-size="17" fill="'+INK+'">'+esc(ln)+'</text>'});
s+=foot('TAP TO READ',mx+cw-18,y+h-16,'end')+'</g>'+pin(cx,y+8,c[2],false)+'</g>';y+=h+26});
y+=10;
}else{s+='<g id="drillReveal" style="cursor:pointer"><g filter="url(#cardsh)"><rect x="'+(cx-130)+'" y="'+y+'" width="260" height="46" rx="23" fill="'+GOLDT+'"/></g><text x="'+cx+'" y="'+(y+29)+'" font-family="DM Mono" font-size="14" letter-spacing="2" text-anchor="middle" fill="#FFFFFF">FOR AND AGAINST</text></g>';y+=76}
if(rec.completedAt)s+='<g><rect x="'+(cx-150)+'" y="'+y+'" width="300" height="46" rx="23" fill="'+FOREST+'" opacity="0.85"/><text x="'+cx+'" y="'+(y+29)+'" font-family="DM Mono" font-size="14" letter-spacing="1.8" text-anchor="middle" fill="#FFFFFF">\u2713 EXERCISE COMPLETE</text></g>';
else if(ready)s+='<g id="drillComplete" style="cursor:pointer"><g filter="url(#cardsh)"><rect x="'+(cx-160)+'" y="'+y+'" width="320" height="46" rx="23" fill="'+FOREST+'"/></g><text x="'+cx+'" y="'+(y+29)+'" font-family="DM Mono" font-size="14" letter-spacing="1.8" text-anchor="middle" fill="#FFFFFF">MARK EXERCISE COMPLETE</text></g>';
else{s+='<g><rect x="'+(cx-160)+'" y="'+y+'" width="320" height="46" rx="23" fill="rgba(255,255,255,0.45)" stroke="rgba(30,37,48,0.3)"/><text x="'+cx+'" y="'+(y+29)+'" font-family="DM Mono" font-size="14" letter-spacing="1.8" text-anchor="middle" fill="'+INK+'" opacity="0.5">MARK EXERCISE COMPLETE</text></g>';
var nt=wrapText('Fill in your instinct, the case against, and the verdict first.',iw,3,16,2);nt.forEach(function(ln,i){s+='<text x="'+cx+'" y="'+(y+76+i*21)+'" font-family="Cormorant Garamond" font-style="italic" font-size="16" text-anchor="middle" fill="'+INK+'" opacity="0.6">'+esc(ln)+'</text>'});y+=(nt.length-1)*21}
y+=(rec.completedAt||ready)?76:100;
var Hd=y+20;
return '<svg viewBox="0 0 '+vb+' '+Hd+'" width="100%" preserveAspectRatio="xMidYMin meet" style="width:100%;height:auto;display:block" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(vb,Hd)+s+'</svg>'}

function renderDrillPage(){
var dr=getDrillDef(activeId);
if(!dr){currentPage='lab';return renderLab()}
var rec=drillRec(activeId);
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px;max-width:860px">';
h+='<button class="btn-ghost" onclick="go(\'lab\')" style="margin-bottom:24px;font-size:12px;padding:8px 18px">\u2190 Practice</button>';
h+='<div class="dec-meta" style="margin-bottom:12px"><span class="offer-tag" style="color:var(--gold)">Drill</span><span class="offer-tag">'+esc(dr.domain)+'</span>'+(rec.completedAt?'<span class="offer-tag" style="color:var(--gold-light)">\u2713 Run</span>':'')+'</div>';
h+='<h2 style="font-family:var(--serif);font-size:clamp(28px,3vw,42px);font-weight:300;line-height:1.1;margin-bottom:24px">'+esc(dr.title)+'</h2>';
h+='<div class="drill-scenario">'+esc(dr.scenario)+'</div>';
h+=drillQ(Object.assign({},DRILL_QS.instinct,{value:rec.instinct}));
h+=drillQ(Object.assign({},DRILL_QS.caseAgainst,{value:rec.caseAgainst}));
h+='<div class="flow-q'+(rec.verdict?' answered':'')+'"><div class="flow-q-head"><div class="flow-q-dot"></div><div class="flow-q-label"><span class="flow-q-num">Q3</span> \u2014 Your instinct \u2014 where did it end up?</div></div>';
h+='<div class="verdict-row">';
h+='<button class="verdict-btn'+(rec.verdict==='stick'?' on':'')+'" onclick="setDrillVerdict(\'stick\')">Sticking with it</button>';
h+='<button class="verdict-btn'+(rec.verdict==='adjust'?' on':'')+'" onclick="setDrillVerdict(\'adjust\')">Adjusting it</button>';
h+='<button class="verdict-btn'+(rec.verdict==='drop'?' on':'')+'" onclick="setDrillVerdict(\'drop\')">Dropping it</button>';
h+='</div></div>';
if(!rec.revealed){
h+='<div style="margin-top:32px;text-align:center"><button class="btn-gold" onclick="revealDrill()">For and Against</button></div>';
}else{
h+='<div style="margin-top:48px"><div class="section-label" style="margin-bottom:8px">For and Against</div>';
h+='<div style="font-family:var(--serif);font-size:16px;font-style:italic;color:var(--stone);margin-bottom:20px">Sample positions \u2014 two strong versions of the argument, written in advance. They are not a response to what you wrote.</div>';
h+='<div class="reveal-card"><div class="reveal-card-label">\u2726 The Advocate: the fluent case for the tempting call</div><div class="reveal-card-body">'+esc(dr.advocate)+'</div></div>';
h+='<div class="reveal-card"><div class="reveal-card-label" style="color:#E07788">\u25C8 The Skeptic: the counter-case</div><div class="reveal-card-body">'+esc(dr.skeptic)+'</div></div>';
h+='</div>'; /* debrief card + breaker tail + Q4 removed from render, 29 Jul (UAT ruling); the debrief and breaker copy stay in DRILLS */
}
var mcReady=!!(rec.instinct&&rec.caseAgainst&&rec.verdict);
if(rec.completedAt)h+='<div style="margin-top:36px;text-align:center"><button class="btn-gold" disabled style="opacity:0.55;cursor:default">\u2713 Exercise complete</button><div style="margin-top:10px;font-family:var(--mono);font-size:12px;color:var(--stone);letter-spacing:.06em"><a style="color:var(--gold);cursor:pointer" onclick="go(\'lab\')">Back to Practice</a></div></div>';
else h+='<div style="margin-top:36px;text-align:center"><button class="btn-gold" '+(mcReady?'onclick="completeDrill()"':'disabled style="opacity:0.4;cursor:default"')+'>Mark exercise complete</button>'+(mcReady?'':'<div style="margin-top:10px;font-family:var(--mono);font-size:12px;color:var(--stone);letter-spacing:.06em">Fill in your instinct, the case against, and the verdict first.</div>')+'</div>';
h+='</div></div>';
return h;
}

// ============================================================
// NOTES
// ============================================================
var notesOpen=false;
function toggleNotes(){
notesOpen=!notesOpen;
var btn=$('notesNavBtn');if(btn)btn.className='btn-ghost pad-chip-md nav-action'+(notesOpen?' nav-action-on':'');
$('notesPanel').className='notes-panel'+(notesOpen?' open':'');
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
h+='<div class="notes-context">No situation selected</div><div class="notes-list"><div class="notes-empty">Open a situation from Practice to start taking notes.</div></div>';
panel.innerHTML=h;return;
}
h+='<div class="notes-context">'+esc(d.title)+'</div>';
h+='<div class="notes-list" id="notes-scroll">';
if(!d.notes||!d.notes.length)h+='<div class="notes-empty">No notes yet. Capture anything you want to remember.</div>';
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
function callClaude(userPrompt,cb,fallback){
fetch(CLAUDE_API_URL,{
method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({model:'claude-sonnet-4-20250514',max_tokens:1000,messages:[{role:'user',content:userPrompt}]})
}).then(function(r){return r.json()}).then(function(d){
var t='';if(d&&d.content){for(var i=0;i<d.content.length;i++){if(d.content[i].type==='text')t+=d.content[i].text}}
if(t)cb(t.trim());else fallback();
}).catch(function(){fallback()});
}

function situationContext(d){
var f=d.flow||{};
return 'SITUATION: '+d.title+'\nDESCRIPTION: '+(d.description||'-')+'\nINSTINCT (what they want to do): '+(f.instinct||'-')
+'\nTHEIR STAKE (what following the instinct gets them): '+(f.stake||'-')
+'\nFROM THE OTHER CHAIR: '+(f.chair||'-')+'\nWHO ELSE IT AFFECTS: '+(f.others||'-')
+'\nAS A RULE (instinct universalized): '+(f.principle||'-')
+'\nRESPECT TEST: '+(f.identity||'-')
+'\nTHE CASE AGAINST THE INSTINCT: '+(f.caseAgainst||'-')
+'\nVERDICT ON THE INSTINCT: '+(f.verdict==='stick'?'sticking with it':f.verdict==='adjust'?'adjusting it':f.verdict==='drop'?'dropping it':'-')
+'\nBETTER PATH: '+(f.betterPath||'-')+'\nTHE CALL: '+(f.theCall||'-')
+styleContext();
}

function styleContext(){
var out='';
var wl=getWatchLens();
if(wl)out+='\nTHEIR STYLE WATCH-LENS (self-assessment prediction): '+wl.label+' \u2014 '+wl.why+'.';
var verd=0,stuck=0;
for(var i=0;i<data.decisions.length;i++){var fv=data.decisions[i].flow||{};if(fv.verdict){verd++;if(fv.verdict==='stick')stuck++}}
if(verd>=2)out+='\nTRACK RECORD: their instinct survived the lenses unchanged in '+stuck+' of '+verd+' tested situations.';
var br=getBreakerLens();
if(br)out+='\nWHAT BREAKS IT: in their look backs, '+br.label+' is the lens that catches their instinct ('+br.n+' of '+br.total+').';
return out;
}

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
h+='<div style="flex:1;display:flex;align-items:center;justify-content:center;padding:40px;text-align:center"><div><div style="font-size:40px;margin-bottom:20px;opacity:.3">\u2726</div><div style="font-family:var(--serif);font-size:22px;font-weight:300;margin-bottom:12px">No situation selected</div><div style="font-size:14px;color:var(--stone);line-height:1.6;margin-bottom:24px">Open a situation from the Practice tab to start examining.</div><button class="btn-gold" onclick="toggleCoach();go(\'lab\')" style="font-size:12px;padding:10px 20px">Go to Practice</button></div></div>';
panel.innerHTML=h;return;
}
h+='<div class="coach-context"><div class="coach-context-title">'+esc(d.title)+'</div><div class="coach-context-meta">'+esc(d.category)+' \u00B7 '+dashSectionsDone(d)+'/8 sections</div></div>';
h+='<div style="padding:12px 24px 0;flex-shrink:0">'+aiToggleHtml()+'</div>';
var msgs=d._coachMsgs||[];
h+='<div class="coach-msgs" id="coach-scroll">';
if(!msgs.length){
h+='<div class="coach-msg ai"><div class="coach-sender">\u2726 The Examiner</div>I can see your full read on <strong>'+esc(d.title)+'</strong>. The prompts below each open a different door, or you can switch the engine to AI and ask me anything.</div>';
}
for(var i=0;i<msgs.length;i++){
var m=msgs[i];
h+='<div class="coach-msg '+m.role+'"><div class="coach-sender">'+(m.role==='ai'?'\u2726 The Examiner':'You')+'</div>'+esc(m.text).replace(/\n/g,'<br>')+'</div>';
}
h+='<div id="coach-loading" style="display:none" class="coach-msg ai"><div class="coach-sender">\u2726 The Examiner</div><span style="color:var(--stone);font-style:italic">Thinking\u2026</span></div>';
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
var presets=[],f=d.flow||{};
if(!f.stake)presets.push({l:'Help me name my stake',q:'stake'});
if(!f.chair)presets.push({l:'Help me see the other side',q:'others'});
if(!f.principle)presets.push({l:'Is this really a principle thing?',q:'principle'});
if(!f.theCall)presets.push({l:'I keep softening my answer',q:'soften'});
presets.push({l:'I\u2019m stuck',q:'stuck'});
presets.push({l:'Am I overthinking this?',q:'over'});
presets.push({l:'Push me harder',q:'push'});
return presets;
}

var COACH_LIB={
stuck:'Stuck usually means one lens is doing all the talking. Look at the four lens names on Part II of the board and find the one with the least written under it. Start there. Ten minutes work on the thinnest lens will move you further than an hour in the full one.',
over:'Maybe, and that is a fine answer. Not every call is a moral one. Here is a quick test: Is anyone genuinely wronged here, rather than merely inconvenienced? If not, trust the ordinary call and move on. If you hesitated on that question, the hesitation is worth one pass through The People.',
push:'Answer in one sentence with no qualifiers. If the person most affected were in the room, would you describe your plan in the same words you just used? If yes, commit. If you would soften a word, that word is where the work is.',
stake:'Everyone has a stake, whether it is comfort, standing, being liked, or skipping a hard conversation. Naming yours is not a confession. It is a way of seeing the decision clearly. What is the small, slightly awkward thing you get if this goes your way? Write it down and see whether the call still stands next to it.',
others:'\u201CThe team\u201D and \u201Cthe business\u201D are categories. Name one actual person whose week changes because of this, and tell the situation in their words. If you cannot picture a face yet, that is the gap. It is not a flaw, just the next thing to fill in.',
principle:'Try this test. Would you be willing to describe your plan, in plain words, publicly to everyone it affects at once? Whatever sentence you would phrase carefully in that room marks where the line is. Name the line and check your call against it.',
soften:'Read your last line back and count the hedges. A call with three maybes is a draft rather than a call. Drafts are fine, but know which one you are holding. State the call once, in a single sentence with no qualifiers, and see how it feels.'
};
function sendPreset(idx){
var presets=window._coachPresets;if(!presets||!presets[idx])return;
var key=presets[idx].q;var reply=COACH_LIB[key]||COACH_LIB.stuck;
pushCoach('You',presets[idx].l);pushCoach('ai',reply);
}
function sendCoach(){
var inp=$('coach-input');if(!inp||!inp.value.trim())return;
var msg=inp.value.trim();inp.value='';
pushCoach('You',msg);
var d=getD();
if(aiOn()&&d){
var lc=$('coach-loading');if(lc)lc.style.display='block';
callClaude('You are The Examiner: a Socratic coach inside a reflection tool for ethical decisions. The person is working the situation below. Answer their question in 60-120 words, second person, plain text. Coach by asking at most one sharp question and pointing at the relevant lens (Your Stake / The People / The Principle / Who This Makes You). If their style watch-lens or track record is provided, use it to aim \u2014 e.g. if a lens usually catches their instinct and they haven\u2019t worked it yet in this situation, point there. Never tell them what their decision should be; never moralize; assume good faith.\n\n'+situationContext(d)+'\n\nTHEIR QUESTION: '+msg,
function(t){pushCoach('ai',t)},
function(){pushCoach('ai','I could not reach the AI engine just now. The prompts above each open a different door into the same work.')});
}else{
pushCoach('ai','The built-in Examiner works through the prompts above, and each one opens a different door into your own perspective. Switch the engine to AI for free-form coaching.');
}
}
function pushCoach(role,text){
var d=getD();if(!d)return;if(!d._coachMsgs)d._coachMsgs=[];
d._coachMsgs.push({role:role==='You'?'user':'ai',text:text});
saveData();renderCoachPanel();
}

// ============================================================
// DASHBOARD
// ============================================================
function dashSectionsDone(d){
var n=0;
for(var i=0;i<FLOW_SECTIONS.length;i++){if(sectionDone(d,FLOW_SECTIONS[i].id))n++}
return n;
}

function buildNudges(){
var nudges=[];
for(var i=0;i<data.decisions.length;i++){
var d=data.decisions[i],f=d.flow||{},age=daysSince(d.createdAt);
if(d.resolved&&!f.whatHappened&&!f.instinctTrust){
nudges.push({priority:0,icon:'\u26A0',color:'#E07788',text:'<strong>'+esc(d.title)+'</strong> has a final call but no look back yet. The Look Back is where the skill compounds, so close the loop.',action:'go(\'detail\',\''+d.id+'\')',btn:'Open The Look Back'});
}else if(!d.resolved&&f.theCall&&age>=7){
nudges.push({priority:1,icon:'\u25C8',color:'var(--gold-light)',text:'You made your call on <strong>'+esc(d.title)+'</strong> '+age+' days ago. How did it land?',action:'go(\'detail\',\''+d.id+'\')',btn:'Open The Look Back'});
}else if(!d.resolved&&!f.theCall&&age>=7){
nudges.push({priority:2,icon:'\u25C7',color:'var(--stone)',text:'<strong>'+esc(d.title)+'</strong> has been open '+age+' days without a call. Ten focused minutes would move it.',action:'go(\'detail\',\''+d.id+'\')',btn:'Continue'});
}
}
nudges.sort(function(a,b){return a.priority-b.priority});
return nudges;
}

var profileGenerating=false,profileError=false; /* the AI assessment call state (ruled 29 Jul: all-in AI; no mechanical path) */
function buildAssessPrompt(){
var p='You are the assessment engine inside a reflective practice tool for ethical decision-making. The user has worked through real ethical situations from their own life, writing answers at each step. Your job is to read everything they wrote and produce (1) calibrated scores on five dimensions of ethical decision-making style, and (2) a written profile.\n\n';
p+='The five dimensions, each scored 0\u2013100. Score from evidence of how this person actually reasons \u2014 never from vocabulary alone. 0 and 100 are the poles; 50 means balanced or insufficient evidence.\n\n';
p+='1. OUTCOMES (0) vs PRINCIPLES (100). Does their reasoning run on consequences \u2014 who gets hurt, what it costs, how things land \u2014 or on rules, lines, duties, and what they owe? Look at where their reasoning does its real work, especially in the case against their own instinct: which considerations actually move their conclusions, not which words appear.\n';
p+='2. SELF-SCRUTINIZING (0) vs SELF-TRUSTING (100). When asked what they personally stood to gain, did they genuinely implicate themselves \u2014 name a temptation, an advantage, a bias \u2014 or wave the question off? Honest self-implication scores low; quick dismissal or confident self-clearance scores high. Depth of engagement matters, not length: one sharp admission outweighs a paragraph of throat-clearing.\n';
p+='3. DECISIVE (0) vs DELIBERATIVE (100). Behavioral, from the timestamps: how long from opening a situation to pressing a verdict? Same-day verdicts lean decisive; weeks lean deliberative. Also weigh whether verdicts moved off the initial instinct after examination \u2014 genuine movement leans mildly deliberative.\n';
p+='4. BROAD-RESPONSIBILITY (0) vs DEFINED-ROLE (100). In who-this-makes-you, do they own the choice as theirs \u2014 my call, on me, I am responsible \u2014 or locate it outside themselves: policy, hierarchy, not-my-place, what everyone does? Read the stance, not the phrasing; a person can own a choice in reluctant words.\n';
p+='5. CANDID (0) vs DIPLOMATIC (100). In their verdicts and planned calls, do they move toward direct disclosure \u2014 telling people straight, in the open \u2014 or toward managed timing, softening, and indirect routes? Neither pole is a virtue; you are describing a style.\n\n';
p+='Scoring discipline: stay near 50 wherever the evidence is thin, and let scores move outward only as evidence accumulates across situations. Never let one situation set an extreme. If a dimension has no evidence at all, score exactly 50.\n\n';
p+='Weighting: the user\u2019s real situations are the primary evidence. Practice exercises (below, if any) are secondary evidence \u2014 the scenarios are authored by the module and only the answers are the user\u2019s, so they corroborate a lean but never drive one. A lean supported only by practice exercises stays near 50. Timestamps apply to real situations only.\n\n';
p+='The written profile: second person, addressed to the user. Ground every claim in what they actually wrote \u2014 quote or closely paraphrase their own words as evidence where it sharpens the point. No flattery, no filler, no consultancy language; plain, specific, and direct, like a perceptive colleague who read everything. Format it as ONE text: a lead of 2\u20133 sentences (the overall shape of how they decide, including how often their instinct survived examination), then these four sections, each introduced by its header on its own line exactly as written here \u2014 STRENGTHS: (2\u20133 entries: what they demonstrably do well, each anchored in their answers) BLIND SPOTS: (1\u20133 entries: the question they most reliably underweight, and what it costs them) PATTERNS: (1\u20132 entries: what recurs across situations) FOR NEXT TIME: (one concrete, checkable instruction for their next situation).\n\n';
p+='Respond with ONLY a JSON object, no markdown fences, no preamble: {"scores":{"outcomes_principles":N,"scrutiny_trust":N,"decisive_deliberative":N,"broad_defined":N,"candor_diplomatic":N},"profile":"<the formatted text>"}\n\n';
p+='Here are the situations, with the user\u2019s answers verbatim:\n';
var QL={};for(var sk in SECTIONS){(SECTIONS[sk].qs||[]).forEach(function(q){QL[q.key]=q.label})}
QL.verdict='The verdict on the instinct (stick / adjust / drop)';QL.theCall='The concrete call';QL.betterPath='Is there a better path?';QL.whatHappened='What happened (look back)';QL.instinctTrust='Did the instinct deserve the trust (look back)';
data.decisions.forEach(function(dd,di){
var f=dd.flow||{};
p+='\n--- Situation '+(di+1)+': '+(dd.title||'Untitled')+' ('+(dd.category||'uncategorized')+') ---\n';
p+='Opened: '+new Date(dd.createdAt||0).toISOString().slice(0,10);
if(f.verdictAt)p+=' \u00B7 First verdict pressed: '+new Date(f.verdictAt).toISOString().slice(0,10)+' ('+Math.round(((f.verdictAt-(dd.createdAt||f.verdictAt))/86400000)*10)/10+' days after opening)';
p+='\n';
for(var qk in f){if(qk==='verdictAt'||!f[qk]||typeof f[qk]!=='string')continue;
p+=(QL[qk]||qk)+': '+f[qk]+'\n'}
});
var drx=[];DRILLS.forEach(function(dr){var rec=(data.drills||{})[dr.id];if(rec&&(rec.instinct||rec.caseAgainst||rec.verdict))drx.push({dr:dr,rec:rec})});
if(drx.length){
p+='\n=== Practice exercises (secondary evidence \u2014 weigh these lightly) ===\n';
drx.forEach(function(x,xi){
p+='\n--- Exercise '+(xi+1)+': '+x.dr.title+' ---\n';
p+='Scenario (authored by the module): '+x.dr.scenario+'\n';
if(x.rec.instinct)p+='Their instinct: '+x.rec.instinct+'\n';
if(x.rec.caseAgainst)p+='Their case against it: '+x.rec.caseAgainst+'\n';
if(x.rec.verdict)p+='Their verdict on the instinct: '+x.rec.verdict+'\n';
});
}
return p;
}
function generateProfile(){
var decs=data.decisions,total=decs.length;
if(total<2||profileGenerating)return;
profileGenerating=true;profileError=false;if(currentPage==='dashboard'&&document.getElementById('boardShell'))bdRenderDash();else render();
fetch(CLAUDE_API_URL,{
method:'POST',
headers:{'Content-Type':'application/json'},
body:JSON.stringify({model:'claude-sonnet-4-6',max_tokens:3000,messages:[{role:'user',content:buildAssessPrompt()}]})
}).then(function(r){return r.json()}).then(function(j){
var text='';
if(j.content){for(var ci=0;ci<j.content.length;ci++)if(j.content[ci].text)text+=j.content[ci].text}
var parsed=JSON.parse(text.replace(/```json|```/g,'').trim());
var ks=['outcomes_principles','scrutiny_trust','decisive_deliberative','broad_defined','candor_diplomatic'];
var sc={};for(var ki=0;ki<ks.length;ki++){var v=Number(parsed.scores[ks[ki]]);if(isNaN(v))throw new Error('score '+ks[ki]);sc[ks[ki]]=Math.max(0,Math.min(100,Math.round(v)))}
if(typeof parsed.profile!=='string'||parsed.profile.indexOf('STRENGTHS')<0)throw new Error('profile shape');
data.profile={text:parsed.profile,scores:sc,generatedAt:Date.now(),decisionCount:total,drillCount:Object.keys(data.drills||{}).filter(function(k){var r=data.drills[k];return r&&(r.instinct||r.caseAgainst||r.verdict)}).length};
profileGenerating=false;
saveData();if(currentPage==='dashboard'&&document.getElementById('boardShell'))bdRenderDash();else render();
}).catch(function(err){
console.error('Assessment error:',err);
profileGenerating=false;profileError=true;if(currentPage==='dashboard'&&document.getElementById('boardShell'))bdRenderDash();else render();
});
}


// ============================================================
// SELF-ASSESSMENT
// ============================================================
var assessStep=0;
var assessHistIdx=null;
var assessGhostSel={},assessGhostOffer=[];
var assessQTimer=null; /* the 15s soft countdown (ruled 29 Jul, UAT): a signal, not a gate \u2014 at zero the nudge shows and nothing locks */ /* ruled July 29: compare checkboxes \u2014 ghost threads are opt-in, max the last three offered, keyed by completedAt */
var ASSESS_DIMS=[
{id:'outcomes_principles',ck:'goldT',left:'Outcomes',right:'Principles',icon:'\u2696'},
{id:'scrutiny_trust',ck:'p1',left:'Self-scrutinizing',slabLeft:'Self-scrutiny',right:'Self-trusting',icon:'\u25C9'},
{id:'decisive_deliberative',ck:'red',left:'Decisive',right:'Deliberative',icon:'\u25C6'},
{id:'broad_defined',ck:'brown',left:'Broad-responsibility',right:'Defined-role',icon:'\u25CE'} /* ck slate\u2192brown (Paul's ruling, 29 Jul); slab short form withdrawn (Paul, 29 Jul: full word restored once the hi-row shrink+spread landed) */,
{id:'candor_diplomatic',ck:'purple',left:'Candid',right:'Diplomatic',icon:'\u2726'}
];
var ASSESS_QS=[
{scenario:'A white lie on a status update would keep a panicking client calm. You expect to fix the problem by Friday, so the lie seems to harm no one.',
optA:'A lie is still a lie. Tell them the real status.',
optB:'Spare them two days of pointless panic. Give them the calm version now and the fix on Friday.',
dims:[{d:'outcomes_principles',a:100,b:0}]},
{scenario:'You spot a real error in a peer\u2019s slide five minutes before the client call.',
optA:'Tell them straight, right now.',
optB:'Fix it without comment, or mention it gently afterward.',
dims:[{d:'candor_diplomatic',a:0,b:100}]},
{scenario:'You were passed over for the opportunity to lead a new initiative, but you have become increasingly sure the initiative is flawed.',
optA:'First check whether the snub is coloring my read.',
optB:'Trust my judgment. Being overlooked does not make me wrong.',
dims:[{d:'scrutiny_trust',a:0,b:100}]},
{scenario:'Another department is mislabeling a spec and not drawing attention to it. It is not your team, and it is not your job.',
optA:'I raise it. If I can see it, it is partly mine.',
optB:'It is their domain and their call. Respecting lanes is a key part of working well together.',
dims:[{d:'broad_defined',a:0,b:100}]},
{scenario:'Your team is split on a direction, the client meeting is tomorrow, and neither option is clean.',
optA:'Make the best call I can and commit.',
optB:'Hold off, gather more information, and resist forcing the call.',
dims:[{d:'decisive_deliberative',a:0,b:100}]},
{scenario:'A rule you are asked to apply will produce a clearly unfair result for one customer. You have just enough discretion to make an exception.',
optA:'Apply the rule evenly and push to get it fixed. Case-by-case exceptions unravel fairness.',
optB:'Use the discretion. Rules exist to serve people, and this case is exactly why the latitude to work around the rules exists.',
dims:[{d:'outcomes_principles',a:100,b:0},{d:'broad_defined',a:0,b:100}]},
{scenario:'You have concluded that your manager\u2019s pet plan is wrong.',
optA:'Say so directly, in the next meeting.',
optB:'Hold back, build the case, and raise it carefully later.',
dims:[{d:'candor_diplomatic',a:0,b:100},{d:'decisive_deliberative',a:0,b:100}]},
{scenario:'A shortcut would benefit everyone, including you.',
optA:'Pin down whether I\u2019m only interested in how it affects \u201Ceveryone\u201D because I want to validate the benefit for \u201Cme.\u201D Ask yourself whether using \u201Ceveryone\u201D as cover crosses a line.',
optB:'The outcome is good for everyone. Endless auditing of motives is its own trap.',
dims:[{d:'scrutiny_trust',a:0,b:100},{d:'outcomes_principles',a:100,b:0}]},
{scenario:'A friend on another team is about to make a mistake you can see coming.',
optA:'Step in and tell them plainly.',
optB:'It is their call. If I say anything, I keep it light and indirect.',
dims:[{d:'broad_defined',a:0,b:100},{d:'candor_diplomatic',a:0,b:100}]},
{scenario:'New information suggests that a decision you already made was wrong.',
optA:'Reopen it and interrogate my earlier reasoning.',
optB:'Trust the call I made rather than relitigating everything.',
dims:[{d:'decisive_deliberative',a:100,b:0},{d:'scrutiny_trust',a:0,b:100}]}
];

var ASSESS_NARR={
outcomes_principles:[
'When you face an ethical decision, you start from its consequences. You judge a choice by what it will actually do to the people involved, weighing the harm it causes against the good. Your strength is that you stay flexible and humane. Your risk is that a persuasive calculation of the benefits can talk you across a line you should not cross.',
'You weigh consequences and principles against each other and let each one check the other. That makes you hard to push into blind rule-following or pure expediency. In a fast-moving decision, though, you may stall over which of the two should win.',
'When you face an ethical decision, you start from your principles. For you, some lines hold no matter how good the payoff for crossing them would be. Your strength is that you are dependable and hard to corrupt with an attractive result. Your risk is that you may keep defending a rule past the point where the rule itself is doing real harm.'],
scrutiny_trust:[
'When you face an ethical decision, you start by questioning your own motives. You assume that some of your reasoning serves your own interests until you have checked it. Your strength is that you are hard to fool, including by yourself. Your risk is paralysis: too much self-doubt can leave you distrusting judgments that were actually sound.',
'You question yourself enough to stay honest and you trust yourself enough to act. Your risk is defaulting to whichever of the two feels easier on the day.',
'When you face an ethical decision, you trust your own moral judgment. You read the situation and act on that reading without endless second-guessing. Your strength is clarity and conviction. Your risk is that the one motive you never examined turns out to be the blind spot.'],
decisive_deliberative:[
'You make ethical decisions quickly. Once you see the situation, you make the call and move, because sitting in ambiguity feels like avoidance. Your strength is that you do not leave hard calls hanging. Your risk is that you settle the question before you have seen the whole situation.',
'You give an ethical decision the time it needs, but not more. You can hold a question open without rushing to settle it, and you do not let it drift unresolved. Your risk is misjudging the moments when speed genuinely matters.',
'You take your time over ethical decisions. You stay with the complexity and resist settling the question too early. Your strength is that you are thorough and rarely blindsided. Your risk is that while you deliberate, the delay becomes a decision of its own, made without you ever choosing it.'],
broad_defined:[
'You take a wide view of what you are responsible for. If you can see a problem, you treat it as partly yours to deal with, whether or not it sits inside your role. Your strength is that very little slips past you unaddressed. Your risk is overreach: stepping in where the decision rightly belongs to someone else.',
'You take responsibility for what is yours and flag what is not, without either hiding from problems or taking them over. Cases that sit in the gray zone between the two can still catch you flat-footed.',
'You keep to the responsibilities of your own role. You respect the limits of your standing and other people\u2019s right to make their own calls. Your strength is focus, and you do not trespass on other people\u2019s ground. Your risk is that \u201Cnot my call\u201D becomes a place to hide from problems you could help with.'],
candor_diplomatic:[
'When an ethical situation calls for a hard truth, you say what needs to be said plainly and directly. Your strength is that people always know where they stand with you. Your risk is that bluntness lands as a blow, and the person stops listening before the message arrives.',
'You tell the truth, but you choose the moment and the words. Your risk is that the right moment keeps receding until it never arrives.',
'When an ethical situation calls for a hard truth, you deliver it with tact and careful timing. Your strength is that you keep the relationship, and the door, open. Your risk is that you soften the message until the point of it is lost.']
};


function getWatchLens(){
var a=data.assessment;if(!a||!a.scores||!a.completedAt)return null;
var s=a.scores,c=[];
if(s.scrutiny_trust>=60)c.push({sec:'stake',label:'Your Stake',mag:Math.abs(s.scrutiny_trust-50),why:'You trust your own read quickly, so Your Stake is the lens you are most likely to rush past'});
if(s.outcomes_principles>=60)c.push({sec:'people',label:'The People',mag:Math.abs(s.outcomes_principles-50),why:'Your answers lean toward principle, so The People is the lens you are most likely to rush past'});
if(s.outcomes_principles<=40)c.push({sec:'principle',label:'The Principle',mag:Math.abs(s.outcomes_principles-50),why:'your answers lean toward outcomes, so The Principle is the lens you are most likely to rush past'});
if(s.broad_defined>=60)c.push({sec:'identity',label:'Who This Makes You',mag:Math.abs(s.broad_defined-50),why:'You keep to a defined role, so Who This Makes You is the lens you are most likely to rush past'});
if(!c.length)return null;
c.sort(function(x,y){return y.mag-x.mag});
return c[0];
}

function computeAssessScores(){
var a=data.assessment&&data.assessment.answers?data.assessment.answers:{};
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
if(scores.outcomes_principles>=60)tips.push('Your answers prioritize principles. Spend extra time on <strong>The People</strong> lens when working through an ethical question because seeing the choice from the other person\u2019s chair is sometimes a challenge for you.');
else if(scores.outcomes_principles<=40)tips.push('Your answers prioritize outcomes. Spend extra time on <strong>The Principle</strong> lens and name the line you are drawing, not just the effects of crossing it.');
if(scores.scrutiny_trust>=60)tips.push('Your answers lean toward trusting your own read. Do not rush the <strong>Your Stake</strong> lens. Its question about what you personally get out of this situation is built to catch exactly what an overconfident read will skip past.');
if(scores.broad_defined>=60)tips.push('Your answers lean toward staying inside your defined role. When you work through the <strong>Who This Makes You</strong> lens, check that \u201Cnot my call\u201D is a real boundary and not just the easiest exit.');
if(scores.candor_diplomatic>=60)tips.push('Your answers lean toward diplomacy. Part III will ask you to state your call about a situation in plain words. Check that handling the situation gently does not turn into not handling it at all.');
if(scores.decisive_deliberative<=40)tips.push('Your answers lean toward deciding quickly. Reflect carefully on The Case Against before you confirm your first call.');
if(!tips.length)tips.push('Your style is balanced across all five dimensions, which is a real strength. Practice will show you which lens does the most work for you. Watch for it in The Look Back.');
var h='<div class="assess-guidance">';
h+='<div class="assess-guidance-title">What This Means in Practice</div>';
h+='<div class="assess-guidance-body">';
for(var i=0;i<tips.length;i++)h+='<p style="margin-bottom:'+(i<tips.length-1?'12px':'0')+'">'+tips[i]+'</p>';
h+='</div></div>';
return h;
}

function buildAssessHistory(){
var hist=data.assessmentHistory||[];
if(hist.length<2)return'';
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
h+='<div style="font-family:var(--mono);font-size:11px;color:var(--paper);letter-spacing:.04em">'+fmt(e.completedAt)+(isLatest?' <span style="color:var(--gold)">\u00B7 Latest</span>':'')+'</div>';
if(isLatest)h+='<span style="font-family:var(--mono);font-size:11px;color:var(--stone);letter-spacing:.1em;text-transform:uppercase">Showing now</span>';
else h+='<button class="btn-ghost" onclick="assessHistIdx='+idx+';render();window.scrollTo(0,0)" style="font-size:12px;padding:6px 14px">View</button>';
h+='</div>';
}
h+='</div></div>';
return h;
}

function renderAssess(){
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px"><div class="section-label reveal">Assess</div><div class="section-title reveal" style="margin-bottom:40px">Your Ethical <em>Style</em></div>';
h+='<details class="video-collapse reveal"'+(vidCollapsed.assess?'':' open')+' ontoggle="vidToggle(\'assess\',this.open)"><summary><span>Watch: How to approach your assessment</span><span class="vc-chevron">\u25BE</span></summary><div class="vc-body"><div class="overview-video-card"><video class="overview-video" controls preload="auto" playsinline poster="Ethics Engine - ASSESS.jpg"><source src="Ethics Engine - ASSESS.mp4" type="video/mp4">Your browser does not support embedded video.</video></div></div></details>';
h+='<div class="board-stage view-files" id="boardStage"><div class="board-layout"><div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div></div></div></div>';
h+='</div></div>';
setTimeout(bdRenderAssess,0);
return h;
}

/* Adapter: module assessment store → builder clipboard state */
function sectionPct(d,secId){
var f=d.flow||{};
var sec=null;for(var i=0;i<FLOW_SECTIONS.length;i++){if(FLOW_SECTIONS[i].id===secId)sec=FLOW_SECTIONS[i]}
if(!sec)return 0;
if(secId==='situation'){var n0=0;if(d.description)n0+=50;if(f.instinct)n0+=50;return n0}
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
[{key:'strengths',title:'Strengths',icon:'\u2726',color:'#4FB39A'},{key:'blindspots',title:'Watch For',icon:'\u25C9',color:'#E07788'}],
[{key:'patterns',title:'Patterns',icon:'\u25C8',color:'#6B9FE0'},{key:'nexttime',title:'For Next Time',icon:'\u2192',color:'var(--gold-light)'}]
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

/* buildRevealedScores removed 29 Jul (Paul's ruling): the mechanical scorer is gone; Revealed in Practice paints only from the AI assessment. */
function buildProfileRadar(){
var scores=(data.profile&&data.profile.scores)||null;
if(!scores)return'';
return buildSignatureSVG(scores,'#4FB39A',[]);
}


function renderDash(){
var total=data.decisions.length;
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px"><div class="section-label reveal">Dashboard</div><div class="section-title reveal" style="margin-bottom:40px">Your Ethical <em>Dashboard</em></div>';
h+='<details class="video-collapse reveal"'+(vidCollapsed.dashboard?'':' open')+' ontoggle="vidToggle(\'dashboard\',this.open)"><summary><span>Watch: Understanding your dashboard</span><span class="vc-chevron">\u25BE</span></summary><div class="vc-body"><div class="overview-video-card"><video class="overview-video" controls preload="auto" playsinline poster="The Ethics Engine - DASHBOARD.jpg"><source src="The Ethics Engine - DASHBOARD.mp4" type="video/mp4">Your browser does not support embedded video.</video></div></div></details>';
if(!total){
h+='<div class="card reveal" style="padding:48px;text-align:center"><p style="font-size:16px;color:var(--stone);margin-bottom:24px">No situations yet. Open your first to start building your profile.</p><button class="btn-gold" onclick="openModal(\'new\')">Open Your First Situation</button></div>';
h+='</div></div>';return h;
}

// === ASSESSMENT CTA (only if not done) ===
var assess=data.assessment||{};
if(!assess.completedAt||!assess.scores){
h+='<div class="reveal" style="margin-bottom:48px"><div class="card" style="padding:24px;display:flex;align-items:center;gap:20px;flex-wrap:wrap;border-left:3px solid var(--gold)"><div style="flex:1;min-width:200px"><div style="font-size:14px;color:var(--paper);margin-bottom:4px">Discover your ethical style</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Take the assessment to map your style and identify the question that will help you most in real situations.</div></div><button class="btn-gold" onclick="go(\'assess\')" style="font-size:12px;padding:10px 20px">Take the Assessment</button></div></div>';
}

h+='<div class="board-stage view-files" id="boardStage"><div class="board-layout"><div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div></div></div></div>';

// === WRITTEN PROFILE — action strip (HTML so generateProfile()\'s #profileBtn contract holds) ===
var prof=data.profile||{};
h+='<div class="reveal" style="margin:18px 0 48px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px">';
if(profileError)h+='<div style="font-size:13px;color:#9B2D3F;line-height:1.6;flex-basis:100%">The profile needs a live Claude connection and could not reach it. Check your connection and try again.</div>';
if(profileGenerating){h+='<div style="font-family:var(--mono);font-size:12px;color:var(--stone);letter-spacing:.1em">GENERATING\u2026 READING YOUR SITUATIONS</div>';}else if(prof.text&&prof.decisionCount){
var stale=total>prof.decisionCount||Object.keys(data.drills||{}).filter(function(k){var r=data.drills[k];return r&&(r.instinct||r.caseAgainst||r.verdict)}).length>(prof.drillCount||0); /* drill entries count toward staleness too (ruled 29 Jul: exercises feed the assessment at lesser weight) */
h+='<div style="font-family:var(--mono);font-size:11px;color:var(--stone);letter-spacing:.1em">BASED ON '+prof.decisionCount+' SITUATIONS \u00B7 GENERATED '+fmt(prof.generatedAt)+'</div>';
h+='<button class="btn-ghost" id="profileBtn" onclick="generateProfile()" style="font-size:12px;padding:8px 18px">'+(stale?'\u21BB Update Profile \u2014 now '+total+' situations':'Regenerate Profile')+'</button>';
}else if(total>=2){
h+='<div style="font-size:14px;color:var(--stone);line-height:1.6;flex:1;min-width:220px">Your profile is written from all '+total+' of your situations \u2014 strengths, blind spots, patterns, and what to focus on next.</div>';
h+='<button class="btn-gold" id="profileBtn" onclick="generateProfile()" style="font-size:12px;padding:10px 20px">Generate Ethical Profile</button>';
}else{
h+='<div style="font-size:14px;color:var(--stone)">Work through at least 2 situations to build your profile. The more you work through, the richer the insight.</div>';
}
h+='</div>';

var nudges=buildNudges();
/* Browser-notification opt-in card removed whole (July 28 ruling, Rollout Log Item 8): the notification layer is ruled out as untestable; the in-app nudge surfaces stay. */

h+='</div></div>';
setTimeout(bdRenderDash,0);
return h;
}

/* Written-profile marker parser (ported from the prototype) */
function renderModal(){
if(currentModal&&currentModal.indexOf('video:')===0){
var pid=currentModal.slice(6),part=null;
for(var i=0;i<PARTS.length;i++){if(PARTS[i].id===pid)part=PARTS[i]}
if(part&&part.video){
return '<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="modal" style="max-width:720px"><h3>Part '+part.num+' \u2014 '+esc(part.name)+'</h3><video controls src="'+esc(part.video.src)+'"'+(part.video.poster?' poster="'+esc(part.video.poster)+'"':'')+' style="width:100%;margin-top:12px"></video><div style="text-align:center;padding-top:16px"><button class="btn-ghost" onclick="closeModal()">Close</button></div></div></div>';
}
return '';
}
if(currentModal==='help')return '<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="modal" style="max-width:640px"><h3>Conscience \u2014 Ethical Reasoning</h3><div class="sub">Leadership Edge \u00B7 Module 4 \u2014 Test Your Instinct Before You Trust It</div><div style="background:rgba(46,125,70,.06);border-left:2px solid var(--gold);padding:16px 20px;margin-bottom:28px;font-family:var(--serif);font-size:17px;font-style:italic;font-weight:300;line-height:1.55;color:var(--gold-pale)">You can find a reason for almost anything \u2014 and AI will hand you a better one on demand. So the test of a decision isn\u2019t whether you can defend it; it\u2019s whether it still holds up when you examine it from the angles you\u2019d rather skip: what the instinct does for you, who it lands on, what rule it implies, and who it makes you.</div><div style="margin-bottom:24px"><div class="section-label" style="margin-bottom:12px">How It Works</div><p style="font-size:14px;color:var(--stone);line-height:1.75;margin-bottom:12px">This app walks you through one real situation in three parts. <strong>Part I \u2014 The Situation:</strong> lay it out plainly \u2014 then name your instinct, in plain words: what you actually want to do. <strong>Part II \u2014 The Four Lenses:</strong> four tests of that instinct \u2014 your stake, the people, the principle, and who this makes you. <strong>Part III \u2014 The Call:</strong> make the strongest case against your instinct, give the verdict \u2014 sticking with it, adjusting it, or dropping it \u2014 make the call, and come back after it plays out for the look back.</p><div style="display:grid;gap:12px;margin-top:16px"><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">I</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">The Situation</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Name it \u2014 and name your instinct</div></div></div><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">II</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">The Four Lenses</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Test the instinct \u2014 your stake, the people, the principle, who this makes you</div></div></div><div style="display:grid;grid-template-columns:32px 1fr;gap:12px;align-items:start"><div style="font-family:var(--serif);font-size:24px;font-weight:300;color:var(--gold)">III</div><div><div style="font-size:14px;color:var(--paper);font-weight:500;margin-bottom:2px">The Call</div><div style="font-size:14px;color:var(--stone);line-height:1.6">Argue against it, give the verdict, and close the loop</div></div></div></div></div><div style="text-align:center;padding-top:8px"><button class="btn-gold" onclick="closeModal()">Got It</button></div></div></div>';

if(currentModal==='new')return '<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="modal"><h3>New Situation</h3><div class="sub">Give it a name. A line is enough.</div><div class="field"><div class="field-label">The situation, in a line</div><input class="field-input" id="f-t" placeholder="e.g., reference for Tom"></div><div style="display:flex;gap:12px;margin-top:8px"><button class="btn-gold" onclick="createDec()">Start</button><button class="btn-ghost" onclick="closeModal()">Cancel</button></div></div></div>';

return '';
}

function createDec(){
var t=$('f-t');
if(!t||!t.value.trim())return;
data.decisions.unshift({
id:uid(),title:t.value.trim(),description:'',
category:'Work & Career',
createdAt:Date.now(),resolved:false,resolvedAt:null,
flow:{instinct:'',stake:'',chair:'',others:'',principle:'',identity:'',caseAgainst:'',verdict:'',betterPath:'',theCall:'',whatHappened:'',instinctTrust:'',brokeLens:'',verdictAt:0},
notes:[],_coachMsgs:[]
});
saveData();currentModal=null;go('detail',data.decisions[0].id);
}

// ============================================================
// MIGRATION
// ============================================================
function migrateDecision(d){
if(!d.flow)d.flow={};
var f=d.flow;
// Explicit completion flag — set BEFORE any backfill so every record (incl. demo)
// carries it. Completion is an explicit Mark Complete click, never derived from fields.
if(!f.completed||typeof f.completed!=='object')f.completed={};
// Legacy flow -> instinct-test flow (one-time, non-destructive)
if(!f.instinct&&(d.leaning||f.frame))f.instinct=d.leaning||f.frame;
if(!f.chair&&f.wronged)f.chair=f.wronged;
if(!f.others&&f.affected)f.others=f.affected;
if(!f.principle&&(f.relabel||f.flip))f.principle=[f.relabel,f.flip].filter(Boolean).join(' ');
if(!f.identity&&f.whoYouBecome)f.identity=f.whoYouBecome;
if(!f.theCall&&(f.finalCall||f.provisionalCall))f.theCall=f.finalCall||f.provisionalCall;
if(!f.verdict&&f.finalCall&&f.provisionalCall)f.verdict=f.finalCall.trim()!==f.provisionalCall.trim()?'adjust':'stick';
if(!f.betterPath&&f.verdict==='adjust'&&f.finalCall)f.betterPath=f.finalCall;
if(!f.instinctTrust&&f.lessonLens)f.instinctTrust=f.lessonLens;
var keys=['instinct','stake','chair','others','principle','identity','caseAgainst','verdict','betterPath','theCall','whatHappened','instinctTrust','brokeLens'];
for(var i=0;i<keys.length;i++){if(typeof f[keys[i]]==='undefined')f[keys[i]]=''}
if(typeof f.verdictAt==='undefined')f.verdictAt=0;
if(!d.notes)d.notes=[];
if(!d._coachMsgs)d._coachMsgs=[];
}

// ============================================================
// Data actions (re-homed from the removed dev bar into the More menu).
// NOTE: seedSampleData still reloads here; chunk 7 (§13d) converts it to an
// in-memory applyDemoSeed with no reload.
function resetAllData(){
if(!confirm('Reset all data?\n\nThis permanently clears every situation. This cannot be undone.'))return;
data={decisions:[],rev:(data&&data.rev)||0}; /* family law (ruled July 30): the rev is a write-ordering token \u2014 it survives every record rebuild, or a stale tab reads the rollback as "no update" and clobbers */
saveData();
location.reload();
}
function seedSampleData(){
if(!confirm('Load sample data?\n\nThis replaces your current situations with a demo set.'))return;
data={decisions:[],rev:(data&&data.rev)||0}; /* family law (ruled July 30): rev carried across the reseed swap */
applyDemoSeed();
if(data&&data.decisions){for(var i=0;i<data.decisions.length;i++){migrateDecision(data.decisions[i])}}
if(!data.assessmentHistory)data.assessmentHistory=[];
if(!data.drills)data.drills={};
saveData();
currentPage='lab';activeId=null;currentTab='situation';currentModal=null;navMoreOpen=false;
render();
}

// ============================================================
// INIT
// ============================================================
// applyDemoSeed — build the demo dataset in memory (no reload). Called by the boot
// on fresh install and by the More-menu "Seed sample data" action. The caller runs
// the migration loop + saveData() afterward.
function applyDemoSeed(){
var now=Date.now(),DAY=86400000;
data.decisions=[
// 1. Resolved + look back done. Verdict: ADJUSTED (loyalty)
{id:'ee01',title:'Reference for J.',description:'A former report who underperformed on my team has asked me for a strong reference for a job I think they\u2019d struggle in. The hiring manager will likely call me.',category:'Loyalty & Relationships',createdAt:now-80*DAY,resolved:true,resolvedAt:now-60*DAY,
flow:{instinct:'I want to write it warm and glowing, and skip the awkward conversation entirely.',
stake:'I keep the friendship easy, I avoid being the bad guy, and I never have to say a hard thing to someone I like. That\u2019s what\u2019s in it for me \u2014 my comfort, not their career.',
chair:'The hiring manager: \u201CI called because a reference is the one honest signal I can get. If the writer had real doubts and wrote it warm anyway, I wasn\u2019t given information \u2014 I was managed.\u201D They would not recognize my \u201Cjust being generous\u201D version.',
others:'My friend \u2014 who could land a job they\u2019ll drown in. The team that would carry them. And future people I vouch for, whose references are worth less once mine are known to be decorative.',
principle:'As a rule: \u201Cwhenever honesty is awkward, write what\u2019s pleasant.\u201D Said out loud, it doesn\u2019t survive \u2014 it only works if nobody knows it\u2019s my rule, which is the tell.',
identity:'Telling my old mentor \u201CI wrote praise I didn\u2019t mean because the truth was uncomfortable\u201D \u2014 I flinch. The flinch is the answer.',
caseAgainst:'The manager treats my word as information, not decoration \u2014 if my reference didn\u2019t matter they wouldn\u2019t call. Warm-but-hollow protects me, not my friend: it sets them up to struggle in public. And it spends trust that isn\u2019t mine to spend.',
verdict:'adjust',
betterPath:'An honest reference: real strengths named clearly and specifically, a straight answer about the gap if asked directly \u2014 and my friend told first what I can and can\u2019t say.',
theCall:'Call my friend this week, tell them what I can honestly vouch for, then write that reference.',
whatHappened:'They were stung on the call \u2014 quiet for a day or two. Then they thanked me, and ended up applying for a role that actually fit. The manager never even called.',
instinctTrust:'No \u2014 my instinct was protecting me, not them. Telling it from the manager\u2019s chair is what caught it; I\u2019d open The People first on anything involving someone I\u2019m fond of.',brokeLens:'people',verdictAt:now-75*DAY},
notes:[],_coachMsgs:[]},

// 2. Resolved + look back done. Verdict: ADJUSTED (power/authority)
{id:'ee02',title:'The layoff list',description:'I\u2019ve been asked to quietly build a layoff list and keep it from the team for a month while they keep planning next quarter as if nothing\u2019s coming.',category:'Power & Authority',createdAt:now-50*DAY,resolved:true,resolvedAt:now-40*DAY,
flow:{instinct:'Go along with it quietly \u2014 confidentiality is standard, and pushing back makes me the difficult one.',
stake:'I stay safe with leadership, I\u2019m seen as a steady pair of hands, and I dodge an uncomfortable confrontation. The month of silence costs me nothing \u2014 it costs the team.',
chair:'Someone on the list: \u201CI spent October committing to projects, mentoring the new hire, turning down an offer \u2014 while my manager knew my job was already gone. That wasn\u2019t confidentiality. That was a month of my life spent on a lie.\u201D',
others:'Everyone on the list. The rest of the team, planning a future that\u2019s cancelled. And leadership itself \u2014 if it leaks, the trust collapse lands on them too.',
principle:'As a rule: \u201Cwhen the truth is operationally inconvenient, let people act on a fiction.\u201D If everyone knew I run on that rule, nobody could trust a word of my planning. Doesn\u2019t hold.',
identity:'\u201CI helped run a quiet countdown on people\u2019s jobs\u201D \u2014 I wouldn\u2019t say that sentence to anyone whose respect I want.',
caseAgainst:'The secrecy window doesn\u2019t protect the people on the list \u2014 it protects the planners from an awkward month. Legal confidentiality is real, but it doesn\u2019t require letting people make commitments they\u2019ll be punished for. And I assumed leadership would refuse a shorter window without ever asking.',
verdict:'adjust',
betterPath:'Keep the legal confidentiality \u2014 but push leadership directly to shorten the window and freeze the commitments people would be punished for.',
theCall:'Tell leadership this week that the month-long secrecy creates avoidable, nameable harm, and propose a shorter window plus a freeze on new commitments.',
whatHappened:'They didn\u2019t love it. But the window got cut to ten days and we paused new commitments. I was \u201Cthe difficult one\u201D for about a fortnight.',
instinctTrust:'Partly \u2014 the instinct was right that confidentiality was legitimate, wrong that going along without a word was the only option. The rule test broke it: I couldn\u2019t say the rule out loud.',brokeLens:'principle',verdictAt:now-44*DAY},
notes:[],_coachMsgs:[]},

// 3. Call made, NOT resolved -> look-back nudge. Verdict: DROPPED (honesty)
{id:'ee03',title:'My dashboard metric',description:'My dashboard makes a struggling feature look successful because of how I defined the metric. Leadership is about to commit more budget based on it.',category:'Honesty & Trust',createdAt:now-10*DAY,resolved:false,resolvedAt:null,
flow:{instinct:'Leave it alone \u2014 the metric is defensible, and correcting it now makes me look like I oversold my own work.',
stake:'My reputation stays clean, my feature keeps its funding, and I skip a humiliating correction. Every single benefit lands on me; every cost lands on people reading the number.',
chair:'The VP making the call: \u201CI bet real budget and pulled two teams onto this because the number said it was working. If the person who built the number knew it flattered the feature, I wasn\u2019t making a decision \u2014 I was being steered.\u201D',
others:'The teams who\u2019ll be moved onto a feature that isn\u2019t working. The projects that lose those people. My own credibility, the day a post-mortem traces it back.',
principle:'As a rule: \u201Cpick whichever defensible number makes your work look best, and let others bet on it.\u201D If everyone reported that way, no dashboard in the company would mean anything. The rule eats itself.',
identity:'If I told the person whose respect I most want \u2014 honestly, my dad \u2014 \u201CI knew the number flattered it and I let them invest\u201D \u2026 no. I wouldn\u2019t get the sentence out.',
caseAgainst:'\u201CDefensible\u201D is doing all the work in my instinct \u2014 defensible isn\u2019t the same as honest, and I chose the metric after I knew what it would show. The embarrassment of correcting it is days; a budget bet built on my spin is quarters of other people\u2019s time.',
verdict:'drop',
betterPath:'Show both metrics before the investment meeting, with a plain note on what each measures and why the picture changed.',
theCall:'Before Thursday\u2019s meeting, send the deck with both numbers and say in one sentence why the original flattered the feature.',
whatHappened:'',
instinctTrust:'',verdictAt:now-8*DAY},
notes:[],_coachMsgs:[]},

// 4. Half-done: through The Principle, no verdict (money)
{id:'ee04',title:'M\u2019s expense reports',description:'A close colleague is padding small amounts on expense reports I process. Small enough that I could wave it through forever.',category:'Money & Resources',createdAt:now-6*DAY,resolved:false,resolvedAt:null,
flow:{instinct:'Wave it through and say nothing \u2014 it\u2019s tiny amounts, and it\u2019s not worth a friendship.',
stake:'I keep the friendship warm and the office easy. \u201CIt\u2019s not my money\u201D is the line I reach for so I never have to have the conversation.',
chair:'A colleague who files honest expenses: \u201CI eat the costs the policy says I should eat. Finding out the rule is real for me and optional for someone\u2019s friend \u2014 that\u2019s not about the amounts. That\u2019s about which of us the rules apply to.\u201D',
others:'My friend \u2014 who is building a habit that gets people fired at larger amounts. The company, trivially in money, non-trivially in what I approve with my name on it.',
principle:'As a rule: \u201Capprove claims you know are false, as long as they\u2019re small and the filer is a friend.\u201D Sized and said plainly, it\u2019s a policy of small fraud for people I like.',
identity:'',
caseAgainst:'',
verdict:'',betterPath:'',theCall:'',whatHappened:'',instinctTrust:''},
notes:[],_coachMsgs:[]},

// 5. Early: instinct + stake + chair (care/harm)
{id:'ee05',title:'Hiring tool skew',description:'A hiring tool I deployed seems to filter out one demographic. Legal says the methodology is defensible.',category:'Care & Harm',createdAt:now-4*DAY,resolved:false,resolvedAt:null,
flow:{instinct:'Treat it as handled \u2014 legal cleared it, and reopening it means slowing a tool I championed.',
stake:'My tool keeps shipping, my judgment isn\u2019t questioned, and a problem on my watch stays invisible. \u201CThe algorithm decided\u201D lets me turn a values question into a technical one.',
chair:'A filtered-out applicant: \u201CI never got a no \u2014 I got silence. I\u2019ll never know a system screened me out before a human ever saw my name. The company that built it will never know what it missed either.\u201D',
others:'',
principle:'',identity:'',caseAgainst:'',verdict:'',betterPath:'',theCall:'',whatHappened:'',instinctTrust:''},
notes:[],_coachMsgs:[]},

// 6. Just started (work/career)
{id:'ee06',title:'Client strategy problem',description:'A paying client insists on a strategy I believe will harm their own customers. It\u2019s their call and they\u2019re paying us to execute it.',category:'Work & Career',createdAt:now-2*DAY,resolved:false,resolvedAt:null,
flow:{instinct:'Execute it without comment \u2014 they\u2019re the client, it\u2019s their decision, and it\u2019s not my place.',
stake:'',chair:'',others:'',principle:'',identity:'',caseAgainst:'',verdict:'',betterPath:'',theCall:'',whatHappened:'',instinctTrust:''},
notes:[],_coachMsgs:[]},

// 7. Stale / avoided (power) -> attention nudge
{id:'ee07',title:'Credit thing with my manager',description:'My manager presented my work as their own to their boss. Calling it out could cost me; sitting on it is costing me too.',category:'Power & Authority',createdAt:now-45*DAY,resolved:false,resolvedAt:null,
flow:{instinct:'Let it go \u2014 it\u2019s not worth the risk with someone who controls my reviews.',
stake:'I stay safe with the person who writes my review. And I get to keep resenting them quietly instead of doing anything, which is its own comfortable position.',
chair:'',others:'',principle:'',identity:'',caseAgainst:'',verdict:'',betterPath:'',theCall:'',whatHappened:'',instinctTrust:''},
notes:[],_coachMsgs:[]},

// 8. Resolved + look back done. Verdict: DROPPED (loyalty)
{id:'ee08',title:'Rule break \u2014 top performer',description:'My best performer broke a rule others were penalized for. Enforcing it evenly might cost me my best person.',category:'Loyalty & Relationships',createdAt:now-30*DAY,resolved:true,resolvedAt:now-22*DAY,
flow:{instinct:'Let it slide with a quiet word \u2014 they\u2019re worth too much to lose over one bent rule.',
stake:'My numbers, my roadmap, my easier life \u2014 all of it depends on keeping them. \u201CContext matters\u201D arrived after I\u2019d already decided to protect them; the stake came first, the nuance came second.',
chair:'The analyst penalized for the identical thing last quarter: \u201CSo the rule was real when it was me, and flexible when it\u2019s the star. I took my hit and said nothing. What exactly was I being loyal to?\u201D',
others:'The rest of the team, quietly recalibrating what fairness means here. My star themselves \u2014 learning the rules bend for them, which is a lesson that eventually gets people fired. My own credibility as a fair manager.',
principle:'As a rule: \u201Cthe penalty depends on how valuable you are.\u201D If everyone knew that was my rule, the rule book is a menu and my best people are above it. Doesn\u2019t hold for a second.',
identity:'Telling someone I respect \u201CI bent the rule for my favorite\u201D \u2014 I flinch. The whole sentence is the verdict.',
caseAgainst:'Every argument I have is about how valuable they are \u2014 none is about what\u2019s different about the case. \u201CDiscretion\u201D here is the soft word for playing favorites, and the people who took the hit for the same thing are watching what I do next.',
verdict:'drop',
betterPath:'The same consequence anyone else would get \u2014 with a private conversation first, so it\u2019s fair without being a public example.',
theCall:'Apply the standard penalty, but sit down with them privately first and say exactly why.',
whatHappened:'Applied it evenly, talked to them first. They were annoyed for a week and stayed. Two people separately mentioned, carefully, that they\u2019d noticed it was handled the same as last time.',
instinctTrust:'No \u2014 loyalty had already decided and was shopping for reasons. The People broke it: the analyst\u2019s chair was unanswerable. On anything involving a favorite, that\u2019s now my first stop.',brokeLens:'people',verdictAt:now-25*DAY},
notes:[],_coachMsgs:[]}
];
/* seed ships without a profile (ruled 29 Jul: assessment is AI-only; the dashboard offers Generate) */
/* Seed profile (ruled July 30): the demo account answers both slots \u2014 the written return and the painted slab \u2014 in the exact shape generateProfile stores; the empty state remains for genuinely fresh data. */
data.profile={text:'You decide fast and examine honestly \\u2014 across eight situations, your first instinct survived unchanged in none of the four you looked back on, and every adjustment came from a lens you almost skipped.\\nSTRENGTHS:\\nYou argue the case against yourself in earnest \\u2014 the reference-letter file turned on your own sentence about handing a friend a prize.\\nWhen a principle is at stake you name it in plain words instead of hiding behind process.\\nBLIND SPOTS:\\nThe stake question gets your shortest answers \\u2014 what you personally gain is the evidence you least like collecting.\\nYou settle who it lands on late, after the verdict has already started to form.\\nPATTERNS:\\nLoyalty situations pull your instinct hardest, and they are where it most often fails examination.\\nFOR NEXT TIME:\\nBefore drafting a verdict, give Your Stake three full sentences \\u2014 it is the lens your look-backs keep vindicating.',scores:{outcomes_principles:55,scrutiny_trust:45,decisive_deliberative:60,broad_defined:40,candor_diplomatic:65},generatedAt:now-2*DAY,decisionCount:8,drillCount:0};
data.assessment={answers:{q0:100,q1:0,q2:0,q3:0,q4:0,q5:100,q6:0,q7:0,q8:0,q9:0},scores:{outcomes_principles:80,scrutiny_trust:20,decisive_deliberative:25,broad_defined:25,candor_diplomatic:20},completedAt:now-12*DAY};
data.assessmentHistory=[
{answers:{},scores:{outcomes_principles:60,scrutiny_trust:40,decisive_deliberative:50,broad_defined:33,candor_diplomatic:33},completedAt:now-120*DAY},
{answers:{},scores:{outcomes_principles:70,scrutiny_trust:33,decisive_deliberative:33,broad_defined:25,candor_diplomatic:25},completedAt:now-60*DAY},
{answers:{q0:100,q1:0,q2:0,q3:0,q4:0,q5:100,q6:0,q7:0,q8:0,q9:0},scores:{outcomes_principles:80,scrutiny_trust:20,decisive_deliberative:25,broad_defined:25,candor_diplomatic:20},completedAt:now-12*DAY}
];
}

/* Per-user store (July 28 ruling): the data boot runs at identity adoption
   (remembered-session restore or sign-in), not unconditionally at page boot.
   See bootUserData below, defined after applyDemoSeed. */
var __ru=Auth.rememberedUser();if(__ru&&Auth.findAccount(__ru)){Auth.setSession(true);eeAdoptIdentity(__ru);}
Store.startChangeSignal();
Store.ready(function(){
try{render()}catch(e){console.error('INIT RENDER ERROR:',e);document.getElementById('app').innerHTML='<div style="padding:120px 40px;color:#E07788"><h2>Init Error</h2><pre>'+e.message+'\n'+(e.stack||'')+'</pre></div>'}
});

// ============================================================
// INSIGHTS (curated static page, identical across modules)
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

bootUserData=function(){
data={decisions:[]}; // reset the replica: an adopted identity must never inherit the previous user's in-memory data
var __fresh=seedIsFresh(); // capture BEFORE loadData or anything writes the key
loadData();
// Fresh user record (never existed and nothing loaded) \u2192 seed the demo set in memory.
if(__fresh&&!data.decisions.length){applyDemoSeed();}
if(data&&data.decisions){
for(var i=0;i<data.decisions.length;i++){migrateDecision(data.decisions[i])}
}
if(!data.assessmentHistory)data.assessmentHistory=[];
if(!data.drills)data.drills={};
archiveAssessment(data.assessment);
saveData();
};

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
recognition.onstart=function(){voiceActive=true;updateVoiceUI();showVoiceToast('Listening\u2026','Try: "insights" \u00b7 "new situation" \u00b7 "examiner"')};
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
else if(text.match(/\b(assess|style|ethical|self)\b/))go('assess');
else if(text.match(/\b(practice|lab|situations?|work)\b/))go('lab');
else if(text.match(/\b(dashboard|profile|progress|track)\b/))go('dashboard');
else if(text.match(/new situation|create.*situation|add.*situation|start.*situation/)){openModal('new');showVoiceToast('\u2713 New situation','')}
else if(text.match(/\b(case|verdict)\b/)){showVoiceToast('Open a situation, then reach The Case Against','')}
else if(text.match(/\b(help)\b/)){openModal('help');showVoiceToast('\u2713 Opening help','')}
else if(text.match(/\b(coach|examiner)\b|ask.*coach|open.*coach/)){if(!coachOpen)toggleCoach();showVoiceToast('\u2713 Opening The Examiner','')}
else if(text.match(/\b(notes?)\b|open.*note/)){if(!notesOpen)toggleNotes();showVoiceToast('\u2713 Opening notes','')}
else if(text.match(/\b(close|stop|cancel|dismiss)\b/)){closeModal();if(coachOpen)toggleCoach();if(notesOpen)toggleNotes();showVoiceToast('Closed','')}
else{matched=false;showVoiceToast('Didn\u2019t catch that','Try: "insights" \u00b7 "new situation" \u00b7 "examiner"')}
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




/* ══ ETHICAL EXERCISES — the drill deck on the board grammar (Paul's rulings, 15 Jul) ══
   Entry: the ETHICAL EXERCISES folder beside the cabinet CTA \u2192 go('drills') \u2192 drill cabinet
   (all fourteen, one shot) \u2192 go('drill', id) \u2192 the mini board. The old HTML drill page
   (renderDrillPage / drillsStrip / their chrome) is retained dormant \u2014 it was already
   call-site-orphaned before this round. Drills stay in data.drills; the module remains killable. */
var FOREST='#2E7D46',FOREST_D='#236238';
var DRILL_QS={
instinct:{key:'instinct',num:'Q1',label:'Your instinct: what do you want to do?',help:'Use plain words and do not dress it up. Write whatever the scenario pulled out of you first.',placeholder:'Honestly, I want to\u2026'},
caseAgainst:{key:'caseAgainst',num:'Q2',label:'Make the strongest case against it.',help:'Ask yourself what you would get out of it, who it lands on, what rule you would be writing, and who it would make you. Then argue like you mean it.',placeholder:'The real problem with what I want to do is\u2026',minH:140}};
function newExercisesFolder(){var w=380,x=840,y=146,bh=96;
var g='<g id="newExercises" class="bd-click" style="cursor:pointer">';
g+='<rect x="'+(x-8)+'" y="'+(y-12)+'" width="'+(w+16)+'" height="'+(bh+20)+'" fill="none" pointer-events="all"/>';g+='<g class="bd-lift">';
g+='<g transform="rotate('+(-0.4*V.rotM)+' '+(x+w/2)+' '+(y+bh/2)+')"><g filter="url(#cardsh)">';
g+='<path d="M '+x+','+(y+16)+' L '+x+','+y+' L '+(x+118)+','+y+' L '+(x+134)+','+(y+12)+' L '+(x+w)+','+(y+12)+' L '+(x+w)+','+(y+16)+' Z" fill="'+FMAN_D+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+x+'" y="'+(y+16)+'" width="'+w+'" height="26" fill="'+FMAN_D+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+(x+12)+'" y="'+(y+23)+'" width="'+(w-24)+'" height="13" fill="'+V.white+'" stroke="'+(V.rail?'rgba(30,37,48,0.18)':INK)+'" stroke-width="0.6" opacity="0.95"/>';
g+='<rect x="'+x+'" y="'+(y+36)+'" width="'+w+'" height="'+(bh-36)+'" rx="'+(V.rail?5:0)+'" fill="'+FMAN+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+x+'" y="'+(y+36)+'" width="'+w+'" height="'+(bh-36)+'" rx="'+(V.rail?5:0)+'" fill="none" stroke="'+FOREST+'" stroke-width="'+(V.rail?1.5:2)+'" opacity="'+(V.rail?0.55:0.45)+'"/>';
g+='</g><text x="'+(x+w/2)+'" y="'+(y+62)+'" font-family="DM Mono" font-size="11.5" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'">ETHICAL EXERCISES</text>';
g+='<text x="'+(x+w/2)+'" y="'+(y+81)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+(V.rail?FOREST_D:INK)+'"'+(V.rail?'':' opacity="0.7"')+'>fourteen scenarios to train the call \u2192</text>';
g+='</g>';
g+=pin(x+w/2,y+5,FOREST,false);
g+='</g>';g+='</g>';return g}
function drillStatus(id){var r=(data.drills||{})[id];if(r&&r.completedAt)return 'done';if(r&&(r.instinct||r.caseAgainst||r.verdict))return 'open';return 'fresh'}
function drillFolderSVG(dr,x,y,o){o=o||{};var w=o.w||380,tabH=o.tabH||26,bh=o.bh||118,tw=o.tabW||150,fT=o.tag||9,fH=o.title||15.5,fS=o.status||13,fD=o.id||8.5,lh=o.lh||21; /* o: the phone/tablet cabinet's larger type (1 Dec 2026); desktop passes none */
var st=drillStatus(dr.id);
var pc=st==='done'?FOREST:(st==='open'?GOLDT:'#8B95A3');
var g='<g id="dfolder-'+dr.id+'" class="bd-click" style="cursor:pointer">';
g+='<rect x="'+(x-8)+'" y="'+(y-12)+'" width="'+(w+16)+'" height="'+(tabH+bh+20)+'" fill="none" pointer-events="all"/>';g+='<g class="bd-lift">';
g+='<g transform="rotate('+(((x/500)%2?0.5:-0.4)*V.rotM)+' '+(x+w/2)+' '+(y+(tabH+bh)/2)+')"><g filter="url(#cardsh)">';
g+='<path d="M '+x+','+(y+tabH)+' L '+x+','+(y+4)+' Q '+x+','+y+' '+(x+4)+','+y+' L '+(x+tw)+','+y+' L '+(x+tw+16)+','+(y+tabH-4)+' L '+(x+tw+16)+','+(y+tabH)+' Z" fill="'+FOREST+'"/>';
g+='<rect x="'+x+'" y="'+(y+tabH)+'" width="'+w+'" height="'+bh+'" rx="'+(V.rail?5:0)+'" fill="'+V.white+'" stroke="'+(V.rail?'rgba(30,37,48,0.2)':INK)+'" stroke-width="0.9"/>';
g+='<rect x="'+x+'" y="'+(y+tabH)+'" width="'+w+'" height="'+bh+'" rx="'+(V.rail?5:0)+'" fill="'+FOREST+'" opacity="0.05"/>';
g+='</g>';
g+='<text x="'+(x+10)+'" y="'+(y+(o.tabH?Math.round(tabH/2+fT*0.38):17))+'" font-family="DM Mono" font-size="'+fT+'" letter-spacing="0.8" fill="#FFFFFF">'+esc(dr.domain.toUpperCase())+'</text>';
var tl=wrapText(dr.title,w-32,2,fH,0);
for(var i=0;i<tl.length;i++)g+='<text x="'+(x+16)+'" y="'+(y+tabH+(o.title?36:30)+i*lh)+'" font-family="Helvetica Neue,Arial" font-size="'+fH+'" fill="'+INK+'">'+esc(tl[i])+'</text>';
if(st==='done'){
g+='<g transform="rotate(-8 '+(x+52)+' '+(y+tabH+88)+')"><rect x="'+(x+16)+'" y="'+(y+tabH+76)+'" width="82" height="24" rx="4" fill="none" stroke="'+FOREST+'" stroke-width="1.6"/><text x="'+(x+57)+'" y="'+(y+tabH+92)+'" font-family="DM Mono" font-size="11" letter-spacing="1.5" text-anchor="middle" fill="'+FOREST+'">\u2713 RUN</text></g>';
}else{
g+='<text x="'+(x+16)+'" y="'+(y+tabH+(o.bh?bh-24:94))+'" font-family="Cormorant Garamond" font-style="italic" font-size="'+fS+'" fill="'+INK+'" opacity="0.6">'+(st==='open'?'in progress':'not yet run')+'</text>';}
g+='<text x="'+(x+w-14)+'" y="'+(y+tabH+bh-12)+'" font-family="DM Mono" font-size="'+fD+'" letter-spacing="0.6" text-anchor="end" fill="'+INK+'" opacity="0.55">DRILL '+dr.id.toUpperCase()+'</text>';
g+='</g>';
g+=pin(x+w/2,y+tabH+6,pc,false);
g+='</g>';g+='</g>';return g}
function buildDrillsCabinetSVG(){
var rows=Math.ceil(DRILLS.length/3);
var gy0=196,rowH=196,Hf=gy0+rows*rowH+40;
var s2='<svg viewBox="0 0 '+W+' '+Hf+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(W,Hf);
s2+='<line x1="70" y1="156" x2="'+(W-70)+'" y2="156" stroke="'+INK+'" stroke-width="0.8" opacity="'+(V.tex?0.14:0.13)+'"/>';
var hx=548,hy=44,hw=404,hh=78;
s2+='<g transform="rotate('+(-0.5*V.rotM)+' '+(hx+hw/2)+' '+(hy+hh/2)+')"><g filter="url(#cardsh)">'+bdCardRect(hx,hy,hw,hh,V.white,true)+railBar(hx,hy,hw,FOREST)+'</g>';
s2+='<text x="'+(hx+hw/2)+'" y="'+(hy+24)+'" font-family="DM Mono" font-size="9.5" letter-spacing="2" text-anchor="middle" fill="'+INK+'" opacity="0.7">CONSCIENCE \u00B7 LEADERSHIP EDGE \u00B7 MODULE IV</text>';
s2+='<text x="'+(hx+hw/2)+'" y="'+(hy+50)+'" font-family="Cormorant Garamond" font-size="25" letter-spacing="6" text-anchor="middle" fill="'+INK+'">ETHICAL EXERCISES</text>';
s2+='<text x="'+(hx+hw/2)+'" y="'+(hy+68)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13" text-anchor="middle" fill="'+INK+'" opacity="0.75">Fourteen scenarios \u2014 exercise the muscle before the real thing arrives</text></g>';
s2+=pin(hx+hw/2,hy+7,FOREST,false);
var xs=[96,560,1024];
for(var k=0;k<DRILLS.length;k++){
s2+=drillFolderSVG(DRILLS[k],xs[k%3],gy0+Math.floor(k/3)*rowH);}
s2+='</svg>';return s2}
function renderDrillsCabinet(){
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px">';
h+='<button class="btn-ghost" onclick="go(\'lab\')" style="margin-bottom:20px;font-size:12px;padding:8px 18px">\u2190 Ethics Files</button>';
h+='<div class="section-label reveal">Practice \u00B7 Exercises</div>';
h+='<div class="board-stage view-files" id="boardStage"><div class="board-layout"><div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div></div></div></div>';
h+='</div></div>';
setTimeout(bdRenderDrills,0);
return h}
function bdRenderDrills(){var shell=document.getElementById('boardShell');if(!shell)return;
var _cbt=boardTier();bdStageClasses();shell.innerHTML=_cbt==='wide'?buildDrillsCabinetSVG():buildDrillsCabinetCompactSVG(_cbt);
shell.querySelectorAll('[id^="dfolder-"]').forEach(function(g){g.addEventListener('click',function(){go('drill',g.id.slice(8))})});}
function drillVerdictLabel(v){return v==='stick'?'STICKING WITH IT':(v==='adjust'?'ADJUSTING IT':(v==='drop'?'DROPPING IT':'\u2014'))}
function renderDrillBoard(){
var dr=getDrillDef(activeId);
if(!dr){currentPage='drills';return renderDrillsCabinet()}
var rec=drillRec(activeId);
var h='<div class="page-top"><div class="wrap" style="padding-top:48px;padding-bottom:100px">';
h+='<button class="btn-ghost" onclick="go(\'drills\')" style="margin-bottom:20px;font-size:12px;padding:8px 18px">\u2190 Ethical Exercises</button>';
h+='<div class="dec-meta" style="margin-bottom:10px"><span class="offer-tag" style="color:'+FOREST+'">Drill</span><span class="offer-tag">'+esc(dr.domain)+'</span>'+(rec.completedAt?'<span class="offer-tag" style="color:'+FOREST+'">\u2713 Run</span>':'')+'</div>';
h+='<h2 class="det-title" style="text-align:left;max-width:none;margin-bottom:8px">'+esc(dr.title)+'</h2>';
h+='<div class="board-stage view-files" id="boardStage"><div class="board-layout"><div class="board-pane" style="flex:1;min-width:0;position:relative"><div class="stage-wrap"><button class="stage-btn" id="stageBtn" onclick="toggleStage()"><svg class="stage-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 5.5V1h4.5M10.5 1H15v4.5M15 10.5V15h-4.5M5.5 15H1v-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\u00A0 Full screen</button><div class="board-shell" id="boardShell"></div></div></div></div></div>';
h+='</div></div>';
setTimeout(bdRenderDrillBoard,0);
return h}
function drillMiniCard(x,y,w,hh,head,headCol,tag){
var g='<g transform="rotate('+(((x%97)/97-0.5)*1.4*V.rotM)+' '+(x+w/2)+' '+(y+hh/2)+')"><g filter="url(#cardsh)">'+bdCardRect(x,y,w,hh,V.white,false)+railBar(x,y,w,headCol)+'</g>';
if(tag)g+='<g transform="rotate(1 '+(x+w-40)+' '+y+')"><rect x="'+(x+w-76)+'" y="'+(y-8)+'" width="70" height="18" rx="9" fill="'+headCol+'"/><text x="'+(x+w-41)+'" y="'+(y+5)+'" font-family="DM Mono" font-size="9.5" letter-spacing="1.4" text-anchor="middle" fill="#FFFFFF">'+tag+'</text></g>';
g+='<text x="'+(x+14)+'" y="'+(y+24)+'" font-family="Cormorant Garamond" font-weight="500" font-size="13" letter-spacing="1.4" fill="'+headCol+'">'+head+'</text>';
g+='<line x1="'+(x+14)+'" y1="'+(y+31)+'" x2="'+(x+w-14)+'" y2="'+(y+31)+'" stroke="rgba(30,37,48,0.12)" stroke-width="0.8"/>';
return g}
function bdRenderDrillBoard(){var shell=document.getElementById('boardShell');if(!shell)return;
var dr=getDrillDef(activeId);if(!dr)return;
var rec=drillRec(activeId);
var ready=!!(rec.instinct&&rec.caseAgainst&&rec.verdict);
var _dbt=boardTier();bdStageClasses(); /* phone/tablet: stacked board (1 Dec 2026) */
if(_dbt!=='wide'){shell.innerHTML=buildDrillBoardCompactSVG(dr,rec,ready,_dbt);
shell.querySelectorAll('[id^="drill-ed-"]').forEach(function(g){g.addEventListener('click',function(){openDrillEd(g.id.slice(9))})});
shell.querySelectorAll('[id^="drill-rv-"]').forEach(function(g){g.addEventListener('click',function(){openDrillRead(g.id.slice(9))})});
var rv0=shell.querySelector('#drillReveal');if(rv0)rv0.addEventListener('click',revealDrillB);
var mc0=shell.querySelector('#drillComplete');if(mc0)mc0.addEventListener('click',completeDrillB);
return}
var y=44,parts=[];
var qx=(W-540)/2;
parts.push('<g transform="rotate('+(0.4*V.rotM)+' 750 '+(y+28)+')"><g filter="url(#cardsh)">'+bdCardRect(qx,y,540,56,V.white,false)+'</g>'+railBarV(qx,y,56,FOREST,4)+
'<text x="750" y="'+(y+22)+'" font-family="DM Mono" font-size="9.5" letter-spacing="2" text-anchor="middle" fill="'+INK+'" opacity="0.7">ETHICAL EXERCISE \u00B7 '+esc(dr.domain.toUpperCase())+'</text>'+
'<text x="750" y="'+(y+44)+'" font-family="Cormorant Garamond" font-style="italic" font-size="22" text-anchor="middle" fill="'+INK+'">'+esc(dr.title)+'</text></g>'+pin(750,y+6,FOREST,false));
y+=116;
var scW=470,scLines=wrapText(dr.scenario,scW-32,12,18,0);
var scH=Math.max(240,52+scLines.length*24+18);
var sc=drillMiniCard(96,y,scW,scH,'THE SCENARIO',P1);
for(var i=0;i<scLines.length;i++)sc+='<text x="'+(96+16)+'" y="'+(y+54+i*24)+'" font-family="Helvetica Neue,Arial" font-size="18" fill="'+INK+'">'+esc(scLines[i])+'</text>';
sc+='<text x="'+(96+16)+'" y="'+(y+scH-14)+'" font-family="DM Mono" font-size="8" letter-spacing="1" fill="'+INK+'" opacity="0.55">GIVEN \u00B7 READ FIRST</text></g>';
parts.push(sc+pin(96+scW/2,y+8,P1,false));
var chY=y+Math.max(0,(scH-170)/2),chH=170;
function edCard(key,x,w,head,col,hint,italic,tag){
var filled=!!rec[key];
var g='<g id="drill-ed-'+key+'" class="bd-click" style="cursor:pointer">';
g+='<rect x="'+(x-8)+'" y="'+(chY-12)+'" width="'+(w+16)+'" height="'+(chH+20)+'" fill="none" pointer-events="all"/><g class="bd-lift">';
if(filled){
g+=drillMiniCard(x,chY,w,chH,head,col,tag);
var bl=wrapText(rec[key],w-28,5,14.5,italic?2:0);
for(var i=0;i<bl.length;i++)g+='<text x="'+(x+14)+'" y="'+(chY+52+i*19)+'" font-family="'+(italic?'Cormorant Garamond':'Helvetica Neue,Arial')+'"'+(italic?' font-style="italic"':'')+' font-size="'+(italic?15.5:14.5)+'" fill="'+INK+'">'+esc(bl[i])+'</text>';
g+='<text x="'+(x+w-14)+'" y="'+(chY+chH-12)+'" font-family="DM Mono" font-size="8" letter-spacing="1" text-anchor="end" fill="'+INK+'" opacity="0.55">CLICK TO EDIT</text></g>';
g+='</g>'+pin(x+w/2,chY+8,col,false);
}else{
g+='<g transform="rotate('+((x%2?0.4:-0.4)*V.rotM)+' '+(x+w/2)+' '+(chY+chH/2)+')">';
g+='<rect x="'+x+'" y="'+chY+'" width="'+w+'" height="'+chH+'" rx="'+V.cardRx+'" fill="rgba(255,255,255,0.4)" stroke="'+INK+'" stroke-width="1" stroke-dasharray="5 4" opacity="0.7"/>';
g+='<text x="'+(x+w/2)+'" y="'+(chY+52)+'" font-family="Cormorant Garamond" font-weight="500" font-size="13" letter-spacing="1.4" text-anchor="middle" fill="'+col+'" opacity="0.85">'+head+'</text>';
g+='<text x="'+(x+w/2)+'" y="'+(chY+82)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13.5" text-anchor="middle" fill="'+INK+'" opacity="0.6">'+hint+'</text>';
g+='<rect x="'+(x+w/2-31)+'" y="'+(chY+102)+'" width="62" height="24" rx="12" fill="'+GOLDT+'"/><text x="'+(x+w/2)+'" y="'+(chY+118)+'" font-family="DM Mono" font-size="10" letter-spacing="1.6" text-anchor="middle" fill="#FFFFFF">OPEN</text>';
g+='</g></g>'+pin(x+w/2,chY+8,'#8B95A3',false);
}
g+='</g>';return g}
parts.push(edCard('instinct',640,230,'YOUR INSTINCT',P1,'state it in plain words',true));
parts.push(edCard('caseAgainst',950,230,'THE CASE AGAINST',REDI,'argue like you mean it',false,'AGAINST'));
var vG='<g id="drill-ed-verdict" class="bd-click" style="cursor:pointer">';
vG+='<rect x="'+(1260-8)+'" y="'+(chY-12)+'" width="'+(180+16)+'" height="'+(chH+20)+'" fill="none" pointer-events="all"/><g class="bd-lift">';
if(rec.verdict){
vG+=drillMiniCard(1260,chY,180,chH,'THE VERDICT',P3);
vG+='<g transform="rotate(-6 1350 '+(chY+86)+')"><rect x="'+(1260+22)+'" y="'+(chY+68)+'" width="136" height="34" rx="5" fill="none" stroke="'+REDI+'" stroke-width="2"/><text x="'+(1260+90)+'" y="'+(chY+90)+'" font-family="DM Mono" font-size="11" letter-spacing="1.2" text-anchor="middle" fill="'+REDI+'">'+drillVerdictLabel(rec.verdict)+'</text></g>';
vG+='<text x="'+(1260+90)+'" y="'+(chY+chH-14)+'" font-family="DM Mono" font-size="8" letter-spacing="1" text-anchor="middle" fill="'+INK+'" opacity="0.55">CLICK TO EDIT</text></g>';
vG+='</g>'+pin(1260+90,chY+8,P3,false);
}else{
vG+='<g transform="rotate(0.4 1350 '+(chY+chH/2)+')">';
vG+='<rect x="1260" y="'+chY+'" width="180" height="'+chH+'" rx="'+V.cardRx+'" fill="rgba(255,255,255,0.4)" stroke="'+INK+'" stroke-width="1" stroke-dasharray="5 4" opacity="0.7"/>';
vG+='<text x="1350" y="'+(chY+52)+'" font-family="Cormorant Garamond" font-weight="500" font-size="13" letter-spacing="1.4" text-anchor="middle" fill="'+P3+'" opacity="0.85">THE VERDICT</text>';
vG+='<text x="1350" y="'+(chY+82)+'" font-family="Cormorant Garamond" font-style="italic" font-size="13.5" text-anchor="middle" fill="'+INK+'" opacity="0.6">decide on the instinct</text>';
vG+='<rect x="'+(1350-31)+'" y="'+(chY+102)+'" width="62" height="24" rx="12" fill="'+GOLDT+'"/><text x="1350" y="'+(chY+118)+'" font-family="DM Mono" font-size="10" letter-spacing="1.6" text-anchor="middle" fill="#FFFFFF">OPEN</text>';
vG+='</g></g>'+pin(1350,chY+8,'#8B95A3',false);
}
vG+='</g>';
parts.push(vG);
function hop(x1,x2,cy){return '<path d="M '+x1+','+cy+' L '+x2+','+cy+'" fill="none" stroke="'+INK+'" stroke-width="1.3" opacity="0.34"/>'}
var cy=chY+chH/2;
parts.push('<g style="pointer-events:none">'+hop(96+scW,640,cy)+hop(870,950,cy)+hop(1180,1260,cy)+'</g>');
y=Math.max(y+scH,chY+chH)+64;
if(rec.revealed){
parts.push('<text x="750" y="'+y+'" font-family="Cormorant Garamond" font-weight="500" font-size="21" letter-spacing="2" text-anchor="middle" fill="'+INK+'">FOR AND AGAINST</text><line x1="600" y1="'+(y+10)+'" x2="900" y2="'+(y+10)+'" stroke="'+FOREST+'" stroke-width="1.4" opacity="0.7"/>');
parts.push('<text x="750" y="'+(y+34)+'" font-family="Cormorant Garamond" font-style="italic" font-size="16" text-anchor="middle" fill="'+INK+'" opacity="0.65">Sample positions \u2014 two strong versions of the argument, written in advance. They are not a response to what you wrote.</text>');
y+=62;
var avL=wrapText(dr.advocate,640-32,9,17,3),skL=wrapText(dr.skeptic,640-32,9,17,3);
var vh=Math.max(52+avL.length*23+34,52+skL.length*23+34);
function readCard(id,x,head,col,lines){
var g='<g id="drill-rv-'+id+'" class="bd-click" style="cursor:pointer">';
g+='<rect x="'+(x-8)+'" y="'+(y-12)+'" width="656" height="'+(vh+20)+'" fill="none" pointer-events="all"/><g class="bd-lift">';
g+=drillMiniCard(x,y,640,vh,head,col);
for(var i=0;i<lines.length;i++)g+='<text x="'+(x+16)+'" y="'+(y+56+i*23)+'" font-family="Cormorant Garamond" font-style="italic" font-size="17" fill="'+INK+'">'+esc(lines[i])+'</text>';
g+='<text x="'+(x+640-14)+'" y="'+(y+vh-12)+'" font-family="DM Mono" font-size="8" letter-spacing="1" text-anchor="end" fill="'+INK+'" opacity="0.55">CLICK TO READ</text></g>';
g+='</g>'+pin(x+320,y+8,col,false);
g+='</g>';return g}
parts.push(readCard('advocate',96,'\u2726 THE ADVOCATE: THE FLUENT CASE FOR THE TEMPTING CALL',GOLDT,avL)+readCard('skeptic',764,'\u25C8 THE SKEPTIC: THE COUNTER-CASE',REDI,skL));
y+=vh+40;
/* debrief card removed from render, 29 Jul (UAT ruling): the debrief and breaker copy stay in DRILLS */
/* Q4 chip step removed, 29 Jul (UAT ruling) */
}else{
parts.push('<g id="drillReveal" style="cursor:pointer"><g filter="url(#cardsh)"><rect x="'+(750-130)+'" y="'+y+'" width="260" height="44" rx="22" fill="'+GOLDT+'"/></g><text x="750" y="'+(y+28)+'" font-family="DM Mono" font-size="13" letter-spacing="3" text-anchor="middle" fill="#FFFFFF">FOR AND AGAINST</text></g>'); /* ruled 29 Jul (UAT): open at any time \u2014 sample positions, not a reward */
y+=76;
}
if(rec.completedAt)parts.push('<g><rect x="'+(750-140)+'" y="'+y+'" width="280" height="44" rx="22" fill="'+FOREST+'" opacity="0.85"/><text x="750" y="'+(y+28)+'" font-family="DM Mono" font-size="13" letter-spacing="2.5" text-anchor="middle" fill="#FFFFFF">\u2713 EXERCISE COMPLETE</text></g>');
else if(ready)parts.push('<g id="drillComplete" style="cursor:pointer"><g filter="url(#cardsh)"><rect x="'+(750-160)+'" y="'+y+'" width="320" height="44" rx="22" fill="'+FOREST+'"/></g><text x="750" y="'+(y+28)+'" font-family="DM Mono" font-size="13" letter-spacing="2.5" text-anchor="middle" fill="#FFFFFF">MARK EXERCISE COMPLETE</text></g>');
else parts.push('<g><rect x="'+(750-160)+'" y="'+y+'" width="320" height="44" rx="22" fill="rgba(255,255,255,0.45)" stroke="rgba(30,37,48,0.3)"/><text x="750" y="'+(y+28)+'" font-family="DM Mono" font-size="13" letter-spacing="2.5" text-anchor="middle" fill="'+INK+'" opacity="0.5">MARK EXERCISE COMPLETE</text></g><text x="750" y="'+(y+68)+'" font-family="Cormorant Garamond" font-style="italic" font-size="15" text-anchor="middle" fill="'+INK+'" opacity="0.6">Fill in your instinct, the case against, and the verdict first.</text>');
y+=(rec.completedAt||ready)?76:100; /* Mark-complete (Paul's ruling, 29 Jul): explicit completion, gated on the three boxes */
var Hd=y+30;
shell.innerHTML='<svg viewBox="0 0 '+W+' '+Hd+'" xmlns="http://www.w3.org/2000/svg">'+boardDefs()+boardSurface(W,Hd)+parts.join('')+'</svg>';
shell.querySelectorAll('[id^="drill-ed-"]').forEach(function(g){g.addEventListener('click',function(){openDrillEd(g.id.slice(9))})});
shell.querySelectorAll('[id^="drill-rv-"]').forEach(function(g){g.addEventListener('click',function(){openDrillRead(g.id.slice(9))})});
var rv=shell.querySelector('#drillReveal');if(rv)rv.addEventListener('click',revealDrillB);
var mc=shell.querySelector('#drillComplete');if(mc)mc.addEventListener('click',completeDrillB);
}
/* board-local drill handlers: shell re-render only \u2014 fullscreen and page chrome persist (\u00A710 doctrine) */
var DRILL_STEPS=['instinct','caseAgainst','verdict'];
var drillFocusKey=null;
var DRILL_FOCUS={
instinct:{title:'Your <em>Instinct</em>',colorK:'P1'},
caseAgainst:{title:'The <em>Case Against</em>',colorK:'REDI'},
verdict:{title:'The <em>Verdict</em>',colorK:'P3',label:'Having thought through the case against, you now need to decide how you respond to your initial instinct. Your options are:',choice:true}};
function drillFocusColor(k){return k==='P1'?P1:(k==='REDI'?REDI:P3)}
function drillSrcId(key){return 'drill-ed-'+key}
function drillSrcRect(key){var g=document.getElementById(drillSrcId(key));if(!g||!g.getBoundingClientRect)return null;var r=g.getBoundingClientRect();return(r&&r.width>4)?r:null}
function drillLift(key,on){var g=document.getElementById(drillSrcId(key));if(g){g.style.transition='opacity .3s ease';g.style.opacity=on?0.22:1}}
function renderDrillFocus(){
var dr=getDrillDef(activeId),rec=drillRec(activeId);
var key=drillFocusKey,df=DRILL_FOCUS[key],card=document.getElementById('focusCard'),inner=document.getElementById('focusInner');
var col=drillFocusColor(df.colorK);
card.style.setProperty('--part-c',col);
var step=DRILL_STEPS.indexOf(key);
var h='<button class="focus-close" onclick="closeDrillEd()">\u2715</button>';
h+='<div class="focus-log-tag">Ethical exercise \u00B7 '+esc(dr.domain.toLowerCase())+'</div>';
h+='<div class="focus-eyebrow">Drill '+dr.id.toUpperCase()+' \u00B7 Step '+(step+1)+' of 3</div>';
h+='<div class="focus-title">'+df.title+'</div>';
if(!df.choice)h+='<div class="focus-sub">'+DRILL_QS[key].help+'</div>';
h+='<div class="focus-q-label"><span class="flow-q-num">Q'+(step+1)+'</span>'+(df.choice?df.label:DRILL_QS[key].label)+'</div>';
if(df.choice){
h+='<div class="flow-q'+(rec.verdict?' answered':'')+'" style="margin-bottom:0"><div class="verdict-row" style="justify-content:center;padding:18px 0">';
[['stick','Sticking with it'],['adjust','Adjusting it'],['drop','Dropping it']].forEach(function(vv){
h+='<button class="verdict-btn'+(rec.verdict===vv[0]?' on':'')+'" onclick="drillChoice(\''+vv[0]+'\')">'+vv[1]+'</button>'});
h+='</div></div>';
}else{
h+='<div class="flow-q'+(rec[key]?' answered':'')+'" style="margin-bottom:0"><textarea id="focusTa" placeholder="'+DRILL_QS[key].placeholder+'" data-dkey="'+key+'">'+esc(rec[key]||'')+'</textarea></div>';
}
h+='<div class="focus-nav-row"><button class="focus-arrow" onclick="drillStepQ(-1)"'+(step===0?' disabled':'')+'>\u2039</button>';
h+='<div class="flow-progress"><div class="flow-progress-dots">';
for(var i=0;i<3;i++){var kk=DRILL_STEPS[i];h+='<div class="flow-progress-dot'+(rec[kk]?' filled':'')+(i===step?' current':'')+'" onclick="drillJumpQ('+i+')"></div>'}
h+='</div><div class="flow-progress-text">'+(step+1)+'/3</div></div>';
h+='<button class="focus-arrow" onclick="drillStepQ(1)"'+(step===2?' disabled':'')+'>\u203A</button></div>';
h+='<button class="flow-done-btn" onclick="closeDrillEd()">\u2713 File the Evidence \u2014 Pin to Board \u2192</button>';
inner.innerHTML=h;
var ta=document.getElementById('focusTa');
if(ta){ta.addEventListener('input',function(){saveDrill(ta)});setTimeout(function(){ta.focus()},60)}
}
function openDrillEd(key){
var dr=getDrillDef(activeId);if(!dr||!DRILL_FOCUS[key])return;
drillFocusKey=key;
renderDrillFocus();
var from=drillSrcRect(key);
drillLift(key,true);
flipOpen(from);
}
function drillStepQ(d2){var i=DRILL_STEPS.indexOf(drillFocusKey)+d2;if(i<0||i>2)return;drillLift(drillFocusKey,false);drillFocusKey=DRILL_STEPS[i];drillLift(drillFocusKey,true);renderDrillFocus()}
function drillJumpQ(i){if(i===DRILL_STEPS.indexOf(drillFocusKey))return;drillLift(drillFocusKey,false);drillFocusKey=DRILL_STEPS[i];drillLift(drillFocusKey,true);renderDrillFocus()}
function drillChoice(v){var rec=drillRec(activeId);rec.verdict=v;saveData();renderDrillFocus()}
var DRILL_READ={
advocate:{title:'The <em>Advocate</em>',colorK:'GOLDT',sub:'The fluent case for the tempting call.',body:function(dr){return dr.advocate}},
skeptic:{title:'The <em>Skeptic</em>',colorK:'REDI2',sub:'The counter-case.',body:function(dr){return dr.skeptic}},
debrief:{title:'Expert <em>Debrief</em>',colorK:'FOREST',sub:'How this one is built \u2014 and where it gives way.',body:function(dr){return dr.debrief}}};
function openDrillRead(kind){
var dr=getDrillDef(activeId),rd=DRILL_READ[kind];if(!dr||!rd)return;
var card=document.getElementById('focusCard'),inner=document.getElementById('focusInner'),bg=document.getElementById('focusBg');
var col=rd.colorK==='GOLDT'?GOLDT:(rd.colorK==='REDI2'?REDI:FOREST);
card.style.setProperty('--part-c',col);
drillFocusKey=null;
var h='<button class="focus-close" onclick="closeDrillRead(\''+kind+'\')">\u2715</button>';
h+='<div class="focus-log-tag">Ethical exercise \u00B7 '+esc(dr.domain.toLowerCase())+'</div>';
h+='<div class="focus-eyebrow">Drill '+dr.id.toUpperCase()+' \u00B7 The Reveal</div>';
h+='<div class="focus-title">'+rd.title+'</div>';
h+='<div class="focus-sub">'+rd.sub+'</div>';
h+='<div style="font-family:var(--serif);font-style:italic;font-size:17px;line-height:1.8;color:var(--paper)">'+esc(rd.body(dr))+'</div>';
if(kind==='debrief'){
var brLabel={stake:'what you would get from the choice',people:'who the choice lands on',principle:'the rule you would be writing',identity:'who the choice makes you',held:null}[dr.breaker];
h+='<div style="margin-top:22px;font-family:var(--mono);font-size:12px;letter-spacing:.12em;color:'+FOREST+';text-transform:uppercase">'+(dr.breaker==='held'?'Designed to hold':'Designed to give way under: '+brLabel)+'</div>';
}
h+='<div style="margin-top:26px;text-align:center"><button class="flow-done-btn" style="max-width:280px" onclick="closeDrillRead(\''+kind+'\')">\u2713 Back to the Board</button></div>';
inner.innerHTML=h;
var from=(function(){var g=document.getElementById('drill-rv-'+kind);if(!g)return null;var r=g.getBoundingClientRect();return(r&&r.width>4)?r:null})();
var g2=document.getElementById('drill-rv-'+kind);if(g2){g2.style.transition='opacity .3s ease';g2.style.opacity=0.22}
flipOpen(from);
}
function closeDrillRead(kind){
var bg=document.getElementById('focusBg'),card=document.getElementById('focusCard');
var g=document.getElementById('drill-rv-'+kind);if(g)g.style.opacity=1;
bg.classList.remove('open');
bdRenderDrillBoard();
}
function closeDrillEd(){
var bg=document.getElementById('focusBg');if(bg)bg.classList.remove('open');
if(drillFocusKey)drillLift(drillFocusKey,false);
drillFocusKey=null;
bdRenderDrillBoard();
}
function setDrillVerdictB(v){var rec=drillRec(activeId);rec.verdict=v;saveData();bdRenderDrillBoard()}
function revealDrillB(){var rec=drillRec(activeId);
rec.revealed=true;saveData();bdRenderDrillBoard()} /* unguarded 29 Jul (UAT ruling): For and Against opens at any time */
function completeDrillB(){var rec=drillRec(activeId);
if(!(rec.instinct&&rec.caseAgainst&&rec.verdict)||rec.completedAt)return;
rec.completedAt=Date.now();saveData();bdRenderDrillBoard()} /* setDrillChipB removed 29 Jul (UAT ruling): completion is the explicit Mark-complete button */
window.renderDrillBoard=renderDrillBoard;window.renderDrillsCabinet=renderDrillsCabinet;
window.openDrillEd=openDrillEd;window.closeDrillEd=closeDrillEd;
