create table public.musicbrainz_gate (
  singleton boolean primary key default true check (singleton),
  next_at timestamptz not null default '-infinity',
  permit_id uuid
);
insert into public.musicbrainz_gate default values;

create table public.musicbrainz_search_cache (
  query_key text primary key,
  results jsonb not null,
  expires_at timestamptz not null
);

create table public.musicbrainz_recordings (
  provider_id text primary key,
  title text not null,
  artist text not null
);

alter table public.musicbrainz_gate enable row level security;
alter table public.musicbrainz_search_cache enable row level security;
alter table public.musicbrainz_recordings enable row level security;

revoke all on public.musicbrainz_gate, public.musicbrainz_search_cache,
  public.musicbrainz_recordings from public, anon, authenticated;
grant select, update on public.musicbrainz_gate to service_role;
grant select, insert, update, delete on public.musicbrainz_search_cache to service_role;
grant select, insert, update on public.musicbrainz_recordings to service_role;

create function public.take_musicbrainz_permit()
returns uuid
language sql
set search_path = ''
as $$
  with permit as (
    update public.musicbrainz_gate
    set next_at = clock_timestamp() + interval '20 seconds',
        permit_id = gen_random_uuid()
    where singleton and next_at <= clock_timestamp()
    returning permit_id
  )
  select permit.permit_id from permit;
$$;
revoke execute on function public.take_musicbrainz_permit() from public, anon, authenticated;
grant execute on function public.take_musicbrainz_permit() to service_role;

create function public.finish_musicbrainz_permit(held_permit uuid)
returns void
language sql
set search_path = ''
as $$
  update public.musicbrainz_gate
  set next_at = clock_timestamp() + interval '1100 milliseconds', permit_id = null
  where singleton and permit_id = held_permit;
$$;
revoke execute on function public.finish_musicbrainz_permit(uuid) from public, anon, authenticated;
grant execute on function public.finish_musicbrainz_permit(uuid) to service_role;


create function public.kindred_recommendations(
  requested_category text,
  nearby_provider_ids text[] default '{}'
)
returns table (
  provider_id text,
  overlap_count bigint,
  agreement_count bigint,
  loved boolean
)
language sql stable security definer
set search_path = ''
as $$
  with own as (
    select r.item_id, r.score
    from public.ratings r
    join public.catalog_items i on i.id = r.item_id
    where r.user_id = (select auth.uid()) and i.category = requested_category
  ),
  peers as (
    select r.user_id, count(*) as overlap,
      count(*) filter (where (r.score > 0) = (o.score > 0)) as agreement
    from own o
    join public.ratings r on r.item_id = o.item_id
    where r.user_id <> (select auth.uid())
    group by r.user_id
    having count(*) >= 3
      and count(*) filter (where (r.score > 0) = (o.score > 0)) * 4 >= count(*) * 3
  ),
  ranked as (
    select i.provider_id, p.overlap, p.agreement, (r.score = 2) as loved,
      row_number() over (
        partition by i.id
        order by r.score desc, p.agreement::numeric / p.overlap desc,
          p.overlap desc, p.agreement desc
      ) as position
    from peers p
    join public.ratings r on r.user_id = p.user_id and r.score > 0
    join public.catalog_items i on i.id = r.item_id and i.category = requested_category
    where not exists (select 1 from own o where o.item_id = r.item_id)
      and (requested_category <> 'food' or i.provider_id = any(nearby_provider_ids))
  )
  select r.provider_id, r.overlap, r.agreement, r.loved
  from ranked r
  where r.position = 1
  order by r.loved desc, r.agreement::numeric / r.overlap desc, r.overlap desc, r.provider_id
  limit 8;
$$;
revoke execute on function public.kindred_recommendations(text, text[]) from public, anon, service_role;
grant execute on function public.kindred_recommendations(text, text[]) to authenticated;
