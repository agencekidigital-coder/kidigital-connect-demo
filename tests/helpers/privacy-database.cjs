const fs=require('node:fs'),path=require('node:path');
async function setup(){const db=await require('./access-database.cjs').setup();for(const n of fs.readdirSync(path.resolve(__dirname,'../../supabase/migrations')).filter(n=>n.endsWith('.sql')).sort())await db.exec(fs.readFileSync(path.resolve(__dirname,'../../supabase/migrations',n),'utf8'));return db;}
module.exports={setup};
