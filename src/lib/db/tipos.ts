/**
 * Tipos de la base (Postgres de Supabase), escritos a mano y coherentes con
 * supabase/migrations/20261213120000_cuentas_y_charlas.sql. Contrato y decisiones: docs/datos.md.
 * Si cambia el SQL, cambia este archivo en el mismo commit.
 *
 * Fechas: ISO 8601 (timestamptz). `numeric` llega como número por PostgREST.
 */

export type Rol = "speaker" | "oyente";
export type EstadoCharla = "en_vivo" | "terminada" | "publicada";
export type EstadoReel = "borrador" | "aprobado" | "publicado" | "descartado";

/** Colores con los que se dibujan las slides de una charla (columna `charlas.paleta`). */
export type PaletaDb = { fondo: string; texto: string; acento: string; acento2: string };

export type Perfil = {
  /** = auth.users.id */
  id: string;
  nombre: string | null;
  rol: Rol;
  avatar_url: string | null;
  creado_en: string;
};

export type Charla = {
  id: string;
  /** Código de sala (5 letras). Único. El link público es /s/<codigo>. */
  codigo: string;
  /** Null solo si el speaker borró su cuenta. */
  speaker_id: string | null;
  titulo: string | null;
  descripcion: string | null;
  estado: EstadoCharla;
  empezo_en: string | null;
  termino_en: string | null;
  duracion_s: number | null;
  publicada_en: string | null;
  portada_url: string | null;
  paleta: PaletaDb | null;
  creado_en: string;
};

export type Slide = {
  id: string;
  charla_id: string;
  orden: number;
  titulo: string | null;
  idea: string | null;
  tipo: string | null;
  tema: string | null;
  /** Fragmento HTML (lo que va dentro de #slide). Se dibuja con documentoSlide(). */
  html_base: string | null;
  /** Fragmento de la versión interactiva, si llegó a estar lista. */
  html_rica: string | null;
  /** Ms desde el inicio de la charla. */
  t_ms: number | null;
  creado_en: string;
};

export type Reel = {
  id: string;
  charla_id: string;
  orden: number;
  titulo: string | null;
  video_url: string | null;
  miniatura_url: string | null;
  /** 'camara' por ahora. */
  formato: string;
  duracion_s: number | null;
  estado: EstadoReel;
  t_inicio_ms: number | null;
  t_fin_ms: number | null;
  creado_en: string;
  publicado_en: string | null;
};

type Opcional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

export type CharlaNueva = Opcional<
  Charla,
  "id" | "speaker_id" | "titulo" | "descripcion" | "estado" | "empezo_en" | "termino_en" | "duracion_s" | "publicada_en" | "portada_url" | "paleta" | "creado_en"
>;
export type SlideNueva = Opcional<Slide, "id" | "orden" | "titulo" | "idea" | "tipo" | "tema" | "html_base" | "html_rica" | "t_ms" | "creado_en">;
export type ReelNuevo = Opcional<
  Reel,
  "id" | "orden" | "titulo" | "video_url" | "miniatura_url" | "formato" | "duracion_s" | "estado" | "t_inicio_ms" | "t_fin_ms" | "creado_en" | "publicado_en"
>;

/** Forma que espera `createClient<Database>()` de supabase-js. */
export type Database = {
  public: {
    Tables: {
      perfiles: {
        Row: Perfil;
        /** Los perfiles los crea el trigger `al_crear_usuario`; por la API solo se editan. */
        Insert: never;
        Update: Partial<Pick<Perfil, "nombre" | "rol" | "avatar_url">>;
        Relationships: [];
      };
      charlas: {
        Row: Charla;
        Insert: CharlaNueva;
        Update: Partial<Charla>;
        Relationships: [{ foreignKeyName: "charlas_speaker_id_fkey"; columns: ["speaker_id"]; isOneToOne: false; referencedRelation: "perfiles"; referencedColumns: ["id"] }];
      };
      slides: {
        Row: Slide;
        Insert: SlideNueva;
        Update: Partial<Slide>;
        Relationships: [{ foreignKeyName: "slides_charla_id_fkey"; columns: ["charla_id"]; isOneToOne: false; referencedRelation: "charlas"; referencedColumns: ["id"] }];
      };
      reels: {
        Row: Reel;
        Insert: ReelNuevo;
        Update: Partial<Reel>;
        Relationships: [{ foreignKeyName: "reels_charla_id_fkey"; columns: ["charla_id"]; isOneToOne: false; referencedRelation: "charlas"; referencedColumns: ["id"] }];
      };
    };
    Views: Record<string, never>;
    Functions: {
      /** Publica la charla y pasa sus reels 'aprobado' a 'publicado'. Solo el dueño. */
      publicar_charla: { Args: { charla: string }; Returns: Charla };
      /** Vuelve la charla a 'terminada' y sus reels publicados a 'aprobado'. Solo el dueño. */
      despublicar_charla: { Args: { charla: string }; Returns: Charla };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

/** Bucket de Storage con los videos y miniaturas de los reels. */
export const BUCKET_CLIPS = "clips";
