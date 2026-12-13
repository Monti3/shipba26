import Link from "next/link";

/** Isotipo: el anillo de «generado» con núcleo lleno. Wordmark en minúscula. */
export function Marca({ compacta = false }: { compacta?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="LiveGuide, inicio">
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden>
        <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2.6" />
        <circle cx="12" cy="12" r="4" fill="var(--color-lima)" />
      </svg>
      {!compacta && <span className="text-[19px] font-medium tracking-[-0.02em]">liveguide</span>}
    </Link>
  );
}
