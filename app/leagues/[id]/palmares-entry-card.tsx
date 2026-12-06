import Link from 'next/link'
import { ChevronRight, Trophy } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatNameList, t } from '@/lib/i18n'
import { palmaresPath } from '@/lib/leagues/champions'
import type { PalmaresEntrySummary } from '@/lib/leagues/palmares-entry'

/** Taille de l'icône coupe (px). */
const TROPHY_ICON_SIZE = 20
/** Taille du chevron (px). */
const CHEVRON_ICON_SIZE = 18

/**
 * Carte d'accès au palmarès, sous le classement de la page ligue (#269).
 * Trois états : aucune saison terminée (discrète), saison qui vient de se terminer
 * (dorée + « Nouveau »), champion en titre (discrète).
 */
export function PalmaresEntryCard({ leagueId, summary }: { leagueId: string; summary: PalmaresEntrySummary }) {
  const { latest } = summary
  const isHighlighted = latest !== null && summary.justEnded

  let title: string
  let subtitle: string
  if (latest === null) {
    title    = t('palmares.entryEmptyTitle')
    subtitle = t('palmares.entryEmptySub')
  } else if (isHighlighted) {
    title    = t('palmares.entryJustEndedTitle', { season: latest.season })
    subtitle = t('palmares.entryJustEndedSub')
  } else {
    const champions = formatNameList(latest.championPseudos)
    title    = summary.closedSeasons === 1
      ? t('palmares.entryTitledTitleOne')
      : t('palmares.entryTitledTitleMany', { count: summary.closedSeasons })
    subtitle = latest.titles !== null && latest.titles > 1
      ? t('palmares.entryTitledSubTitles', { champions, season: latest.season, titles: latest.titles })
      : t('palmares.entryTitledSub', { champions, season: latest.season })
  }

  return (
    <Link
      href={palmaresPath(leagueId)}
      className={cn(
        'flex items-center gap-3 rounded-2xl border px-4 py-3 pressable focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        isHighlighted
          ? 'border-gold/40 bg-[radial-gradient(120%_140%_at_100%_0%,var(--gold-soft),transparent_60%),linear-gradient(160deg,var(--surface-2),var(--card))]'
          : 'border-border bg-card hover:bg-secondary/40',
      )}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold" aria-hidden>
        <Trophy size={TROPHY_ICON_SIZE} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-foreground">{title}</span>
        <span className="truncate text-xs text-text-secondary">{subtitle}</span>
      </span>
      {isHighlighted && (
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full rounded-full bg-gold opacity-75 motion-safe:animate-ping" aria-hidden />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-gold" aria-hidden />
          <span className="sr-only">{t('palmares.entryNew')}</span>
        </span>
      )}
      <ChevronRight size={CHEVRON_ICON_SIZE} className="shrink-0 text-text-muted" aria-hidden />
    </Link>
  )
}
