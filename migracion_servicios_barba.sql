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

notify pgrst, 'reload schema';

commit;
