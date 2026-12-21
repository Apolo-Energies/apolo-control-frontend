// Galería de portadas (degradados y colores lisos al estilo Notion).
import type { WikiPortada } from '../data/wiki.models';

export const GALERIA: Record<string, string> = {
  gradients_1: 'linear-gradient(135deg, #f6d365 0%, #fda085 100%)',
  gradients_2: 'linear-gradient(135deg, #a1c4fd 0%, #c2e9fb 100%)',
  gradients_3: 'linear-gradient(135deg, #fbc2eb 0%, #a6c1ee 100%)',
  gradients_4: 'linear-gradient(135deg, #84fab0 0%, #8fd3f4 100%)',
  gradients_5: 'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)',
  gradients_8: 'linear-gradient(135deg, #e0c3fc 0%, #8ec5fc 100%)',
  gradients_10: 'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  gradients_11: 'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
  solid_red: '#e16259',
  solid_yellow: '#dfab01',
  solid_blue: '#0b6e99',
  solid_beige: '#d8cfc4',
  solid_green: '#0f7b6c',
  solid_purple: '#6940a5',
  solid_gray: '#9b9a97',
  solid_pink: '#ad1a72',
};

export const DEGRADADOS = Object.keys(GALERIA).filter((k) => k.startsWith('gradients_'));
export const LISOS = Object.keys(GALERIA).filter((k) => k.startsWith('solid_'));

/** Fondo CSS de una portada de galería (desconocidas → gris). */
export function fondoGaleria(valor: string): string {
  return GALERIA[valor] ?? GALERIA['solid_gray'];
}

/** Posición vertical 0–1 (centro si no hay). */
export function posicionY(p: WikiPortada | null | undefined): number {
  return p && p.tipo !== 'degradado' && typeof p.posicionY === 'number' ? p.posicionY : 0.5;
}
