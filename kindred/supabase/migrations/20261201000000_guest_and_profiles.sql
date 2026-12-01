create table public.member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  discoverable boolean not null default false
);
alter table public.member_profiles enable row level security;
revoke all on public.member_profiles from public, anon, authenticated;
grant select, insert, update on public.member_profiles to authenticated, service_role;
create policy "Members manage their profile"
  on public.member_profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.register_kindred_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare nickname text := lower(new.raw_user_meta_data->>'username');
begin
  if nickname ~ '^[a-z0-9_]{3,24}$' and new.raw_app_meta_data->>'provider' = 'email' then
    insert into public.member_profiles(user_id, username, display_name)
      values(new.id, nickname, nickname);
  end if;
  return new;
end
$$;
revoke execute on function public.register_kindred_profile() from public, anon, authenticated;
create trigger register_kindred_profile after insert on auth.users
  for each row execute function public.register_kindred_profile();

create table public.kindred_funnel_events (
  visit_id uuid not null,
  category text not null check (category in ('movies','food','songs')),
  event text not null check (event in ('rating_started','three_completed','recommendation_viewed','ratings_saved')),
  day date not null default current_date,
  primary key (visit_id, category, event)
);
alter table public.kindred_funnel_events enable row level security;
revoke all on public.kindred_funnel_events from public, anon, authenticated;
grant select, insert on public.kindred_funnel_events to service_role;

create view public.kindred_funnel_summary with (security_invoker = true) as
select category, count(*) filter(where started) as started,
  count(*) filter(where started and completed) as completed,
  count(*) filter(where started and viewed) as viewed,
  count(*) filter(where started and saved) as saved,
  round(100.0 * count(*) filter(where started and viewed) /
    nullif(count(*) filter(where started),0), 1) as recommendation_percentage
from (
  select visit_id, category, bool_or(event='rating_started') as started,
    bool_or(event='three_completed') as completed, bool_or(event='recommendation_viewed') as viewed,
    bool_or(event='ratings_saved') as saved
  from public.kindred_funnel_events group by visit_id, category
) visits group by category;
revoke all on public.kindred_funnel_summary from public, anon, authenticated;
grant select on public.kindred_funnel_summary to service_role;

grant insert on public.ratings to service_role;

create function public.import_kindred_ratings(member_id uuid, selected_items jsonb)
returns integer
language sql set search_path = ''
as $$
  with incoming as (
    select * from jsonb_to_recordset(selected_items)
      as i(category text, provider text, provider_id text, score smallint)
  ), catalog as (
    insert into public.catalog_items(category, provider, provider_id)
      select category, provider, provider_id from incoming
      on conflict(category, provider, provider_id) do update set provider_id=excluded.provider_id
      returning id, category, provider, provider_id
  ), inserted as (
    insert into public.ratings(user_id,item_id,score)
      select member_id,c.id,i.score from incoming i
      join catalog c using(category,provider,provider_id)
      on conflict(user_id,item_id) do nothing
      returning 1
  )
  select count(*)::integer from inserted;
$$;
revoke execute on function public.import_kindred_ratings(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.import_kindred_ratings(uuid,jsonb) to service_role;

create function public.guest_taste_picks(requested_category text, draft jsonb, nearby_ids text[])
returns table(provider_id text, shared bigint, agreed bigint)
language sql stable set search_path=''
as $$
  with own as (
    select i.id, d.score from jsonb_to_recordset(draft) as d(provider_id text, score smallint)
    join public.catalog_items i on i.category=requested_category and i.provider_id=d.provider_id
  ), peers as (
    select r.user_id, count(*) shared,
      count(*) filter(where (r.score>0)=(o.score>0)) agreed
    from own o join public.ratings r on r.item_id=o.id
    group by r.user_id
    having count(*)>=3 and count(*) filter(where (r.score>0)=(o.score>0))*4>=count(*)*3
  ), ranked as (
    select i.provider_id,p.shared,p.agreed,r.score,
      row_number() over(partition by i.id order by r.score desc,p.agreed::numeric/p.shared desc,p.shared desc) as rank
    from peers p join public.ratings r on r.user_id=p.user_id and r.score>0
    join public.catalog_items i on i.id=r.item_id and i.category=requested_category
    where not exists(select 1 from own o where o.id=i.id)
      and (requested_category<>'food' or i.provider_id=any(nearby_ids))
  )
  select r.provider_id,r.shared,r.agreed from ranked r where r.rank=1
  order by r.score desc,r.agreed::numeric/r.shared desc,r.shared desc,r.provider_id limit 5;
$$;
revoke execute on function public.guest_taste_picks(text,jsonb,text[]) from public, anon, authenticated;
grant execute on function public.guest_taste_picks(text,jsonb,text[]) to service_role;
grant select on public.ratings to service_role;

create function public.discover_taste_members(requested_category text)
returns table(display_name text, shared bigint, agreed bigint)
language sql stable security definer set search_path=''
as $$
  with mine as (
    select r.item_id,r.score from public.ratings r join public.catalog_items i on i.id=r.item_id
    where r.user_id=(select auth.uid()) and i.category=requested_category
  ), peers as (
    select r.user_id,count(*) shared,count(*) filter(where (r.score>0)=(m.score>0)) agreed
    from mine m join public.ratings r on r.item_id=m.item_id
    where r.user_id<>(select auth.uid())
    group by r.user_id
    having count(*)>=3 and count(*) filter(where (r.score>0)=(m.score>0))*4>=count(*)*3
  )
  select p.display_name,t.shared,t.agreed from peers t
  join public.member_profiles p on p.user_id=t.user_id and p.discoverable
  order by t.agreed::numeric/t.shared desc,t.shared desc,p.display_name limit 10;
$$;
revoke execute on function public.discover_taste_members(text) from public, anon, service_role;
grant execute on function public.discover_taste_members(text) to authenticated;

create function public.discover_draft_members(requested_category text, member_id uuid, draft jsonb)
returns table(display_name text, shared bigint, agreed bigint)
language sql stable set search_path=''
as $$
  with own as (
    select i.id, d.score from jsonb_to_recordset(draft) as d(provider_id text, score smallint)
    join public.catalog_items i on i.category=requested_category and i.provider_id=d.provider_id
  ), peers as (
    select r.user_id,count(*) shared,count(*) filter(where (r.score>0)=(o.score>0)) agreed
    from own o join public.ratings r on r.item_id=o.id
    where r.user_id<>member_id
    group by r.user_id
    having count(*)>=3 and count(*) filter(where (r.score>0)=(o.score>0))*4>=count(*)*3
  )
  select p.display_name,t.shared,t.agreed from peers t
  join public.member_profiles p on p.user_id=t.user_id and p.discoverable
  order by t.agreed::numeric/t.shared desc,t.shared desc,p.display_name limit 10;
$$;
revoke execute on function public.discover_draft_members(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.discover_draft_members(text,uuid,jsonb) to service_role;
