/** Título de una página sin título. */
export const SIN_TITULO = 'Sin título';

/** Días que se guarda una página en la papelera (igual que el backend). */
export const DIAS_PAPELERA = 30;

/** Índice siguiente (paso ±1) dando la vuelta en una lista de `n` elementos. */
export const ciclar = (i: number, paso: number, n: number): number => (n ? (i + paso + n) % n : 0);

/** Minúsculas sin acentos, para buscar. */
export const normalizar = (s: string | null | undefined): string =>
  (s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Tamaño legible de un archivo. */
export function tamanoLegible(bytes: number | null | undefined): string {
  if (!bytes) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('es-ES', { maximumFractionDigits: i ? 1 : 0 })} ${u[i]}`;
}
