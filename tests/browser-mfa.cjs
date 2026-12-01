/* Real pinned Supabase SDK; synthetic Auth endpoints only. No account or MFA
 * factor is created, deleted or verified against a real provider by this test. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const {X509Certificate,createHash}=require('node:crypto'),path=require('node:path');
const BASE=process.env.BASE_URL||'http://127.0.0.1:4204',OUT='/workspace/artifacts/naitea-access/mfa-regression';
if(!['localhost','127.0.0.1'].includes(new URL(BASE).hostname))throw Error('Local synthetic Auth only');
const F='ffffffff-ffff-4fff-8fff-ffffffffffff',old='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',other='cccccccc-cccc-4ccc-8ccc-cccccccccccc',fresh='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const args=['--no-sandbox'],dir='/usr/local/share/ca-certificates';
if(fs.existsSync(dir)){
 const pins=fs.readdirSync(dir).filter(x=>x.endsWith('.crt')).map(x=>createHash('sha256').update(new X509Certificate(fs.readFileSync(path.join(dir,x))).publicKey.export({type:'spki',format:'der'})).digest('base64'));
 if(pins.length)args.push('--ignore-certificate-errors-spki-list='+pins.join(','));
}
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#fff"/><path fill="#000" d="'+('M10 10h10v10h-10z '.repeat(2000))+'"/></svg>';
assert(svg.length>20000);
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args}),results=[],errors=[],externalWrites=[];
 try{
  for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:320,height:780}]){
   let aal=1,enrollments=0,accessCalls=0;
   const deleted=[],factors=[{id:old,factor_type:'totp',status:'unverified',friendly_name:'Administration Naïtea'},{id:other,factor_type:'totp',status:'unverified',friendly_name:'Autre application'}];
   const user=()=>({id:F,aud:'authenticated',role:'authenticated',email:'founder@example.test',email_confirmed_at:'2026-11-30T12:00:00Z',app_metadata:{},user_metadata:{},factors});
   const token=()=>Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:F,role:'authenticated',aal:'aal'+aal,exp:Math.floor(Date.now()/1000)+7200})).toString('base64url')+'.synthetic-signature-not-valid-at-any-provider';
   const session=()=>({access_token:token(),refresh_token:'synthetic-refresh-only',token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:user()});
   async function connect(){
    const context=await browser.newContext({viewport,locale:'fr-FR',timezoneId:'Europe/Paris'});
    await context.route('**/*',async route=>{
     const r=route.request(),u=new URL(r.url()),p=u.pathname;
     if(u.origin==='https://cdn.jsdelivr.net'){
      assert.equal(r.method(),'GET');return route.continue();
     }
     if(u.origin==='https://fixture.supabase.co'){
      const body=r.postData()?JSON.parse(r.postData()):null;
      if(p==='/auth/v1/token'&&r.method()==='POST')return route.fulfill({json:session()});
      if(p==='/auth/v1/user'&&r.method()==='GET')return route.fulfill({json:user()});
      if(p==='/auth/v1/factors/'+old&&r.method()==='DELETE'){
       const index=factors.findIndex(f=>f.id===old&&f.status==='unverified');assert(index>=0);factors.splice(index,1);deleted.push(old);return route.fulfill({json:{id:old}});
      }
      if(p==='/auth/v1/factors'&&r.method()==='POST'){
       assert.equal(body.factor_type,'totp');assert.equal(body.friendly_name,'Administration Naïtea');
       if(factors.some(f=>f.friendly_name===body.friendly_name))return route.fulfill({status:422,json:{code:'mfa_factor_name_conflict',msg:'A factor with this friendly name already exists'}});
       enrollments++;factors.push({id:fresh,status:'unverified',factor_type:'totp',friendly_name:body.friendly_name});
       return route.fulfill({json:{id:fresh,type:'totp',totp:{qr_code:svg,secret:'JBSWY3DPEHPK3PXP',uri:'otpauth://totp/Naitea:synthetic?secret=JBSWY3DPEHPK3PXP&issuer=Naitea'}}});
      }
      if(p==='/auth/v1/factors/'+fresh+'/challenge'&&r.method()==='POST')return route.fulfill({json:{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',type:'totp',expires_at:Math.floor(Date.now()/1000)+120}});
      if(p==='/auth/v1/factors/'+fresh+'/verify'&&r.method()==='POST'){
       if(body.code!=='123456')return route.fulfill({status:422,json:{code:'mfa_verification_failed',msg:'Invalid code'}});
       factors.find(f=>f.id===fresh).status='verified';aal=2;return route.fulfill({json:session()});
      }
      throw Error('Unexpected synthetic Auth call '+r.method()+' '+p);
     }
     if(u.origin!==new URL(BASE).origin){if(!['GET','HEAD','OPTIONS'].includes(r.method()))externalWrites.push(u.origin);return route.abort();}
     if(p==='/api/public-config')return route.fulfill({json:{url:'https://fixture.supabase.co',publishableKey:'sb_publishable_'+'a'.repeat(32)}});
     if(p==='/api/deployment')return route.fulfill({json:{cohortAccess:true}});
     if(p==='/api/access'){accessCalls++;return route.fulfill({json:{ownerId:F,status:'active',isFounder:true,enforced:false,mfaRequired:aal!==2}});}
     if(p==='/api/admin')return route.fulfill(aal===2?{json:{ownerId:F,enforced:false,capacity:5,members:[],invitations:[],audit:[]}}:{status:403,json:{code:'MFA_REQUIRED',error:'Vérifie ton code.'}});
     if(!['GET','HEAD','OPTIONS'].includes(r.method()))throw Error('Unexpected local write '+p);
     return route.continue();
    });
    const page=await context.newPage();page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));
    await page.clock.install();await page.goto(BASE+'/administration');await page.locator('#adminLoginPanel').waitFor({state:'visible'});
    await page.locator('#adminEmail').fill('founder@example.test');await page.locator('#adminPassword').fill('Synthetic-only-2026!');
    await page.getByRole('button',{name:'Me connecter à l’administration',exact:true}).click();
    return{context,page};
   }
   let {context,page}=await connect();
   await page.getByRole('button',{name:'Configurer mon application',exact:true}).click();
   await page.locator('#mfaSetup').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.querySelector('#mfaQR').complete&&document.querySelector('#mfaQR').naturalWidth===256);
   assert.deepEqual(deleted,[old]);assert.equal(enrollments,1);assert(factors.some(f=>f.id===other));
   assert.equal(await page.locator('#mfaQR').getAttribute('src').then(x=>x.includes('#')),false);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   const before=accessCalls;
   const polled=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/access');
   await page.clock.fastForward(61000);await polled;await page.clock.runFor(1000);
   assert(accessCalls>before);assert.equal(await page.locator('#mfaSetup').isVisible(),true);assert.equal(enrollments,1);
   await page.screenshot({path:OUT+'/synthetic-qr-'+viewport.width+'.png',fullPage:true});
   await page.locator('#mfaCode').fill('000000');await page.getByRole('button',{name:'Vérifier mon code',exact:true}).click();
   await page.getByText('Code invalide ou expiré.',{exact:false}).waitFor();
   await page.locator('#mfaCode').fill('123456');await page.getByRole('button',{name:'Vérifier mon code',exact:true}).click();
   await page.locator('#adminContent').waitFor({state:'visible'});
   assert.equal(await page.locator('#mfaSecret').textContent(),'');assert.equal(await page.locator('#mfaQR').getAttribute('src'),null);
   assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.includes('auth-token')||k.includes('founder'))),false);
   await context.close();aal=1;({context,page}=await connect());
   await page.locator('#mfaForm').waitFor({state:'visible'});assert.equal(await page.locator('#mfaSetup').isVisible(),false);
   assert.equal(await page.getByRole('button',{name:'Configurer mon application',exact:true}).count(),0);
   assert.deepEqual(deleted,[old]);assert.equal(enrollments,1);
   results.push({width:viewport.width,realSdk:'2.119.2',qrSvgBytes:svg.length,checks:['abandoned-setup-recovery','unrelated-factor-preserved','large-literal-sdk-svg-renders','poll-keeps-qr-visible','invalid-and-valid-codes','verified-factor-reused','secret-cleared','no-persistent-admin-session']});
   await context.close();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(externalWrites,[]);
  const report={status:'passed',results,errors,realProviderWrites:0,realAccountsCreated:0,realEmailsSent:0};
  fs.writeFileSync(OUT+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error.message,error.stack);process.exitCode=1;});
