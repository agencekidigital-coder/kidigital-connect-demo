import test from 'node:test';
import assert from 'node:assert/strict';
import {createGoogleCalendarHandler,calendarConfigured,seal,unseal,digest,eventModel,refreshCalendarForBooking,scheduledCalendarSync,refreshCalendarForOwner,googleMeetURL,calendarAfterMutation} from '../server/google-calendar.mjs';
import {env as base,A,B,ID,origin,start,end,fixture as familyFixture} from './helpers/family-booking-fixture.mjs';
import {scheduledFamilyMail} from '../server/family-mail.mjs';
const env={...base,NAITEA_GOOGLE_CALENDAR_ENABLED:'true',GOOGLE_CALENDAR_CLIENT_ID:'synthetic.apps.googleusercontent.com',GOOGLE_CALENDAR_CLIENT_SECRET:'fixture-client-secret',GOOGLE_CALENDAR_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64url')};
const session='dddddddd-dddd-4ddd-8ddd-dddddddddddd',scopes='https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.freebusy';
const request=(action=null,extra={})=>new Request(origin+'/api/google-calendar',{method:action?'POST':'GET',headers:{Authorization:'Bearer a.a.a',Origin:origin,...(action?{'Content-Type':'application/json'}:{}),...extra},...(action?{body:JSON.stringify({action})}:{})});
async function fixture({connected=false,events=[],rows=[],busy=[],expired=false,meet='success'}={}){
 const calls=[],writes=[];let owner=A,nonce='',consumed=false,connection=connected?{professional_id:A,generation:ID,calendar_id:'calendar@example.test',tokens:await seal(env,'tokens',A,{access:'fake-access',refresh:'fake-refresh',expires:expired?0:Date.now()+3600000}),busy_checked_at:null}:null;
 const fetchImpl=async(input,options={})=>{
  const u=new URL(input),args=typeof options.body==='string'?JSON.parse(options.body):options.body instanceof URLSearchParams?Object.fromEntries(options.body):null;calls.push({u,options,args});
  if(u.pathname==='/auth/v1/user')return Response.json({id:owner});
  const name=u.pathname.split('/').at(-1);
  if(name==='naitea_access_state')return Response.json({ownerId:owner,status:'active'});
  if(name==='naitea_calendar_state')return Response.json({ownerId:owner,connected:!!connection&&owner===A,last_sync_at:connection?.last_sync_at||null});
  if(name==='naitea_calendar_begin'){nonce=args.p_nonce_hash;return Response.json({ownerId:owner,sessionId:session});}
  if(name==='naitea_calendar_disconnect'){connection=null;return Response.json({code:'DISCONNECTED'});}
  if(name==='naitea_calendar_server'){
   const {p_action:action,p_owner:uid,p_data:data}=args;
   if(action==='consume'){if(consumed||uid!==owner||data.hash!==nonce||data.session!==session)return Response.json(null);consumed=true;return Response.json({ownerId:uid});}
   if(action==='connect'){connection={professional_id:uid,calendar_id:data.calendar,tokens:data.tokens,generation:ID};writes.push(args);return Response.json({code:'CONNECTED'});}
   if(['load','resolve','next'].includes(action))return Response.json(connection&&(!uid||uid===A)?connection:null);
   if(action==='claim'){connection.lease=session;return Response.json(connection);}
   if(action==='snapshot')return Response.json(rows);
   if(action==='meeting'){writes.push(args);const row=rows.find(r=>r.id===data.appointment);if(row){row.meeting_state=data.state;row.meeting_url=data.url;}return Response.json({code:'SAVED'});}
   if(action==='busy'){writes.push(args);connection.busy_checked_at=new Date().toISOString();connection.busy_until=data.until;return Response.json({code:'SAVED'});}
   if(action==='tokens'){writes.push(args);connection.tokens=data.tokens;return Response.json({code:'SAVED'});}
   if(action==='finish'){if(data.result==='OK')connection.last_sync_at=new Date().toISOString();return Response.json({code:'SAVED'});}
   throw Error('Unexpected RPC action '+action);
  }
  if(u.origin==='https://oauth2.googleapis.com')return Response.json({access_token:'new-fake-access',refresh_token:'new-fake-refresh',expires_in:3600,scope:scopes});
  if(u.origin==='https://www.googleapis.com'){
   if(u.pathname.endsWith('/freeBusy'))return Response.json({calendars:{primary:{busy}}});
   if(u.pathname.endsWith('/calendars'))return Response.json({id:'calendar@example.test'});
   if(u.pathname.endsWith('/events')&&!options.method)return Response.json({items:events});
   if(u.pathname.includes('/events')){writes.push({u,options,args});if(options.method==='DELETE'){const i=events.findIndex(e=>e.id===u.pathname.split('/').at(-1));if(i>=0)events.splice(i,1);return new Response(null,{status:204});}const event={...args,id:args.id||u.pathname.split('/').at(-1)};if(event.conferenceData?.createRequest&&!event.conferenceData.conferenceSolution){event.conferenceData={...event.conferenceData,createRequest:{...event.conferenceData.createRequest,status:{statusCode:meet==='success'?'success':'pending'}},...(meet==='success'?{conferenceSolution:{key:{type:'hangoutsMeet'}},entryPoints:[{entryPointType:'video',uri:'https://meet.google.com/abc-defg-hij'}]}:{})};}const i=events.findIndex(e=>e.id===event.id);if(i>=0)events[i]=event;else events.push(event);return Response.json(event);}
   if(u.pathname.includes('/calendars/'))return Response.json({id:'calendar@example.test',conferenceProperties:{allowedConferenceSolutionTypes:meet==='unsupported'?[]:['hangoutsMeet']}});
  }
  throw Error('Unexpected fixture request '+u.origin+u.pathname);
 };
 return {calls,writes,events,fetchImpl,handler:createGoogleCalendarHandler({fetchImpl}),setOwner:v=>{owner=v;},get connection(){return connection;}};
}
test('calendar requires the scoped credentials and remains disabled in preparation previews',()=>{assert.equal(calendarConfigured(env),true);for(const field of ['GOOGLE_CALENDAR_CLIENT_ID','GOOGLE_CALENDAR_CLIENT_SECRET','GOOGLE_CALENDAR_ENCRYPTION_KEY'])assert.equal(calendarConfigured({...env,[field]:''}),false);assert.equal(calendarConfigured({...env,NAITEA_BETA_SETUP_ONLY:'true'}),false);});
test('calendar encryption authenticates owner, purpose and content and never exposes plaintext tokens',async()=>{const text=await seal(env,'tokens',A,{refresh:'sensitive-token'});assert(!text.includes('sensitive'));assert.deepEqual(await unseal(env,'tokens',A,text),{refresh:'sensitive-token'});await assert.rejects(()=>unseal(env,'tokens',B,text));await assert.rejects(()=>unseal(env,'oauth',A,text));await assert.rejects(()=>unseal(env,'tokens',A,text.slice(0,-5)+'AAAAA'));});
test('OAuth uses Calendar-only scopes, PKCE, a protected cookie and a server-bound one-use flow',async()=>{
 const f=await fixture(),r=await f.handler(request('connect'),env);assert.equal(r.status,200);const cookie=r.headers.get('set-cookie'),data=await r.json(),target=new URL(data.url);assert(cookie.includes('HttpOnly; Secure; SameSite=Lax'));assert.equal(target.searchParams.get('scope'),scopes);assert.equal(target.searchParams.get('redirect_uri'),origin+'/api/google-calendar/callback');assert.equal(target.searchParams.get('code_challenge_method'),'S256');assert(!data.url.includes('fake-refresh'));
 const state=target.searchParams.get('state'),flow=await unseal(env,'oauth',origin,cookie.split(';')[0].split('=')[1]);assert.equal(target.searchParams.get('code_challenge'),Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(flow.verifier))).toString('base64url'));
 const callback=()=>new Request(origin+'/api/google-calendar/callback?code=synthetic-code&state='+state,{headers:{Cookie:cookie.split(';')[0]}});
 const result=await f.handler(callback(),env);assert.equal(result.status,303);assert.equal(result.headers.get('location'),'/parametres-agenda?result=connected');
 const stored=f.writes.find(x=>x.p_action==='connect').p_data;assert(!stored.tokens.includes('fake'));assert.equal((await unseal(env,'tokens',A,stored.tokens)).refresh,'new-fake-refresh');
 const before=f.calls.filter(c=>c.u.hostname==='oauth2.googleapis.com').length;assert.equal((await f.handler(callback(),env)).headers.get('location'),'/parametres-agenda?result=failed&reason=session');assert.equal(f.calls.filter(c=>c.u.hostname==='oauth2.googleapis.com').length,before);
});
test('forged owner fields, cross-origin requests and unknown operations cannot start OAuth',async()=>{
 const f=await fixture();assert.equal((await f.handler(request('connect',{Origin:'https://evil.example'}),env)).status,403);
 assert.equal((await f.handler(new Request(origin+'/api/google-calendar',{method:'POST',headers:{Origin:origin,Authorization:'Bearer a.a.a','Content-Type':'application/json'},body:JSON.stringify({action:'connect',ownerId:B})}),env)).status,400);
 assert.equal((await f.handler(request(null,{Authorization:''}),env)).status,401);assert.equal(f.calls.length,0);
 const bad=await f.handler(new Request(origin+'/api/google-calendar/callback?state=forged&code=bad'),env);assert.equal(bad.status,303);assert.equal(f.calls.length,0);
});
test('a connection cannot be transferred to another signed-in professional during the callback',async()=>{const f=await fixture(),r=await f.handler(request('connect'),env),data=await r.json(),cookie=r.headers.get('set-cookie').split(';')[0];f.setOwner(B);const u=new URL(data.url);const result=await f.handler(new Request(origin+'/api/google-calendar/callback?code=fake&state='+u.searchParams.get('state'),{headers:{Cookie:cookie}}),env);assert.equal(result.headers.get('location'),'/parametres-agenda?result=failed&reason=session');assert(!f.calls.some(c=>c.u.hostname==='oauth2.googleapis.com'));});
test('OAuth accepts harmless Google response extensions without using them as connection settings',async()=>{
 const f=await fixture(),r=await f.handler(request('connect'),env),data=await r.json(),cookie=r.headers.get('set-cookie').split(';')[0];
 const query=new URLSearchParams({code:'synthetic-code',state:new URL(data.url).searchParams.get('state'),iss:'https://accounts.google.com',access_type:'offline',future_google_parameter:'ignored',ownerId:B,redirect_uri:'https://evil.example'});
 const result=await f.handler(new Request(origin+'/api/google-calendar/callback?'+query,{headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site'}}),env);
 assert.equal(result.headers.get('location'),'/parametres-agenda?result=connected');
 assert.equal(f.connection.professional_id,A);const exchange=f.calls.find(c=>c.u.hostname==='oauth2.googleapis.com');assert.equal(exchange.args.redirect_uri,origin+'/api/google-calendar/callback');
});
test('OAuth extensions cannot bypass state, cookie, expiry, issuer or ambiguous response checks',async()=>{
 for(const variant of ['missing-cookie','tampered-cookie','expired','wrong-state','duplicate-state','duplicate-code','duplicate-issuer','wrong-issuer','code-and-error','oversized']){
  const f=await fixture(),r=await f.handler(request('connect'),env),data=await r.json();let cookie=r.headers.get('set-cookie').split(';')[0];
  const query=new URLSearchParams({code:'synthetic-code',state:new URL(data.url).searchParams.get('state'),access_type:'offline'});let reason='response';
  if(variant==='missing-cookie'){cookie='';reason='browser';}
  if(variant==='tampered-cookie'){cookie='__Host-naitea-calendar-flow=v1.'+'A'.repeat(16)+'.'+'A'.repeat(20);reason='flow';}
  if(variant==='expired'){const flow=await unseal(env,'oauth',origin,cookie.split('=')[1]);flow.expires=Date.now()-1;cookie='__Host-naitea-calendar-flow='+await seal(env,'oauth',origin,flow);reason='expired';}
  if(variant==='wrong-state'){query.set('state','a'.repeat(43));reason='flow';}
  if(variant.startsWith('duplicate-')){const name=variant.slice(10);if(name==='issuer'){query.append('iss','https://accounts.google.com');query.append('iss','https://evil.example');}else query.append(name,query.get(name));}
  if(variant==='wrong-issuer')query.set('iss','https://evil.example');
  if(variant==='code-and-error')query.set('error','access_denied');
  if(variant==='oversized')query.set('extension','x'.repeat(12000));
  const before=f.calls.length,result=await f.handler(new Request(origin+'/api/google-calendar/callback?'+query,{headers:{Cookie:cookie}}),env);
  assert.equal(result.headers.get('location'),'/parametres-agenda?result=failed&reason='+reason,variant);assert.equal(f.calls.length,before,variant);assert.equal(f.connection,null);assert(result.headers.get('set-cookie').includes('Max-Age=0'));assert.equal(result.headers.get('referrer-policy'),'no-referrer');
 }
});
test('OAuth failure diagnostics expose only fixed categories, never provider errors or credentials',async()=>{
 for(const stage of ['token','permissions','calendar','save']){
  const f=await fixture(),r=await f.handler(request('connect'),env),data=await r.json(),cookie=r.headers.get('set-cookie').split(';')[0],before=f.calls.length;
  const handler=createGoogleCalendarHandler({fetchImpl:(input,options)=>{
   const u=new URL(input);
   if(stage==='token'&&u.hostname==='oauth2.googleapis.com')return Promise.resolve(Response.json({error:'invalid_client',error_description:'private-provider-detail synthetic-code fixture-client-secret'},{status:401}));
   if(stage==='permissions'&&u.hostname==='oauth2.googleapis.com')return Promise.resolve(Response.json({access_token:'fake-access',refresh_token:'fake-refresh',expires_in:3600,scope:'https://www.googleapis.com/auth/calendar.app.created'}));
   if(stage==='calendar'&&u.hostname==='www.googleapis.com')return Promise.resolve(Response.json({error:{message:'private-provider-detail'}},{status:403}));
   if(stage==='save'&&u.pathname.endsWith('/naitea_calendar_server')&&JSON.parse(options.body).p_action==='connect')return Promise.resolve(Response.json(null));
   return f.fetchImpl(input,options);
  }});
  const result=await handler(new Request(origin+'/api/google-calendar/callback?'+new URLSearchParams({code:'synthetic-code',state:new URL(data.url).searchParams.get('state')}),{headers:{Cookie:cookie}}),env);
  assert.equal(result.status,303);assert.equal(result.headers.get('location'),'/parametres-agenda?result=failed&reason='+stage);assert.equal(await result.text(),'');assert.equal(f.connection,null);assert(!f.calls.slice(before).some(c=>c.args?.p_action==='connect'));
 }
});
test('a Google refusal consumes its bound flow and never echoes provider descriptions',async()=>{
 const f=await fixture(),r=await f.handler(request('connect'),env),data=await r.json(),cookie=r.headers.get('set-cookie').split(';')[0];
 const result=await f.handler(new Request(origin+'/api/google-calendar/callback?'+new URLSearchParams({error:'access_denied',error_description:'private refusal detail',error_uri:'https://evil.example',state:new URL(data.url).searchParams.get('state')}),{headers:{Cookie:cookie}}),env);
 assert.equal(result.headers.get('location'),'/parametres-agenda?result=cancelled');assert.equal(f.connection,null);assert(f.calls.some(c=>c.args?.p_action==='consume'));assert(!f.calls.some(c=>c.u.hostname==='oauth2.googleapis.com'));
});
test('bidirectional refresh stores only occupied intervals and uses canonical events without family identities or Google invitations',async()=>{
 const row={id:ID,kind:'appointment',title:'Soutien parental',starts_at:start,ends_at:end,family_name:'Never export',email:'private@example.test'},managed=await eventModel(A,{...row,id:B}),past=await eventModel(A,{...row,id:A,starts_at:'2020-01-01T10:00:00Z',ends_at:'2020-01-01T11:00:00Z'});
 const f=await fixture({connected:true,rows:[row],busy:[{start,end}],events:[{id:managed.id,...managed.body},{id:'foreign',summary:'Personnel',start:{dateTime:start}},{id:past.id,...past.body}]});
 await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true});const saved=f.writes.find(x=>x.p_action==='busy');assert.deepEqual(saved.p_data.blocks,[{start,end}]);
 const providerWrites=f.writes.filter(x=>x.u);assert.equal(providerWrites.length,2);const insert=providerWrites.find(x=>x.options.method==='POST');assert.equal(insert.u.searchParams.get('sendUpdates'),'none');assert(!JSON.stringify(insert.args).includes('Never export'));assert(!JSON.stringify(insert.args).includes('private@example'));assert.equal(insert.args.attendees,undefined);assert.equal(insert.args.visibility,'private');assert(providerWrites.find(x=>x.options.method==='DELETE').u.pathname.endsWith(managed.id));
});
test('sync is idempotent and corrects Google edits to canonical Naïtea times',async()=>{const row={id:ID,kind:'workshop',title:'Portage',starts_at:start,ends_at:end},model=await eventModel(A,row);let f=await fixture({connected:true,rows:[row],events:[{id:model.id,...model.body}]});await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true});assert.equal(f.writes.filter(x=>x.u).length,0);f=await fixture({connected:true,rows:[row],events:[{id:model.id,...model.body,summary:'Google edit'}]});await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true});assert.equal(f.writes.filter(x=>x.u)[0].options.method,'PUT');});
test('a sync processes a bounded number of writes and cannot overwrite an unrelated event',async()=>{const rows=Array.from({length:10},(_,i)=>({id:ID.slice(0,-3)+String(i).padStart(3,'0'),kind:'workshop',title:'Atelier',starts_at:start,ends_at:end}));let f=await fixture({connected:true,rows});assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'PENDING');assert.equal(f.writes.filter(x=>x.u).length,6);const model=await eventModel(A,rows[0]);f=await fixture({connected:true,rows:[rows[0]],events:[{id:model.id,summary:'unrelated'}]});await assert.rejects(()=>refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}));assert.equal(f.writes.filter(x=>x.u).length,0);});
test('invalid free/busy responses fail closed before booking, and refresh tokens are rotated only as ciphertext',async()=>{const f=await fixture({connected:true,expired:true});await refreshCalendarForBooking(env,f.fetchImpl,ID,true);const stored=f.writes.find(x=>x.p_action==='tokens').p_data.tokens;assert.equal((await unseal(env,'tokens',A,stored)).access,'new-fake-access');assert(!stored.includes('new-fake-access'));const fetchImpl=(u,o)=>new URL(u).pathname.endsWith('/freeBusy')?Promise.resolve(Response.json({calendars:{primary:{errors:[{reason:'forbidden'}]}}})):f.fetchImpl(u,o);await assert.rejects(()=>refreshCalendarForBooking(env,fetchImpl,ID,true));});
test('annual availability uses bounded Google queries and merges an occupied interval crossing their boundaries',async()=>{
 const f=await fixture({connected:true}),day=86400000,now=Date.now(),block={start:new Date(now+28*day).toISOString(),end:new Date(now+31*day).toISOString()},ranges=[];let active=0,maximum=0;
 const fetchImpl=async(input,options)=>{
  if(!new URL(input).pathname.endsWith('/freeBusy'))return f.fetchImpl(input,options);
  const body=JSON.parse(options.body),a=Date.parse(body.timeMin),b=Date.parse(body.timeMax);ranges.push({a,b});assert.deepEqual(body.items,[{id:'primary'}]);
  if(b-a>30*day)return Response.json({error:{errors:[{reason:'timeRangeTooLong'}]}},{status:400});
  active++;maximum=Math.max(maximum,active);await new Promise(resolve=>setTimeout(resolve,5));active--;
  return Response.json({timeMin:body.timeMin,timeMax:body.timeMax,calendars:{primary:{busy:[block]}}});
 };
 await refreshCalendarForOwner(env,fetchImpl,A,{full:true});
 const saved=f.writes.find(x=>x.p_action==='busy').p_data;assert.deepEqual(saved.blocks,[block]);assert(maximum<=4);assert(maximum>1);assert.equal(ranges.length,13);
 ranges.sort((x,y)=>x.a-y.a);assert.equal(ranges[0].a,Date.parse(saved.from));assert.equal(ranges.at(-1).b,Date.parse(saved.until));assert(ranges.at(-1).b>now+365*day);for(let i=1;i<ranges.length;i++)assert.equal(ranges[i-1].b,ranges[i].a);
});
test('one invalid availability window leaves the entire previous cache untouched and prevents event export',async()=>{
 for(const variant of ['provider-error','calendar-error','ambiguous-calendar','partial-range','invalid-range']){
  const f=await fixture({connected:true,busy:[{start,end}]}),before=f.connection.busy_checked_at;let reads=0;
  const fetchImpl=(input,options)=>{
   if(!new URL(input).pathname.endsWith('/freeBusy'))return f.fetchImpl(input,options);
   if(++reads!==6)return f.fetchImpl(input,options);
   const body=JSON.parse(options.body),calendars={primary:{busy:[]}};
   if(variant==='provider-error')return Promise.resolve(Response.json({error:{message:'private detail'}},{status:400}));
   if(variant==='calendar-error')calendars.primary.errors=[{reason:'internalError'}];
   if(variant==='ambiguous-calendar')calendars.another={busy:[]};
   return Promise.resolve(Response.json({calendars,...(variant==='partial-range'?{timeMax:body.timeMin}:variant==='invalid-range'?{timeMax:'invalid'}:{})}));
  };
  await assert.rejects(()=>refreshCalendarForOwner(env,fetchImpl,A,{full:true}),{message:'CALENDAR_BUSY_UNAVAILABLE'});
  assert.equal(f.connection.busy_checked_at,before,variant);assert(!f.writes.some(x=>x.p_action==='busy'),variant);assert(!f.writes.some(x=>x.u),variant);assert(!f.calls.some(c=>c.args?.p_action==='snapshot'),variant);
 }
});
test('the single primary-calendar result may use its resolved identifier without storing it',async()=>{
 const f=await fixture({connected:true,busy:[{start,end}]}),fetchImpl=(input,options)=>new URL(input).pathname.endsWith('/freeBusy')?Promise.resolve(Response.json({calendars:{'personal@example.test':{busy:[{start,end}]}}})):f.fetchImpl(input,options);
 await refreshCalendarForOwner(env,fetchImpl,A,{full:true});const write=f.writes.find(x=>x.p_action==='busy');assert.deepEqual(write.p_data.blocks,[{start,end}]);assert(!JSON.stringify(write).includes('personal@example.test'));
});
test('sync errors distinguish Google availability, cache storage and event export without disclosing provider details',async()=>{
 for(const [variant,code] of [['busy','CALENDAR_BUSY_UNAVAILABLE'],['permission','CALENDAR_BUSY_ACCESS_REQUIRED'],['expired','CALENDAR_RECONNECT_REQUIRED'],['quota','CALENDAR_RATE_LIMIT'],['save','CALENDAR_BUSY_SAVE_UNAVAILABLE'],['events','CALENDAR_EVENTS_UNAVAILABLE']]){
  const f=await fixture({connected:true}),fetchImpl=(input,options)=>{
   const u=new URL(input),status={busy:500,permission:403,expired:401,quota:429}[variant];
   if(status&&u.pathname.endsWith('/freeBusy')||variant==='events'&&u.pathname.endsWith('/events'))return Promise.resolve(Response.json({error:{message:'private-provider-detail fake-access personal@example.test'}},{status:status||500}));
   if(variant==='save'&&u.pathname.endsWith('/naitea_calendar_server')&&JSON.parse(options.body).p_action==='busy')return Promise.resolve(Response.json(null));
   return f.fetchImpl(input,options);
  },handler=createGoogleCalendarHandler({fetchImpl});
  const result=await handler(request('sync'),env);assert.equal(result.status,503);assert.deepEqual(await result.json(),{code});assert.equal(f.writes.some(x=>x.p_action==='busy'),variant==='events');
 }
});
test('missing configuration is shown honestly and disabled background jobs make no provider calls',async()=>{const f=await fixture(),bad={...env,GOOGLE_CALENDAR_CLIENT_SECRET:''};const r=await f.handler(request(),bad);assert.equal((await r.json()).configured,false);assert.equal((await f.handler(request('connect'),bad)).status,423);const count=f.calls.length;assert.equal((await scheduledCalendarSync(bad,{fetchImpl:f.fetchImpl})).processed,0);assert.equal(f.calls.length,count);});

test('the disabled flag preserves bookings before Google schema installation',async()=>{
 const f=await fixture(),off={...env,NAITEA_GOOGLE_CALENDAR_ENABLED:'false'};
 await refreshCalendarForBooking(off,f.fetchImpl,ID,true);assert.equal(f.calls.length,0);
 const r=await f.handler(request(),off);assert.equal(r.status,200);assert.equal((await r.json()).configured,false);assert(!f.calls.some(c=>c.u.pathname.endsWith('/naitea_calendar_server')||c.u.pathname.endsWith('/naitea_calendar_state')));
});

test('Meet is created by the connected calendar and saved privately without emailing Google guests',async()=>{
 const rows=[{id:ID,kind:'appointment',title:'Visio parentale',starts_at:start,ends_at:end,needs_meet:true}],f=await fixture({connected:true,rows});
 assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'OK');
 const created=f.writes.find(x=>x.u&&x.options.method==='POST');assert.equal(created.u.searchParams.get('conferenceDataVersion'),'1');assert.equal(created.u.searchParams.get('sendUpdates'),'none');assert.equal(created.args.conferenceData.createRequest.conferenceSolutionKey.type,'hangoutsMeet');assert(!Object.hasOwn(created.args,'attendees'));
 const saved=f.writes.find(x=>x.p_action==='meeting');assert.equal(saved.p_owner,A);assert.equal(saved.p_data.state,'ready');assert.equal(saved.p_data.url,'https://meet.google.com/abc-defg-hij');
 const busyReads=f.calls.filter(c=>c.u.pathname.endsWith('/freeBusy')).length;assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'OK');assert.equal(f.calls.filter(c=>c.u.pathname.endsWith('/freeBusy')).length,busyReads,'automatic export reuses freshly verified availability');assert.equal(f.writes.filter(x=>x.u&&x.options.method==='POST').length,1);
 rows[0].title='Présentation modifiée';await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true});const update=f.writes.find(x=>x.u&&x.options.method==='PUT');assert.equal(googleMeetURL(update.args),saved.p_data.url);assert.equal(f.writes.filter(x=>x.p_action==='meeting').length,1);
});
test('pending Meet creation is retried by reconciliation without creating a second conference',async()=>{
 const f=await fixture({connected:true,meet:'pending',rows:[{id:ID,kind:'appointment',title:'Visio',starts_at:start,ends_at:end,needs_meet:true}]});assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'PENDING');assert.equal(f.writes.find(x=>x.p_action==='meeting').p_data.state,'pending');
 f.events[0].conferenceData={conferenceSolution:{key:{type:'hangoutsMeet'}},entryPoints:[{entryPointType:'video',uri:'https://meet.google.com/abc-defg-hij'}]};assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'OK');assert.equal(f.writes.filter(x=>x.u&&x.options.method==='POST').length,1);assert.equal(f.writes.filter(x=>x.p_action==='meeting').at(-1).p_data.state,'ready');
});
test('unsupported Google calendars keep the appointment export and report that a manual link is needed',async()=>{
 const f=await fixture({connected:true,meet:'unsupported',rows:[{id:ID,kind:'appointment',title:'Visio',starts_at:start,ends_at:end,needs_meet:true}]});assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'OK');const saved=f.writes.find(x=>x.p_action==='meeting');assert.equal(saved.p_data.state,'unavailable');assert.equal(saved.p_data.url,null);assert.equal(Object.hasOwn(f.writes.find(x=>x.u&&x.options.method==='POST').args,'conferenceData'),false);
 for(const uri of ['https://meet.google.com.evil.example/abc-defg-hij','https://user@meet.google.com/abc-defg-hij','javascript:alert(1)'])assert.equal(googleMeetURL({conferenceData:{conferenceSolution:{key:{type:'hangoutsMeet'}},entryPoints:[{entryPointType:'video',uri}]}}),null);
});


test('automatic export skips a redundant FreeBusy sweep and scheduled mail plus six Meet writes stay below the Worker request limit',async()=>{
 const rows=Array.from({length:6},(_,i)=>({id:'cccccccc-cccc-4ccc-8ccc-'+String(i+1).padStart(12,'0'),kind:'appointment',title:'Visio',starts_at:start,ends_at:end,needs_meet:true}));
 const f=await fixture({connected:true,rows,expired:true});
 const job={id:ID,claim:session,professional_id:A,entity_kind:'appointment',event_kind:'confirmed',email:'parent@example.test',first_name:'Parent',model:{title:'Accompagnement',starts_at:start,ends_at:end,modality:'video',price_cents:0}},mail=familyFixture({responses:{naitea_claim_family_mail:job}});
 await Promise.all([scheduledCalendarSync(env,{fetchImpl:f.fetchImpl}),scheduledFamilyMail(env,{fetchImpl:mail.fetchImpl})]);assert(f.calls.length+mail.calls.length<=50);assert.equal(f.writes.filter(x=>x.p_action==='meeting').length,6);
 const exportOnly=await fixture({connected:true,rows:[{id:ID,kind:'workshop',title:'Atelier',starts_at:start,ends_at:end}]});
 await calendarAfterMutation(new Request(origin+'/api/workshops',{method:'PATCH',headers:{Authorization:'Bearer a.a.a'}}),env,{fetchImpl:exportOnly.fetchImpl});assert.equal(exportOnly.calls.filter(c=>c.u.pathname.endsWith('/freeBusy')).length,0);assert(exportOnly.writes.some(x=>x.u&&x.options.method==='POST'));
});

// Synthetic Google responses only; no real WhatsApp calls or messages.
test('WhatsApp add-on conference is imported without creating a replacement Meet',async()=>{
 const link='https://call.whatsapp.com/video/NaiteaSyntheticFixtureOnly';
 const row={id:ID,kind:'appointment',title:'Visio fictive',starts_at:start,ends_at:end,needs_meet:false,meeting_provider:'whatsapp',meeting_state:null,meeting_url:null};
 const model=await eventModel(A,row),conference={conferenceSolution:{key:{type:'addOn'},name:'WhatsApp'},entryPoints:[{entryPointType:'video',uri:link}]};
 const f=await fixture({connected:true,rows:[row],events:[{id:model.id,...model.body,summary:'Intitulé modifié',conferenceData:conference}]});
 assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'OK');
 assert.deepEqual(f.writes.find(x=>x.u&&x.options.method==='PUT').args.conferenceData,conference);
 assert.equal(f.writes.some(x=>x.u&&x.options.method==='POST'),false);
 const stored=f.writes.find(x=>x.p_action==='meeting');assert.equal(stored.p_data.state,'ready');assert.equal(stored.p_data.url,link);assert.equal(stored.p_data.provider,'whatsapp');
 assert.equal(f.calls.some(x=>x.u.hostname.endsWith('whatsapp.com')),false);
});
test('WhatsApp appointment link reaches confirmation and follow-up emails with the right provider',async()=>{
 const {appointmentEmail}=await import('../server/workshop-email.mjs');
 const a={title:'Visio fictive',starts_at:start,ends_at:end,modality:'video',location_details:'WhatsApp',price_cents:0,meeting_provider:'whatsapp',meeting_url:'https://call.whatsapp.com/video/NaiteaSyntheticFixtureOnly'};
 const mail=appointmentEmail(a,'Parent fictif');assert(mail.htmlContent.includes('href="'+a.meeting_url+'"'));assert(mail.textContent.includes('Rejoindre WhatsApp'));assert(!mail.textContent.includes('Google Meet'));
 assert.equal(appointmentEmail(a,'Parent fictif',{videoReady:true}).subject,'Votre lien WhatsApp est prêt');
 for(const url of ['https://wa.me/33600000000','https://call.whatsapp.com/voice/NaiteaSyntheticFixtureOnly','https://call.whatsapp.com.evil.test/video/NaiteaSyntheticFixtureOnly','https://call.whatsapp.com/video/NaiteaSyntheticFixtureOnly?next=evil','javascript:alert(1)'])assert.throws(()=>appointmentEmail({...a,meeting_url:url},'Parent fictif',{videoReady:true}),/MEETING_NOT_READY/);
 assert.throws(()=>appointmentEmail({...a,meeting_url:'https://meet.google.com/abc-defg-hij'},'Parent fictif',{videoReady:true}),/MEETING_NOT_READY/);
});
test('Pooled WhatsApp link is exported at the booked Paris time without a Google conference request',async()=>{
 const link='https://call.whatsapp.com/video/NaiteaSyntheticFixtureOnly',row={id:ID,kind:'appointment',title:'Visio',starts_at:start,ends_at:end,needs_meet:false,meeting_provider:'whatsapp',meeting_state:'ready',meeting_url:link,meeting_source:'pool'},f=await fixture({connected:true,rows:[row]});
 assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'OK');
 const created=f.writes.find(x=>x.u&&x.options.method==='POST');assert(created.args.description.includes(link));assert.equal(created.args.start.dateTime,new Date(start).toISOString());assert.equal(created.args.start.timeZone,'Europe/Paris');assert.equal(created.args.conferenceData,undefined);
 assert.equal(f.calls.some(x=>x.u.hostname.endsWith('whatsapp.com')),false);
});
test('An awaiting WhatsApp link never silently creates Meet or reports a global Google sync failure',async()=>{
 const f=await fixture({connected:true,rows:[{id:ID,kind:'appointment',title:'Visio',starts_at:start,ends_at:end,needs_meet:false,meeting_provider:'whatsapp'}]});
 assert.equal(await refreshCalendarForOwner(env,f.fetchImpl,A,{full:true}),'OK');
 assert.equal(f.writes.find(x=>x.p_action==='meeting').p_data.state,'pending');assert(f.writes.filter(x=>x.u).every(x=>!x.args.conferenceData));
});
test('Expired add-on link is removed after a reschedule without a Google reconnect loop',async()=>{
 const link='https://call.whatsapp.com/video/NaiteaSyntheticFixtureOnly',row={id:ID,kind:'appointment',title:'Visio',starts_at:start,ends_at:end,meeting_provider:'whatsapp',meeting_state:'pending'},model=await eventModel(A,row);
 const f=await fixture({connected:true,rows:[row],events:[{id:model.id,...model.body,conferenceData:{conferenceSolution:{key:{type:'addOn'}},entryPoints:[{entryPointType:'video',uri:link}]}}]});
 const fetchImpl=(input,options)=>{if(String(input).endsWith('/naitea_calendar_server')&&JSON.parse(options.body).p_action==='meeting')return Promise.resolve(Response.json({code:'LINK_REQUIRED'}));return f.fetchImpl(input,options);};
 assert.equal(await refreshCalendarForOwner(env,fetchImpl,A,{full:true}),'OK');const cleared=f.writes.filter(x=>x.u&&x.options.method==='PUT');assert.equal(cleared.length,1);assert.equal(cleared[0].args.conferenceData,null);assert(!cleared[0].args.description.includes(link));
 assert.equal(await refreshCalendarForOwner(env,fetchImpl,A,{full:true}),'OK');assert.equal(f.writes.filter(x=>x.u&&x.options.method==='PUT').length,1);
});
