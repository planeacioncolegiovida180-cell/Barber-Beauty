-- BARBER & BEAUTY | Actualización del menú de barbería
-- Compatible con la estructura original de Supabase: services.professional_id.
-- Ejecutar en Supabase > SQL Editor > New query > Run.

begin;

-- Aclara que el paquete no incluye el ritual.
update public.services
set description = 'Corte de cabello + corte de barba, sin ritual.'
where lower(trim(name)) = lower('Paquete corte + barba')
  and category = 'barber';

-- Crea el ritual usando el mismo profesional que ya tiene asignado
-- el servicio de corte clásico. No se inventa ni se deja NULL el professional_id.
insert into public.services
  (professional_id, name, description, price, duration_minutes, active, category)
select base.professional_id,
       'Ritual de corte de barba',
       'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
       150, 45, true, 'barber'
from (
  select s.professional_id
  from public.services s
  where s.category = 'barber'
    and s.active = true
    and lower(s.name) like '%corte clásico%'
    and s.professional_id is not null
  limit 1
) base
where not exists (
  select 1
  from public.services s
  where lower(trim(s.name)) = lower('Ritual de corte de barba')
    and s.category = 'barber'
);

-- Si el servicio ya existía, actualiza sus datos sin duplicarlo.
update public.services
set price = 150,
    description = 'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
    duration_minutes = 45,
    active = true
where lower(trim(name)) = lower('Ritual de corte de barba')
  and category = 'barber';

-- Habilita el nuevo servicio para los mismos profesionales que ofrecen
-- actualmente el corte clásico.
insert into public.provider_services (provider_id, service_id, active)
select ps.provider_id, ritual.id, true
from public.provider_services ps
join public.services base on base.id = ps.service_id
join public.services ritual
  on lower(trim(ritual.name)) = lower('Ritual de corte de barba')
 and ritual.category = 'barber'
where lower(trim(base.name)) = lower('Corte clásico / escolar')
  and base.category = 'barber'
  and ps.active = true
on conflict (provider_id, service_id)
do update set active = true;

notify pgrst, 'reload schema';

commit;
