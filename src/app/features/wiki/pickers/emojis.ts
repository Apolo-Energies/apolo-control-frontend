// Emojis en español (emojibase), cargados bajo demanda.
import { normalizar } from '../data/texto';

export interface Emoji {
  e: string;
  nombre: string;
  /** Texto normalizado para buscar. */
  busca: string;
  grupo: number;
}

export const GRUPOS: { id: number; nombre: string }[] = [
  { id: 0, nombre: 'Emoticonos y emociones' },
  { id: 1, nombre: 'Personas y cuerpo' },
  { id: 3, nombre: 'Animales y naturaleza' },
  { id: 4, nombre: 'Comida y bebida' },
  { id: 5, nombre: 'Viajes y lugares' },
  { id: 6, nombre: 'Actividades' },
  { id: 7, nombre: 'Objetos' },
  { id: 8, nombre: 'Símbolos' },
  { id: 9, nombre: 'Banderas' },
];

interface Crudo {
  unicode: string;
  label: string;
  tags?: string[];
  group?: number;
  order?: number;
}

let carga: Promise<Emoji[]> | null = null;

export function cargarEmojis(): Promise<Emoji[]> {
  carga ??= import('emojibase-data/es/compact.json').then((m) => {
    const datos = (m.default ?? m) as unknown as Crudo[];
    return datos
      .filter((d) => d.group !== undefined && d.group !== 2)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((d) => ({ e: d.unicode, nombre: d.label, grupo: d.group!, busca: normalizar(`${d.label} ${(d.tags ?? []).join(' ')}`) }));
  });
  return carga;
}

const CLAVE_RECIENTES = 'wiki.emojis.recientes';

export function emojisRecientes(): string[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_RECIENTES) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function anotarEmoji(e: string): void {
  const lista = [e, ...emojisRecientes().filter((x) => x !== e)].slice(0, 18);
  localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(lista));
}
