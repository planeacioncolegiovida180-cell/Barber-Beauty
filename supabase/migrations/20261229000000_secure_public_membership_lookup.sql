-- Secure public membership status lookup with a private random code + registered phone.
alter table public.club_members
  add column if not exists public_lookup_code text
  default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));

update public.club_members
set public_lookup_code=upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))
where public_lookup_code is null or btrim(public_lookup_code)='';

alter table public.club_members alter column public_lookup_code set not null;

create unique index if not exists club_members_public_lookup_code_uidx
  on public.club_members(public_lookup_code);

create or replace function public.club_public_membership_status_v2(
  p_lookup_code text,
  p_phone text
)
returns table(found boolean, plan_name text, starts_at timestamptz, ends_at timestamptz, is_active boolean)
language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_phone text;
  v_code text;
begin
  v_phone := right(regexp_replace(coalesce(p_phone,''),'[^0-9]','','g'),10);
  v_code := upper(trim(coalesce(p_lookup_code,'')));
  if length(v_phone) <> 10 or v_code !~ '^[A-F0-9]{8}$' then
    return query select false,null::text,null::timestamptz,null::timestamptz,false;
    return;
  end if;
  return query
  select true,pl.name,ms.starts_at,ms.ends_at,
    (ms.status='active' and now() between ms.starts_at and ms.ends_at)
  from public.club_members cm
  left join lateral (
    select m.* from public.club_memberships m
    where m.member_id=cm.id order by m.created_at desc limit 1
  ) ms on true
  left join public.club_plans pl on pl.id=ms.plan_id
  where upper(cm.public_lookup_code)=v_code
    and right(regexp_replace(coalesce(cm.phone,''),'[^0-9]','','g'),10)=v_phone
  limit 1;
  if not found then
    return query select false,null::text,null::timestamptz,null::timestamptz,false;
  end if;
end;
$function$;

revoke all on function public.club_public_membership_status(text) from public,anon,authenticated;
revoke all on function public.club_public_membership_status_v2(text,text) from public;
grant execute on function public.club_public_membership_status_v2(text,text) to anon,authenticated;
