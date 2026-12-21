// Colores de Notion: marcas de texto/fondo y color de bloque, como tokens (red, red_bg…).
import { Extension, Mark, mergeAttributes } from '@tiptap/core';

export const COLORES = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
export type ColorNotion = (typeof COLORES)[number];

/** Nombre en español de cada color (y del predeterminado). */
export const NOMBRES_COLOR: Readonly<Record<ColorNotion | 'default', string>> = {
  default: 'Predeterminado', gray: 'Gris', brown: 'Marrón', orange: 'Naranja', yellow: 'Amarillo', green: 'Verde',
  blue: 'Azul', purple: 'Morado', pink: 'Rosa', red: 'Rojo',
};

/** Colores con su nombre, empezando por el predeterminado. */
export const COLORES_CON_NOMBRE: readonly { color: ColorNotion | 'default'; nombre: string }[] = (['default', ...COLORES] as const).map(
  (color) => ({ color, nombre: NOMBRES_COLOR[color] }),
);

const esFondo = (c: string | null | undefined) => !!c && c.endsWith('_bg');

/** Color de texto o de fondo de un fragmento. */
export const ColorTexto = Mark.create({
  name: 'colorTexto',
  addAttributes: () => ({
    color: {
      default: null,
      parseHTML: (el) => el.getAttribute('data-color'),
      renderHTML: (a) => ({ 'data-color': a['color'] }),
    },
  }),
  parseHTML: () => [{ tag: 'span[data-color]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes), 0],
});

/** Atributo `color` en bloques (párrafo, encabezados, listas…). */
export const ColorBloque = Extension.create({
  name: 'colorBloque',
  addGlobalAttributes: () => [
    {
      types: ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem', 'blockquote', 'details'],
      attributes: {
        color: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-block-color'),
          renderHTML: (a) => (a['color'] ? { 'data-block-color': a['color'] } : {}),
        },
      },
    },
  ],
});

export { esFondo };
