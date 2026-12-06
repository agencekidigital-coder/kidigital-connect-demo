// Conference URLs are private capabilities. Never fetch a submitted URL.
export const WHATSAPP_VIDEO=/^https:\/\/call\.whatsapp\.com\/video\/[A-Za-z0-9_-]{16,128}$/;
export const GOOGLE_MEET=/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
export function meetingLink(value,expected=null){
 if(typeof value!=='string'||value!==value.trim())return null;
 const provider=GOOGLE_MEET.test(value)?'google_meet':WHATSAPP_VIDEO.test(value)?'whatsapp':null;
 return provider&&(!expected||provider===expected)?{url:value,provider,label:provider==='whatsapp'?'WhatsApp':'Google Meet'}:null;
}
export function whatsappConferenceURL(event){
 if(event?.conferenceData?.conferenceSolution?.key?.type!=='addOn')return null;
 const points=event.conferenceData.entryPoints;
 if(!Array.isArray(points))return null;
 return points.map(p=>p.entryPointType==='video'?meetingLink(p.uri,'whatsapp'):null).find(Boolean)?.url||null;
}
