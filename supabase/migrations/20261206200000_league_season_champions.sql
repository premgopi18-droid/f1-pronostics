-- Palmarès (#269) : champion(s) de chaque ligue pour chaque saison terminée.
--
-- Écrit par la clôture de saison (lib/season/close-season.ts, service_role), à
-- partir du même classement que le push champion (#268). Une ligne par champion :
-- plusieurs lignes pour une même ligue et une même saison = co-champions. Un
-- recalcul (/api/scores/season) remplace les lignes de la saison.
--
-- Sert à la carte « Palmarès » de la page ligue (champion en titre, nombre de
-- titres) sans recalculer les classements de toutes les saisons à chaque affichage.

create table if not exists public.league_season_champions (
  league_id uuid    not null references public.leagues(id) on delete cascade,
  season    integer not null,
  user_id   uuid    not null references public.profiles(id) on delete cascade,
  primary key (league_id, season, user_id)
);

alter table public.league_season_champions enable row level security;

-- Lecture : les membres de la ligue, comme scores et season_scores.
drop policy if exists "league members read champions" on public.league_season_champions;
create policy "league members read champions"
  on public.league_season_champions for select
  using (public.is_member_of_league(league_id));

-- Écriture réservée au cron (service_role) : grants par défaut retirés (#264).
revoke all on public.league_season_champions from public, anon;
revoke insert, update, delete, truncate on public.league_season_champions from authenticated;
grant select on public.league_season_champions to authenticated;
