-- BARBER & BEAUTY | Validación de membresía en reservas y consulta pública de estatus
-- Ejecutar UNA VEZ en Supabase > SQL Editor > New query.
-- Esta migración sustituye el RPC público anterior de solicitud de cita para impedir
-- que un usuario omita la comprobación de membresía llamando a la versión antigua.

drop function if exists public.request_appointment(uuid,uuid,date,time,text,text,text);

create or replace function public.request_appointment(
  p_service_id uuid,
  p_provider_id uuid,
  p_date date,
  p_start_time time,
  p_customer_name text,
  p_phone text,
  p_notes text default null,
  p_is_club_member boolean default false,
  p_club_phone text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_duration integer;
  v_end time;
  v_id uuid;
  v_club_phone text;
begin
  if coalesce(p_is_club_member,false) then
    v_club_phone := right(regexp_replace(coalesce(p_club_phone,''),'[^0-9]','','g'),10);
    if length(v_club_phone) <> 10 then
      raise exception 'CLUB_PHONE_INVALID';
    end if;
    if not exists (
      select 1
      from public.club_members cm
      join public.club_memberships ms on ms.member_id=cm.id
      where right(regexp_replace(coalesce(cm.phone,''),'[^0-9]','','g'),10)=v_club_phone
        and ms.status='active'
        and now() between ms.starts_at and ms.ends_at
    ) then
      raise exception 'CLUB_MEMBER_NOT_ACTIVE';
    end if;
  end if;

  if p_date < current_date then raise exception 'La fecha ya pasó.'; end if;
  if extract(dow from p_date) = 0 then raise exception 'No abrimos los domingos.'; end if;
  if p_start_time < time '16:00' or p_start_time >= time '20:00' then raise exception 'Horario fuera de servicio.'; end if;

  select s.duration_minutes into v_duration
  from public.services s
  where s.id=p_service_id and s.active=true
    and exists (select 1 from public.provider_services ps where ps.service_id=p_service_id and ps.provider_id=p_provider_id and ps.active=true)
    and exists (select 1 from public.providers p where p.id=p_provider_id and p.active=true)
    and exists (
      select 1 from public.provider_working_hours wh
      where wh.provider_id=p_provider_id
        and wh.day_of_week=extract(dow from p_date)::smallint
        and wh.active=true
        and p_start_time>=wh.start_time
        and p_start_time+make_interval(mins=>s.duration_minutes)<=wh.end_time
    );

  if v_duration is null then raise exception 'Servicio o profesional no válido.'; end if;
  v_end:=p_start_time+make_interval(mins=>v_duration);
  if (extract(epoch from p_start_time)/60)+v_duration>20*60 then raise exception 'La cita termina después del cierre.'; end if;
  if length(trim(coalesce(p_customer_name,'')))<2 or length(trim(coalesce(p_phone,'')))<8 then raise exception 'Revisa tu nombre y teléfono.'; end if;

  insert into public.appointments(service_id,provider_id,customer_name,phone,appointment_date,start_time,end_time,notes,status)
  values(p_service_id,p_provider_id,trim(p_customer_name),trim(p_phone),p_date,p_start_time,v_end,nullif(trim(coalesce(p_notes,'')),''),'pending')
  returning id into v_id;
  return v_id;
exception when exclusion_violation then
  raise exception 'SLOT_TAKEN: Ese horario acaba de ocuparse. Elige otro.';
end;
$$;

revoke all on function public.request_appointment(uuid,uuid,date,time,text,text,text,boolean,text) from public;
grant execute on function public.request_appointment(uuid,uuid,date,time,text,text,text,boolean,text) to anon, authenticated;

create or replace function public.club_public_membership_status(p_phone text)
returns table(
  found boolean,
  plan_name text,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean
)
language plpgsql
stable
security definer
set search_path=public
as $$
declare
  v_phone text;
begin
  v_phone:=right(regexp_replace(coalesce(p_phone,''),'[^0-9]','','g'),10);
  if length(v_phone)<>10 then
    return query select false,null::text,null::timestamptz,null::timestamptz,false;
    return;
  end if;

  return query
  select true,pl.name,ms.starts_at,ms.ends_at,
    (ms.status='active' and now() between ms.starts_at and ms.ends_at) as is_active
  from public.club_members cm
  left join lateral (
    select m.* from public.club_memberships m
    where m.member_id=cm.id
    order by m.created_at desc
    limit 1
  ) ms on true
  left join public.club_plans pl on pl.id=ms.plan_id
  where right(regexp_replace(coalesce(cm.phone,''),'[^0-9]','','g'),10)=v_phone
  limit 1;

  if not found then
    return query select false,null::text,null::timestamptz,null::timestamptz,false;
  end if;
end;
$$;

revoke all on function public.club_public_membership_status(text) from public;
grant execute on function public.club_public_membership_status(text) to anon, authenticated;

notify pgrst,'reload schema';
