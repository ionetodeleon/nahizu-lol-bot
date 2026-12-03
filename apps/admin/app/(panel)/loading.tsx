import { CardSkeleton, Skeleton } from '@/components/ui';

/** Se muestra al instante al cambiar de sección (el menú queda en pantalla); cada página después va reemplazando sus tarjetas. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-4" data-testid="panel-loading">
      <Skeleton className="h-7 w-40" />
      <CardSkeleton rows={3} />
      <CardSkeleton rows={4} />
    </div>
  );
}
