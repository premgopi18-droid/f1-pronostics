'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/app/ui/button'
import { TrophyCup } from '@/app/ui/trophy-cup'
import { iconButtonVariants } from '@/app/ui/icon-button'
import { cn } from '@/lib/utils'
import { t } from '@/lib/i18n'
import { resolveReducedMotion } from '@/lib/hooks/use-prefers-reduced-motion'
import { useSplashFinished } from '@/lib/hooks/use-splash-finished'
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
import { MemberAvatar, PALMARES_ICON_SIZE } from './palmares-ui'

// Animation « révélation du champion » (#270) : feux de départ qui s'allument puis
// s'éteignent, puis coupe, champion, compteur de points et confettis. Plein écran
// par-dessus le palmarès ; « Voir le palmarès » (ou la croix) la referme.

type Stage = 'lights' | 'out' | 'reveal'

/** Tailles (px) : coupe, avatar du champion seul / de chaque co-champion, poursuivants. */
const TROPHY_WIDTH = 120
const SOLO_AVATAR = 92
const SHARED_AVATAR = 72
const CHASER_AVATAR = 28

/** Couleur du numéro de place des poursuivants (2e argent, 3e bronze, au-delà neutre). */
const CHASER_POSITION_CLASS: Record<number, string> = { 2: 'text-silver', 3: 'text-bronze' }

/** Éléments focusables, pour garder le focus dans la boîte de dialogue. */
const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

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

/** Suit la préférence de mouvement réduit (système, et mode accessibilité d'un autre onglet). */
const subscribeReducedMotion = (onChange: () => void) => {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  query.addEventListener('change', onChange)
  window.addEventListener('storage', onChange)
  return () => {
    query.removeEventListener('change', onChange)
    window.removeEventListener('storage', onChange)
  }
}

export interface ChampionRevealProps {
  autoPlay:  boolean
  leagueId:  string
  season:    number
  trigger:   RevealTrigger
  champions: Standing[]
  copy:      RevealCopy
  /** Élément qui reprend le focus à la fermeture (titre de la page palmarès). */
  returnFocusId: string
}

export function ChampionReveal({ autoPlay, leagueId, season, trigger, champions, copy, returnFocusId }: ChampionRevealProps) {
  // État initialisé une seule fois : un rafraîchissement de la page (revalidation
  // après l'enregistrement « vu ») ne referme pas l'animation en cours.
  const [open, setOpen] = useState(autoPlay)
  const [stage, setStage] = useState<Stage>('lights')
  const [litLamps, setLitLamps] = useState(0)
  const [countedPoints, setCountedPoints] = useState(0)
  // Préférence lue de façon SYNCHRONE au premier rendu client (préférence système ou
  // mode accessibilité de l'app) : `null` au rendu serveur, où elle est inconnue. Les
  // feux restent invisibles tant qu'elle n'est pas connue, sinon en mouvement réduit
  // ils clignoteraient une image avant l'écran final (#275).
  const reducedMotionPreference = useSyncExternalStore(subscribeReducedMotion, resolveReducedMotion, () => null)
  const reducedMotion = reducedMotionPreference === true
  const motionPreferenceKnown = reducedMotionPreference !== null
  // Ouverture depuis un push = nouvelle fenêtre = écran de démarrage : les feux
  // attendent sa fin, sinon ils se dérouleraient invisibles dessous.
  const splashFinished = useSplashFinished()
  const recordedRef = useRef(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const ctaRef = useRef<HTMLButtonElement>(null)
  const skipRef = useRef<HTMLButtonElement>(null)

  const effectiveStage: Stage = reducedMotion ? 'reveal' : stage
  const isRevealed = effectiveStage === 'reveal'
  const shownPoints = reducedMotion ? copy.points : countedPoints
  const championColor = (getHelmet(champions[0]?.profile.avatarKey) ?? DEFAULT_HELMET).color

  // « Vu » enregistré dès l'ouverture, une seule fois : quitter en cours de route compte.
  // Échec (hors ligne, déploiement) : sans conséquence, l'animation se rejouera.
  useEffect(() => {
    if (!open || recordedRef.current) return
    recordedRef.current = true
    markChampionRevealSeen(leagueId, season, trigger).catch(() => {})
  }, [open, leagueId, season, trigger])

  // Feux de départ, puis extinction.
  useEffect(() => {
    if (!open || reducedMotion || !splashFinished || stage !== 'lights') return
    const timers = [
      ...lampOnDelays().map((delay, index) => setTimeout(() => setLitLamps(index + 1), delay)),
      setTimeout(() => {
        setLitLamps(0)
        setStage('out')
      }, REVEAL_TIMELINE.lightsOutMs),
    ]
    return () => timers.forEach(clearTimeout)
  }, [open, reducedMotion, splashFinished, stage])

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

  const close = useCallback(() => {
    setOpen(false)
    // Le focus revient sur le titre de la page, pas sur <body>.
    requestAnimationFrame(() => document.getElementById(returnFocusId)?.focus())
  }, [returnFocusId])

  // Clavier : Échap passe les feux puis ferme ; Tab reste dans la boîte de dialogue.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (isRevealed) close()
      else skip()
      return
    }
    if (event.key !== 'Tab' || !dialogRef.current) return
    const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)]
      .filter((element) => element.offsetParent !== null)
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  if (!open) return null

  const isShared = champions.length > 1
  // Apparition échelonnée ; sans délai en mouvement réduit (tout est là d'emblée).
  const revealClass = (delayClass: string) => cn(
    'transition-all duration-500 ease-out',
    isRevealed ? cn('translate-y-0 opacity-100', !reducedMotion && delayClass) : 'translate-y-3 opacity-0',
  )

  return (
    // Le gestionnaire clavier piège le focus : la boîte de dialogue doit l'écouter.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      // Libellé sans le nom du champion : pas de divulgâchage avant la révélation.
      aria-label={t('championReveal.dialogLabel', { season })}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-background"
    >
      {/* Décor : fixé à l'écran, jamais cliquable (il couvrirait les boutons), jamais lu */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={cn(
            'absolute -inset-[20%] bg-[radial-gradient(50%_40%_at_50%_38%,var(--gold-soft),transparent_70%)] transition-opacity duration-700',
            isRevealed ? 'opacity-100' : 'opacity-0',
          )}
        />
        {isRevealed && (
          <div className="absolute left-1/2 top-[34%] size-[900px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[repeating-conic-gradient(from_0deg,var(--gold-soft)_0deg_6deg,transparent_6deg_18deg)] animate-[bx-fade_0.7s_ease-out] motion-safe:animate-[bx-spin_40s_linear_infinite]" />
        )}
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
          className="fixed inset-0 z-10 cursor-pointer focus:outline-none"
        />
      )}

      {/* Une fois révélé : fermeture toujours atteignable, même si l'écran défile. */}
      {isRevealed && (
        <button
          type="button"
          onClick={close}
          aria-label={t('championReveal.close')}
          className={cn(iconButtonVariants({ tone: 'muted' }), 'fixed right-4 top-[max(1rem,env(safe-area-inset-top))] z-20')}
        >
          <X size={PALMARES_ICON_SIZE.chevron} aria-hidden />
        </button>
      )}

      <div className="relative flex min-h-full flex-col items-center px-page pt-[max(3.5rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))] text-center">
        {/* Portique des feux */}
        {!isRevealed && (
          <div className={cn('mt-[30vh] flex flex-col items-center', !motionPreferenceKnown && 'invisible')}>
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
            {/* Consigne visible ; le bouton plein écran porte déjà le même libellé. */}
            <p aria-hidden className="mt-10 text-xs text-text-muted">{t('championReveal.skipHint')}</p>
          </div>
        )}

        {/* Révélation : invisible (donc ni lue ni focusable) avant son heure */}
        <div className={cn('flex w-full max-w-sm flex-1 flex-col items-center', !isRevealed && 'invisible')}>
          <div className={revealClass('delay-0')}>
            <TrophyCup width={TROPHY_WIDTH} />
          </div>
          {/* Annonce au lecteur d'écran dès la révélation : qui a gagné, et ta place.
              Région dédiée (pas de `display: contents`, mal géré par Safari). */}
          <p className="sr-only" aria-live="polite">
            {isRevealed ? `${copy.kicker}. ${copy.heading}. ${copy.subtitle}` : ''}
          </p>
          <div className="contents">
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
              {isRevealed ? shownPoints : 0}
              <span className="ml-1.5 text-lg font-semibold text-text-secondary">{t('championReveal.pointsUnit')}</span>
            </p>
            <p className={cn('mt-3 text-sm text-text-secondary', revealClass('delay-1000'))}>{copy.subtitle}</p>
          </div>

          {copy.chasers.length > 0 && (
            <ol className={cn('mt-6 grid w-full grid-cols-2 gap-2.5', revealClass('delay-1000'))}>
              {copy.chasers.map(({ standing, position }) => (
                <li key={standing.user_id} className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-border bg-card px-3 py-2.5">
                  <span className={cn('font-numeric text-xl font-bold', CHASER_POSITION_CLASS[position] ?? 'text-text-muted')}>{position}</span>
                  <MemberAvatar profile={standing.profile} size={CHASER_AVATAR} />
                  <span className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-foreground">{standing.profile.pseudo}</span>
                  <span className="font-numeric text-sm font-bold tabular-nums text-text-secondary">{standing.total}</span>
                </li>
              ))}
            </ol>
          )}

          {/* Toujours monté (l'apparition se fait sur l'enveloppe) : le bouton garde
              son retour tactile `pressable` sans hériter du délai d'apparition. */}
          <div className={cn('mt-auto w-full pt-8', revealClass('delay-1000'))}>
            <Button ref={ctaRef} size="block" onClick={close}>
              {t('championReveal.cta')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
