-- BARBER & BEAUTY | Asignación automática y registro del profesional que atendió
-- Ejecuta este archivo UNA SOLA VEZ en Supabase > SQL Editor > New query.
-- Conserva citas y servicios existentes.

create table if not exists public.provider_services (
  provider_id uuid not null references public.providers(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  active boolean not null default true,
  primary key (provider_id, service_id)
);

-- Conserva la asignación actual de cada servicio y la convierte en una relación flexible.
insert into public.provider_services (provider_id, service_id)
select s.provider_id, s.id
from public.services s
where s.active = true
on conflict (provider_id, service_id) do nothing;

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

insert into public.provider_working_hours (provider_id,day_of_week,start_time,end_time)
select p.id,d.day_of_week,time '16:00',time '20:00'
from public.providers p
cross join generate_series(1,6) as d(day_of_week)
where p.active=true
on conflict (provider_id,day_of_week) do nothing;

alter table public.provider_working_hours enable row level security;
drop policy if exists "Public can read active provider schedules" on public.provider_working_hours;
create policy "Public can read active provider schedules"
  on public.provider_working_hours for select to anon, authenticated
  using (active = true);
grant select on public.provider_working_hours to anon, authenticated;

alter table public.appointments
  add column if not exists attended_by_provider_id uuid
    references public.providers(id) on delete set null;

create index if not exists appointments_attended_by_provider_idx
  on public.appointments(attended_by_provider_id, appointment_date);

alter table public.provider_services enable row level security;
drop policy if exists "Public can read active provider services" on public.provider_services;
create policy "Public can read active provider services"
  on public.provider_services for select to anon, authenticated
  using (active = true);

grant select on public.provider_services to anon, authenticated;

-- Reparte la carga entre los profesionales habilitados para el servicio.
drop function if exists public.get_provider_daily_load(uuid,date);

create or replace function public.get_provider_daily_load(
  p_service_id uuid,
  p_date date
)
returns table (
  provider_id uuid,
  provider_name text,
  appointment_count bigint,
  work_start time,
  work_end time
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.name,
    count(a.id)::bigint,
    wh.start_time,
    wh.end_time
  from public.provider_services ps
  join public.providers p on p.id = ps.provider_id and p.active = true
  join public.provider_working_hours wh on wh.provider_id = p.id and wh.day_of_week = extract(dow from p_date)::smallint and wh.active = true
  left join public.appointments a
    on a.provider_id = p.id
   and a.appointment_date = p_date
   and a.status in ('pending','confirmed')
  where ps.service_id = p_service_id
    and ps.active = true
  group by p.id, p.name, wh.start_time, wh.end_time
  order by count(a.id), p.name;
$$;

-- La cita solo puede solicitarse con un profesional habilitado para ese servicio.
create or replace function public.request_appointment(
  p_service_id uuid, p_provider_id uuid, p_date date, p_start_time time,
  p_customer_name text, p_phone text, p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_duration integer; v_end time; v_id uuid;
begin
  if p_date < current_date then raise exception 'La fecha ya pasó.'; end if;
  if extract(dow from p_date) = 0 then raise exception 'No abrimos los domingos.'; end if;
  if p_start_time < time '16:00' or p_start_time >= time '20:00' then raise exception 'Horario fuera de servicio.'; end if;

  select s.duration_minutes into v_duration
  from public.services s
  join public.provider_services ps on ps.service_id = s.id and ps.provider_id = p_provider_id and ps.active = true
  join public.providers p on p.id = p_provider_id and p.active = true
  join public.provider_working_hours wh
    on wh.provider_id = p.id
   and wh.day_of_week = extract(dow from p_date)::smallint
   and wh.active = true
   and p_start_time >= wh.start_time
   and p_start_time + make_interval(mins => s.duration_minutes) <= wh.end_time
  where s.id = p_service_id and s.active = true;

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

revoke all on function public.get_provider_daily_load(uuid,date) from public;
grant execute on function public.get_provider_daily_load(uuid,date) to anon, authenticated;
revoke all on function public.request_appointment(uuid,uuid,date,time,text,text,text) from public;
grant execute on function public.request_appointment(uuid,uuid,date,time,text,text,text) to anon, authenticated;

notify pgrst, 'reload schema';
