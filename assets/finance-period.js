/* Calendar-day selections in Europe/Paris. End dates shown to users are inclusive. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NaiteaFinancePeriod=api;})(globalThis,function(){
'use strict';
const DAY=/^(20\d{2}|2100)-(0[1-9]|1[0-2])-\d{2}$/;
function validDay(v){return typeof v==='string'&&DAY.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;}
function shift(day,n){if(!validDay(day)||!Number.isInteger(n))throw Error('Invalid date');return new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);}
function today(value=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
function range(from,to){if(!validDay(from)||!validDay(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>=366)throw Error('Choisis une période valide de 366 jours maximum.');return {from,to};}
function selection(type,anchor=today(),from='',to=''){
 if(type==='custom')return range(from,to);
 if(!validDay(anchor))throw Error('Choisis une date valide.');
 if(type==='day')return range(anchor,anchor);
 if(type==='week'){const monday=shift(anchor,-(new Date(anchor+'T12:00:00Z').getUTCDay()+6)%7);return range(monday,shift(monday,6));}
 if(type==='year')return range(anchor.slice(0,4)+'-01-01',anchor.slice(0,4)+'-12-31');
 if(type==='last30')return range(shift(anchor,-29),anchor);
 if(type==='month'){const first=anchor.slice(0,7)+'-01',next=new Date(first+'T12:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);return range(first,new Date(next.getTime()-86400000).toISOString().slice(0,10));}
 throw Error('Invalid period');
}
const dateLabel=v=>new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(v+'T12:00:00Z'));
const label=p=>p.from===p.to?'le '+dateLabel(p.from):'du '+dateLabel(p.from)+' au '+dateLabel(p.to);
return {validDay,shift,today,range,selection,label};
});
