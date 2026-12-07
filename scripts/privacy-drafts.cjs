// Print a reviewable SQL seed; never connect to a database or publish contracts.
const fs=require('node:fs'),path=require('node:path');const folder=path.resolve(__dirname,'../docs/rgpd/documents');
const kinds=['cgu_pro','cgu_famille','cgv_pro','dpa','privacy','cookies','mentions_legales','marketing'];
const sql=["begin;\n-- Drafts only. Publication requires founder MFA, exact digest, and legal review.\n"];
for(const kind of kinds){const body=fs.readFileSync(path.join(folder,kind+'.md'),'utf8'),title=body.split('\n')[0].replace(/^# /,'');const quote=s=>"'"+s.replace(/'/g,"''")+"'";sql.push('insert into naitea_privacy_private.documents(kind,version,title,body) values('+[kind,'2026-12-07-candidate1',title,body].map(quote).join(',')+') on conflict(kind,version) do nothing;');}
sql.push('commit;');process.stdout.write(sql.join('\n')+'\n');
