export function createClient(){
 const f=window.__edit,callbacks=new Set();f.coverBlobs={};
 const session=()=>f.owner?{user:{id:f.owner},access_token:'a.a.a'}:null;
 window.__switchUser=owner=>{f.owner=owner;for(const fn of callbacks)fn(owner?'SIGNED_IN':'SIGNED_OUT',session());};
 function query(table){let single=false,operation='select',payload,filters=[];const q=new Proxy({},{get(_,key){
  if(key==='then')return(resolve,reject)=>{
   let data=table==='naitea_services'?f.services.filter(s=>s.professional_id===f.owner):[];
   if(operation!=='select'){
    f.writes.push({table,operation,payload,filters});if(f.rejectSave){f.rejectSave=false;return Promise.resolve({error:{code:'42501'}}).then(resolve,reject);}
    if(operation==='insert'){const rows=(Array.isArray(payload)?payload:[payload]).map(p=>({...p,id:p.id||crypto.randomUUID(),created_at:new Date().toISOString()}));f.services.push(...rows);data=rows;}
    else if(operation==='update'){data=f.services.filter(s=>filters.every(([kind,k,v])=>kind==='eq'?s[k]===v:v.includes(s[k])));for(const row of data)Object.assign(row,payload);}
   }
   data=data.filter(s=>filters.every(([kind,k,v])=>kind==='eq'?s[k]===v:v.includes(s[k])));return Promise.resolve({data:single?(data[0]||null):data,count:data.length,error:null}).then(resolve,reject);
  };return(...args)=>{if(['insert','update','delete'].includes(key)){operation=key;payload=args[0];}if(['eq','in'].includes(key))filters.push([key,...args]);if(['single','maybeSingle'].includes(key))single=true;return q;};
 }});return q;}
 return{auth:{getSession:async()=>({data:{session:session()}}),getUser:async()=>({data:{user:session()?.user||null}}),onAuthStateChange:fn=>{callbacks.add(fn);return{data:{subscription:{unsubscribe(){callbacks.delete(fn);}}}};},signOut:async()=>{window.__switchUser(null);return{};}},from:query,rpc:async()=>({data:[],error:null}),
 storage:{from:bucket=>({list:async()=>({data:[],error:null}),download:async key=>{if(!f.coverBlobs[key]){const r=await fetch('/assets/photos/family-1.jpg');if(r.ok)f.coverBlobs[key]=await r.blob();}return{data:f.coverBlobs[key]||null,error:null};},upload:async(key,blob,options)=>{f.uploads.push({bucket,key,size:blob.size,type:blob.type,options});f.coverBlobs[key]=blob;return{error:null};},remove:async keys=>{keys.forEach(k=>delete f.coverBlobs[k]);return{error:null};}})}};
}