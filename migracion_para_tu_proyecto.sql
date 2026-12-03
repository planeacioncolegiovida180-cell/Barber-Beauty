-- MIGRACIÓN PARA EL PROYECTO QUE YA CONFIGURASTE
-- IMPORTANTE: tu proyecto ya tiene professionals/services/bookings.
-- Este archivo adapta esas tablas al sistema web; NO vuelvas a ejecutar schema.sql.

create table if not exists public.providers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true
);

insert into public.providers (name)
select name from public.professionals
on conflict (name) do nothing;

alter table public.services
  add column if not exists provider_id uuid,
  add column if not exists category text;

update public.services s
set provider_id = p.id
from public.professionals oldp
join public.providers p on p.name = oldp.name
where s.professional_id = oldp.id
  and s.provider_id is null;

update public.services s
set category = case when p.slug = 'german' then 'barber' else 'nails' end
from public.professionals p
where s.professional_id = p.id
  and s.category is null;

alter table public.services
  alter column provider_id set not null,
  alter column category set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'services_provider_id_fkey') then
    alter table public.services add constraint services_provider_id_fkey
      foreign key (provider_id) references public.providers(id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'services_category_check') then
    alter table public.services add constraint services_category_check
      check (category in ('barber','nails'));
  end if;
end $$;

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id),
  provider_id uuid not null references public.providers(id),
  customer_name text not null,
  phone text not null,
  appointment_date date not null,
  start_time time not null,
  end_time time not null,
  status text not null default 'pending'
    check (status in ('pending','confirmed','cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index if not exists appointments_date_provider_idx
  on public.appointments(appointment_date, provider_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'appointments_no_overlap') then
    alter table public.appointments add constraint appointments_no_overlap
    exclude using gist (
      provider_id with =,
      tsrange(appointment_date + start_time, appointment_date + end_time, '[)') with &&
    ) where (status in ('pending','confirmed'));
  end if;
end $$;

create or replace function public.get_busy_slots(p_provider_id uuid, p_date date)
returns table(start_time time, end_time time)
language sql stable security definer set search_path = public
as $$
  select a.start_time, a.end_time
  from public.appointments a
  where a.provider_id = p_provider_id
    and a.appointment_date = p_date
    and a.status in ('pending','confirmed')
  order by a.start_time;
$$;

create or replace function public.request_appointment(
  p_service_id uuid, p_provider_id uuid, p_date date, p_start_time time,
  p_customer_name text, p_phone text, p_notes text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_duration integer;
  v_end time;
  v_id uuid;
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_now time := (now() at time zone 'America/Mexico_City')::time;
begin
  if p_date < v_today then raise exception 'La fecha ya pasó.'; end if;
  if extract(dow from p_date) = 0 then raise exception 'No abrimos los domingos.'; end if;
  if p_start_time < time '16:00' or p_start_time >= time '20:00' then
    raise exception 'Horario fuera de servicio.';
  end if;
  if p_date = v_today and p_start_time <= v_now then
    raise exception 'Selecciona una hora futura.';
  end if;

  select duration_minutes into v_duration
  from public.services
  where id = p_service_id
    and provider_id = p_provider_id
    and active = true;

  if v_duration is null then raise exception 'Servicio o profesional no válido.'; end if;
  v_end := p_start_time + make_interval(mins => v_duration);

  if v_end > time '20:00' then
    raise exception 'La cita termina después del cierre.';
  end if;
  if length(trim(p_customer_name)) < 2 or length(trim(p_phone)) < 8 then
    raise exception 'Revisa tu nombre y teléfono.';
  end if;

  insert into public.appointments(
    service_id,provider_id,customer_name,phone,appointment_date,
    start_time,end_time,notes,status
  )
  values(
    p_service_id,p_provider_id,trim(p_customer_name),trim(p_phone),
    p_date,p_start_time,v_end,nullif(trim(coalesce(p_notes,'')),''),'pending'
  )
  returning id into v_id;
  return v_id;
exception when exclusion_violation then
  raise exception 'SLOT_TAKEN: Ese horario acaba de ocuparse. Elige otro.';
end;
$$;

alter table public.providers enable row level security;
alter table public.services enable row level security;
alter table public.appointments enable row level security;

drop policy if exists "Public can read active providers" on public.providers;
create policy "Public can read active providers"
on public.providers for select to anon, authenticated
using (active = true);

drop policy if exists "Public can read active services" on public.services;
create policy "Public can read active services"
on public.services for select to anon, authenticated
using (active = true);

drop policy if exists "Team can read appointments" on public.appointments;
create policy "Team can read appointments"
on public.appointments for select to authenticated using (true);

drop policy if exists "Team can update appointments" on public.appointments;
create policy "Team can update appointments"
on public.appointments for update to authenticated using (true) with check (true);

revoke all on function public.get_busy_slots(uuid,date) from public;
grant execute on function public.get_busy_slots(uuid,date) to anon, authenticated;
revoke all on function public.request_appointment(uuid,uuid,date,time,text,text,text) from public;
grant execute on function public.request_appointment(uuid,uuid,date,time,text,text,text) to anon, authenticated;

grant select on public.providers, public.services to anon, authenticated;
grant select, update on public.appointments to authenticated;
