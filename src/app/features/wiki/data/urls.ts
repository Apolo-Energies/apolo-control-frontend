// URLs escritas por el usuario: solo esquemas permitidos.

const WEB = ['https:', 'http:'];
const CELDA = [...WEB, 'mailto:', 'tel:'];

/** URL normalizada si su esquema está permitido (por defecto http/https); si no, null. */
export function urlSegura(url: string | null | undefined, esquemas: readonly string[] = WEB): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return esquemas.includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

/** Añade https:// si el texto no trae esquema. */
export const conEsquema = (v: string): string => (/^[a-z][a-z0-9+.-]*:/i.test(v.trim()) ? v.trim() : `https://${v.trim()}`);

/** Enlace de una celda URL: http, https, mailto o tel; null si no es seguro. */
export const hrefCelda = (v: string): string | null => urlSegura(conEsquema(v), CELDA);

/** URL de inserción para proveedores conocidos; null si no se puede incrustar. */
export function urlInsercion(url: string): string | null {
  const u = urlSegura(url);
  if (!u) return null;
  const p = new URL(u);
  const host = p.hostname.replace(/^www\./, '');
  if (host === 'youtube.com' && p.searchParams.get('v')) return `https://www.youtube-nocookie.com/embed/${p.searchParams.get('v')}`;
  if (host === 'youtu.be') return `https://www.youtube-nocookie.com/embed${p.pathname}`;
  if (host === 'vimeo.com' && /^\/\d+/.test(p.pathname)) return `https://player.vimeo.com/video${p.pathname}`;
  if (host === 'loom.com' && p.pathname.startsWith('/share/')) return `https://www.loom.com/embed/${p.pathname.slice(7)}`;
  if (host === 'docs.google.com' || host === 'drive.google.com') return u.replace(/\/(edit|view)(\?.*)?$/, '/preview');
  if (host === 'figma.com') return `https://www.figma.com/embed?embed_host=apolo&url=${encodeURIComponent(u)}`;
  if (host === 'google.com' && p.pathname.startsWith('/maps')) return `https://maps.google.com/maps?q=${encodeURIComponent(p.pathname)}&output=embed`;
  return null;
}
