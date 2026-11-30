// New capture transaction on disposable PostgreSQL; existing booking engines are adapters.
const {seedInvoices,validProfile,address,A,B,ids,PGlite}=require('../test-invoices-db.cjs');
const fs=require('node:fs'),path=require('node:path');
async function seedReservation(db){
 await seedInvoices(db);
 await db.exec(`alter table public.naitea_appointments add column request_id uuid;
 alter table public.naitea_bookings add column request_key uuid;
 create table public.naitea_services(booking_link uuid primary key,professional_id uuid not null);
 insert into public.naitea_services values('${A}','${A}'),('${B}','${B}');
 create function public.naitea_instant_full_booking(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
 begin
 if exists(select 1 from public.naitea_bookings where request_key=p_request_key) then return jsonb_build_object('code','ALREADY_REQUESTED');end if;
 if p_details->>'first_name'='FULL' then return jsonb_build_object('code','FULL');end if;
 insert into public.naitea_bookings(id,workshop_id,seats,status,payment_status,amount_paid_cents,balance_due_cents,parent_email,request_key,family_id) values(p_request_key,p_workshop_id,p_seats,'confirmed','not_applicable',0,1000,p_parent_email,p_request_key,'${ids[9]}');
 return jsonb_build_object('code','CONFIRMED','send',true);end $$;
 create function public.naitea_prepare_workshop_checkout(p_workshop_id uuid,p_parent_email text,p_seats integer,p_request_key uuid,p_hash text,p_details jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
 declare r jsonb;begin r:=public.naitea_instant_full_booking(p_workshop_id,p_parent_email,p_seats,p_request_key,p_hash,p_details);if r->>'code'<>'CONFIRMED' then return r;end if;
 update public.naitea_bookings set status='pending',payment_status='pending' where id=p_request_key;return jsonb_build_object('code','HELD','booking_id',p_request_key);end $$;
 create function public.naitea_book_online_appointment_with_coparent(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text) returns jsonb language plpgsql security definer set search_path='' as $$
 declare uid uuid;begin select professional_id into uid from public.naitea_services where booking_link=p_link;
 if exists(select 1 from public.naitea_appointments where request_id=p_request) then return jsonb_build_object('code','ALREADY_REQUESTED');end if;
 insert into public.naitea_appointments(id,professional_id,family_id,request_id,price_cents,status,payment_status,amount_paid_cents,balance_due_cents,service_title,starts_at,ends_at) values(p_request,uid,'${ids[9]}',p_request,p_price,'confirmed','not_applicable',0,p_price,'Séance de test',p_start,p_start+interval '1 hour');
 return jsonb_build_object('code','CONFIRMED','id',p_request);end $$;
 create function public.naitea_prepare_appointment_checkout(p_link uuid,p_rule uuid,p_start timestamptz,p_modality text,p_request uuid,p_email text,p_first text,p_last text,p_phone text,p_price integer,p_duration integer,p_coparent text,p_hash text,p_expected_mode text,p_expected_deposit integer) returns jsonb language plpgsql security definer set search_path='' as $$
 declare r jsonb;begin r:=public.naitea_book_online_appointment_with_coparent(p_link,p_rule,p_start,p_modality,p_request,p_email,p_first,p_last,p_phone,p_price,p_duration,p_coparent);if r->>'code'<>'CONFIRMED' then return r;end if;
 update public.naitea_appointments set status='pending',payment_status='pending' where id=p_request;return jsonb_build_object('code','HELD','booking_id',p_request);end $$;
 `);
 await db.exec(fs.readFileSync(path.resolve(__dirname,'../../docs/sql/reservation_billing.sql'),'utf8'));
}
const appointmentArgs=(request,extra={})=>({p_link:A,p_rule:ids[0],p_start:'2027-01-10T09:00:00Z',p_modality:'practice',p_request:request,p_email:'family@example.test',p_first:'Camille',p_last:'Exemple',p_phone:'+33612345678',p_price:2000,p_duration:60,p_coparent:'no',...extra});
const workshopArgs=(request,extra={})=>({p_workshop_id:ids[8],p_parent_email:'family@example.test',p_seats:1,p_request_key:request,p_hash:'a'.repeat(64),p_details:{first_name:'Camille',last_name:'Exemple'},...extra});
module.exports={seedReservation,appointmentArgs,workshopArgs,validProfile,address,A,B,ids,PGlite};
