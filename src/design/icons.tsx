import type { SVGProps } from "react";

/**
 * Pack de íconos de LiveGuide: grilla 24, trazo 1,5, puntas redondas.
 * Sin destellos de «IA»: lo generado se marca con el anillo (Generado).
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 24, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}

export const Inicio = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 10.5 12 4l8 6.5V20h-5.5v-5h-5v5H4z" />
  </Base>
);
export const EnVivo = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="2.5" />
    <path d="M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" />
  </Base>
);
export const Crear = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 5v14M5 12h14" />
  </Base>
);
export const Guardar = (p: IconProps) => (
  <Base {...p}>
    <path d="M7 4h10v16l-5-3.5L7 20z" />
  </Base>
);
export const Perfil = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
  </Base>
);
export const Buscar = (p: IconProps) => (
  <Base {...p}>
    <circle cx="11" cy="11" r="6" />
    <path d="M20 20l-4.6-4.6" />
  </Base>
);
export const Compartir = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6" />
  </Base>
);
export const Slide = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="5" width="18" height="12" rx="2" />
    <path d="M8 21h8M12 17v4" />
  </Base>
);
/** Modo presentación: una pantalla con la slide en marcha. */
export const Presentar = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="4.5" width="18" height="12" rx="2" />
    <path d="M10.5 8.25v4.5l3.75-2.25zM9 20.5h6M12 16.5v4" />
  </Base>
);
export const Reel = (p: IconProps) => (
  <Base {...p}>
    <rect x="7" y="3" width="10" height="18" rx="2" />
    <path d="M11 10v4l3-2z" />
  </Base>
);
export const Microfono = (p: IconProps) => (
  <Base {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </Base>
);
export const Gesto = (p: IconProps) => (
  <Base {...p}>
    <path d="M8 13V7a1.5 1.5 0 0 1 3 0v4M11 11V5.5a1.5 1.5 0 0 1 3 0V11M14 11V7a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6 5.5 5.5 0 0 1-5-3l-1.5-3a1.4 1.4 0 0 1 2.4-1.4L8 13" />
  </Base>
);
export const Generado = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" strokeDasharray="2 3" />
    <circle cx="12" cy="12" r="3.5" />
  </Base>
);
export const Notificacion = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 21h4" />
  </Base>
);
export const Flecha = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Base>
);
export const Play = (p: IconProps) => (
  <Base {...p}>
    <path d="M8 5.5v13l10.5-6.5z" />
  </Base>
);
export const Pausa = (p: IconProps) => (
  <Base {...p}>
    <path d="M8.5 5.5v13M15.5 5.5v13" />
  </Base>
);
export const Reiniciar = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 12a7 7 0 1 0 2.2-5.1M5 4.5V8h3.5" />
  </Base>
);
export const Descargar = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 4v11M8 11l4 4 4-4M5 19h14" />
  </Base>
);
export const Archivo = (p: IconProps) => (
  <Base {...p}>
    <path d="M7 3.5h7l4 4V20.5H7zM14 3.5v4h4" />
  </Base>
);
export const Cerrar = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Base>
);
export const Chevron = (p: IconProps) => (
  <Base {...p}>
    <path d="M9 6l6 6-6 6" />
  </Base>
);
export const Copiar = (p: IconProps) => (
  <Base {...p}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
  </Base>
);
