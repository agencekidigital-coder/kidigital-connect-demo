const {test}=require('node:test'),assert=require('node:assert/strict');
const {enroll,qrImage}=require('../assets/cohort-mfa.js');
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',old='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',other='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><path fill="#000" d="M0 0h10v10z"/></svg>';
function fixture(all=[],options={}){
 const calls=[],auth={getUser:async()=>({data:{user:{id}},error:null}),mfa:{
  listFactors:async()=>({data:{all,totp:all.filter(f=>f.factor_type==='totp'&&f.status==='verified')},error:null}),
  unenroll:async input=>{calls.push(['unenroll',input]);return{error:options.removeError||null};},
  enroll:async input=>{calls.push(['enroll',input]);return{data:{id,type:'totp',totp:{qr_code:'data:image/svg+xml;utf-8,'+svg,secret:'JBSWY3DPEHPK3PXP'}},error:options.enrollError||null};}
 }};return{auth,calls};
}
test('real SDK SVG data URLs retain hashes and Unicode and support QR images larger than 20 KB',()=>{
 const large=svg.replace('/>',' data-note="'+('Naïtea #100% '.repeat(4000))+'"/>');assert(large.length>20000);
 for(const raw of [large,encodeURIComponent(large)]){const result=qrImage('data:image/svg+xml;utf-8,'+raw);assert.equal(decodeURIComponent(result.split(',')[1]),large);assert(!result.includes('#'));}
});
test('QR display rejects other URL schemes, media types, invalid encodings and excessive payloads',()=>{
 for(const value of ['https://evil.test/code.svg','javascript:alert(1)','data:text/html,<svg>','data:image/svg+xml,<html>','data:image/svg+xml,%broken','data:image/svg+xml,'+'x'.repeat(512*1024),null])assert.throws(()=>qrImage(value),{code:'MFA_QR_INVALID'});
});
test('explicit enrollment replaces only this application’s abandoned TOTP setup',async()=>{
 const f=fixture([{id:old,factor_type:'totp',status:'unverified',friendly_name:'Administration Naïtea'},{id:other,factor_type:'totp',status:'unverified',friendly_name:'Autre application'},{id:other,factor_type:'phone',status:'unverified',friendly_name:'Administration Naïtea'}]);
 const result=await enroll(f.auth);assert.equal(result.kind,'enroll');assert.equal(result.factorId,id);assert.deepEqual(f.calls,[['unenroll',{factorId:old}],['enroll',{factorType:'totp',friendlyName:'Administration Naïtea'}]]);
});
test('an already verified factor is used for its code and is never removed or replaced',async()=>{
 const f=fixture([{id:old,factor_type:'totp',status:'unverified',friendly_name:'Administration Naïtea'},{id:other,factor_type:'totp',status:'verified',friendly_name:'Autre application'}]);
 assert.deepEqual(await enroll(f.auth),{kind:'verify',factorId:other});assert.deepEqual(f.calls,[]);
});
test('a failed cleanup cannot create another setup or expose provider error details',async()=>{
 const f=fixture([{id:old,factor_type:'totp',status:'unverified',friendly_name:'Administration Naïtea'}],{removeError:{message:'private provider details'}});
 await assert.rejects(enroll(f.auth),e=>e.code==='MFA_UNAVAILABLE'&&!e.message.includes('private'));assert.equal(f.calls.length,1);
});
test('account changes during preparation stop enrollment before a factor can be modified',async()=>{
 const f=fixture([{id:old,factor_type:'totp',status:'unverified',friendly_name:'Administration Naïtea'}]);let current=true;
 f.auth.mfa.listFactors=async()=>{current=false;return{data:{all:[{id:old,factor_type:'totp',status:'unverified',friendly_name:'Administration Naïtea'}]},error:null};};
 await assert.rejects(enroll(f.auth,()=>{if(!current)throw Error('STALE');}),/STALE/);assert.deepEqual(f.calls,[]);
});
test('lost sessions cannot modify an enrollment',async()=>{
 const f=fixture();f.auth.getUser=async()=>({data:{user:null},error:{status:401}});await assert.rejects(enroll(f.auth),{code:'AUTH_REQUIRED'});assert.deepEqual(f.calls,[]);
});
test('provider conflicts and rate limits have controlled recovery messages',async()=>{
 for(const [error,code] of [[{code:'mfa_factor_name_conflict',message:'private'},'mfa_factor_name_conflict'],[{status:429,message:'private'},'MFA_RATE_LIMIT'],[{message:'private'},'MFA_UNAVAILABLE']]){
  const f=fixture([],{enrollError:error});await assert.rejects(enroll(f.auth),e=>e.code===code&&!e.message.includes('private'));
 }
});
