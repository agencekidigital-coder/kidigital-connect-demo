import publicConfig from './public-config.cjs';
import {bytes} from './public-workshop.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TOKEN=/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const messages={AUTH_REQUIRED:'Connecte-toi pour continuer.',MFA_REQUIRED:'Vérifie ton code de double authentification.',ADMIN_FORBIDDEN:'Cet espace est réservé à la fondatrice.',BETA_ACCESS_REQUIRED:'Ton compte ne dispose pas encore d’un accès à la bêta.',INVITATION_UNAVAILABLE:'Aucune invitation valide ne correspond à ce compte.',ACCESS_ALREADY_ACTIVE:'Ce compte est déjà autorisé.',ACCESS_CAPACITY:'Les cinq accès de la bêta sont déjà attribués ou réservés.',ACCESS_RATE_LIMIT:'La limite de modifications est atteinte. Réessaie plus tard.',ACCESS_CHANGED:'Les informations ont changé. Actualise avant de réessayer.',ACCESS_REQUEST_CHANGED:'Cette demande a déjà été utilisée avec un autre contenu.',FOUNDER_PROTECTED:'Le compte fondatrice ne peut pas être suspendu ici.',SUPPORT_EXPIRED:'Cette intervention est terminée ou a expiré.',SUPPORT_UNAVAILABLE:'Cet élément n’est pas accessible pour cette intervention.',ACCESS_INVALID:'Vérifie les informations du formulaire.'};
export const accessEnabled=env=>env.NAITEA_AUTH_ENABLED==='true'&&env.NAITEA_COHORT_ACCESS_ENABLED==='true'&&!!publicConfig.readPublicConfig(env);
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const str=(v,max)=>typeof v==='string'&&v===v.trim()&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ud800-\udfff]/u.test(v);
const id=v=>typeof v==='string'&&UUID.test(v);
export function commandInput(v){
 if(!exact(v,['action','payload','requestId'])||!id(v.requestId))return false;
 const p=v.payload;
 if(v.action==='invite')return exact(p,['email'])&&str(p.email,254)&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(p.email);
 if(v.action==='revoke_invitation')return exact(p,['id','version'])&&id(p.id)&&id(p.version);
 if(v.action==='suspend')return exact(p,['ownerId','version','reason'])&&id(p.ownerId)&&id(p.version)&&str(p.reason,400)&&p.reason.length>=12;
 if(v.action==='begin_support')return exact(p,['ownerId','reason'])&&id(p.ownerId)&&str(p.reason,400)&&p.reason.length>=12;
 if(v.action==='end_support')return exact(p,['grantId'])&&id(p.grantId);
 return v.action==='enable_gate'&&exact(p,['confirmed'])&&p.confirmed===true;
}
export function supportPatchInput(v){
 if(!exact(v,['grantId','section','id','revision','patch','requestId'])||!id(v.grantId)||!id(v.id)||!id(v.requestId)||typeof v.revision!=='string'||typeof v.section!=='string'||!/^[0-9]{1,10}$/.test(v.revision))return false;
 const options={profile:{full_name:120,business_name:160,public_email:254,public_phone:30,public_website:500},families:{first_name:120,last_name:120,email:254,phone:30},services:{title:160,description:5000},workshops:{title:160,description:5000}},fields=Object.hasOwn(options,v.section)?options[v.section]:null;
 return !!fields&&!!v.patch&&typeof v.patch==='object'&&!Array.isArray(v.patch)&&Object.keys(v.patch).length>0&&Object.entries(v.patch).every(([k,x])=>Object.hasOwn(fields,k)&&str(x,fields[k])&&(k==='description'||!/[\t\r\n]/.test(x))&&(!['title','first_name','last_name','full_name','email'].includes(k)||x.length>0));
}
export function createAccessHandler({fetchImpl=globalThis.fetch}={}){return async(request,env={})=>{
 const respond=(status,value,extra={})=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',Vary:'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...extra}});
 const fail=(status,code)=>respond(status,{code,error:messages[code]||'Le service d’accès est momentanément indisponible.'});
 if(!accessEnabled(env))return fail(423,'ACCESS_DISABLED');
 const config=publicConfig.readPublicConfig(env),url=new URL(request.url),path=url.pathname,access=path==='/api/access',admin=path==='/api/admin',support=path==='/api/admin/support';
 if(!access&&!admin&&!support)return fail(404,'ACCESS_INVALID');
 if(!['GET','POST','PATCH'].includes(request.method)||request.method==='PATCH'&&!support||request.method==='POST'&&support)return fail(405,'ACCESS_INVALID');
 if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==url.origin||request.method!=='GET'&&request.headers.get('origin')!==url.origin)return fail(403,'ORIGIN_FORBIDDEN');
 const bearer=request.headers.get('authorization')||'';if(!TOKEN.test(bearer)||bearer.length>8200)return fail(401,'AUTH_REQUIRED');
 let input;
 if(request.method!=='GET'){
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(415,'ACCESS_INVALID');
  try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,12000)));}catch{return fail(400,'ACCESS_INVALID');}
 }
 let rpc,args={};
 if(access){if(url.search)return fail(400,'ACCESS_INVALID');if(request.method==='GET')rpc='naitea_access_state';else if(request.method==='POST'&&exact(input,['action'])&&input.action==='accept')rpc='naitea_access_accept';else return fail(400,'ACCESS_INVALID');}
 if(admin){if(url.search)return fail(400,'ACCESS_INVALID');if(request.method==='GET')rpc='naitea_admin_overview';else if(commandInput(input)){rpc='naitea_admin_command';args={p_action:input.action,p_payload:input.payload,p_request:input.requestId};}else return fail(400,'ACCESS_INVALID');}
 if(support){if(request.method==='GET'){
   if([...url.searchParams.keys()].length!==2||url.searchParams.getAll('grantId').length!==1||url.searchParams.getAll('section').length!==1||!id(url.searchParams.get('grantId'))||!['profile','families','services','workshops','appointments','invoices'].includes(url.searchParams.get('section')))return fail(400,'ACCESS_INVALID');
   rpc='naitea_admin_support_read';args={p_grant:url.searchParams.get('grantId'),p_section:url.searchParams.get('section')};
  }else if(!url.search&&supportPatchInput(input)){rpc='naitea_admin_support_patch';args={p_grant:input.grantId,p_section:input.section,p_id:input.id,p_revision:input.revision,p_patch:input.patch,p_request:input.requestId};}else return fail(400,'ACCESS_INVALID');
 }
 const headers={apikey:config.publishableKey,Authorization:bearer,Accept:'application/json'},read=async(r,max=2200000)=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(r,max)));
 try{
  const auth=await fetchImpl(config.url+'/auth/v1/user',{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!auth.ok){auth.body?.cancel().catch(()=>{});return fail([401,403].includes(auth.status)?401:503,'AUTH_REQUIRED');}
  const user=await read(auth,65536);if(!id(user?.id)||user.is_anonymous===true)return fail(401,'AUTH_REQUIRED');
  const response=await fetchImpl(config.url+'/rest/v1/rpc/'+rpc,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(args),redirect:'manual',signal:AbortSignal.timeout(15000)});
  const value=await read(response);
  if(!response.ok){const code=Object.hasOwn(messages,value?.message)?value.message:'ACCESS_UNAVAILABLE';if(code==='ACCESS_UNAVAILABLE')return fail(503,code);return fail(code==='AUTH_REQUIRED'?401:['ACCESS_CHANGED','ACCESS_REQUEST_CHANGED'].includes(code)?409:code==='ACCESS_CAPACITY'||code==='ACCESS_RATE_LIMIT'?429:response.status===403||response.status===401?403:400,code);}
  if(!value||typeof value!=='object'||Array.isArray(value)||!['GET'].includes(request.method)&&!value.code&&!value.status||value.ownerId&&value.ownerId.toLowerCase()!==user.id.toLowerCase())return fail(503,'ACCESS_UNAVAILABLE');
  if(access&&(!['active','suspended','invited','not_invited'].includes(value.status)||typeof value.enforced!=='boolean'||typeof value.isFounder!=='boolean'||typeof value.mfaRequired!=='boolean'||value.ownerId!==user.id))return fail(503,'ACCESS_UNAVAILABLE');
  if(admin&&request.method==='GET'&&(!Array.isArray(value.members)||!Array.isArray(value.invitations)||!Array.isArray(value.audit)||value.members.length>100||value.invitations.length>100||value.audit.length>50||value.ownerId!==user.id))return fail(503,'ACCESS_UNAVAILABLE');
  if(support&&request.method==='GET'&&(value.grantId!==args.p_grant||value.section!==args.p_section||!id(value.subjectId)||!Array.isArray(value.rows)||value.rows.length>100||value.ownerId!==user.id))return fail(503,'ACCESS_UNAVAILABLE');
  return respond(200,value);
 }catch{return fail(503,'ACCESS_UNAVAILABLE');}
};}
