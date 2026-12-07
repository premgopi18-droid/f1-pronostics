// Effet en points des deux items offensifs (Bloquer un pilote, Wild Card).
// Source unique : le moteur de résolution les applique, « Mes stats » (#287) s'en
// sert pour chiffrer ce qu'une attaque annulée par un bouclier aurait pris.

/** Une Wild Card vole la moitié des points de la séance visée, arrondie vers le bas. */
const WILD_CARD_STEAL_DIVISOR = 2

/** Points volés par une Wild Card à une victime qui a `victimPoints` sur la séance. */
export function wildCardStolenPoints(victimPoints: number): number {
  return Math.floor(victimPoints / WILD_CARD_STEAL_DIVISOR)
}

/** Points de position retirés par « Bloquer un pilote » : ceux du pilote dans le prono de la cible. */
export function blockedDriverPoints(
  breakdown:  readonly { code: string; pts: number }[],
  driverCode: string,
): number {
  return breakdown.find((entry) => entry.code === driverCode)?.pts ?? 0
}
