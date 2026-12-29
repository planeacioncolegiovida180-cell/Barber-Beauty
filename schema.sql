-- BARBER & BEAUTY | Configuración inicial de la base de datos
-- Pega TODO este archivo en Supabase > SQL Editor > New query y presiona Run.
create extension if not exists btree_gist;

create table if not exists public.providers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id),
  name text not null,
  description text not null default '',
  category text not null check (category in ('barber','nails')),
  price numeric(10,2) not null check (price >= 0),
  duration_minutes integer not null check (duration_minutes between 10 and 300),
  active boolean not null default true
);

create table if not exists public.provider_services (
  provider_id uuid not null references public.providers(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  active boolean not null default true,
  primary key (provider_id, service_id)
);

create table if not exists public.provider_working_hours (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  active boolean not null default true,
  unique (provider_id, day_of_week),
  check (end_time > start_time)
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id),
  provider_id uuid not null references public.providers(id),
  customer_name text not null,
  phone text not null,
  appointment_date date not null,
  start_time time not null,
  end_time time not null,
  status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  attendance_status text check (attendance_status in ('attended','no_show')),
  attendance_updated_at timestamptz,
  attended_by_provider_id uuid references public.providers(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  constraint appointments_no_overlap exclude using gist (
    provider_id with =,
    tsrange(appointment_date + start_time, appointment_date + end_time, '[)') with &&
  ) where (status in ('pending','confirmed'))
);

create index if not exists appointments_date_provider_idx on public.appointments(appointment_date, provider_id);

insert into public.providers (id,name) values
('10000000-0000-4000-8000-000000000001','Germán'),
('10000000-0000-4000-8000-000000000002','Adriana')
on conflict (id) do nothing;

insert into public.services (id,provider_id,name,description,category,price,duration_minutes) values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Corte clásico / escolar','Un corte limpio y práctico, adaptado a tu estilo.','barber',150,60),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Corte moderno Fade','Degradado definido y acabado detallado.','barber',180,60),
('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','Arreglo y perfilado de barba','Limpieza de contornos y definición de barba.','barber',110,45),
('20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','Paquete corte + barba','Corte de cabello + corte de barba, sin ritual.','barber',230,90),
('20000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000001','Ritual de corte de barba','Corte y arreglo de barba con limpieza, definición y acabado de ritual.','barber',180,45),
('20000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001','Perfilado de ceja','Limpieza y definición de ceja.','barber',50,15),
('20000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000001','Mascarilla facial','Un extra de cuidado y frescura para el rostro.','barber',60,20),
('20000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000002','Gelish / semipermanente','Color uniforme y brillo duradero.','nails',160,90),
('20000000-0000-4000-8000-000000000008','10000000-0000-4000-8000-000000000002','Rubber / nivelación','Refuerzo y nivelación para una superficie uniforme.','nails',220,120),
('20000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000002','Soft Gel (Gel X)','Extensión de uñas con sistema Soft Gel.','nails',280,120),
('20000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000002','Acrílicas básicas','Aplicación de uñas acrílicas en diseño sencillo.','nails',280,150),
('20000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000002','Retiro de material','Retiro cuidadoso de producto aplicado.','nails',80,45)
on conflict (id) do nothing;

alter table public.provider_working_hours enable row level security;
insert into public.provider_services (provider_id,service_id)
select provider_id,id from public.services where active=true
on conflict (provider_id,service_id) do nothing;

insert into public.provider_working_hours (provider_id,day_of_week,start_time,end_time)
select p.id,d.day_of_week,time '16:00',time '20:00'
from public.providers p
cross join generate_series(1,6) as d(day_of_week)
where p.active=true
on conflict (provider_id,day_of_week) do nothing;

alter table public.providers enable row level security;
alter table public.services enable row level security;
alter table public.provider_services enable row level security;
alter table public.provider_working_hours enable row level security;
alter table public.appointments enable row level security;

drop policy if exists "Public can read active providers" on public.providers;
create policy "Public can read active providers" on public.providers for select to anon, authenticated using (active = true);
drop policy if exists "Public can read active services" on public.services;
create policy "Public can read active services" on public.services for select to anon, authenticated using (active = true);
drop policy if exists "Public can read active provider services" on public.provider_services;
create policy "Public can read active provider services" on public.provider_services for select to anon, authenticated using (active = true);
drop policy if exists "Public can read active provider schedules" on public.provider_working_hours;
create policy "Public can read active provider schedules" on public.provider_working_hours for select to anon, authenticated using (active = true);
drop policy if exists "Team can read appointments" on public.appointments;
create policy "Team can read appointments" on public.appointments for select to authenticated using (true);
drop policy if exists "Team can update appointments" on public.appointments;
create policy "Team can update appointments" on public.appointments for update to authenticated using (true) with check (true);

create or replace function public.get_busy_slots(p_provider_id uuid, p_date date)
returns table(start_time time, end_time time)
language sql stable security definer set search_path = public
as $$
  select a.start_time, a.end_time from public.appointments a
  where a.provider_id = p_provider_id and a.appointment_date = p_date
    and a.status in ('pending','confirmed')
  order by a.start_time;
$$;

drop function if exists public.get_provider_daily_load(uuid,date);

create or replace function public.get_provider_daily_load(p_service_id uuid,p_date date)
returns table(provider_id uuid,provider_name text,appointment_count bigint,work_start time,work_end time)
language sql stable security definer set search_path = public
as $
  select p.id,p.name,count(a.id)::bigint,wh.start_time,wh.end_time
  from public.provider_services ps
  join public.providers p on p.id=ps.provider_id and p.active=true
  join public.provider_working_hours wh on wh.provider_id=p.id and wh.day_of_week=extract(dow from p_date)::smallint and wh.active=true
  left join public.appointments a on a.provider_id=p.id and a.appointment_date=p_date and a.status in ('pending','confirmed')
  where ps.service_id=p_service_id and ps.active=true
  group by p.id,p.name,wh.start_time,wh.end_time
  order by count(a.id),p.name;
$;

create or replace function public.request_appointment(
  p_service_id uuid, p_provider_id uuid, p_date date, p_start_time time,
  p_customer_name text, p_phone text, p_notes text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_duration integer; v_end time; v_id uuid;
begin
  if p_date < current_date then raise exception 'La fecha ya pasó.'; end if;
  if extract(dow from p_date) = 0 then raise exception 'No abrimos los domingos.'; end if;
  if p_start_time < time '16:00' or p_start_time >= time '20:00' then raise exception 'Horario fuera de servicio.'; end if;
  select duration_minutes into v_duration from public.services
    where id = p_service_id and active = true
      and exists (select 1 from public.provider_services ps where ps.service_id = p_service_id and ps.provider_id = p_provider_id and ps.active = true)
      and exists (select 1 from public.providers p where p.id = p_provider_id and p.active = true)
      and exists (
        select 1 from public.provider_working_hours wh
        where wh.provider_id = p_provider_id
          and wh.day_of_week = extract(dow from p_date)::smallint
          and wh.active = true
          and p_start_time >= wh.start_time
          and p_start_time + make_interval(mins => s.duration_minutes) <= wh.end_time
      );
  if v_duration is null then raise exception 'Servicio o profesional no válido.'; end if;
  v_end := p_start_time + make_interval(mins => v_duration);
  if (extract(epoch from p_start_time) / 60) + v_duration > 20 * 60 then raise exception 'La cita termina después del cierre.'; end if;
  if length(trim(p_customer_name)) < 2 or length(trim(p_phone)) < 8 then raise exception 'Revisa tu nombre y teléfono.'; end if;
  insert into public.appointments(service_id,provider_id,customer_name,phone,appointment_date,start_time,end_time,notes,status)
  values(p_service_id,p_provider_id,trim(p_customer_name),trim(p_phone),p_date,p_start_time,v_end,nullif(trim(coalesce(p_notes,'')),''),'pending')
  returning id into v_id;
  return v_id;
exception when exclusion_violation then
  raise exception 'SLOT_TAKEN: Ese horario acaba de ocuparse. Elige otro.';
end;
$$;

revoke all on function public.get_busy_slots(uuid,date) from public;
grant execute on function public.get_busy_slots(uuid,date) to anon, authenticated;
revoke all on function public.get_provider_daily_load(uuid,date) from public;
grant execute on function public.get_provider_daily_load(uuid,date) to anon, authenticated;
revoke all on function public.request_appointment(uuid,uuid,date,time,text,text,text) from public;
grant execute on function public.request_appointment(uuid,uuid,date,time,text,text,text) to anon, authenticated;
grant select on public.providers, public.services, public.provider_services, public.provider_working_hours to anon, authenticated;
grant select, update on public.appointments to authenticated;
