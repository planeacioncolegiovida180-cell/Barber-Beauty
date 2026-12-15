-- BARBER & BEAUTY | Códigos cortos para consultar citas
-- Ejecuta este archivo UNA SOLA VEZ en Supabase > SQL Editor > New query.
-- Conserva los UUID internos y asigna un código corto a todas las citas existentes.

create or replace function public.generate_appointment_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_code text;
begin
  loop
    v_code := 'BB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    exit when not exists (
      select 1 from public.appointments where public_code = v_code
    );
  end loop;
  return v_code;
end;
$$;

alter table public.appointments
  add column if not exists public_code text;

update public.appointments
set public_code = public.generate_appointment_code()
where public_code is null;

alter table public.appointments
  alter column public_code set default public.generate_appointment_code(),
  alter column public_code set not null;

create unique index if not exists appointments_public_code_uidx
  on public.appointments(public_code);

create or replace function public.get_appointment_public_code(p_appointment_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select a.public_code
  from public.appointments a
  where a.id = p_appointment_id
  limit 1;
$$;

drop function if exists public.lookup_customer_appointment(uuid, text);

create or replace function public.lookup_customer_appointment(
  p_appointment_code text,
  p_phone text
)
returns table (
  customer_name text,
  appointment_date date,
  start_time time,
  status text,
  service_name text,
  provider_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.customer_name,
    a.appointment_date,
    a.start_time,
    a.status,
    s.name,
    p.name
  from public.appointments a
  join public.services s on s.id = a.service_id
  join public.providers p on p.id = a.provider_id
  where (
      a.public_code = upper(trim(coalesce(p_appointment_code, '')))
      or lower(a.id::text) = lower(trim(coalesce(p_appointment_code, '')))
    )
    and regexp_replace(coalesce(a.phone, ''), '[^0-9]', '', 'g')
        = regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
  limit 1;
$$;

revoke all on function public.get_appointment_public_code(uuid) from public;
grant execute on function public.get_appointment_public_code(uuid) to anon, authenticated;

revoke all on function public.lookup_customer_appointment(text, text) from public;
grant execute on function public.lookup_customer_appointment(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
