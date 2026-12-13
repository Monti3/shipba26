/** Mientras llega el feed: la misma caja, vacía. No hay nada que animar. */
export function EsqueletoFeed() {
  return (
    <div className="mx-auto flex h-full w-full items-center justify-center md:py-5">
      <div className="h-full w-full bg-noche md:aspect-[9/16] md:w-auto md:rounded-[28px] md:ring-1 md:ring-linea" />
    </div>
  );
}
