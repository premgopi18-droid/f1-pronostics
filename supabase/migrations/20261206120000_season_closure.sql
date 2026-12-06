-- Fin de saison automatique + push « champion de ligue » (#268).
--
-- season_closures : marqueur « saison clôturée ». Le cron de scoring déclenche le
-- calcul de fin de saison (WDC/WCC) dès la finalisation du dernier GP. Une fois la
-- ligne posée, il ne relance plus le calcul à chaque passage. L'appel manuel de
-- /api/scores/season reste possible pour forcer un recalcul.
--
-- league_champion_notifications : claim atomique du push « champion », une seule
-- fois par ligue et par saison (INSERT … ON CONFLICT DO NOTHING). Un recalcul ne
-- renvoie jamais le push, même si le champion change.
--
-- Écrites et lues uniquement par le cron (service_role) : RLS activée sans aucune
-- policy, et grants par défaut de Supabase retirés aux rôles applicatifs (#264).

create table if not exists public.season_closures (
  season    integer     primary key,
  closed_at timestamptz not null default now()
);

create table if not exists public.league_champion_notifications (
  league_id   uuid        not null references public.leagues(id) on delete cascade,
  season      integer     not null,
  notified_at timestamptz not null default now(),
  primary key (league_id, season)
);

alter table public.season_closures               enable row level security;
alter table public.league_champion_notifications enable row level security;

revoke all on public.season_closures, public.league_champion_notifications
  from public, anon, authenticated;
