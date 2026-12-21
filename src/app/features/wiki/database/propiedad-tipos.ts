// Catálogo de tipos de propiedad, colores y operadores de filtro de las bases de datos.
import type { IconName } from '../../../shared/icons/icon';
import { parseDecimal } from '../../../shared/utils/format';
import { COLORES_CON_NOMBRE } from '../editor/schema/colores';
import type {
  WikiColor, WikiOpcion, WikiOperador, WikiPropiedad, WikiPropiedadConfig, WikiTipoPropiedad,
} from '../data/wiki.models';

export interface TipoInfo {
  tipo: WikiTipoPropiedad;
  nombre: string;
  icono: IconName;
}

/** Tipos en el orden del menú «Tipo» de Notion. */
export const TIPOS: readonly TipoInfo[] = [
  { tipo: 'texto', nombre: 'Texto', icono: 'align-left' },
  { tipo: 'numero', nombre: 'Número', icono: 'hash' },
  { tipo: 'select', nombre: 'Selección', icono: 'circle-chevron-down' },
  { tipo: 'multiselect', nombre: 'Selección múltiple', icono: 'list' },
  { tipo: 'estado', nombre: 'Estado', icono: 'loader-circle' },
  { tipo: 'fecha', nombre: 'Fecha', icono: 'calendar' },
  { tipo: 'persona', nombre: 'Persona', icono: 'users' },
  { tipo: 'archivos', nombre: 'Archivos y multimedia', icono: 'paperclip' },
  { tipo: 'casilla', nombre: 'Casilla', icono: 'square-check' },
  { tipo: 'url', nombre: 'URL', icono: 'link' },
  { tipo: 'email', nombre: 'Correo electrónico', icono: 'at-sign' },
  { tipo: 'telefono', nombre: 'Teléfono', icono: 'phone' },
  { tipo: 'relacion', nombre: 'Relación', icono: 'arrow-up-right' },
  { tipo: 'calculado', nombre: 'Fórmula', icono: 'sigma' },
  { tipo: 'creado_el', nombre: 'Fecha de creación', icono: 'clock' },
  { tipo: 'editado_el', nombre: 'Última edición', icono: 'clock' },
];

/** Tipos que se pueden elegir al crear o cambiar una propiedad. */
export const TIPOS_ELEGIBLES = TIPOS.filter((t) => t.tipo !== 'relacion' && t.tipo !== 'calculado');

export const iconoTipo = (t: WikiTipoPropiedad): IconName =>
  t === 'titulo' ? 'type' : (TIPOS.find((x) => x.tipo === t)?.icono ?? 'align-left');

export const nombreTipo = (t: WikiTipoPropiedad): string =>
  t === 'titulo' ? 'Título' : (TIPOS.find((x) => x.tipo === t)?.nombre ?? t);

/** Tipos que no edita nadie desde la celda. */
export const soloLectura = (p: WikiPropiedad): boolean =>
  p.tipo === 'relacion' || p.tipo === 'calculado' || p.tipo === 'creado_el' || p.tipo === 'editado_el' || !!p.config?.soloLectura;

export const conOpciones = (t: WikiTipoPropiedad): boolean => t === 'select' || t === 'multiselect' || t === 'estado';

/** Colores de las opciones (fuente única: los colores del editor). */
export const COLORES: readonly { color: WikiColor; nombre: string }[] = COLORES_CON_NOMBRE;

export type GrupoEstado = keyof NonNullable<WikiPropiedadConfig['grupos']>;

/** Grupos de una propiedad estado, en orden. */
export const GRUPOS_ESTADO: readonly { clave: GrupoEstado; nombre: string }[] = [
  { clave: 'pendiente', nombre: 'Pendiente' },
  { clave: 'en_curso', nombre: 'En curso' },
  { clave: 'completado', nombre: 'Completado' },
];

/** Config con una opción más (en estado, va al grupo pendiente). */
export function conOpcion(p: WikiPropiedad, nueva: WikiOpcion): WikiPropiedadConfig {
  const config: WikiPropiedadConfig = { ...p.config, opciones: [...(p.config?.opciones ?? []), nueva] };
  if (p.tipo === 'estado') {
    const g = p.config?.grupos ?? {};
    config.grupos = { ...g, pendiente: [...(g.pendiente ?? []), nueva.id] };
  }
  return config;
}

/** Color de una opción nueva (al azar, sin el predeterminado, como Notion). */
export const colorAlAzar = (): WikiColor => COLORES[1 + Math.floor(Math.random() * (COLORES.length - 1))].color;

export const fondoColor = (c: WikiColor | null | undefined): string => `var(--wiki-bg-${c || 'default'})`;
export const textoColor = (c: WikiColor | null | undefined): string =>
  !c || c === 'default' ? 'var(--wiki-suave)' : `var(--wiki-color-${c})`;

const FORMATOS = {
  numero: new Intl.NumberFormat('es-ES', { maximumFractionDigits: 8 }),
  euro: new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }),
  porcentaje: new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 2 }),
};

/** Número con el formato de la propiedad. */
export function formatoNumero(v: unknown, formato: WikiPropiedadConfig['formato']): string {
  const n = typeof v === 'number' ? v : Number(v);
  if (v === null || v === '' || Number.isNaN(n)) return '';
  return FORMATOS[formato ?? 'numero'].format(n);
}

/** Texto escrito por el usuario a número (admite coma decimal y €/%); null si vacío o inválido. */
export function leerNumero(texto: string, formato?: WikiPropiedadConfig['formato']): number | null {
  const limpio = texto.replace(/[€%\s]/g, '');
  if (!limpio) return null;
  const n = parseDecimal(limpio);
  if (n === null || Number.isNaN(n)) return null;
  return formato === 'porcentaje' && texto.includes('%') ? n / 100 : n;
}

export const OPERADORES: Record<WikiOperador, string> = {
  es: 'es',
  no_es: 'no es',
  contiene: 'contiene',
  no_contiene: 'no contiene',
  vacio: 'está vacío',
  no_vacio: 'no está vacío',
  mayor: '>',
  menor: '<',
  antes: 'es anterior a',
  despues: 'es posterior a',
  marcada: 'está marcada',
  no_marcada: 'no está marcada',
  persona_contiene_yo: 'contiene a mí',
};

/** Operadores de filtro que admite un tipo. */
export function operadoresDe(t: WikiTipoPropiedad): WikiOperador[] {
  switch (t) {
    case 'numero':
      return ['es', 'no_es', 'mayor', 'menor', 'vacio', 'no_vacio'];
    case 'select':
    case 'estado':
      return ['es', 'no_es', 'vacio', 'no_vacio'];
    case 'multiselect':
      return ['contiene', 'no_contiene', 'vacio', 'no_vacio'];
    case 'fecha':
    case 'creado_el':
    case 'editado_el':
      return ['es', 'antes', 'despues', 'vacio', 'no_vacio'];
    case 'persona':
      return ['persona_contiene_yo', 'contiene', 'no_contiene', 'vacio', 'no_vacio'];
    case 'casilla':
      return ['marcada', 'no_marcada'];
    case 'archivos':
    case 'relacion':
      return ['vacio', 'no_vacio'];
    default:
      return ['contiene', 'no_contiene', 'es', 'no_es', 'vacio', 'no_vacio'];
  }
}

/** Nombre libre para una propiedad nueva («Propiedad», «Propiedad 1»…). */
export function nombreLibre(existentes: readonly { nombre: string }[], base = 'Propiedad'): string {
  const usados = new Set(existentes.map((p) => p.nombre.toLowerCase()));
  if (!usados.has(base.toLowerCase())) return base;
  for (let i = 1; ; i++) if (!usados.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

/** Config inicial de una propiedad de un tipo. */
export function configInicial(t: WikiTipoPropiedad): WikiPropiedadConfig {
  if (t === 'estado') {
    const opciones = [
      { id: crypto.randomUUID(), nombre: 'Sin empezar', color: 'default' as WikiColor },
      { id: crypto.randomUUID(), nombre: 'En curso', color: 'blue' as WikiColor },
      { id: crypto.randomUUID(), nombre: 'Listo', color: 'green' as WikiColor },
    ];
    return { opciones, grupos: { pendiente: [opciones[0].id], en_curso: [opciones[1].id], completado: [opciones[2].id] } };
  }
  if (t === 'select' || t === 'multiselect') return { opciones: [] };
  if (t === 'numero') return { formato: 'numero' };
  return {};
}

/** Config al cambiar a `tipo` si la actual no le sirve (sin opciones, o estado sin grupos); null si sirve. */
export function configParaTipo(tipo: WikiTipoPropiedad, c: WikiPropiedadConfig | null | undefined): WikiPropiedadConfig | null {
  if (!conOpciones(tipo)) return null;
  const ops = c?.opciones ?? [];
  if (!ops.length) return configInicial(tipo);
  if (tipo === 'estado' && !c?.grupos) return { ...c, grupos: { pendiente: ops.map((o) => o.id), en_curso: [], completado: [] } };
  return null;
}
