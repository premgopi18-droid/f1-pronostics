import { Badge } from '@/app/ui/badge'
import { TrophyCup } from '@/app/ui/trophy-cup'
import { formatNameList, t } from '@/lib/i18n'
import type { CurrentSeasonPreview, SeasonOutcome } from '@/lib/leagues/palmares'
import { MemberAvatar } from './palmares-ui'
import { SeasonPodium } from './season-podium'

const HERO_CARD_CLASS =
  'relative overflow-hidden rounded-2xl border border-gold/35 p-4 bg-[radial-gradient(120%_90%_at_85%_10%,var(--gold-soft),transparent_60%),linear-gradient(160deg,var(--surface-2),var(--card))]'

/** Largeur de la coupe dans la carte (px). */
const HERO_TROPHY_WIDTH = 84
/** Avatar du champion seul / de chaque co-champion (px). */
const SOLO_CHAMPION_AVATAR = 56
const SHARED_CHAMPION_AVATAR = 44
/** Avatars du top 3 dans le bandeau de la course au titre (px). */
const RACE_STRIP_AVATAR = 24

/** Champion(s) en titre : dernière saison terminée. */
export function ChampionHero({
  outcome,
  titles,
  currentUserId,
}: {
  outcome:       SeasonOutcome
  /** Titres du champion seul, toutes saisons ; null si titre partagé. */
  titles:        number | null
  currentUserId: string
}) {
  const { season, champions, runnerUp, margin } = outcome
  const isShared = champions.length > 1
  const leader = champions[0]
  const names = formatNameList(champions.map((champion) => champion.profile.pseudo))

  return (
    <div className={HERO_CARD_CLASS}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <Badge variant="gold">
            {isShared ? t('palmares.sharedBadge', { season }) : t('palmares.championBadge', { season })}
          </Badge>
          <div className="mt-3 flex items-center gap-3">
            <div className="flex shrink-0 -space-x-2">
              {champions.map((champion) => (
                <MemberAvatar
                  key={champion.user_id}
                  profile={champion.profile}
                  size={isShared ? SHARED_CHAMPION_AVATAR : SOLO_CHAMPION_AVATAR}
                  champion
                />
              ))}
            </div>
            <div className="min-w-0">
              <p className="font-display text-2xl font-black leading-tight text-foreground">{names}</p>
              {titles !== null && (
                <p className="text-xs text-text-secondary">
                  {titles === 1 ? t('palmares.firstTitle') : t('palmares.nthTitle', { count: titles })}
                </p>
              )}
            </div>
          </div>
        </div>
        <TrophyCup width={HERO_TROPHY_WIDTH} />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-1.5">
        <HeroStat value={String(leader.total)} label={t('palmares.statPoints')} />
        {runnerUp && margin !== null && (
          <HeroStat
            value={`+${margin}`}
            label={marginLabel(margin, runnerUp.user_id === currentUserId, runnerUp.profile.pseudo)}
          />
        )}
        <HeroStat value={String(leader.exact)} label={t('palmares.statExact')} />
      </dl>
    </div>
  )
}

/** « d'avance sur X » ; à égalité de points, le titre s'est joué aux positions exactes. */
function marginLabel(margin: number, isRunnerUpMe: boolean, runnerUpPseudo: string): string {
  if (margin === 0) {
    return isRunnerUpMe
      ? t('palmares.statTieBreakOverYou')
      : t('palmares.statTieBreakOver', { pseudo: runnerUpPseudo })
  }
  return isRunnerUpMe
    ? t('palmares.statMarginOverYou')
    : t('palmares.statMarginOver', { pseudo: runnerUpPseudo })
}

function HeroStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse rounded-xl border border-border bg-background/60 px-2.5 py-2">
      <dt className="truncate text-2xs text-text-secondary">{label}</dt>
      <dd className="font-numeric text-xl font-bold leading-none tabular-nums text-foreground">{value}</dd>
    </div>
  )
}

/** Aucune saison terminée : la course au premier titre. */
export function RunningHero({ preview }: { preview: CurrentSeasonPreview }) {
  return (
    <div className={HERO_CARD_CLASS}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <Badge variant="accent">{t('palmares.runningBadge', { season: preview.season })}</Badge>
          <p className="mt-3 font-display text-xl font-black leading-tight text-foreground">
            {preview.finalGpName
              ? t('palmares.firstTitleAt', { gp: preview.finalGpName })
              : t('palmares.firstTitleAtUnknown')}
          </p>
          <p className="mt-1 text-xs text-text-secondary">{remainingLabel(preview.remainingGps)}</p>
        </div>
        <TrophyCup width={HERO_TROPHY_WIDTH} className="opacity-45 grayscale" />
      </div>
      <div className="mt-4">
        <SeasonPodium standings={preview.podium} championIds={new Set()} compact label={t('palmares.provisionalPodium')} />
      </div>
    </div>
  )
}

/** Bandeau de la course au titre, sous le champion en titre. */
export function RaceStrip({ preview }: { preview: CurrentSeasonPreview }) {
  const leader = preview.podium[0]
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-foreground">
          {t('palmares.raceStrip', { season: preview.season })}
        </span>
        <span className="truncate text-xs text-text-secondary">
          {leader
            ? t('palmares.raceStripLeader', { pseudo: leader.profile.pseudo, points: leader.total })
            : remainingLabel(preview.remainingGps)}
        </span>
      </div>
      <div className="flex shrink-0 -space-x-1.5" aria-hidden>
        {preview.podium.map((standing) => (
          <MemberAvatar key={standing.user_id} profile={standing.profile} size={RACE_STRIP_AVATAR} />
        ))}
      </div>
    </div>
  )
}

function remainingLabel(remainingGps: number): string {
  if (remainingGps === 0) return t('palmares.remainingNone')
  if (remainingGps === 1) return t('palmares.remainingOne')
  return t('palmares.remainingMany', { count: remainingGps })
}
