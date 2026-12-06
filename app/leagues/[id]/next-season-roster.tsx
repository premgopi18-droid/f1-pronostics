import { UserAvatar } from '@/app/components/user-avatar'
import { formatNameList, t } from '@/lib/i18n'
import type { ProfileSummary } from '@/lib/leagues/standings'

/** Avatars de la rangée d'inscrits (px). */
const ROSTER_AVATAR_SIZE = 26

export interface NextSeasonHolder {
  userId:  string
  profile: ProfileSummary
  /** Arrive en N+1 (pas membre de la saison qui vient de finir). */
  isNew:   boolean
}

/**
 * Intersaison (#272) : qui joue la saison suivante. Les membres de la saison
 * terminée seront reconduits le 1er janvier ; les nouveaux venus y sont déjà inscrits.
 */
export function NextSeasonRoster({
  nextSeason,
  holders,
}: {
  nextSeason: number
  holders:    readonly NextSeasonHolder[]
}) {
  const newcomers = holders.filter((holder) => holder.isNew).map((holder) => holder.profile.pseudo)
  let newcomersText = ''
  if (newcomers.length === 1) newcomersText = t('leagueDetail.nextRosterNewcomersOne', { names: formatNameList(newcomers) })
  if (newcomers.length > 1) newcomersText = t('leagueDetail.nextRosterNewcomersMany', { names: formatNameList(newcomers) })

  return (
    <section aria-labelledby="next-roster-heading">
      <h2 id="next-roster-heading" className="mb-3 text-2xs font-semibold uppercase tracking-widest text-primary-text">
        {t('leagueDetail.nextRosterTitle', { season: nextSeason })}
      </h2>
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
        <div className="flex shrink-0 -space-x-1.5" aria-hidden>
          {holders.map((holder) => (
            <UserAvatar
              key={holder.userId}
              avatarKey={holder.profile.avatarKey}
              avatarUrl={holder.profile.avatarUrl}
              size={ROSTER_AVATAR_SIZE}
            />
          ))}
        </div>
        <p className="min-w-0 text-sm text-text-secondary">
          <span className="font-semibold text-foreground">
            {holders.length === 1
              ? t('leagueDetail.nextRosterCountOne')
              : t('leagueDetail.nextRosterCountMany', { count: holders.length })}
          </span>
          {newcomersText && <> {newcomersText}</>}
          <span className="block text-xs text-text-muted">
            {t('leagueDetail.nextRosterCarryOver', { season: nextSeason - 1 })}
          </span>
        </p>
      </div>
    </section>
  )
}
