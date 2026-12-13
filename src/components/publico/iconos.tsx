import type { SVGProps } from "react";

/** Íconos que solo usa la vista del público. Misma grilla que src/design/icons.tsx (24, trazo 1,5). */
type P = SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 24, children, ...rest }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      {children}
    </svg>
  );
}

export const Expandir = (p: P) => (
  <Base {...p}>
    <path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" />
  </Base>
);
export const Cerrar = (p: P) => (
  <Base {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Base>
);
export const Sonido = (p: P) => (
  <Base {...p}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />
  </Base>
);
export const Silencio = (p: P) => (
  <Base {...p}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M16 9.5l5 5M21 9.5l-5 5" />
  </Base>
);
export const Pausa = (p: P) => (
  <Base {...p}>
    <path d="M8.5 5.5v13M15.5 5.5v13" />
  </Base>
);
export const Girar = (p: P) => (
  <Base {...p}>
    <rect x="3" y="8" width="13" height="8" rx="1.5" />
    <path d="M14 3.5a6.5 6.5 0 0 1 6.5 6.5M20.5 10l-1.8-1.6M20.5 10l1.6-1.8" />
  </Base>
);
