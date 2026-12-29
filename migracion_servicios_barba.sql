-- BARBER & BEAUTY | Actualización de servicios de barba
-- Usa el professional_id confirmado en la tabla services.
-- Ejecutar en Supabase SQL Editor.

begin;

-- El paquete se llama actualmente "Corte + barba".
update public.services
set description = 'Corte de cabello + corte de barba, sin ritual.'
where lower(trim(name)) = lower('Corte + barba')
  and category = 'barber';

-- Agrega el ritual con el professional_id real confirmado.
-- Si ya existe, no crea un duplicado.
insert into public.services
  (professional_id, name, description, price, duration_minutes, active, category)
select
  '609e1ba5-b080-4342-b338-71efe5bcac2c'::uuid,
  'Ritual de corte de barba',
  'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
  150,
  45,
  true,
  'barber'
where not exists (
  select 1
  from public.services
  where lower(trim(name)) = lower('Ritual de corte de barba')
    and category = 'barber'
);

-- Asegura precio y descripción correctos si el servicio ya existía.
update public.services
set description = 'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
    price = 150,
    duration_minutes = 45,
    active = true,
    professional_id = '609e1ba5-b080-4342-b338-71efe5bcac2c'::uuid
where lower(trim(name)) = lower('Ritual de corte de barba')
  and category = 'barber';

-- Registra el ritual para los mismos proveedores que ya ofrecen el corte clásico.
-- La página obtiene los profesionales disponibles mediante provider_services.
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
