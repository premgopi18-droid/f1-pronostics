// En-têtes communs aux appels sortants vers les API F1 (Jolpica, OpenF1).
//
// Jolpica (derrière Cloudflare) renvoie 403 aux User-Agent par défaut : le
// `fetch` natif de Node envoie `User-Agent: node`, bloqué depuis le 27/11/2026
// — tout le sync tombait dès le calendrier (#266). Un UA applicatif identifiable
// est aussi la bonne pratique pour une API communautaire : OpenF1 le reçoit à
// titre préventif.
export const F1_API_USER_AGENT = 'BoxBox-F1-Pronostics/1.0 (+https://boxbox-silk.vercel.app)'

export const F1_API_HEADERS: Readonly<Record<string, string>> = {
  'User-Agent': F1_API_USER_AGENT,
}
