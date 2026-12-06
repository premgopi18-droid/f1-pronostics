-- Intersaison (#272) — accès en lecture nécessaires entre deux saisons.
--
-- 1. Profils lisibles d'une saison à l'autre dans une même ligue : un nouveau venu
--    inscrit en N+1 doit voir les pseudos et avatars du classement final N et du
--    palmarès, et un membre doit voir les anciens membres non reconduits.
--    Nouveau helper DÉDIÉ aux profils. `shared_league` (même saison) reste
--    intact : les policies de lecture des pronos verrouillés l'utilisent aussi,
--    l'élargir exposerait des pronos d'une autre saison.
--
-- 2. `season_closures` lisible par les connectés : l'app doit savoir que la
--    saison courante est clôturée (intersaison) pour inscrire un nouveau venu en
--    N+1 et afficher la ligue « en préparation ». Donnée publique (une ligne par
--    saison, aucune donnée joueur).

create or replace function public.shares_league_any_season(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.league_members lm1
    join public.league_members lm2 on lm1.league_id = lm2.league_id
    where lm1.user_id = auth.uid()
      and lm2.user_id = other_user_id
  );
$$;

-- Helper RLS : `authenticated` doit pouvoir l'exécuter (évalué dans la policy),
-- `anon` jamais (#178).
revoke execute on function public.shares_league_any_season(uuid) from public, anon;
grant execute on function public.shares_league_any_season(uuid) to authenticated;

drop policy if exists "own or league members see bio" on public.profiles;
create policy "own or league members see bio" on public.profiles
  for select using (
    ((select auth.uid()) = id)
    or public.shares_league_any_season(id)
  );

-- 3. Plafond de membres pendant l'intersaison, garanti en base. Avant : le trigger
--    ne comptait que les lignes de la saison insérée. Un nouveau venu inscrit en
--    N+1 pendant que N est clôturée ne voyait donc pas les membres de N (reconduits
--    au 1er janvier) : la ligue pouvait dépasser son plafond, et la reconduction
--    échouer. Désormais :
--    - verrou sur la ligue (`for update`) : deux adhésions simultanées ne peuvent
--      plus toutes deux passer sur la dernière place ;
--    - pendant l'intersaison (saison précédente clôturée, reconduction pas encore
--      faite), on compte les joueurs DISTINCTS de N et N+1 ; après la
--      reconduction, seuls ceux de N+1 (les membres qui n'ont pas continué ne
--      prennent plus de place) ;
--    - le joueur inséré est exclu du compte : reconduire un membre de N (déjà
--      compté) ne bloque jamais sur sa propre place.
--
--    `season_rollovers` : marqueur « reconduction faite pour cette saison », posé
--    par la bascule du 1er janvier (#272, partie 2). Créé ici pour que le trigger
--    sache distinguer l'intersaison de la saison lancée.
create table if not exists public.season_rollovers (
  season      integer     primary key,
  rolled_at   timestamptz not null default now()
);
alter table public.season_rollovers enable row level security;
revoke all on public.season_rollovers from public, anon, authenticated;

create or replace function public.enforce_max_members()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  current_count integer;
  max_allowed   integer;
  in_intersaison boolean;
begin
  select max_members into max_allowed
  from public.leagues where id = new.league_id
  for update;

  select exists (select 1 from public.season_closures  where season = new.season - 1)
     and not exists (select 1 from public.season_rollovers where season = new.season)
  into in_intersaison;

  select count(distinct user_id) into current_count
  from public.league_members
  where league_id = new.league_id
    and user_id <> new.user_id
    and (season = new.season or (in_intersaison and season = new.season - 1));

  if current_count >= max_allowed then
    raise exception 'La ligue est pleine (max % membres).', max_allowed;
  end if;
  return new;
end;
$$;

drop policy if exists "authenticated read season closures" on public.season_closures;
create policy "authenticated read season closures"
  on public.season_closures for select
  to authenticated
  using (true);

grant select on public.season_closures to authenticated;
