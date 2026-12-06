'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/app/ui/button'
import { TrophyCup } from '@/app/ui/trophy-cup'
import { cn } from '@/lib/utils'
import { t } from '@/lib/i18n'
import { usePrefersReducedMotion } from '@/lib/hooks/use-prefers-reduced-motion'
import { DEFAULT_HELMET, getHelmet } from '@/lib/profile/avatars'
import {
  REVEAL_TIMELINE,
  countUpValue,
  lampOnDelays,
  type RevealCopy,
  type RevealTrigger,
} from '@/lib/leagues/champion-reveal'
import type { Standing } from '@/lib/leagues/standings'
import { markChampionRevealSeen } from '@/app/actions/champion-reveal'
import { MemberAvatar } from './palmares-ui'

// Animation « révélation du champion » (#270) : feux de départ qui s'allument puis
// s'éteignent, puis coupe, champion, compteur de points et confettis. Plein écran
// par-dessus le palmarès ; « Voir le palmarès » le referme.

type Stage = 'lights' | 'out' | 'reveal'

/** Tailles (px) : coupe, avatar du champion seul / de chaque co-champion, poursuivants. */
const TROPHY_WIDTH = 120
const SOLO_AVATAR = 92
const SHARED_AVATAR = 72
const CHASER_AVATAR = 28

// ── Confettis : générés une fois, de façon déterministe (même rendu serveur et client) ──
const CONFETTI_COUNT = 60
const CONFETTI_SEED = 7
const CONFETTI_MAX_DRIFT_PX = 240
const CONFETTI_MAX_SPIN_DEG = 1440
const CONFETTI_MIN_DURATION_S = 2.2
const CONFETTI_DURATION_SPREAD_S = 1.8
const CONFETTI_MAX_DELAY_S = 0.5
/** Part des confettis en bandeau large (sinon en languette). */
const CONFETTI_WIDE_SHARE = 0.3
/** Couleurs : tokens, plus la couleur du casque du champion (index `null`). */
const CONFETTI_COLOR_CLASSES = ['bg-gold', 'bg-foreground', 'bg-silver', null] as const

interface ConfettiPiece {
  leftPercent: number
  driftPx:     number
  spinDeg:     number
  durationS:   number
  delayS:      number
  wide:        boolean
  colorClass:  (typeof CONFETTI_COLOR_CLASSES)[number]
}

function buildConfetti(): ConfettiPiece[] {
  let state = CONFETTI_SEED
  // Générateur congruentiel (Park–Miller) : pseudo-aléatoire reproductible.
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  return Array.from({ length: CONFETTI_COUNT }, () => ({
    leftPercent: random() * 100,
    driftPx:     (random() - 0.5) * CONFETTI_MAX_DRIFT_PX,
    spinDeg:     (random() - 0.5) * CONFETTI_MAX_SPIN_DEG,
    durationS:   CONFETTI_MIN_DURATION_S + random() * CONFETTI_DURATION_SPREAD_S,
    delayS:      random() * CONFETTI_MAX_DELAY_S,
    wide:        random() < CONFETTI_WIDE_SHARE,
    colorClass:  CONFETTI_COLOR_CLASSES[Math.floor(random() * CONFETTI_COLOR_CLASSES.length)],
  }))
}

const CONFETTI = buildConfetti()

export interface ChampionRevealProps {
  autoPlay:  boolean
  leagueId:  string
  season:    number
  trigger:   RevealTrigger
  champions: Standing[]
  copy:      RevealCopy
}

export function ChampionReveal({ autoPlay, leagueId, season, trigger, champions, copy }: ChampionRevealProps) {
  // État initialisé une seule fois : un rafraîchissement de la page (revalidation
  // après l'enregistrement « vu ») ne referme pas l'animation en cours.
  const [open, setOpen] = useState(autoPlay)
  const [stage, setStage] = useState<Stage>('lights')
  const [litLamps, setLitLamps] = useState(0)
  const [countedPoints, setCountedPoints] = useState(0)
  const reducedMotion = usePrefersReducedMotion()
  const recordedRef = useRef(false)
  const ctaRef = useRef<HTMLButtonElement>(null)
  const skipRef = useRef<HTMLButtonElement>(null)

  const effectiveStage: Stage = reducedMotion ? 'reveal' : stage
  const isRevealed = effectiveStage === 'reveal'
  const shownPoints = reducedMotion ? copy.points : countedPoints
  const championColor = (getHelmet(champions[0]?.profile.avatarKey) ?? DEFAULT_HELMET).color

  // « Vu » enregistré dès l'ouverture, une seule fois : quitter en cours de route compte.
  useEffect(() => {
    if (!open || recordedRef.current) return
    recordedRef.current = true
    void markChampionRevealSeen(leagueId, season, trigger)
  }, [open, leagueId, season, trigger])

  // Feux de départ, puis extinction.
  useEffect(() => {
    if (!open || reducedMotion || stage !== 'lights') return
    const timers = [
      ...lampOnDelays().map((delay, index) => setTimeout(() => setLitLamps(index + 1), delay)),
      setTimeout(() => {
        setLitLamps(0)
        setStage('out')
      }, REVEAL_TIMELINE.lightsOutMs),
    ]
    return () => timers.forEach(clearTimeout)
  }, [open, reducedMotion, stage])

  // « Lights out ! » le temps d'un souffle, puis la révélation.
  useEffect(() => {
    if (stage !== 'out') return
    const timer = setTimeout(() => setStage('reveal'), REVEAL_TIMELINE.revealMs - REVEAL_TIMELINE.lightsOutMs)
    return () => clearTimeout(timer)
  }, [stage])

  // Compteur de points.
  useEffect(() => {
    if (!isRevealed || reducedMotion) return
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const value = countUpValue(copy.points, now - start)
      setCountedPoints(value)
      if (value < copy.points) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [isRevealed, reducedMotion, copy.points])

  // Plein écran : la page dessous ne défile pas tant que l'animation est ouverte.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [open])

  // Focus : le bouton « passer » pendant les feux, puis « Voir le palmarès ».
  useEffect(() => {
    if (!open) return
    if (isRevealed) ctaRef.current?.focus()
    else skipRef.current?.focus()
  }, [open, isRevealed])

  const skip = useCallback(() => {
    setLitLamps(0)
    setStage('reveal')
  }, [])
  const close = useCallback(() => setOpen(false), [])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (isRevealed) close()
      else skip()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, isRevealed, close, skip])

  if (!open) return null

  const isShared = champions.length > 1
  const revealClass = (delayClass: string) => cn(
    'transition-all duration-500 ease-out',
    isRevealed ? cn('translate-y-0 opacity-100', delayClass) : 'translate-y-3 opacity-0',
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      // Libellé sans le nom du champion : pas de divulgâchage avant la révélation.
      aria-label={t('championReveal.dialogLabel', { season })}
      className="fixed inset-0 z-50 flex flex-col items-center overflow-hidden bg-background px-page pt-[max(3.5rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))] text-center"
    >
      {/* Décor : jamais cliquable (il couvrirait le bouton), jamais lu */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div
          className={cn(
            'absolute -inset-[20%] bg-[radial-gradient(50%_40%_at_50%_38%,var(--gold-soft),transparent_70%)] transition-opacity duration-700',
            isRevealed ? 'opacity-100' : 'opacity-0',
          )}
        />
        <div
          className={cn(
            'absolute left-1/2 top-[34%] size-[900px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[repeating-conic-gradient(from_0deg,var(--gold-soft)_0deg_6deg,transparent_6deg_18deg)] transition-opacity duration-700 motion-safe:animate-[bx-spin_40s_linear_infinite]',
            isRevealed ? 'opacity-100' : 'opacity-0',
          )}
        />
        {isRevealed && !reducedMotion && (
          <>
            <div className="absolute inset-0 bg-foreground opacity-0 animate-[bx-flash_0.5s_ease-out]" />
            {CONFETTI.map((piece, index) => (
              <span
                key={index}
                className={cn(
                  'absolute -top-5 rounded-sm opacity-0 animate-[bx-confetti-fall_var(--bx-duration)_cubic-bezier(.25,.6,.4,1)_var(--bx-delay)_forwards]',
                  piece.wide ? 'h-1.5 w-3.5' : 'h-3.5 w-2',
                  piece.colorClass,
                )}
                style={{
                  left: `${piece.leftPercent}%`,
                  backgroundColor: piece.colorClass === null ? championColor : undefined,
                  '--bx-dx': `${piece.driftPx}px`,
                  '--bx-rot': `${piece.spinDeg}deg`,
                  '--bx-duration': `${piece.durationS}s`,
                  '--bx-delay': `${piece.delayS}s`,
                } as CSSProperties}
              />
            ))}
          </>
        )}
      </div>

      {/* Pendant les feux : tout l'écran est un bouton « passer » (tap, Entrée, Espace). */}
      {!isRevealed && (
        <button
          ref={skipRef}
          type="button"
          onClick={skip}
          aria-label={t('championReveal.skipHint')}
          className="absolute inset-0 z-10 cursor-pointer focus:outline-none"
        />
      )}

      {/* Portique des feux */}
      {!isRevealed && (
        <div className="relative mt-[30vh] flex flex-col items-center">
          <div aria-hidden className="flex gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-3">
            {Array.from({ length: REVEAL_TIMELINE.lampCount }, (_, index) => (
              <span
                key={index}
                className={cn(
                  'size-10 rounded-full transition-colors duration-75',
                  index < litLamps ? 'bg-start-light shadow-[0_0_18px_var(--start-light)]' : 'bg-start-light/15',
                )}
              />
            ))}
          </div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-text-secondary" aria-live="polite">
            {effectiveStage === 'out' ? t('championReveal.lightsOut') : t('championReveal.seasonOver', { season })}
          </p>
          <p className="mt-10 text-xs text-text-muted">{t('championReveal.skipHint')}</p>
        </div>
      )}

      {/* Révélation */}
      <div className={cn('relative flex w-full max-w-sm flex-col items-center', !isRevealed && 'invisible')}>
        <div className={revealClass('delay-0')}>
          <TrophyCup width={TROPHY_WIDTH} />
        </div>
        <p className={cn('mt-2 text-xs font-bold uppercase tracking-widest text-gold', revealClass('delay-300'))}>
          {copy.kicker}
        </p>
        <div className={cn('mt-4 flex -space-x-3', revealClass('delay-500'))}>
          {champions.map((champion) => (
            <MemberAvatar key={champion.user_id} profile={champion.profile} size={isShared ? SHARED_AVATAR : SOLO_AVATAR} champion />
          ))}
        </div>
        <h2 className={cn('mt-4 font-display text-4xl font-black leading-tight text-foreground', revealClass('delay-700'))}>
          {copy.heading}
        </h2>
        <p className={cn('font-numeric text-5xl font-bold leading-none tabular-nums text-gold', revealClass('delay-700'))}>
          {shownPoints}
          <span className="ml-1.5 text-lg font-semibold text-text-secondary">{t('championReveal.pointsUnit')}</span>
        </p>
        <p className={cn('mt-3 text-sm text-text-secondary', revealClass('delay-1000'))}>{copy.subtitle}</p>

        {copy.chasers.length > 0 && (
          <ol className={cn('mt-6 grid w-full grid-cols-2 gap-2.5', revealClass('delay-1000'))}>
            {copy.chasers.map(({ standing, position }) => (
              <li key={standing.user_id} className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-border bg-card px-3 py-2.5">
                <span className={cn('font-numeric text-xl font-bold', position === 2 ? 'text-silver' : 'text-bronze')}>{position}</span>
                <MemberAvatar profile={standing.profile} size={CHASER_AVATAR} />
                <span className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-foreground">{standing.profile.pseudo}</span>
                <span className="font-numeric text-sm font-bold tabular-nums text-text-secondary">{standing.total}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {isRevealed && (
        <Button ref={ctaRef} size="block" onClick={close} className={cn('relative mt-auto max-w-sm', revealClass('delay-1000'))}>
          {t('championReveal.cta')}
        </Button>
      )}
    </div>
  )
}
