import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {fixture as familyFixture,A,SERVICE,ORIGIN} from './family-checkout-fixture.mjs';
import {createGiftCheckoutHandler,createGiftCheckoutOwnerHandler,GIFT_PRIVACY_VERSION} from '../../server/gift-checkout.mjs';
const require=createRequire(import.meta.url),G=require('../../assets/gift-publication.js'),T=require('../../assets/gift-template.js'),P=require('../../assets/platform-tools.js');
export const BRAND={name:'Atelier public',accent:'#112233',secondary:'#445566',third:'#778899',background:'#faf0e0',text:'#223344',titleFont:'Ma police Titres',bodyFont:'Ma police Textes',fontAssets:[{role:'serif',family:'Ma police Titres',src:'/assets/berceau/typographie/NaiteaTitres-Semibold.ttf'},{role:'sans',family:'Ma police Textes',src:'/assets/landing/SourceSans3-Variable.woff2'}]};
export function documentFor(template='imported',format='original'){
 const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
 const imported={image,width:1400,height:1000,fonts:BRAND.fontAssets,fields:Object.keys(T.LABELS).map((id,i)=>({...T.defaultField(id),x:6,y:3+i*13,width:88,height:11,fontSize:23,font:id==='recipient'?'serif':'sans'}))};
 const design=P.giftDesign({template,format:{id:format},imported},BRAND);
 const doc=G.snapshot({brand:BRAND,berceau:{giftDesign:design,giftSettings:{enabled:true,custom:true,min:20,max:500,months:12,offers:true,workshops:true}},offers:[]});
 doc.config={enabled:true,custom:true,min:20,max:500,months:12,offers:true,workshops:true,amounts:[30,50,100]};doc.offers=[{id:SERVICE,title:'Soutien parental',price:90}];if(!G.valid(doc))throw Error('Invalid synthetic model');return doc;
}
export async function fixture({template='imported',format='original',database=null}={}){
 const f=await familyFixture({database});Object.assign(f.env,{NAITEA_GIFT_MODELS_ENABLED:'true',NAITEA_GIFT_CHECKOUT_TEST_ENABLED:'true'});
 await f.db.exec('update naitea_gift_private.settings set enabled=true;update naitea_gift_checkout_private.settings set enabled=true');
 const slug=randomUUID(),revision=randomUUID(),doc=documentFor(template,format);
 await f.q('insert into naitea_gift_private.models(professional_id,public_slug,revision,document) values($1,$2,$3,$4)',[A,slug,revision,doc]);
 let fetchOverride=null;const requests=[];
 const fetchImpl=async(input,options={})=>{requests.push({url:String(input),method:options.method||'GET',headers:new Headers(options.headers),body:options.body});return fetchOverride?fetchOverride(input,options,f.fetchImpl):f.fetchImpl(input,options);};
 const handler=createGiftCheckoutHandler({fetchImpl}),owner=createGiftCheckoutOwnerHandler({fetchImpl});
 const input=(changes={})=>({action:'start',slug,revision,request:randomUUID(),email:'pro@example.test',sender:'Alex Exemple',recipient:'Léa Exemple',message:'Un moment pour vous',offer:null,amount:10000,test:true,privacy:GIFT_PRIVACY_VERSION,challenge:'gift-challenge',...changes});
 const publicRequest=(body=null,headers={})=>new Request(ORIGIN+'/api/gift-payments',{method:body?'POST':'GET',headers:{...headers,...(body?{Origin:ORIGIN,'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const start=body=>handler(publicRequest(body||input()),f.env);
 const receipt=(token,action=null)=>handler(publicRequest(action?{action}:null,{'X-Naitea-Gift-Receipt':token}),f.env);
 const ownerRequest=(action=null,id=null,bearer='a.a.a')=>owner(new Request(ORIGIN+'/api/gift-booking-payments',{method:action?'POST':'GET',headers:{Authorization:'Bearer '+bearer,...(action?{Origin:ORIGIN,'Content-Type':'application/json'}:{})},...(action?{body:JSON.stringify({action,id})}:{})}),f.env);
 return{...f,slug,revision,doc,requests,handler,owner,input,publicRequest,start,receipt,ownerRequest,override:fn=>fetchOverride=fn};
}
