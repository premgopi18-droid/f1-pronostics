import { Skeleton, SkeletonPage } from '@/app/ui/skeleton'
import { SkeletonBackHeader, SkeletonRows, SkeletonSectionLabel } from '@/app/components/skeletons'
import { RECORD_KINDS } from '@/lib/leagues/palmares'

/** Lignes de saison esquissées. */
const SEASON_ROWS = 2

// Skeleton du palmarès — en-tête, carte du champion, saisons, grille de records.
export default function PalmaresLoading() {
  return (
    <SkeletonPage className="flex flex-1 flex-col px-page pt-2 pb-6">
      <SkeletonBackHeader subtitle />
      <div className="mt-2 flex flex-col gap-6">
        <Skeleton className="h-[184px] w-full rounded-2xl" />
        <section>
          <SkeletonSectionLabel className="mb-3" />
          <SkeletonRows count={SEASON_ROWS} rowClassName="h-[60px]" />
        </section>
        <section>
          <SkeletonSectionLabel className="mb-3" />
          <div className="grid grid-cols-2 gap-2">
            {RECORD_KINDS.map((kind) => <Skeleton key={kind} className="h-[104px] rounded-2xl" />)}
          </div>
        </section>
      </div>
    </SkeletonPage>
  )
}
