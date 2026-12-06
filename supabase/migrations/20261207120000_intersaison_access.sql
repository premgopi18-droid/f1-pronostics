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

drop policy if exists "authenticated read season closures" on public.season_closures;
create policy "authenticated read season closures"
  on public.season_closures for select
  to authenticated
  using (true);

grant select on public.season_closures to authenticated;
