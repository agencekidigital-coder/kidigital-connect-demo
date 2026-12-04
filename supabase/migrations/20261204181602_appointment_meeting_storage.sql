-- Conference links are private capabilities: no anonymous table or RPC access.
create table naitea_private.appointment_meetings(
 appointment_id uuid primary key references public.naitea_appointments(id) on delete cascade,
 professional_id uuid not null references public.naitea_profiles(id) on delete cascade,
 generation uuid not null,state text not null check(state in ('pending','ready','unavailable')),
 url text check(url is null or url ~ '^https://meet[.]google[.]com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
 updated_at timestamptz not null default now(),check((state='ready')=(url is not null))
);
alter table naitea_private.appointment_meetings enable row level security;
revoke all on naitea_private.appointment_meetings from public,anon,authenticated,service_role;
create index naitea_appointment_meetings_owner on naitea_private.appointment_meetings(professional_id);
alter table naitea_family_private.mail_jobs drop constraint mail_jobs_event_kind_check;
alter table naitea_family_private.mail_jobs add constraint mail_jobs_event_kind_check check(event_kind in ('confirmed','cancelled','video_ready'));
