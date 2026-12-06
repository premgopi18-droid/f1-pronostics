// PostgREST plafonne le nombre de lignes renvoyées par requête (1000 sur Supabase).
// Une lecture qui peut dépasser ce plafond doit paginer, sinon elle est tronquée
// sans aucune erreur.
export const FETCH_PAGE_SIZE = 1000

/**
 * Lit toutes les lignes d'une requête, page par page. `page` reconstruit la requête
 * à chaque appel (filtres inclus), trie sur une colonne stable et unique (sinon des
 * lignes peuvent être sautées ou dupliquées entre deux pages), puis applique
 * `.range(from, to)`. Lève à la première erreur : une lecture partielle ne doit
 * jamais passer pour complète.
 */
export async function fetchAllPaged<Row>(
  page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>,
): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += FETCH_PAGE_SIZE) {
    const { data, error } = await page(from, from + FETCH_PAGE_SIZE - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    rows.push(...data)
    if (data.length < FETCH_PAGE_SIZE) break
  }
  return rows
}
