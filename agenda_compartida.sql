-- BARBER & BEAUTY: convertir las agendas individuales en una sola agenda compartida.
-- Ejecuta este archivo UNA SOLA VEZ en Supabase > SQL Editor > New query.
-- Las citas pendientes y confirmadas bloquean el horario para AMBOS profesionales.
-- Las citas canceladas no bloquean horarios.

begin;

-- Antes de cambiar la regla, revisamos si ya existen empalmes entre profesionales.
-- Si existen, el script se detiene sin modificar la restricción actual.
do $$
declare
  v_conflicts text;
begin
  select string_agg(
    format(
      '%s | %s–%s | %s / %s',
      a.appointment_date,
      a.start_time,
      a.end_time,
      a.customer_name,
      b.customer_name
    ),
    E'\n'
  )
  into v_conflicts
  from public.appointments a
  join public.appointments b
    on a.appointment_date = b.appointment_date
   and a.id < b.id
   and a.provider_id <> b.provider_id
   and a.appointment_date + a.start_time < b.appointment_date + b.end_time
   and a.appointment_date + a.end_time > b.appointment_date + b.start_time
  where a.status in ('pending','confirmed')
    and b.status in ('pending','confirmed');

  if v_conflicts is not null then
    raise exception
      'Hay citas existentes que se empalman entre profesionales. Resuelve estos casos en la agenda antes de volver a ejecutar: %',
      v_conflicts;
  end if;
end $$;

-- Sustituye la regla anterior (que permitía una cita por profesional)
-- por una regla global: solo puede existir una cita activa a la vez.
alter table public.appointments
  drop constraint if exists appointments_no_overlap;

alter table public.appointments
  add constraint appointments_no_overlap
  exclude using gist (
    tsrange(
      appointment_date + start_time,
      appointment_date + end_time,
      '[)'
    ) with &&
  )
  where (status in ('pending','confirmed'));

-- Conservamos los mismos parámetros para que la página actual siga funcionando.
-- p_provider_id se mantiene por compatibilidad, pero ya no filtra por profesional.
create or replace function public.get_busy_slots(
  p_provider_id uuid,
  p_date date
)
returns table(start_time time, end_time time)
language sql
stable
security definer
set search_path = public
as $$
  select a.start_time, a.end_time
  from public.appointments a
  where a.appointment_date = p_date
    and a.status in ('pending','confirmed')
  order by a.start_time;
$$;

commit;
