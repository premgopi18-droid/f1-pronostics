'use client'

import { useState } from 'react'
import { t } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { MIN_PICKS_FOR_PROFITABILITY } from '@/lib/leagues/personal-stats'
import type { PersonalStatsPeriodView, RivalView, StatCardView } from '@/lib/leagues/personal-stats-view'
import { MemberAvatar, PalmaresSection } from './palmares-ui'

// « Mes stats » du palmarès (#280) : tout est calculé côté serveur pour chaque
// période, ce composant ne fait que basculer de l'une à l'autre.

/** Le sélecteur n'apparaît qu'à partir de deux saisons jouées (+ « Toutes »). */
const MIN_PERIODS_FOR_SELECTOR = 3
/** Avatar d'un rival (px). */
const RIVAL_AVATAR = 26
const HEADING_ID = 'my-stats-heading'

export function PersonalStats({ periods }: { periods: readonly PersonalStatsPeriodView[] }) {
  const [selectedKey, setSelectedKey] = useState(periods[0]?.key)
  const selected = periods.find((period) => period.key === selectedKey) ?? periods[0]
  if (!selected) return null
  const { view } = selected
  const hasData = Object.values(view).some((stat) => stat !== null)

  const selector = periods.length >= MIN_PERIODS_FOR_SELECTOR && (
    // Défile horizontalement quand les saisons s'accumulent (jamais de débordement de l'écran).
    <div role="group" aria-label={t('palmares.myStats.periodsLabel')} className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-card p-0.5">
      {periods.map((period) => (
        <button
          key={period.key}
          type="button"
          aria-pressed={period.key === selected.key}
          onClick={() => setSelectedKey(period.key)}
          className={cn(
            'min-h-8 shrink-0 rounded-lg px-2.5 text-xs font-semibold tabular-nums text-text-secondary transition-colors',
            period.key === selected.key && 'bg-primary text-primary-foreground',
          )}
        >
          {period.label}
        </button>
      ))}
    </div>
  )

  return (
    <PalmaresSection id={HEADING_ID} title={t('palmares.myStats.title')} action={selector || undefined}>
      {!hasData ? (
        <p className="rounded-2xl border border-border bg-card p-4 text-sm text-text-secondary">{t('palmares.myStats.emptyAll')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {view.bestGp && (
            <div className="rounded-2xl border border-gold/35 bg-gradient-to-br from-surface-2 to-card p-4">
              <p className="text-xs text-text-secondary">{t('palmares.myStats.bestGp')}</p>
              <p className="mt-0.5 flex items-baseline gap-2">
                <span className="min-w-0 truncate font-display text-xl font-black leading-tight text-foreground">{view.bestGp.title}</span>
                <span className="ml-auto shrink-0 font-numeric text-3xl font-bold leading-none tabular-nums text-gold">
                  {view.bestGp.points}
                  <span className="ml-1 text-sm font-semibold">{t('palmares.pointsUnit')}</span>
                </span>
              </p>
              {view.bestGp.detail && <p className="mt-1 text-xs text-text-muted">{view.bestGp.detail}</p>}
            </div>
          )}

          {view.exactPositions && (
            // Grille plutôt que flex : l'ordre de lecture reste libellé → nombre → taux.
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-2xl border border-border bg-card p-3">
              <p className="flex items-center gap-1.5 text-xs text-text-secondary">
                <span aria-hidden className="font-bold text-success">●</span>
                {t('palmares.myStats.exactPositions')}
              </p>
              <p className="col-start-2 row-span-2 row-start-1 font-numeric text-2xl font-bold leading-none tabular-nums text-foreground">
                {view.exactPositions.count}
              </p>
              <p className="text-2xs leading-snug text-text-muted">{view.exactPositions.detail}</p>
            </div>
          )}

          <ul className="grid grid-cols-2 gap-2">
            <StatCard label={t('palmares.myStats.bestDriver')} card={view.bestDriver} />
            <StatCard label={t('palmares.myStats.bestTeam')} card={view.bestTeam} />
            <StatCard label={t('palmares.myStats.worstDriver')} card={view.worstDriver} low />
            <StatCard label={t('palmares.myStats.worstTeam')} card={view.worstTeam} low />
          </ul>

          <ul className="grid grid-cols-2 gap-2">
            <RivalCard kind="enemy" rival={view.enemy} />
            <RivalCard kind="adversary" rival={view.adversary} />
          </ul>
        </div>
      )}
      <p className="mt-2.5 px-0.5 text-2xs text-text-muted">{selected.note}</p>
    </PalmaresSection>
  )
}

function StatCard({ label, card, low = false }: { label: string; card: StatCardView | null; low?: boolean }) {
  return (
    <li className="flex min-w-0 flex-col gap-1 rounded-2xl border border-border bg-card p-3">
      <span className="text-xs leading-tight text-text-secondary">{label}</span>
      {card ? (
        <>
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-foreground">
            <span aria-hidden className="h-4 w-1 shrink-0 rounded-sm" style={{ backgroundColor: card.color }} />
            <span className="truncate">{card.name}</span>
          </span>
          <span className={cn('font-numeric text-2xl font-bold leading-none tabular-nums', low ? 'text-destructive' : 'text-foreground')}>
            {card.value}
            <span className="ml-1 text-xs font-semibold text-text-secondary">{card.unit}</span>
          </span>
          {card.detail && <span className="text-2xs leading-snug text-text-muted">{card.detail}</span>}
        </>
      ) : (
        <span className="text-xs text-text-muted">
          {low ? t('palmares.myStats.emptyWorst', { count: MIN_PICKS_FOR_PROFITABILITY }) : t('palmares.myStats.empty')}
        </span>
      )}
    </li>
  )
}

function RivalCard({ kind, rival }: { kind: 'enemy' | 'adversary'; rival: RivalView | null }) {
  const enemy = kind === 'enemy'
  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border bg-gradient-to-br to-card p-3',
        enemy ? 'from-destructive-soft' : 'from-success-soft',
      )}
    >
      <span className="text-xs text-text-secondary">{t(enemy ? 'palmares.myStats.enemy' : 'palmares.myStats.adversary')}</span>
      {rival ? (
        <>
          <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-foreground">
            <MemberAvatar profile={rival.profile} size={RIVAL_AVATAR} />
            <span className="truncate">{rival.profile.pseudo}</span>
          </span>
          <span className={cn('font-numeric text-2xl font-bold leading-none tabular-nums', enemy ? 'text-destructive' : 'text-success')}>
            <span aria-hidden>
              {enemy ? '−' : '+'}{rival.points}
              <span className="ml-1 text-xs font-semibold text-text-secondary">{t('palmares.pointsUnit')}</span>
            </span>
            <span className="sr-only">
              {t(enemy ? 'palmares.myStats.lostPoints' : 'palmares.myStats.wonPoints', { points: rival.points })}
            </span>
          </span>
          <span className="text-2xs leading-snug text-text-muted">{rival.detail}</span>
        </>
      ) : (
        <span className="text-xs text-text-muted">{t(enemy ? 'palmares.myStats.enemyEmpty' : 'palmares.myStats.adversaryEmpty')}</span>
      )}
    </li>
  )
}
