-- BARBER & BEAUTY | Actualización del menú de barbería
-- Ejecutar en Supabase > SQL Editor > New query > Run.

begin;

update public.services
set description = 'Corte de cabello + corte de barba, sin ritual.'
where lower(trim(name)) = lower('Paquete corte + barba')
  and category = 'barber';

insert into public.services
  (provider_id, name, description, category, price, duration_minutes, active)
select base.provider_id,
       'Ritual de corte de barba',
       'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
       'barber', 150, 45, true
from (
  select s.provider_id
  from public.services s
  where s.category = 'barber' and s.active = true
    and lower(s.name) like '%corte clásico%'
  limit 1
) base
where not exists (
  select 1 from public.services s
  where lower(trim(s.name)) = lower('Ritual de corte de barba')
    and s.category = 'barber'
);

update public.services
set price = 150,
    description = 'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
    duration_minutes = 45,
    active = true
where lower(trim(name)) = lower('Ritual de corte de barba')
  and category = 'barber';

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

commit;
