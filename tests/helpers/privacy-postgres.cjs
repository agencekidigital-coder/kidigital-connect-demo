// Disposable native PostgreSQL 17, synthetic Auth/Storage fixtures only.
// Host, credentials and database are generated here; no hosted URI is accepted.
const {Client}=require('pg'),{randomBytes}=require('node:crypto'),{spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const IMAGE='postgres:17-alpine@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73';
function docker(args,env){const r=spawnSync('docker',args,{encoding:'utf8',env:env||process.env,timeout:30000});if(r.status!==0)throw Error('Local PostgreSQL fixture command failed: '+args[0]);return r.stdout.trim();}
async function setup(){
 const name='naitea-rgpd-pg17-'+randomBytes(6).toString('hex'),password=randomBytes(32).toString('hex');let client,created=false,closed=false;
 async function close(){if(closed)return;closed=true;try{if(client)await client.end();}finally{if(created)docker(['rm','--force','--volumes',name]);}}
 try{
  docker(['run','--detach','--name',name,'--label','naitea.synthetic-rgpd=true','--pids-limit','128','--memory','768m','--cpus','2','-e','POSTGRES_PASSWORD','-p','127.0.0.1::5432',IMAGE],{...process.env,POSTGRES_PASSWORD:password});created=true;
  let ready=false;for(let i=0;i<100;i++){const r=spawnSync('docker',['exec',name,'sh','-c','test "$(cat /proc/1/comm)" = postgres && pg_isready -h 127.0.0.1 -U postgres'],{stdio:'ignore',timeout:3000});if(r.status===0){ready=true;break;}await new Promise(r=>setTimeout(r,100));}if(!ready)throw Error('Local PostgreSQL fixture startup timeout');
  const address=docker(['port',name,'5432/tcp']);if(!/^127\.0\.0\.1:\d+$/.test(address))throw Error('Fixture must be loopback only');
  client=new Client({host:'127.0.0.1',port:Number(address.split(':')[1]),user:'postgres',password,database:'postgres',ssl:false,connectionTimeoutMillis:10000});await client.connect();
  const db={exec:sql=>client.query(sql),query:(sql,args=[])=>client.query(sql,args),close};
  const version=Number((await client.query('show server_version_num')).rows[0].server_version_num);if(version<170000||version>=180000)throw Error('Fixture must run PostgreSQL 17');
  await db.exec('create extension btree_gist');await require('./access-database.cjs').legacy(db);
  await db.exec(fs.readFileSync(path.resolve(__dirname,'../../docs/sql/cohort_access.sql'),'utf8'));
  return db;
 }catch(e){if(created){try{console.error('Synthetic PostgreSQL startup diagnostics:',docker(['logs','--tail','12',name]));}catch{}}await close();throw e;}
}
module.exports={setup};
