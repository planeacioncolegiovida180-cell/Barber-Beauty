-- CLUB BARBER & BEAUTY | Actualización de precios de membresías: Básico $269, Plus $549 y Premium $899
-- Ejecutar en Supabase > SQL Editor.
-- Los límites de beneficios ya están implementados en club_redeem_benefit:
-- Básico: 2 cortes titular (uno por visita) y 2 cortesías por periodo.
-- Plus: 2 cortes titular (uno por visita), 1 invitado, 1 ritual,
-- 1 mascarilla y 2 cortesías por periodo.
-- Premium: 2 cortes titular (uno por visita), 1 invitado por visita,
-- 1 ritual por visita, 1 mascarilla por visita y 3 cortesías por visita.
-- club_start_visit limita todos los planes a dos visitas por periodo.

update public.club_plans
set name='Básico', price=269, active=true
where id='basic';

update public.club_plans
set name='Plus', price=549, active=true
where id='plus';

update public.club_plans
set name='Premium', price=899, active=true
where id='premium';

notify pgrst, 'reload schema';

select id, name, price, active
from public.club_plans
where id in ('basic','plus','premium')
order by case id when 'basic' then 1 when 'plus' then 2 when 'premium' then 3 end;
