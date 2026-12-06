import publicConfig from './public-config.cjs';
import {bytes} from './public-workshop.mjs';
import {familyRPC,UUID} from './family-booking-tools.mjs';
import {meetingLink,whatsappConferenceURL} from './meeting-tools.mjs';
const BASE='https://www.googleapis.com/calendar/v3',SCOPES=['https://www.googleapis.com/auth/calendar.app.created','https://www.googleapis.com/auth/calendar.freebusy'];
const COOKIE='__Host-naitea-calendar-flow',CALLBACK='/api/google-calendar/callback',MAX_WRITES=6;
const CALLBACK_REASONS=new Set(['configuration','response','browser','flow','expired','session','token','permissions','calendar','save']);
const SYNC_FAILURES=new Set(['CALENDAR_TOKEN_UNAVAILABLE','CALENDAR_RECONNECT_REQUIRED','CALENDAR_RATE_LIMIT','CALENDAR_BUSY_UNAVAILABLE','CALENDAR_BUSY_ACCESS_REQUIRED','CALENDAR_BUSY_SAVE_UNAVAILABLE','CALENDAR_EVENTS_UNAVAILABLE','CALENDAR_SYNC_IN_PROGRESS','CALENDAR_STATUS_UNAVAILABLE']);
function syncFailure(error,fallback){
 const code=SYNC_FAILURES.has(error?.message)?error.message:error?.status===401?'CALENDAR_RECONNECT_REQUIRED':error?.status===429?'CALENDAR_RATE_LIMIT':error?.status===403&&fallback==='CALENDAR_BUSY_UNAVAILABLE'?'CALENDAR_BUSY_ACCESS_REQUIRED':fallback;
 return Error(code);
}
const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
export async function digest(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(b=>b.toString(16).padStart(2,'0')).join('');}
function dbConfig(env){const c=publicConfig.readPublicConfig(env),service=env.NAITEA_BOOKING_SUPABASE_SECRET;return c&&/^sb_secret_[A-Za-z0-9_-]{20,200}$/.test(service||'')?{...c,service}:null;}
export function calendarConfigured(env){return !!(dbConfig(env)&&env.NAITEA_GOOGLE_CALENDAR_ENABLED==='true'&&env.NAITEA_BETA_SETUP_ONLY!=='true'&&env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_COHORT_ACCESS_ENABLED==='true'&&/^https:\/\/[a-z0-9.-]+$/.test(env.NAITEA_BOOKING_ORIGIN||'')&&/^[a-zA-Z0-9_.-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CALENDAR_CLIENT_ID||'')&&typeof env.GOOGLE_CALENDAR_CLIENT_SECRET==='string'&&env.GOOGLE_CALENDAR_CLIENT_SECRET.length>=12&&/^[A-Za-z0-9_-]{43}$/.test(env.GOOGLE_CALENDAR_ENCRYPTION_KEY||''));}
export async function seal(env,purpose,owner,value){
 const key=await crypto.subtle.importKey('raw',decode(env.GOOGLE_CALENDAR_ENCRYPTION_KEY),'AES-GCM',false,['encrypt']),iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('naitea-calendar:v1:'+purpose+':'+owner)},key,new TextEncoder().encode(JSON.stringify(value)));
 return 'v1.'+encode(iv)+'.'+encode(data);
}
export async function unseal(env,purpose,owner,value){
 if(typeof value!=='string'||value.length>30000||!/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(value))throw Error('CALENDAR_CRYPTO');
 const [,iv,data]=value.split('.'),key=await crypto.subtle.importKey('raw',decode(env.GOOGLE_CALENDAR_ENCRYPTION_KEY),'AES-GCM',false,['decrypt']);
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:new TextEncoder().encode('naitea-calendar:v1:'+purpose+':'+owner)},key,decode(data))));
}
const serverRPC=(env,fetchImpl)=>{const c=dbConfig(env);if(!c)throw Error('CALENDAR_UNAVAILABLE');const rpc=familyRPC(c,fetchImpl,512000);return(action,owner=null,data={})=>rpc('naitea_calendar_server',{p_action:action,p_owner:owner,p_data:data});};
async function provider(fetchImpl,url,options={}){
 const r=await fetchImpl(url,{...options,redirect:'manual',signal:AbortSignal.timeout(12000)});
 const data=r.status===204?null:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,1800000)));
 if(!r.ok){const e=Error('CALENDAR_PROVIDER');e.status=r.status;throw e;}return data;
}
async function accessToken(env,fetchImpl,c,rpc){
 let t=await unseal(env,'tokens',c.professional_id,c.tokens);
 if(!t?.refresh||typeof t.refresh!=='string'||typeof t.access!=='string'||!Number.isFinite(t.expires))throw Error('CALENDAR_TOKENS');
 if(t.expires<Date.now()+90000){
  const value=await provider(fetchImpl,'https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.GOOGLE_CALENDAR_CLIENT_ID,client_secret:env.GOOGLE_CALENDAR_CLIENT_SECRET,refresh_token:t.refresh,grant_type:'refresh_token'})});
  if(typeof value.access_token!=='string'||!Number.isFinite(value.expires_in)||value.expires_in<60)throw Error('CALENDAR_TOKENS');
  t={access:value.access_token,refresh:value.refresh_token||t.refresh,expires:Date.now()+value.expires_in*1000};
  if(!(await rpc('tokens',c.professional_id,{generation:c.generation,lease:c.lease,tokens:await seal(env,'tokens',c.professional_id,t)})))throw Error('CALENDAR_CHANGED');
 }
 return t.access;
}
async function refreshBusy(fetchImpl,c,token,rpc){
 const now=Math.floor(Date.now()/1000)*1000,a=now-86400000,b=now+367*86400000,from=new Date(a).toISOString(),until=new Date(b).toISOString(),windows=[],blocks=[];
 // FreeBusy can reject a year-long query. Preserve annual booking coverage
 // through contiguous 30-day windows, with at most four requests in flight.
 for(let start=a;start<b;start+=30*86400000)windows.push({start,end:Math.min(start+30*86400000,b)});
 const read=async window=>{
  const data=await provider(fetchImpl,BASE+'/freeBusy',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({timeMin:new Date(window.start).toISOString(),timeMax:new Date(window.end).toISOString(),timeZone:'UTC',items:[{id:'primary'}]})});
  // Google may resolve "primary" to its actual identifier. We requested only
  // that calendar; never accept multiple results or retain the identifier.
  const calendars=data?.calendars,values=calendars&&typeof calendars==='object'&&!Array.isArray(calendars)?Object.values(calendars):[],cal=values.length===1?values[0]:null;
  if(!cal||cal.errors!==undefined&&(!Array.isArray(cal.errors)||cal.errors.length)||!Array.isArray(cal.busy)||cal.busy.length>10000||cal.busy.some(v=>!Number.isFinite(Date.parse(v.start))||!Number.isFinite(Date.parse(v.end))||Date.parse(v.end)<=Date.parse(v.start)))throw Error('CALENDAR_BUSY_UNAVAILABLE');
  if(data.timeMin!==undefined&&(!Number.isFinite(Date.parse(data.timeMin))||Date.parse(data.timeMin)>window.start)||data.timeMax!==undefined&&(!Number.isFinite(Date.parse(data.timeMax))||Date.parse(data.timeMax)<window.end))throw Error('CALENDAR_BUSY_UNAVAILABLE');
  return cal.busy.map(v=>({start:Math.max(window.start,Date.parse(v.start)),end:Math.min(window.end,Date.parse(v.end))})).filter(v=>v.end>v.start);
 };
 for(let i=0;i<windows.length;i+=4){
  const batch=await Promise.allSettled(windows.slice(i,i+4).map(read)),failed=batch.find(r=>r.status==='rejected');
  if(failed)throw failed.reason;
  for(const part of batch)blocks.push(...part.value);
  if(blocks.length>10000)throw Error('CALENDAR_BUSY_UNAVAILABLE');
 }
 blocks.sort((x,y)=>x.start-y.start||x.end-y.end);const merged=[];
 for(const block of blocks){const last=merged.at(-1);if(last&&block.start<=last.end)last.end=Math.max(last.end,block.end);else merged.push({...block});}
 // Replace the cache only after every window succeeds. A partial response
 // must never turn an unverified period into bookable time.
 try{if(!(await rpc('busy',c.professional_id,{generation:c.generation,lease:c.lease,from,until,blocks:merged.map(v=>({start:new Date(v.start).toISOString(),end:new Date(v.end).toISOString()}))})))throw Error();}
 catch{throw Error('CALENDAR_BUSY_SAVE_UNAVAILABLE');}
}
export async function eventModel(owner,row){
 if(!UUID.test(row.id||'')||!['appointment','workshop'].includes(row.kind)||typeof row.title!=='string'||!Number.isFinite(Date.parse(row.starts_at))||!Number.isFinite(Date.parse(row.ends_at))||Date.parse(row.starts_at)>=Date.parse(row.ends_at))throw Error('CALENDAR_SNAPSHOT');
 const id='naitea'+await digest(owner+':'+row.kind+':'+row.id),ownerHash=await digest(owner);
 const body={summary:row.title.slice(0,160),description:'Géré dans Naïtea. Modifie ou annule cet événement depuis ton espace professionnel.',start:{dateTime:new Date(row.starts_at).toISOString(),timeZone:'Europe/Paris'},end:{dateTime:new Date(row.ends_at).toISOString(),timeZone:'Europe/Paris'},visibility:'private',transparency:'opaque',status:'confirmed',extendedProperties:{private:{naitea_owner:ownerHash,naitea_entity:row.kind+':'+row.id}}};
 if(row.meeting_provider==='whatsapp'&&meetingLink(row.meeting_url,'whatsapp'))body.description+='\n\nRejoindre WhatsApp : '+row.meeting_url+'\nClique sur ce lien à l’heure du rendez-vous pour rejoindre l’appel vidéo.';
 return {id,body};
}
function sameEvent(a,b){return a.status!=='cancelled'&&a.summary===b.summary&&a.description===b.description&&Date.parse(a.start?.dateTime)===Date.parse(b.start.dateTime)&&Date.parse(a.end?.dateTime)===Date.parse(b.end.dateTime)&&a.visibility===b.visibility&&a.transparency===b.transparency;}
export function googleMeetURL(event){
 if(event?.conferenceData?.conferenceSolution?.key?.type!=='hangoutsMeet')return null;
 const value=Array.isArray(event.conferenceData.entryPoints)?event.conferenceData.entryPoints.find(p=>p.entryPointType==='video')?.uri:null;
 return typeof value==='string'&&/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(value)?value:null;
}
async function reconcile(fetchImpl,c,token,rpc){
 const rows=await rpc('snapshot',c.professional_id,{generation:c.generation,lease:c.lease});
 if(!Array.isArray(rows)||rows.length>500)throw Error('CALENDAR_SNAPSHOT');
 const desired=await Promise.all(rows.map(row=>eventModel(c.professional_id,row))),ownerHash=await digest(c.professional_id);
 const root=BASE+'/calendars/'+encodeURIComponent(c.calendar_id)+'/events',headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const query=new URLSearchParams({maxResults:'2500',showDeleted:'true',timeMin:new Date(Date.now()-86400000).toISOString(),timeMax:new Date(Date.now()+367*86400000).toISOString()});
 const found=await provider(fetchImpl,root+'?'+query,{headers});
 if(found?.nextPageToken||!Array.isArray(found?.items)||found.items.length>2500)throw Error('CALENDAR_CAPACITY');
 const existing=new Map(found.items.map(e=>[e.id,e])),managed=e=>e?.extendedProperties?.private?.naitea_owner===ownerHash;
 let writes=0,pending=false,meetSupported;
 for(const [index,event] of desired.entries()){
  const row=rows[index],needsWhatsApp=row.kind==='appointment'&&row.meeting_provider==='whatsapp',needsMeet=row.kind==='appointment'&&!needsWhatsApp&&row.needs_meet===true,needsVideo=needsMeet||needsWhatsApp;
  const old=existing.get(event.id);if(old&&(!managed(old)||old.extendedProperties.private.naitea_entity!==event.body.extendedProperties.private.naitea_entity))throw Error('CALENDAR_EVENT_CONFLICT');
  // Keep the conference on every update. Replacing an event must not replace its link.
  const conference=old?.conferenceData?.createRequest?.status?.statusCode==='failure'&&row.meeting_state!=='unavailable'?null:old?.conferenceData;
  if(conference)event.body.conferenceData=conference;
  let url=needsWhatsApp?(meetingLink(row.meeting_url,'whatsapp')?.url||whatsappConferenceURL(old)):googleMeetURL(old),state=url?'ready':row.meeting_state==='unavailable'?'unavailable':'pending';
  const clearingConference=needsWhatsApp&&conference&&(googleMeetURL(old)||whatsappConferenceURL(old)&&['pool','manual'].includes(row.meeting_source)&&whatsappConferenceURL(old)!==url);
  if(clearingConference)event.body.conferenceData=null;
  if(needsMeet&&!url&&!conference&&state!=='unavailable'){
   if(meetSupported===undefined){const cal=await provider(fetchImpl,BASE+'/calendars/'+encodeURIComponent(c.calendar_id),{headers});meetSupported=Array.isArray(cal?.conferenceProperties?.allowedConferenceSolutionTypes)&&cal.conferenceProperties.allowedConferenceSolutionTypes.includes('hangoutsMeet');}
   if(meetSupported)event.body.conferenceData={createRequest:{requestId:await digest(c.professional_id+':meet:'+row.id+':'+c.generation),conferenceSolutionKey:{type:'hangoutsMeet'}}};
   else state='unavailable';
  }
  const creating=needsMeet&&!url&&state!=='unavailable'&&!conference;
  const changed=!old||!sameEvent(old,event.body)||creating||clearingConference;
  if(!changed&&!needsVideo)continue;
  if(!changed&&state===row.meeting_state&&url===(row.meeting_url||null)){if(state==='pending'&&needsMeet)pending=true;continue;}
  if(writes>=MAX_WRITES){pending=true;continue;}writes++;
  let saved=old;
  if(changed){
   if(old)saved=await provider(fetchImpl,root+'/'+event.id+'?sendUpdates=none&conferenceDataVersion=1',{method:'PUT',headers,body:JSON.stringify(event.body)});
   else saved=await provider(fetchImpl,root+'?sendUpdates=none&conferenceDataVersion=1',{method:'POST',headers,body:JSON.stringify({id:event.id,...event.body})});
  }
  if(needsVideo){
   url=needsWhatsApp?(url||whatsappConferenceURL(saved)):(googleMeetURL(saved)||url);
   if(url)state='ready';else if(needsMeet&&['failure','success'].includes(saved?.conferenceData?.createRequest?.status?.statusCode))state='unavailable';
   if(state==='pending'&&needsMeet)pending=true;
   if(state!==row.meeting_state||url!==(row.meeting_url||null)){
    const result=await rpc('meeting',c.professional_id,{generation:c.generation,lease:c.lease,appointment:row.id,state,url,...(needsWhatsApp?{provider:'whatsapp'}:{})});
    if(!result)throw Error('CALENDAR_CHANGED');
    if(needsWhatsApp&&result.code==='LINK_REQUIRED'&&whatsappConferenceURL(saved)){
     // A moved rendezvous must not retain an expired or reused add-on link.
     if(writes>=MAX_WRITES){pending=true;continue;}writes++;
     const clean=await eventModel(c.professional_id,{...row,meeting_url:null});
     await provider(fetchImpl,root+'/'+event.id+'?sendUpdates=none&conferenceDataVersion=1',{method:'PUT',headers,body:JSON.stringify({...clean.body,conferenceData:null})});
    }
   }
  }
 }
 const ids=new Set(desired.map(e=>e.id));
 for(const old of found.items){
  // Preserve historical events, external events and already-cancelled events.
  if(!managed(old)||!/^naitea[a-f0-9]{64}$/.test(old.id)||ids.has(old.id)||old.status==='cancelled'||!(Date.parse(old.start?.dateTime)>Date.now()))continue;
  if(writes>=MAX_WRITES){pending=true;continue;}writes++;
  try{await provider(fetchImpl,root+'/'+old.id+'?sendUpdates=none',{method:'DELETE',headers});}catch(e){if(e.status!==404&&e.status!==410)throw e;}
 }
 return pending?'PENDING':'OK';
}
async function syncConnection(env,fetchImpl,connection,{full=false,force=false,exportOnly=false}={}){
 const rpc=serverRPC(env,fetchImpl),owner=connection.professional_id;
 if(!UUID.test(owner||'')||!UUID.test(connection.generation||''))throw Error('CALENDAR_CONNECTION');
 if(!full&&!force&&Date.parse(connection.busy_checked_at)>Date.now()-120000&&Date.parse(connection.busy_until)>Date.now()+365*86400000)return 'CACHED';
 if(!calendarConfigured(env))throw Error('CALENDAR_NOT_CONFIGURED');
 const c=await rpc('claim',owner,{generation:connection.generation});if(!c)throw Error('CALENDAR_SYNC_IN_PROGRESS');
 let result='ERROR',stage='CALENDAR_TOKEN_UNAVAILABLE',failure=null;
 try{const token=await accessToken(env,fetchImpl,c,rpc);stage='CALENDAR_BUSY_UNAVAILABLE';if(!exportOnly&&(force||!(Date.parse(c.busy_checked_at)>Date.now()-120000&&Date.parse(c.busy_until)>Date.now()+365*86400000)))await refreshBusy(fetchImpl,c,token,rpc);stage='CALENDAR_EVENTS_UNAVAILABLE';result=full?await reconcile(fetchImpl,c,token,rpc):'BUSY_ONLY';return result;}
 catch(error){failure=syncFailure(error,stage);throw failure;}
 finally{try{await rpc('finish',owner,{generation:c.generation,lease:c.lease,result});}catch{if(!failure)throw Error('CALENDAR_STATUS_UNAVAILABLE');}}
}
// Booking links are resolved on the server; never accept an owner from a public form.
export async function refreshCalendarForBooking(env,fetchImpl,link,force=false){
 if(env.NAITEA_GOOGLE_CALENDAR_ENABLED!=='true')return;
 const rpc=serverRPC(env,fetchImpl),c=await rpc('resolve',null,{link});
 if(c)await syncConnection(env,fetchImpl,c,{force});
}
export async function refreshCalendarForOwner(env,fetchImpl,owner,{full=false,force=false}={}){
 if(env.NAITEA_GOOGLE_CALENDAR_ENABLED!=='true'||!dbConfig(env))return 'DISCONNECTED';
 const c=await serverRPC(env,fetchImpl)('load',owner);return c?syncConnection(env,fetchImpl,c,{full,force}):'DISCONNECTED';
}
export async function scheduledCalendarSync(env,{fetchImpl=globalThis.fetch}={}){
 if(!calendarConfigured(env))return {processed:0};
 try{const c=await serverRPC(env,fetchImpl)('next');if(!c)return {processed:0};await syncConnection(env,fetchImpl,c,{full:true,force:true});return {processed:1};}catch{return {processed:0,failed:true};}
}
const response=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...extra}});
export function createGoogleCalendarHandler({fetchImpl=globalThis.fetch}={}){return async(request,env={})=>{
 const c=dbConfig(env),url=new URL(request.url),configured=calendarConfigured(env),callback=url.pathname===CALLBACK;
 const fail=(status,code)=>response(status,{code});
 if(!c||env.NAITEA_AUTH_ENABLED!=='true'||env.NAITEA_COHORT_ACCESS_ENABLED!=='true'||env.NAITEA_BETA_SETUP_ONLY==='true')return fail(423,'CALENDAR_DISABLED');
 if(callback){
  const clear=COOKIE+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
  // Only fixed failure categories may leave this endpoint. Never echo Google's
  // query, error body, authorization code, cookie or credentials in a redirect.
  const back=(code,reason)=>new Response(null,{status:303,headers:{Location:'/parametres-agenda?result='+code+(code==='failed'&&CALLBACK_REASONS.has(reason)?'&reason='+reason:''),'Set-Cookie':clear,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  if(!configured||request.method!=='GET'||url.origin!==env.NAITEA_BOOKING_ORIGIN)return back('failed','configuration');
  let stage='flow';
  try{
   // OAuth response extensions must be ignored (RFC 6749, section 4.1.2).
   // Validate every field we use; unknown fields cannot change owner or targets.
   if(['state','code','error','iss'].some(k=>url.searchParams.getAll(k).length>1)||url.search.length>12000||url.searchParams.has('code')&&url.searchParams.has('error')||url.searchParams.has('iss')&&url.searchParams.get('iss')!=='https://accounts.google.com')return back('failed','response');
   const cookies=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));if(cookies.length!==1)return back('failed','browser');
   const flow=await unseal(env,'oauth',url.origin,cookies[0].slice(COOKIE.length+1));
   if(!UUID.test(flow.owner||'')||!UUID.test(flow.session||'')||!Number.isFinite(flow.expires)||flow.state!==url.searchParams.get('state')||!/^[-_A-Za-z0-9]{43}$/.test(flow.state||'')||!/^[-_A-Za-z0-9]{43}$/.test(flow.verifier||''))return back('failed','flow');
   if(flow.expires<Date.now())return back('failed','expired');
   const code=url.searchParams.get('code');if(!url.searchParams.get('error')&&(!code||code.length>4000))return back('failed','response');
   const rpc=serverRPC(env,fetchImpl),hash=await digest(flow.state);
   stage='session';
   if(!(await rpc('consume',flow.owner,{hash,session:flow.session})))return back('failed','session');
   if(url.searchParams.get('error'))return back('cancelled');
   stage='token';
   const tokens=await provider(fetchImpl,'https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:env.GOOGLE_CALENDAR_CLIENT_ID,client_secret:env.GOOGLE_CALENDAR_CLIENT_SECRET,redirect_uri:env.NAITEA_BOOKING_ORIGIN+CALLBACK,code_verifier:flow.verifier,grant_type:'authorization_code'})});
   if(!tokens||typeof tokens.refresh_token!=='string'||!tokens.refresh_token||typeof tokens.access_token!=='string'||!tokens.access_token||!Number.isFinite(tokens.expires_in)||tokens.expires_in<60)return back('failed','token');
   if(typeof tokens.scope!=='string'||!SCOPES.every(s=>tokens.scope.split(/\s+/).includes(s)))return back('failed','permissions');
   stage='calendar';
   let calendar;const old=await rpc('load',flow.owner);
   if(old?.calendar_id){try{calendar=await provider(fetchImpl,BASE+'/calendars/'+encodeURIComponent(old.calendar_id),{headers:{Authorization:'Bearer '+tokens.access_token}});}catch(e){if(![403,404].includes(e.status))throw e;}}
   if(!calendar)calendar=await provider(fetchImpl,BASE+'/calendars',{method:'POST',headers:{Authorization:'Bearer '+tokens.access_token,'Content-Type':'application/json'},body:JSON.stringify({summary:'Naïtea',description:'Rendez-vous et ateliers gérés dans Naïtea',timeZone:'Europe/Paris'})});
   if(typeof calendar?.id!=='string'||calendar.id.length>300||calendar.id.length<5)return back('failed','calendar');
   stage='save';
   const saved=await rpc('connect',flow.owner,{hash,calendar:calendar.id,tokens:await seal(env,'tokens',flow.owner,{access:tokens.access_token,refresh:tokens.refresh_token,expires:Date.now()+tokens.expires_in*1000})});
   return back(saved?.code==='CONNECTED'?'connected':'failed','save');
  }catch{return back('failed',stage);}
 }
 if(url.pathname!=='/api/google-calendar'||url.search)return fail(400,'CALENDAR_INVALID');
 if(!['GET','POST'].includes(request.method))return response(405,{code:'METHOD_NOT_ALLOWED'},{Allow:'GET, POST'});
 if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==url.origin||request.method==='POST'&&request.headers.get('origin')!==url.origin)return fail(403,'ORIGIN_FORBIDDEN');
 const bearer=request.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)||bearer.length>8200)return fail(401,'AUTH_REQUIRED');
 let action='state';if(request.method==='POST'){
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(415,'JSON_REQUIRED');
  try{const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,2048)));if(Object.keys(input).length!==1||!['connect','sync','disconnect','busy'].includes(input.action))throw Error();action=input.action;}catch{return fail(400,'CALENDAR_INVALID');}
 }
 try{
  const headers={apikey:c.publishableKey,Authorization:bearer,'Content-Type':'application/json',Accept:'application/json'},auth=await provider(fetchImpl,c.url+'/auth/v1/user',{headers});
  if(!UUID.test(auth?.id||'')||auth.is_anonymous===true)return fail(401,'AUTH_REQUIRED');
  const own=async(name,args={})=>provider(fetchImpl,c.url+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args)});
  if(env.NAITEA_GOOGLE_CALENDAR_ENABLED!=='true'){const access=await own('naitea_access_state');if(access?.ownerId!==auth.id||access.status!=='active')return fail(403,'ACCESS_REQUIRED');return action==='state'?response(200,{ownerId:auth.id,connected:false,configured:false,busy_checked_at:null,last_sync_at:null,sync_error:null}):fail(423,'CALENDAR_NOT_CONFIGURED');}
  const state=await own('naitea_calendar_state');if(state?.ownerId!==auth.id||typeof state.connected!=='boolean')return fail(403,'ACCESS_REQUIRED');
  if(action==='state')return response(200,{...state,configured});
  if(action==='disconnect'){
   const result=await own('naitea_calendar_disconnect');if(result?.code!=='DISCONNECTED')throw Error('CALENDAR_CHANGED');
   // Local deletion is immediate. Google-side access can also be revoked in the Google account.
   return response(200,result);
  }
  if(!configured||url.origin!==env.NAITEA_BOOKING_ORIGIN)return fail(423,'CALENDAR_NOT_CONFIGURED');
  if(action==='connect'){
   const nonce=random(),verifier=random(),proof=await digest(nonce),flow=await own('naitea_calendar_begin',{p_nonce_hash:proof});
   if(flow?.ownerId!==auth.id||!UUID.test(flow.sessionId||''))throw Error('CALENDAR_FLOW');
   const challenge=encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))),cookie=await seal(env,'oauth',url.origin,{state:nonce,verifier,owner:auth.id,session:flow.sessionId,expires:Date.now()+600000});
   const target=new URL('https://accounts.google.com/o/oauth2/v2/auth');target.search=new URLSearchParams({client_id:env.GOOGLE_CALENDAR_CLIENT_ID,redirect_uri:env.NAITEA_BOOKING_ORIGIN+CALLBACK,response_type:'code',scope:SCOPES.join(' '),access_type:'offline',prompt:'consent select_account',state:nonce,code_challenge:challenge,code_challenge_method:'S256'}).toString();
   return response(200,{url:target.href},{'Set-Cookie':COOKIE+'='+cookie+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600'});
  }
  const result=await refreshCalendarForOwner(env,fetchImpl,auth.id,{full:action==='sync',force:true});return response(200,{code:result});
 }catch(e){return SYNC_FAILURES.has(e.message)?fail(e.message==='CALENDAR_SYNC_IN_PROGRESS'?409:503,e.message):fail(e.status===401?401:e.status===403?403:503,e.status===401?'AUTH_REQUIRED':e.status===403?'ACCESS_REQUIRED':'CALENDAR_SYNC_UNAVAILABLE');}
};}

// Best-effort near-immediate reconciliation after an accepted mutation. The cron retries.
export async function calendarAfterMutation(request,env,{fetchImpl=globalThis.fetch}={}){
 if(!calendarConfigured(env))return;
 try{
  const path=new URL(request.url).pathname,rpc=serverRPC(env,fetchImpl);let c;
  const ap=/^\/(?:accompagnement\/([a-f0-9-]{36})|accompagnement-([a-z0-9-]+))$/.exec(path),ws=/^\/atelier\/([a-z0-9-]+)\/reserver$/.exec(path);
  if(ap||ws)c=await rpc('resolve',null,{link:ap?(ap[1]||ap[2]):ws[1],kind:ws?'workshop':'appointment'});
  else {
   const bearer=request.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer))return;
   const config=dbConfig(env),auth=await provider(fetchImpl,config.url+'/auth/v1/user',{headers:{apikey:config.publishableKey,Authorization:bearer}});if(!UUID.test(auth?.id||'')||auth.is_anonymous===true)return;
   c=await rpc('load',auth.id);
  }
  // Reservation/publication already checked availability. Exporting an accepted
  // change never needs another thirteen FreeBusy queries in the same request.
  if(c)await syncConnection(env,fetchImpl,c,{full:true,exportOnly:true});
 }catch{/* Calendar errors never roll back a confirmed reservation. */}
}
