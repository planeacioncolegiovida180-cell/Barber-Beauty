-- BARBER & BEAUTY | Actualización de precios aprobados
-- Actualiza los precios existentes sin duplicar servicios.
-- Ejecutar una sola vez en Supabase SQL Editor.

begin;

update public.services set price = 150
where lower(trim(name)) = lower('Corte clásico / escolar') and category = 'barber';

update public.services set price = 180
where lower(trim(name)) = lower('Corte moderno Fade') and category = 'barber';

update public.services set price = 110
where lower(trim(name)) = lower('Arreglo y perfilado de barba') and category = 'barber';

update public.services
set price = 230,
    description = 'Corte de cabello + corte de barba, sin ritual.'
where lower(trim(name)) in (lower('Corte + barba'), lower('Paquete corte + barba'))
  and category = 'barber';

update public.services
set price = 180,
    description = 'Corte y arreglo de barba con limpieza, definición y acabado de ritual.',
    duration_minutes = 45,
    active = true
where lower(trim(name)) = lower('Ritual de corte de barba')
  and category = 'barber';

update public.services set price = 50
where lower(trim(name)) = lower('Perfilado de ceja') and category = 'barber';

update public.services set price = 60
where lower(trim(name)) = lower('Mascarilla facial') and category = 'barber';

update public.services set price = 160
where lower(trim(name)) = lower('Gelish / semipermanente') and category = 'nails';

update public.services set price = 220
where lower(trim(name)) = lower('Rubber / nivelación') and category = 'nails';

update public.services set price = 280
where lower(trim(name)) = lower('Soft Gel (Gel X)') and category = 'nails';

update public.services set price = 280
where lower(trim(name)) = lower('Acrílicas básicas') and category = 'nails';

update public.services set price = 80
where lower(trim(name)) = lower('Retiro de material') and category = 'nails';

notify pgrst, 'reload schema';
commit;

-- Verificación de precios aplicados:
select name, price, category
from public.services
where active = true
order by category, name;
