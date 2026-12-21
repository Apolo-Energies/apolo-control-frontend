// Ayudas mínimas para construir DOM en las node views.
import { iconPath, type IconName } from '../../../../shared/icons/icon';
import type { WikiIcono } from '../../data/wiki.models';
import type { ContextoVistas } from './contexto';

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | null | undefined> = {},
  ...hijos: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of hijos) if (c !== null && c !== undefined) el.append(c);
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';

/** Icono SVG de línea (mismos trazos que ui-icon). */
export function svg(nombre: IconName, size = 18): SVGSVGElement {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.6');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = iconPath(nombre);
  return s;
}

/** Icono de página (emoji, imagen o documento) en un span. */
export function iconoPagina(icono: WikiIcono | null | undefined, ctx: ContextoVistas, size = 18): { el: HTMLElement; soltar: () => void } {
  const el = h('span', { class: 'wiki-vista-icono', 'aria-hidden': 'true' });
  el.style.width = el.style.height = `${size}px`;
  if (icono?.tipo === 'emoji') {
    el.append(h('span', { class: 'wiki-icono-emoji' }, icono.valor));
    el.style.fontSize = `${size * 0.9}px`;
    return { el, soltar: () => undefined };
  }
  if (icono?.tipo === 'archivo') {
    const img = h('img', { alt: '', width: String(size), height: String(size) });
    el.append(img);
    void ctx.archivoUrl(icono.archivoId).then((u) => (img.src = u)).catch(() => undefined);
    return { el, soltar: () => ctx.soltarArchivo(icono.archivoId) };
  }
  el.append(svg('file-text', size));
  return { el, soltar: () => undefined };
}
