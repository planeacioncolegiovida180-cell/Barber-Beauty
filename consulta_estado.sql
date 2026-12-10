-- BARBER & BEAUTY: consulta privada del estado de una cita
-- Ejecuta este archivo UNA SOLA VEZ en Supabase > SQL Editor > New query.
-- El cliente necesita el código de cita y el mismo teléfono que registró.

create or replace function public.lookup_customer_appointment(
  p_appointment_id uuid,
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
  where a.id = p_appointment_id
    and regexp_replace(coalesce(a.phone, ''), '[^0-9]', '', 'g')
        = regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
  limit 1;
$$;

revoke all on function public.lookup_customer_appointment(uuid, text) from public;
grant execute on function public.lookup_customer_appointment(uuid, text) to anon, authenticated;
