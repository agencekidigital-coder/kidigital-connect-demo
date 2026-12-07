const fs=require('node:fs'),path=require('node:path');
async function setup(){const db=await (process.env.NAITEA_PRIVACY_NATIVE_PG==='1'?require('./privacy-postgres.cjs'):require('./access-database.cjs')).setup();try{for(const n of fs.readdirSync(path.resolve(__dirname,'../../supabase/migrations')).filter(n=>n.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.resolve(__dirname,'../../supabase/migrations',n),'utf8'));return db;}catch(e){await db.close();throw e;}}
module.exports={setup};
