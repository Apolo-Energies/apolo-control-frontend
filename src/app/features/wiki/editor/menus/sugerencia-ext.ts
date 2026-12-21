// Extensión genérica de sugerencias («/», «@», «[[») conectada a MenuSugerencias.
import { Extension, type Editor, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';

import type { MenuSugerencias, Sugerencia } from './menu-sugerencias';

export interface OpcionesSugerencia {
  nombre: string;
  char: string;
  menu: () => MenuSugerencias | undefined;
  items: (q: string, editor: Editor, range: () => Range) => Sugerencia[];
  grande?: boolean;
  etiqueta: string;
  /** Solo al principio de bloque o tras espacio. */
  prefijos?: string[] | null;
}

const rectDe = (cr: (() => DOMRect | null) | null | undefined): DOMRect => cr?.() ?? new DOMRect();

/** Crea una extensión de sugerencias; `range()` da el rango vigente del disparador. */
export function crearSugerencia(o: OpcionesSugerencia) {
  return Extension.create({
    name: o.nombre,
    addProseMirrorPlugins() {
      const editor = this.editor;
      let rango: Range = { from: 0, to: 0 };
      const actualizarAria = (id: string | null) => {
        const dom = editor.view.dom;
        if (id) dom.setAttribute('aria-activedescendant', id);
        else dom.removeAttribute('aria-activedescendant');
      };
      return [
        Suggestion<Sugerencia>({
          editor,
          pluginKey: new PluginKey(o.nombre),
          char: o.char,
          allowedPrefixes: o.prefijos === undefined ? [' '] : o.prefijos,
          allow: ({ state, range }) => {
            const $from = state.doc.resolve(range.from);
            return $from.parent.type.name !== 'codeBlock';
          },
          items: ({ query }) => o.items(query, editor, () => rango),
          render: () => ({
            onStart: (p) => {
              rango = p.range;
              const m = o.menu();
              m?.abrir(rectDe(p.clientRect), p.items, { grande: o.grande, etiqueta: o.etiqueta });
              editor.view.dom.setAttribute('aria-controls', m?.id ?? '');
              actualizarAria(m?.idActivo() ?? null);
            },
            onUpdate: (p) => {
              rango = p.range;
              const m = o.menu();
              m?.actualizar(rectDe(p.clientRect), p.items);
              actualizarAria(m?.idActivo() ?? null);
            },
            onKeyDown: ({ event }) => {
              const m = o.menu();
              if (!m?.abierto()) return false;
              const usada = m.tecla(event);
              actualizarAria(m.idActivo());
              return usada;
            },
            onExit: () => {
              o.menu()?.cerrar();
              editor.view.dom.removeAttribute('aria-controls');
              actualizarAria(null);
            },
          }),
        }),
      ];
    },
  });
}
