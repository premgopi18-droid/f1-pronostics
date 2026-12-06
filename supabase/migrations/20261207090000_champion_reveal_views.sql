-- Animation « révélation du champion » (#270) : mémoire « déjà vue ».
--
-- L'animation ne se joue qu'après la fin d'une saison, à deux moments indépendants,
-- chacun au plus une fois par membre et par saison : au clic sur le push champion
-- (trigger 'push') et à la première entrée sur le palmarès depuis l'app
-- (trigger 'palmares'). Mémorisé côté serveur pour rester juste d'un appareil à
-- l'autre. Le trigger 'palmares' éteint aussi la pastille « Nouveau » de la carte.

create table if not exists public.champion_reveal_views (
  user_id   uuid        not null references public.profiles(id) on delete cascade,
  league_id uuid        not null references public.leagues(id) on delete cascade,
  season    integer     not null,
  trigger   text        not null check (trigger in ('push', 'palmares')),
  seen_at   timestamptz not null default now(),
  primary key (user_id, league_id, season, trigger)
);

alter table public.champion_reveal_views enable row level security;

-- Lecture : chacun ses propres lignes.
drop policy if exists "own reveal views read" on public.champion_reveal_views;
create policy "own reveal views read"
  on public.champion_reveal_views for select
  using ((select auth.uid()) = user_id);

-- Écriture via la Server Action (service_role, après contrôles) : grants retirés (#264).
revoke all on public.champion_reveal_views from public, anon;
revoke insert, update, delete, truncate on public.champion_reveal_views from authenticated;
grant select on public.champion_reveal_views to authenticated;
