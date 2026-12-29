-- CLUB BARBER & BEAUTY | Código de socio = número de celular
-- Ejecutar una sola vez en Supabase > SQL Editor.
-- Antes de modificar los códigos, se valida que no existan teléfonos duplicados.

do $$
begin
  if exists (
    select regexp_replace(coalesce(phone,''),'\D','','g') as celular
    from public.club_members
    group by regexp_replace(coalesce(phone,''),'\D','','g')
    having length(regexp_replace(coalesce(phone,''),'\D','','g')) < 8
       or count(*) > 1
  ) then
    raise exception 'Hay socios con teléfonos vacíos, inválidos o duplicados. Corrige esos registros antes de ejecutar esta migración.';
  end if;
end;
$$;

-- Los códigos anteriores BB-000001 se sustituyen por el celular normalizado.
update public.club_members
set member_number = regexp_replace(phone,'\D','','g'),
    phone = regexp_replace(phone,'\D','','g'),
    updated_at = now();

-- Precios vigentes de las membresías.
update public.club_plans set name='Básico', price=269, active=true where id='basic';
update public.club_plans set name='Plus', price=549, active=true where id='plus';
update public.club_plans set name='Premium', price=899, active=true where id='premium';

-- A partir de ahora el número de celular identifica al socio.
create or replace function public.club_register_membership(
  p_member_number text,
  p_full_name text,
  p_phone text,
  p_ine_verified boolean,
  p_plan_id text,
  p_payment_method text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_id uuid;
  v_membership_id uuid;
  v_price numeric(10,2);
  v_phone text;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión como administrador.'; end if;

  v_phone := regexp_replace(coalesce(p_phone,''),'\D','','g');
  if length(trim(coalesce(p_full_name,''))) < 2 or length(v_phone) < 8 then
    raise exception 'Revisa el nombre y el número de celular del socio.';
  end if;

  select price into v_price from club_plans where id=p_plan_id and active=true;
  if v_price is null then raise exception 'El plan seleccionado no está disponible.'; end if;
  if p_payment_method not in ('cash','transfer','card','other') then raise exception 'Método de pago no válido.'; end if;

  -- Si el celular ya existe, se renueva la ficha del mismo socio.
  select id into v_member_id
  from club_members
  where member_number=v_phone
  for update;

  if v_member_id is not null then
    update club_members
    set full_name=trim(p_full_name),
        phone=v_phone,
        ine_verified=coalesce(p_ine_verified,false),
        updated_at=now()
    where id=v_member_id;
  else
    if exists(select 1 from club_members where member_number=v_phone) then
      raise exception 'Ese número de celular ya está registrado.';
    end if;
    insert into club_members(member_number,full_name,phone,ine_verified)
    values(v_phone,trim(p_full_name),v_phone,coalesce(p_ine_verified,false))
    returning id into v_member_id;
  end if;

  update club_memberships set status='expired'
  where member_id=v_member_id and status='active';

  insert into club_memberships(member_id,plan_id,starts_at,ends_at,status)
  values(v_member_id,p_plan_id,now(),now()+interval '30 days','active')
  returning id into v_membership_id;

  insert into club_payments(membership_id,amount,payment_method)
  values(v_membership_id,v_price,p_payment_method);

  return v_membership_id;
end;
$$;

revoke all on function public.club_register_membership(text,text,text,boolean,text,text) from public;
grant execute on function public.club_register_membership(text,text,text,boolean,text,text) to authenticated;
notify pgrst, 'reload schema';

select member_number, full_name, phone
from public.club_members
order by full_name;
select id, name, price, active
from public.club_plans
where id in ('basic','plus','premium')
order by case id when 'basic' then 1 when 'plus' then 2 when 'premium' then 3 end;
