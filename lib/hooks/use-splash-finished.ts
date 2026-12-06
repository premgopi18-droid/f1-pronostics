'use client'

import { useEffect, useState } from 'react'
import { SPLASH_PLAY_CLASS } from '@/lib/splash/splash'

/**
 * `true` une fois l'écran de démarrage terminé (ou s'il n'a pas été joué). Le boot
 * script pose `SPLASH_PLAY_CLASS` sur `<html>` au premier lancement de la session
 * (dont l'ouverture d'un push dans une nouvelle fenêtre) ; le splash la retire à la
 * fin de son fondu, au plus tard après son filet de sécurité. Une animation qui
 * démarre au montage (révélation du champion, #270) attend ce moment pour ne pas
 * se dérouler, invisible, sous le splash.
 */
export function useSplashFinished(): boolean {
  const [finished, setFinished] = useState(false)

  useEffect(() => {
    const root = document.documentElement
    const check = () => {
      if (root.classList.contains(SPLASH_PLAY_CLASS)) return false
      setFinished(true)
      return true
    }
    if (check()) return
    const observer = new MutationObserver(() => {
      if (check()) observer.disconnect()
    })
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  return finished
}
