alter table public.member_profiles add column match_id uuid not null default gen_random_uuid() unique;

create function public.taste_match_profiles(viewer uuid, category_filter text, nearby_ids text[], requested_match uuid default null)
returns table(match_id uuid, display_name text, evidence jsonb, favorites jsonb, picks jsonb)
language sql stable set search_path = ''
as $$
  with comparisons as (
    select other.user_id, item.category, item.provider_id, own.score own_score, other.score peer_score
    from public.ratings own
    join public.ratings other on other.item_id = own.item_id and other.user_id <> own.user_id
    join public.catalog_items item on item.id = own.item_id
    join public.member_profiles profile on profile.user_id = other.user_id and profile.discoverable
    where own.user_id = viewer
      and category_filter in ('overall','movies','food','songs')
      and (category_filter = 'overall' or item.category = category_filter)
      and (requested_match is null or profile.match_id = requested_match)
  ), stats as (
    select user_id, category, count(*) shared,
      count(*) filter (where (own_score > 0) = (peer_score > 0)) agreed,
      count(*) filter (where own_score = 2 and peer_score = 2) both_loved
    from comparisons
    group by user_id, category
    having count(*) >= 3
       and count(*) filter (where (own_score > 0) = (peer_score > 0)) * 4 >= count(*) * 3
  ), scored as (
    select *, (agreed + 0.25 * both_loved + 2) / (shared + 4) strength
    from stats
  ), ranked as (
    select user_id, avg(strength) strength, sum(shared) total_shared,
      jsonb_agg(jsonb_build_object('category', category, 'shared', shared, 'agreed', agreed, 'both_loved', both_loved)
        order by strength desc, shared desc, category) evidence
    from scored
    group by user_id
    order by strength desc, total_shared desc, user_id
    limit 8
  )
  select profile.match_id, profile.display_name, ranked.evidence,
    coalesce(shared_favorites.items, '[]'::jsonb), coalesce(unrated_picks.items, '[]'::jsonb)
  from ranked join public.member_profiles profile on profile.user_id = ranked.user_id and profile.discoverable
  left join lateral (
    select jsonb_agg(to_jsonb(f)) items from (
      select c.category, c.provider_id, (c.own_score = 2 and c.peer_score = 2) both_loved
      from comparisons c join scored s on s.user_id=c.user_id and s.category=c.category
      where c.user_id=ranked.user_id and c.own_score > 0 and c.peer_score > 0
      order by (c.own_score = 2 and c.peer_score = 2) desc, s.strength desc, c.provider_id
      limit 3
    ) f
  ) shared_favorites on true
  left join lateral (
    select jsonb_agg(to_jsonb(p)) items from (
      select i.category,i.provider_id
      from public.ratings r join public.catalog_items i on i.id=r.item_id
      join scored s on s.user_id=r.user_id and s.category=i.category
      where r.user_id=ranked.user_id and r.score=2
        and not exists(select 1 from public.ratings mine where mine.user_id=viewer and mine.item_id=r.item_id)
        and (i.category <> 'food' or i.provider_id=any(nearby_ids))
      order by s.strength desc,r.updated_at desc,i.provider_id
      limit 3
    ) p
  ) unrated_picks on true
  order by ranked.strength desc,ranked.total_shared desc,profile.match_id;
$$;
revoke execute on function public.taste_match_profiles(uuid,text,text[],uuid) from public, anon, authenticated;
grant execute on function public.taste_match_profiles(uuid,text,text[],uuid) to service_role;
