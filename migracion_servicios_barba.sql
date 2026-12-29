-- BARBER & BEAUTY | Corrección definitiva de servicios de barba
-- Completa ambos campos obligatorios: professional_id y provider_id.
-- Ejecutar en Supabase SQL Editor.

begin;

-- Aclara que el paquete no incluye el ritual.
update public.services
set description = 'Corte de cabello + corte de barba, sin ritual.'
where lower(trim(name)) in (lower('Corte + barba'), lower('Paquete corte + barba'))
  and category = 'barber';

-- Inserta el ritual con los dos identificadores reales de Germán.
insert into public.services
  (professional_id, name, description, price, duration_minutes, active, provider_id, category)
select
  '609e1ba5-b080-4342-b338-71efe5bcac2c'::uuid,
  'Ritual de corte de barba',
  'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
  150,
  45,
  true,
  'adee44b8-b924-4085-b8bd-0f69b752a335'::uuid,
  'barber'
where not exists (
  select 1
  from public.services
  where lower(trim(name)) = lower('Ritual de corte de barba')
    and category = 'barber'
);

-- Si ya existía, corrige todos sus datos sin crear duplicados.
update public.services
set professional_id = '609e1ba5-b080-4342-b338-71efe5bcac2c'::uuid,
    provider_id = 'adee44b8-b924-4085-b8bd-0f69b752a335'::uuid,
    description = 'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
    price = 150,
    duration_minutes = 45,
    active = true
where lower(trim(name)) = lower('Ritual de corte de barba')
  and category = 'barber';

-- Habilita el servicio para Germán en el catálogo de asignación.
insert into public.provider_services (provider_id, service_id, active)
select
  'adee44b8-b924-4085-b8bd-0f69b752a335'::uuid,
  s.id,
  true
from public.services s
where lower(trim(s.name)) = lower('Ritual de corte de barba')
  and s.category = 'barber'
on conflict (provider_id, service_id)
do update set active = true;

notify pgrst, 'reload schema';

commit;
