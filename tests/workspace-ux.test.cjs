const {test}=require('node:test'),assert=require('node:assert/strict');
const {periodFor,movePeriod,dayOf,agendaItems}=require('../assets/pro-appointments.js');
const {filterWorkshops}=require('../assets/pro-workshops.js');
test('agenda keeps server periods within 42 days and starts weeks on Monday across year boundaries',()=>{
 assert.deepEqual(periodFor('2027-01-01','week'),{start:'2026-12-28',days:7});
 assert.deepEqual(periodFor('2026-12-15','month'),{start:'2026-11-30',days:42});
 assert.deepEqual(periodFor('2026-12-15','day'),{start:'2026-12-15',days:1});
 for(const day of ['invalid','2026-02-31','2026-13-01'])assert.throws(()=>periodFor(day,'month'));
});
test('month navigation never skips February when selected date is the 31st',()=>{
 assert.equal(movePeriod('2027-01-31','month',1),'2027-02-01');assert.equal(movePeriod('2027-01-31','month',-1),'2026-12-01');
 assert.equal(movePeriod('2026-12-31','week',1),'2027-01-07');
});
test('calendar groups events by Paris date across daylight saving boundaries',()=>{
 assert.equal(dayOf('2026-03-28T23:30:00Z'),'2026-03-29');assert.equal(dayOf('2026-10-24T22:30:00Z'),'2026-10-25');
});
const row=(id,status,starts_at,title='Massage bébé',other={})=>({id,status,starts_at,title,...other});
test('calendar does not hide pending payments and filters cancelled events explicitly without modifying source data',()=>{
 const data={workshops:[row('w','draft','2026-12-01T10:00:00Z')],appointments:[row('p','pending','2026-12-01T09:00:00Z'),row('c','cancelled','2026-12-01T11:00:00Z')]};
 assert.deepEqual(agendaItems(data).map(r=>r.id),['p','w']);assert.equal(agendaItems(data,'all',true).length,3);assert.deepEqual(agendaItems(data,'appointment').map(r=>r.id),['p']);assert.equal(data.appointments.length,2);
});
test('workshops distinguish published future, drafts, past and cancelled, including undated drafts',()=>{
 const rows=[row('future','published','2026-12-03T09:00:00Z'),row('draft','draft',null),row('past','published','2026-10-01T10:00:00Z'),row('cancelled','cancelled','2026-12-05T09:00:00Z')],now=Date.parse('2026-11-29T12:00:00Z');
 for(const [filter,id] of [['upcoming','future'],['draft','draft'],['past','past'],['cancelled','cancelled']])assert.deepEqual(filterWorkshops(rows,filter,'',now).map(r=>r.id),[id]);
 assert.equal(filterWorkshops(rows,'all','',now).length,4);
});
test('workshop search ignores accents and includes location, without changing chronological order or source rows',()=>{
 const rows=[row('b','published','2026-12-03T10:00:00Z','Cercle parents',{venue_city:'Évry'}),row('a','published','2026-12-02T10:00:00Z','Massage bébé')],now=Date.parse('2026-11-29T12:00:00Z');
 assert.deepEqual(filterWorkshops(rows,'all','bebe',now).map(r=>r.id),['a']);assert.deepEqual(filterWorkshops(rows,'all','evry',now).map(r=>r.id),['b']);assert.deepEqual(filterWorkshops(rows,'all','',now).map(r=>r.id),['a','b']);assert.equal(rows[0].id,'b');
});

test('archived workshops leave active tabs, calendar and search and remain in Archives',()=>{
 const {upcomingRows,rowsOnDate}=require('../assets/pro-workshops.js');const now=Date.parse('2026-12-01T00:00:00Z');
 const rows=[{id:'a',title:'Atelier archivé',status:'published',starts_at:'2026-12-03T10:00:00Z',archived_at:'2026-12-01T10:00:00Z'},{id:'b',title:'Brouillon',status:'draft',starts_at:null,archived_at:null}];
 assert.equal(filterWorkshops(rows,'all','',now).length,1);assert.deepEqual(filterWorkshops(rows,'archived','archive',now).map(x=>x.id),['a']);assert.equal(filterWorkshops(rows,'upcoming','',now).length,0);assert.equal(upcomingRows(rows,now).length,0);assert.equal(rowsOnDate(rows,'2026-12-03').length,0);assert.equal(rows[0].status,'published');
});
