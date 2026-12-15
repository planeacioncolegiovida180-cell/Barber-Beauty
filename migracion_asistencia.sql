-- BARBER & BEAUTY | Seguimiento de asistencia de citas confirmadas
-- Ejecuta este script UNA SOLA VEZ en Supabase > SQL Editor > New query.
-- No modifica ni elimina las citas existentes.

alter table public.appointments
  add column if not exists attendance_status text
    check (attendance_status in ('attended','no_show')),
  add column if not exists attendance_updated_at timestamptz;

comment on column public.appointments.attendance_status is
  'Seguimiento de citas confirmadas: attended = atendida, no_show = no atendida, NULL = sin registrar.';
comment on column public.appointments.attendance_updated_at is
  'Fecha y hora de la última actualización del seguimiento de asistencia.';
