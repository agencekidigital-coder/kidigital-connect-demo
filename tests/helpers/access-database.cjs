// Actual legacy schema/functions, synthetic people and sessions; no provider access.
const fs=require('node:fs'),path=require('node:path');
const {PGlite}=require(process.env.NAITEA_PGLITE_PATH||'/tmp/naitea-pg-tests/node_modules/@electric-sql/pglite');
const fixture=require('../fixtures/access-legacy-schema.json');
async function legacy(db){
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create schema storage;
 grant usage on schema public,auth,storage to anon,authenticated,service_role;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean default false,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
 create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),aal text default 'aal1',not_after timestamptz);
 create table auth.mfa_factors(id uuid primary key,user_id uuid references auth.users(id),status text,factor_type text);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,owner_id text,updated_at timestamptz not null default now());
 alter table storage.objects enable row level security;
 grant select,insert,update,delete on storage.objects to authenticated;
 grant select on storage.objects to anon;
 create function storage.allow_any_operation(ops text[]) returns boolean language sql stable as $$select current_setting('test.storage_operation',true)=any(ops)$$;
 create function storage.allow_only_operation(op text) returns boolean language sql stable as $$select current_setting('test.storage_operation',true)=op$$;
 create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(name,'/')$$;`);
 const schemas=new Set([...fixture.tables.map(x=>x.schema),...fixture.functions.map(x=>x.schema)]);for(const s of schemas)if(s!=='public')await db.exec('create schema '+s+';grant usage on schema '+s+' to anon,authenticated,service_role');
 for(const t of fixture.tables)await db.exec(t.ddl);
 for(const t of fixture.tables)for(const d of t.defaults||[])await db.exec(d);
 for(const t of fixture.tables)for(const c of t.constraints||[])if(['p','u'].includes(c.type))await db.exec(c.sql);
 let remaining=[...fixture.functions],lastErrors=[];
 for(let pass=0;remaining.length&&pass<8;pass++){
  const failed=[];lastErrors=[];
  for(const f of remaining){try{await db.exec(f.definition);}catch(e){failed.push(f);lastErrors.push(f.schema+'.'+f.name+': '+e.message);}}
  if(failed.length===remaining.length)throw Error('Legacy functions unresolved: '+lastErrors.join('\n'));remaining=failed;
 }
 if(remaining.length)throw Error(lastErrors.join('\n'));
 for(const t of fixture.tables){for(const c of t.constraints||[])if(!['p','u','t'].includes(c.type))await db.exec(c.sql);for(const d of t.triggers||[])await db.exec(d+';');}
 for(const i of fixture.indexes||[])await db.exec(i.replace('CREATE UNIQUE INDEX ','CREATE UNIQUE INDEX IF NOT EXISTS ').replace('CREATE INDEX ','CREATE INDEX IF NOT EXISTS '));
 for(const t of fixture.grants){await db.exec('alter table '+t.schema+'.'+t.name+' enable row level security');if(t.force_rls)await db.exec('alter table '+t.schema+'.'+t.name+' force row level security');for(const op of ['select','insert','update','delete'])if(t['auth_'+op])await db.exec('grant '+op+' on '+t.schema+'.'+t.name+' to authenticated');}
 for(const g of fixture.columnGrants||[])if(['SELECT','INSERT','UPDATE','REFERENCES'].includes(g.privilege_type))await db.exec('grant '+g.privilege_type+'('+g.columns.map(x=>'\"'+x+'\"').join(',')+') on '+g.table_schema+'.'+g.table_name+' to authenticated');
 for(const p of fixture.policies){const name='"'+p.policyname+'"',table=p.schemaname+'.'+p.tablename;await db.exec('create policy '+name+' on '+table+' as '+p.permissive+' for '+p.cmd+' to '+p.roles.map(x=>x==='public'?'public':'"'+x+'"').join(',')+(p.qual?' using('+p.qual+')':'')+(p.with_check?' with check('+p.with_check+')':''));}
 for(const f of fixture.functions){const sig=f.schema+'.'+f.name+'('+f.args+')';await db.exec('revoke all on function '+sig+' from public,anon,authenticated,service_role');for(const [role,key] of [['authenticated','auth_execute'],['anon','anon_execute'],['service_role','service_execute']])if(f[key])await db.exec('grant execute on function '+sig+' to '+role);}
}
async function setup(){const {btree_gist}=require((process.env.NAITEA_PGLITE_PATH||'/tmp/naitea-pg-tests/node_modules/@electric-sql/pglite')+'/dist/contrib/btree_gist.cjs');const db=new PGlite({extensions:{btree_gist}});await db.exec('create extension btree_gist');await legacy(db);await db.exec(fs.readFileSync(path.resolve(__dirname,'../../docs/sql/cohort_access.sql'),'utf8'));return db;}
module.exports={setup,legacy,PGlite};
if(require.main===module)setup().then(db=>{console.log('Access schema compiles against all legacy tables, functions, grants and policies');return db.close();}).catch(e=>{console.error(JSON.stringify({message:e.message,position:e.position,internalPosition:e.internalPosition,internalQuery:e.internalQuery,where:e.where,near:e.position?e.query?.slice(Math.max(0,Number(e.position)-180),Number(e.position)+180):e.query?.slice(-1500)}));process.exitCode=1;});
