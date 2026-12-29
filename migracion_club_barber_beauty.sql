-- CLUB BARBER & BEAUTY | Membresias iniciales para barberia
-- Ejecutar una sola vez en Supabase > SQL Editor.
create sequence if not exists public.club_member_number_seq start 1;

create table if not exists public.club_plans (
  id text primary key,
  name text not null,
  price numeric(10,2) not null check (price >= 0),
  active boolean not null default true
);

insert into public.club_plans(id,name,price) values
('basic','Básico',200),
('plus','Plus',270),
('premium','Premium',370)
on conflict (id) do update set name=excluded.name, price=excluded.price, active=true;

create table if not exists public.club_members (
  id uuid primary key default gen_random_uuid(),
  member_number text not null unique default ('BB-' || lpad(nextval('public.club_member_number_seq')::text,6,'0')),
  full_name text not null,
  phone text not null,
  ine_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.club_memberships (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.club_members(id) on delete restrict,
  plan_id text not null references public.club_plans(id),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'active' check (status in ('active','expired','cancelled')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index if not exists club_memberships_member_dates_idx
on public.club_memberships(member_id, ends_at desc);

create table if not exists public.club_payments (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.club_memberships(id) on delete restrict,
  amount numeric(10,2) not null check (amount >= 0),
  payment_method text not null check (payment_method in ('cash','transfer','card','other')),
  paid_at timestamptz not null default now(),
  notes text
);

create table if not exists public.club_visits (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.club_memberships(id) on delete restrict,
  visited_at timestamptz not null default now(),
  notes text
);

create table if not exists public.club_benefit_uses (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.club_memberships(id) on delete restrict,
  visit_id uuid not null references public.club_visits(id) on delete restrict,
  benefit_type text not null check (benefit_type in ('member_haircut','guest_haircut','beard_ritual','facial_mask','courtesy')),
  guest_name text,
  courtesy_item text check (courtesy_item is null or courtesy_item in ('Agua','Café','Refresco','Snack')),
  used_at timestamptz not null default now(),
  notes text,
  check ((benefit_type = 'guest_haircut' and nullif(trim(coalesce(guest_name,'')),'') is not null) or benefit_type <> 'guest_haircut'),
  check ((benefit_type = 'courtesy' and courtesy_item is not null) or benefit_type <> 'courtesy')
);

create index if not exists club_benefit_uses_membership_idx
on public.club_benefit_uses(membership_id, benefit_type);
create index if not exists club_benefit_uses_visit_idx
on public.club_benefit_uses(visit_id, benefit_type);

alter table public.club_plans enable row level security;
alter table public.club_members enable row level security;
alter table public.club_memberships enable row level security;
alter table public.club_payments enable row level security;
alter table public.club_visits enable row level security;
alter table public.club_benefit_uses enable row level security;

drop policy if exists "Club team reads plans" on public.club_plans;
create policy "Club team reads plans" on public.club_plans for select to authenticated using (true);
drop policy if exists "Club team reads members" on public.club_members;
create policy "Club team reads members" on public.club_members for select to authenticated using (true);
drop policy if exists "Club team reads memberships" on public.club_memberships;
create policy "Club team reads memberships" on public.club_memberships for select to authenticated using (true);
drop policy if exists "Club team reads payments" on public.club_payments;
create policy "Club team reads payments" on public.club_payments for select to authenticated using (true);
drop policy if exists "Club team reads visits" on public.club_visits;
create policy "Club team reads visits" on public.club_visits for select to authenticated using (true);
drop policy if exists "Club team reads benefit uses" on public.club_benefit_uses;
create policy "Club team reads benefit uses" on public.club_benefit_uses for select to authenticated using (true);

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
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión como administrador.'; end if;
  if length(trim(coalesce(p_full_name,''))) < 2 or length(regexp_replace(coalesce(p_phone,''),'\D','','g')) < 8 then
    raise exception 'Revisa el nombre y el teléfono del socio.';
  end if;
  select price into v_price from club_plans where id=p_plan_id and active=true;
  if v_price is null then raise exception 'El plan seleccionado no está disponible.'; end if;
  if p_payment_method not in ('cash','transfer','card','other') then raise exception 'Método de pago no válido.'; end if;

  if nullif(trim(coalesce(p_member_number,'')),'') is not null then
    select id into v_member_id from club_members where upper(member_number)=upper(trim(p_member_number));
    if v_member_id is null then raise exception 'No encontramos ese número de socio.'; end if;
    update club_members set full_name=trim(p_full_name), phone=trim(p_phone),
      ine_verified=coalesce(p_ine_verified,false), updated_at=now() where id=v_member_id;
  else
    insert into club_members(full_name,phone,ine_verified)
    values(trim(p_full_name),trim(p_phone),coalesce(p_ine_verified,false))
    returning id into v_member_id;
  end if;

  -- Al renovar o cambiar de plan, la membresía anterior deja de estar vigente.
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

create or replace function public.club_start_visit(p_membership_id uuid)
returns uuid
language plpgsql security definer set search_path=public
as $$
declare v_visit_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión como administrador.'; end if;
  perform 1 from club_memberships where id=p_membership_id and status='active' and now() between starts_at and ends_at for update;
  if not found then raise exception 'La membresía no está vigente.'; end if;
  if (select count(*) from club_visits where membership_id=p_membership_id) >= 2 then
    raise exception 'Esta membresía ya utilizó sus dos visitas del periodo.';
  end if;
  insert into club_visits(membership_id) values(p_membership_id) returning id into v_visit_id;
  return v_visit_id;
end;
$$;

create or replace function public.club_redeem_benefit(
  p_visit_id uuid,
  p_benefit_type text,
  p_guest_name text default null,
  p_courtesy_item text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_membership club_memberships%rowtype;
  v_plan text;
  v_total integer;
  v_visit_count integer;
  v_use_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión como administrador.'; end if;
  select m.* into v_membership
  from club_memberships m join club_visits v on v.membership_id=m.id
  where v.id=p_visit_id and m.status='active' and now() between m.starts_at and m.ends_at
  for update of m;
  if not found then raise exception 'La visita no pertenece a una membresía vigente.'; end if;
  select plan_id into v_plan from club_memberships where id=v_membership.id;

  if p_benefit_type not in ('member_haircut','guest_haircut','beard_ritual','facial_mask','courtesy') then
    raise exception 'Beneficio no válido.';
  end if;
  if p_benefit_type='member_haircut' then
    v_total:=2;
    if exists(select 1 from club_benefit_uses where visit_id=p_visit_id and benefit_type='member_haircut') then raise exception 'Ya registraste el corte del titular en esta visita.'; end if;
  elsif p_benefit_type='guest_haircut' then
    v_total:=case when v_plan='plus' then 1 when v_plan='premium' then 2 else 0 end;
    if nullif(trim(coalesce(p_guest_name,'')),'') is null then raise exception 'Escribe el nombre del invitado.'; end if;
    if v_plan='premium' and exists(select 1 from club_benefit_uses where visit_id=p_visit_id and benefit_type='guest_haircut') then raise exception 'Premium permite un corte para invitado por visita.'; end if;
  elsif p_benefit_type in ('beard_ritual','facial_mask') then
    v_total:=case when v_plan='plus' then 1 when v_plan='premium' then 2 else 0 end;
    if v_plan='premium' and exists(select 1 from club_benefit_uses where visit_id=p_visit_id and benefit_type=p_benefit_type) then raise exception 'Este beneficio Premium ya fue utilizado en esta visita.'; end if;
  elsif p_benefit_type='courtesy' then
    if p_courtesy_item not in ('Agua','Café','Refresco','Snack') then raise exception 'Selecciona una cortesía válida.'; end if;
    if v_plan='premium' then
      select count(*) into v_visit_count from club_benefit_uses where visit_id=p_visit_id and benefit_type='courtesy';
      v_total:=3-v_visit_count;
      if v_total<=0 then raise exception 'Ya se utilizaron las 3 cortesías permitidas en esta visita.'; end if;
      v_total:=3;
    else
      v_total:=2;
    end if;
  end if;

  if v_total=0 then raise exception 'Este plan no incluye ese beneficio.'; end if;
  if p_benefit_type='courtesy' and v_plan='premium' then
    -- El límite se controla por visita.
    null;
  else
    select count(*) into v_visit_count from club_benefit_uses
    where membership_id=v_membership.id and benefit_type=p_benefit_type;
    if v_visit_count>=v_total then raise exception 'Ya se agotó este beneficio para el periodo.';
    end if;
  end if;

  insert into club_benefit_uses(membership_id,visit_id,benefit_type,guest_name,courtesy_item)
  values(v_membership.id,p_visit_id,p_benefit_type,nullif(trim(coalesce(p_guest_name,'')),''),nullif(trim(coalesce(p_courtesy_item,'')),''))
  returning id into v_use_id;
  return v_use_id;
end;
$$;

revoke all on function public.club_register_membership(text,text,text,boolean,text,text) from public;
revoke all on function public.club_start_visit(uuid) from public;
revoke all on function public.club_redeem_benefit(uuid,text,text,text) from public;
grant execute on function public.club_register_membership(text,text,text,boolean,text,text) to authenticated;
grant execute on function public.club_start_visit(uuid) to authenticated;
grant execute on function public.club_redeem_benefit(uuid,text,text,text) to authenticated;
grant select on public.club_plans,public.club_members,public.club_memberships,public.club_payments,public.club_visits,public.club_benefit_uses to authenticated;

notify pgrst, 'reload schema';
