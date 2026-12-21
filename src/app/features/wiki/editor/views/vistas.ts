// Node views del editor (DOM directo; la base de datos se monta con Angular).
import type { AnyExtension, NodeViewRendererProps } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';

import { SIN_TITULO, tamanoLegible } from '../../data/texto';
import { urlInsercion, urlSegura } from '../../data/urls';
import {
  Bookmark, Callout, DatabaseBlock, Embed, FileBlock, PageLink, PageMention, Unsupported, WikiImage,
} from '../schema';
import type { ContextoVistas } from './contexto';
import { h, iconoPagina, svg } from './dom';

type Vista = {
  dom: HTMLElement;
  contentDOM?: HTMLElement;
  update?: (n: PMNode) => boolean;
  destroy?: () => void;
  stopEvent?: (e: Event) => boolean;
  ignoreMutation?: (m: MutationRecord | { type: 'selection'; target: Node }) => boolean;
  selectNode?: () => void;
  deselectNode?: () => void;
};

const enCampo = (e: Event) => {
  const t = e.target as HTMLElement | null;
  return !!t?.closest('input, textarea, button, select, [data-vista-control]');
};

const setAttrs = (p: NodeViewRendererProps, attrs: Record<string, unknown>) => {
  const pos = typeof p.getPos === 'function' ? p.getPos() : undefined;
  if (pos === undefined) return;
  p.editor.view.dispatch(p.editor.view.state.tr.setNodeMarkup(pos, undefined, { ...p.node.attrs, ...attrs }));
};

/** Campo para pegar una URL en bloques vacíos. */
function campoUrl(texto: string, alElegir: (url: string) => void): HTMLElement {
  const input = h('input', { type: 'url', class: 'wiki-input', placeholder: texto, 'aria-label': texto });
  const boton = h('button', { type: 'button', class: 'wiki-btn wiki-btn-azul' }, 'Aceptar');
  const ok = () => {
    const u = urlSegura(input.value);
    if (u) alElegir(u);
    else input.setCustomValidity('Introduce un enlace válido (https://…)'), input.reportValidity();
  };
  input.addEventListener('input', () => input.setCustomValidity(''));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault(), ok();
  });
  boton.addEventListener('click', ok);
  queueMicrotask(() => input.focus());
  return h('div', { class: 'wiki-campo-url' }, input, boton);
}

export function vistasNodos(ctx: ContextoVistas): AnyExtension[] {
  return [
    // ── Callout ──
    Callout.extend({
      addNodeView: () => (p) => {
        const boton = h('button', { type: 'button', class: 'wiki-callout-icono', contenteditable: 'false', 'aria-label': 'Cambiar icono' });
        const contenido = h('div', { class: 'wiki-callout-contenido' });
        const dom = h('div', { class: 'wiki-callout', 'data-wiki-callout': '' }, boton, contenido);
        const pintar = (n: PMNode) => {
          boton.textContent = n.attrs['icono'] || '💡';
          dom.setAttribute('data-block-color', n.attrs['color'] || 'gray_bg');
          boton.disabled = !ctx.editable();
        };
        pintar(p.node);
        boton.addEventListener('click', () => {
          if (ctx.editable()) ctx.elegirEmoji(boton, (emoji) => setAttrs(p, { icono: emoji }));
        });
        return {
          dom,
          contentDOM: contenido,
          update: (n) => (n.type.name === 'callout' ? (pintar(n), (p.node = n), true) : false),
          ignoreMutation: (m) => m.type !== 'selection' && !contenido.contains(m.target),
          stopEvent: (e) => boton.contains(e.target as Node),
        } satisfies Vista;
      },
    }),

    // ── Bloque de página ──
    PageLink.extend({
      addNodeView: () => (p) => {
        const dom = h('div', { class: 'wiki-page-link', 'data-wiki-page-link': '' });
        let soltar = () => {};
        const pintar = (n: PMNode) => {
          soltar();
          dom.replaceChildren();
          const id: string | null = n.attrs['paginaId'];
          const info = id ? ctx.pagina(id) : undefined;
          const ic = iconoPagina(info?.icono ?? null, ctx, 19);
          soltar = ic.soltar;
          const titulo = info?.titulo || n.attrs['titulo'] || SIN_TITULO;
          if (id && info) {
            const a = h('a', { href: `/wiki/${id}`, class: 'wiki-page-link-a', 'data-vista-control': '' }, ic.el, h('span', { class: 'wiki-page-link-titulo' }, titulo));
            a.addEventListener('click', (e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              ctx.abrirPagina(id);
            });
            dom.append(a);
          } else {
            dom.append(h('span', { class: 'wiki-page-link-a roto', title: 'Página no disponible' }, ic.el, h('span', { class: 'wiki-page-link-titulo' }, titulo)));
          }
        };
        let actual = p.node;
        pintar(actual);
        const baja = ctx.alCambiarArbol(() => pintar(actual));
        return {
          dom,
          update: (n) => (n.type.name === 'pageLink' ? (pintar((actual = n)), true) : false),
          destroy: () => (soltar(), baja()),
          stopEvent: (e) => e.type === 'click' && enCampo(e),
        } satisfies Vista;
      },
    }),

    // ── Mención de página ──
    PageMention.extend({
      addNodeView: () => (p) => {
        const dom = h('span', { class: 'wiki-mencion', 'data-wiki-mention': '' });
        let soltar = () => {};
        const pintar = (n: PMNode) => {
          soltar();
          dom.replaceChildren();
          const id: string | null = n.attrs['paginaId'];
          const info = id ? ctx.pagina(id) : undefined;
          const ic = iconoPagina(info?.icono ?? null, ctx, 16);
          soltar = ic.soltar;
          const titulo = info?.titulo || n.attrs['titulo'] || SIN_TITULO;
          if (id && info) {
            const a = h('a', { href: `/wiki/${id}`, 'data-vista-control': '' }, ic.el, h('span', { class: 'wiki-mencion-titulo' }, titulo));
            a.addEventListener('click', (e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              ctx.abrirPagina(id);
            });
            dom.append(a);
          } else {
            dom.classList.add('roto');
            dom.append(ic.el, h('span', { class: 'wiki-mencion-titulo' }, titulo));
          }
        };
        let actual = p.node;
        pintar(actual);
        const baja = ctx.alCambiarArbol(() => pintar(actual));
        return {
          dom,
          update: (n) => (n.type.name === 'pageMention' ? (pintar((actual = n)), true) : false),
          destroy: () => (soltar(), baja()),
          stopEvent: (e) => e.type === 'click' && enCampo(e),
        } satisfies Vista;
      },
    }),

    // ── Imagen ──
    WikiImage.extend({
      addNodeView: () => (p) => {
        const dom = h('figure', { class: 'wiki-imagen', 'data-wiki-image': '' });
        const marco = h('div', { class: 'wiki-imagen-marco' });
        const leyenda = h('figcaption', { class: 'wiki-imagen-leyenda' });
        dom.append(marco, leyenda);
        let archivo: string | null = null;
        let node = p.node;

        const pintar = (n: PMNode) => {
          const nuevoArchivo: string | null = n.attrs['archivoId'];
          if (archivo && archivo !== nuevoArchivo) ctx.soltarArchivo(archivo);
          marco.replaceChildren();
          const ancho = Number(n.attrs['ancho']) || null;
          marco.style.width = ancho ? `${ancho}px` : '';
          const src = urlSegura(n.attrs['src']);
          if (nuevoArchivo || src) {
            const img = h('img', { alt: n.attrs['leyenda'] || '', loading: 'lazy', decoding: 'async', draggable: 'false' });
            if (nuevoArchivo) {
              if (archivo !== nuevoArchivo) void ctx.archivoUrl(nuevoArchivo).then((u) => (img.src = u)).catch(() => marco.classList.add('error'));
              else void ctx.archivoUrl(nuevoArchivo).then((u) => ((img.src = u), ctx.soltarArchivo(nuevoArchivo)));
            } else if (src) img.src = src;
            marco.append(img);
            if (ctx.editable()) {
              for (const lado of ['izq', 'der'] as const) {
                const asa = h('span', { class: `wiki-imagen-asa ${lado}`, 'data-vista-control': '', 'aria-hidden': 'true' });
                asa.addEventListener('pointerdown', (e) => redimensionar(e, lado));
                marco.append(asa);
              }
            }
          } else {
            marco.append(h('div', { class: 'wiki-bloque-vacio' }, svg('image'), h('span', {}, 'Imagen pendiente de importar desde Notion')));
          }
          archivo = nuevoArchivo;
          pintarLeyenda(n);
        };

        const pintarLeyenda = (n: PMNode) => {
          leyenda.replaceChildren();
          const texto: string = n.attrs['leyenda'] || '';
          if (ctx.editable()) {
            const input = h('input', { type: 'text', class: 'wiki-leyenda-input', placeholder: 'Escribe una leyenda…', 'aria-label': 'Leyenda de la imagen' });
            input.value = texto;
            input.addEventListener('change', () => setAttrs({ ...p, node }, { leyenda: input.value }));
            input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());
            leyenda.append(input);
            leyenda.hidden = false;
          } else {
            leyenda.textContent = texto;
            leyenda.hidden = !texto;
          }
        };

        const redimensionar = (e: PointerEvent, lado: 'izq' | 'der') => {
          if (e.button !== 0) return;
          e.preventDefault();
          const asa = e.currentTarget as HTMLElement;
          asa.setPointerCapture(e.pointerId);
          const x0 = e.clientX;
          const w0 = marco.getBoundingClientRect().width;
          const max = dom.getBoundingClientRect().width;
          const mover = (ev: PointerEvent) => {
            if (ev.pointerId !== e.pointerId) return;
            const dx = (ev.clientX - x0) * (lado === 'der' ? 2 : -2);
            marco.style.width = `${Math.round(Math.min(max, Math.max(80, w0 + dx)))}px`;
          };
          const fin = (ev: PointerEvent) => {
            if (ev.pointerId !== e.pointerId) return;
            asa.removeEventListener('pointermove', mover);
            asa.removeEventListener('pointerup', fin);
            asa.removeEventListener('pointercancel', fin);
            const w = Math.round(marco.getBoundingClientRect().width);
            setAttrs({ ...p, node }, { ancho: w >= max - 2 ? null : w });
          };
          asa.addEventListener('pointermove', mover);
          asa.addEventListener('pointerup', fin);
          asa.addEventListener('pointercancel', fin);
        };

        pintar(node);
        return {
          dom,
          update: (n) => {
            if (n.type.name !== 'image') return false;
            node = n;
            pintar(n);
            return true;
          },
          destroy: () => archivo && ctx.soltarArchivo(archivo),
          stopEvent: enCampo,
        } satisfies Vista;
      },
    }),

    // ── Archivo ──
    FileBlock.extend({
      addNodeView: () => (p) => {
        const dom = h('div', { class: 'wiki-archivo', 'data-wiki-file': '' });
        const pintar = (n: PMNode) => {
          dom.replaceChildren();
          const id: string | null = n.attrs['archivoId'];
          const nombre: string = n.attrs['nombre'] || 'Archivo';
          const contenido = [svg('paperclip', 18), h('span', { class: 'wiki-archivo-nombre' }, nombre), h('span', { class: 'wiki-archivo-tam' }, tamanoLegible(n.attrs['tamano']))];
          if (id) {
            const b = h('button', { type: 'button', class: 'wiki-archivo-boton', title: `Descargar ${nombre}` }, ...contenido);
            b.addEventListener('click', () => ctx.descargar(id, nombre));
            dom.append(b);
          } else {
            dom.append(h('span', { class: 'wiki-archivo-boton roto', title: 'Archivo pendiente de importar desde Notion' }, ...contenido));
          }
        };
        pintar(p.node);
        return { dom, update: (n) => (n.type.name === 'fileBlock' ? (pintar(n), true) : false), stopEvent: enCampo } satisfies Vista;
      },
    }),

    // ── Marcador web ──
    Bookmark.extend({
      addNodeView: () => (p) => {
        const dom = h('div', { class: 'wiki-marcador', 'data-wiki-bookmark': '' });
        let node = p.node;
        const pintar = (n: PMNode) => {
          dom.replaceChildren();
          const url = urlSegura(n.attrs['url']);
          if (!url) {
            if (ctx.editable()) dom.append(campoUrl('Pega el enlace del marcador…', (u) => setAttrs({ ...p, node }, { url: u })));
            else dom.append(h('div', { class: 'wiki-bloque-vacio' }, svg('globe'), 'Marcador vacío'));
            return;
          }
          const host = new URL(url).hostname.replace(/^www\./, '');
          dom.append(
            h('a', { class: 'wiki-marcador-tarjeta', href: url, target: '_blank', rel: 'noopener noreferrer', 'data-vista-control': '' },
              h('span', { class: 'wiki-marcador-texto' },
                h('span', { class: 'wiki-marcador-titulo' }, n.attrs['titulo'] || host),
                h('span', { class: 'wiki-marcador-url' }, svg('globe', 14), url)),
            ),
          );
        };
        pintar(node);
        return {
          dom,
          update: (n) => (n.type.name === 'bookmark' ? ((node = n), pintar(n), true) : false),
          stopEvent: enCampo,
        } satisfies Vista;
      },
    }),

    // ── Insertar ──
    Embed.extend({
      addNodeView: () => (p) => {
        const dom = h('div', { class: 'wiki-insertado', 'data-wiki-embed': '' });
        let node = p.node;
        const pintar = (n: PMNode) => {
          dom.replaceChildren();
          const url = urlSegura(n.attrs['url']);
          if (!url) {
            if (ctx.editable()) dom.append(campoUrl('Pega el enlace de YouTube, Vimeo, Google Drive, Figma…', (u) => setAttrs({ ...p, node }, { url: u })));
            else dom.append(h('div', { class: 'wiki-bloque-vacio' }, svg('globe'), 'Contenido vacío'));
            return;
          }
          const src = urlInsercion(url);
          if (src) {
            dom.append(h('iframe', {
              src, title: 'Contenido insertado', loading: 'lazy', allowfullscreen: true,
              referrerpolicy: 'strict-origin-when-cross-origin',
              sandbox: 'allow-scripts allow-same-origin allow-popups allow-presentation',
              allow: 'fullscreen; picture-in-picture',
            }));
          } else {
            dom.append(h('a', { class: 'wiki-marcador-tarjeta', href: url, target: '_blank', rel: 'noopener noreferrer', 'data-vista-control': '' },
              h('span', { class: 'wiki-marcador-texto' }, h('span', { class: 'wiki-marcador-url' }, svg('arrow-up-right', 14), url))));
          }
        };
        pintar(node);
        return { dom, update: (n) => (n.type.name === 'embed' ? ((node = n), pintar(n), true) : false), stopEvent: enCampo } satisfies Vista;
      },
    }),

    // ── Base de datos ──
    DatabaseBlock.extend({
      addNodeView: () => (p) => {
        const dom = h('div', { class: 'wiki-bd-bloque', 'data-wiki-database': '', contenteditable: 'false' });
        let desmontar: (() => void) | null = null;
        let clave = '';
        const pintar = (n: PMNode) => {
          const id: string | null = n.attrs['baseDatosId'];
          const vista: string | null = n.attrs['vistaId'];
          const nueva = `${id}|${vista}`;
          if (nueva === clave) return;
          clave = nueva;
          desmontar?.();
          desmontar = null;
          dom.replaceChildren();
          if (id) desmontar = ctx.montarBaseDatos(dom, id, vista);
          else dom.append(h('div', { class: 'wiki-bloque-vacio' }, svg('alert-triangle'), `Base de datos no disponible${n.attrs['titulo'] ? `: ${n.attrs['titulo']}` : ''}`));
        };
        pintar(p.node);
        return {
          dom,
          update: (n) => (n.type.name === 'databaseBlock' ? (pintar(n), true) : false),
          destroy: () => desmontar?.(),
          stopEvent: (e) => !(e.type === 'dragstart' && (e.target as HTMLElement) === dom) && e.type !== 'drop',
          ignoreMutation: () => true,
        } satisfies Vista;
      },
    }),

    // ── No convertido ──
    Unsupported.extend({
      addNodeView: () => (p) => {
        const dom = h('div', { class: 'wiki-no-soportado', 'data-wiki-unsupported': '' });
        const pintar = (n: PMNode) => {
          const tipo = n.attrs['tipoNotion'] as string | null;
          dom.hidden = !n.attrs['texto'] && OCULTOS.has(tipo ?? '');
          const nombre = NOMBRES_NO_SOPORTADO[tipo ?? ''];
          dom.replaceChildren(
            svg(nombre ? 'paperclip' : 'alert-triangle', 14),
            h('span', { class: 'wiki-no-soportado-etiqueta' }, nombre ? `${nombre} pendiente de traer de Notion` : 'Bloque de Notion no importado'),
          );
          if (n.attrs['texto']) dom.append(h('span', { class: 'wiki-no-soportado-texto' }, n.attrs['texto']));
        };
        pintar(p.node);
        return { dom, update: (n) => (n.type.name === 'unsupported' ? (pintar(n), true) : false) } satisfies Vista;
      },
    }),
  ];
}

/** Bloques internos de Notion sin contenido: no se muestran. */
const OCULTOS = new Set(['ai_block', 'copy_indicator', 'synced_block']);

/** Contenido que Notion no entregó (llegará con la exportación de archivos). */
const NOMBRES_NO_SOPORTADO: Record<string, string> = {
  pdf: 'PDF', image: 'Imagen', file: 'Archivo', figma: 'Diseño de Figma', drive: 'Archivo de Drive',
  miro: 'Tablero de Miro', external_object_instance: 'Contenido externo',
};
