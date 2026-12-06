import { t } from '@/lib/i18n'
import type { LeagueRecord } from '@/lib/leagues/palmares'
import { MemberAvatar } from './palmares-ui'

/** Avatar du détenteur d'un record (px). */
const HOLDER_AVATAR = 18

/** Records de la ligue, toutes saisons confondues. */
export function RecordsGrid({ records }: { records: readonly LeagueRecord[] }) {
  if (records.length === 0) {
    return <p className="rounded-2xl border border-border bg-card p-4 text-sm text-text-secondary">{t('palmares.recordsEmpty')}</p>
  }
  return (
    <ul className="grid grid-cols-2 gap-2">
      {records.map((record) => (
        <li key={record.kind} className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border bg-card p-3">
          <span className="text-xs leading-tight text-text-secondary">{t(`palmares.records.${record.kind}`)}</span>
          <span className="font-numeric text-2xl font-bold leading-none tabular-nums text-foreground">
            {record.value}
            {recordUnit(record) && <span className="ml-1 text-sm font-semibold text-text-secondary">{recordUnit(record)}</span>}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-foreground">
            <MemberAvatar profile={record.profile} size={HOLDER_AVATAR} />
            <span className="truncate">{record.profile.pseudo}</span>
          </span>
          <span className="truncate text-2xs text-text-muted">{recordContext(record)}</span>
        </li>
      ))}
    </ul>
  )
}

function recordUnit(record: LeagueRecord): string | null {
  switch (record.kind) {
    case 'longestWinStreak':  return t('palmares.streakUnit')
    case 'mostExactInSeason': return null
    default:                  return t('palmares.pointsUnit')
  }
}

function recordContext(record: LeagueRecord): string {
  if (record.kind === 'longestWinStreak' && record.gpName && record.gpEndName) {
    return t('palmares.recordContextStreak', { from: record.gpName, to: record.gpEndName, season: record.season })
  }
  if (record.gpName) return t('palmares.recordContextGp', { gp: record.gpName, season: record.season })
  return t('palmares.recordContextSeason', { season: record.season })
}
