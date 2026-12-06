import { Skeleton, SkeletonPage } from '@/app/ui/skeleton'
import { SkeletonBackHeader, SkeletonRows, SkeletonSectionLabel } from '@/app/components/skeletons'
import { RECORD_KINDS } from '@/lib/leagues/palmares'

/** Silhouettes : carte du champion (`ChampionHero`), ligne de saison, carte de record. */
const HERO_CARD_CLASS = 'h-[184px] w-full rounded-2xl'
const SEASON_ROW_CLASS = 'h-[60px]'
const RECORD_CARD_CLASS = 'h-[104px] rounded-2xl'

/** Lignes de saison esquissées. */
const SEASON_ROWS = 2

// Skeleton du palmarès — en-tête, carte du champion, saisons, grille de records.
export default function PalmaresLoading() {
  return (
    <SkeletonPage className="flex flex-1 flex-col px-page pt-2 pb-6">
      <SkeletonBackHeader subtitle />
      <div className="mt-2 flex flex-col gap-6">
        <Skeleton className={HERO_CARD_CLASS} />
        <section>
          <SkeletonSectionLabel className="mb-3" />
          <SkeletonRows count={SEASON_ROWS} rowClassName={SEASON_ROW_CLASS} />
        </section>
        <section>
          <SkeletonSectionLabel className="mb-3" />
          <div className="grid grid-cols-2 gap-2">
            {RECORD_KINDS.map((kind) => <Skeleton key={kind} className={RECORD_CARD_CLASS} />)}
          </div>
        </section>
      </div>
    </SkeletonPage>
  )
}
