// Nodos propios de la Wiki. Sin Angular ni DOM global: lo usa también el script de conversión.
import { Node, mergeAttributes } from '@tiptap/core';

/** Atributo Tiptap `nombre` guardado en HTML como `data-<datos>`. */
const attr = (nombre: string, datos: string, defecto: unknown = null) => ({
  default: defecto,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${datos}`);
    if (v === null) return defecto;
    return typeof defecto === 'number' ? Number(v) : v;
  },
  renderHTML: (a: Record<string, unknown>) =>
    a[nombre] === null || a[nombre] === undefined || a[nombre] === '' ? {} : { [`data-${datos}`]: String(a[nombre]) },
});

/** Callout: icono + color + bloques. */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ icono: attr('icono', 'icono', '💡'), color: attr('color', 'color', 'gray_bg') }),
  parseHTML: () => [{ tag: 'div[data-wiki-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-wiki-callout': '' }), 0],
});

/** Marco con borde (bloque de IA de Notion). */
export const Marco = Node.create({
  name: 'marco',
  group: 'block',
  content: 'block+',
  defining: true,
  parseHTML: () => [{ tag: 'div[data-wiki-marco]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-wiki-marco': '', class: 'wiki-marco' }), 0],
});

/** Contenedor de columnas. */
export const ColumnList = Node.create({
  name: 'columnList',
  group: 'block',
  content: 'column{2,}',
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-wiki-columns]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-wiki-columns': '' }), 0],
});

/** Columna; `ancho` es la proporción relativa. */
export const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  addAttributes: () => ({ ancho: attr('ancho', 'ancho', 1) }),
  parseHTML: () => [{ tag: 'div[data-wiki-column]' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-wiki-column': '', style: `flex: ${node.attrs['ancho'] || 1} 1 0` }),
    0,
  ],
});

const attrsPagina = () => ({
  paginaId: attr('paginaId', 'pagina-id'),
  notionId: attr('notionId', 'notion-id'),
  titulo: attr('titulo', 'titulo', ''),
});

/** Bloque «página»: subpágina o enlace a página. */
export const PageLink = Node.create({
  name: 'pageLink',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: attrsPagina,
  parseHTML: () => [{ tag: 'div[data-wiki-page-link]' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-wiki-page-link': '' }),
    node.attrs['titulo'] || 'Página',
  ],
  renderText: ({ node }) => node.attrs['titulo'] || '',
});

/** Mención de página («@»). */
export const PageMention = Node.create({
  name: 'pageMention',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: attrsPagina,
  parseHTML: () => [{ tag: 'span[data-wiki-mention]' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-wiki-mention': '' }),
    node.attrs['titulo'] || 'Página',
  ],
  renderText: ({ node }) => node.attrs['titulo'] || '',
});

/** Imagen subida a la Wiki o externa. */
export const WikiImage = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    src: { default: null, parseHTML: (el) => el.getAttribute('src') || el.getAttribute('data-src'), renderHTML: (a) => (a['src'] ? { 'data-src': a['src'] } : {}) },
    archivoId: attr('archivoId', 'archivo-id'),
    archivoNotionId: attr('archivoNotionId', 'archivo-notion-id'),
    ancho: attr('ancho', 'ancho'),
    leyenda: attr('leyenda', 'leyenda', ''),
  }),
  parseHTML: () => [{ tag: 'figure[data-wiki-image]' }, { tag: 'img[src]' }],
  renderHTML: ({ HTMLAttributes }) => ['figure', mergeAttributes(HTMLAttributes, { 'data-wiki-image': '' })],
  renderText: ({ node }) => node.attrs['leyenda'] || '',
});

/** Archivo adjunto (PDF, etc.). */
export const FileBlock = Node.create({
  name: 'fileBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    archivoId: attr('archivoId', 'archivo-id'),
    archivoNotionId: attr('archivoNotionId', 'archivo-notion-id'),
    nombre: attr('nombre', 'nombre', ''),
    tamano: attr('tamano', 'tamano', 0),
  }),
  parseHTML: () => [{ tag: 'div[data-wiki-file]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['div', mergeAttributes(HTMLAttributes, { 'data-wiki-file': '' }), node.attrs['nombre'] || 'Archivo'],
  renderText: ({ node }) => node.attrs['nombre'] || '',
});

/** Marcador web. */
export const Bookmark = Node.create({
  name: 'bookmark',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    url: attr('url', 'url', ''),
    titulo: attr('titulo', 'titulo', ''),
  }),
  parseHTML: () => [{ tag: 'div[data-wiki-bookmark]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['div', mergeAttributes(HTMLAttributes, { 'data-wiki-bookmark': '' }), node.attrs['titulo'] || node.attrs['url']],
  renderText: ({ node }) => node.attrs['titulo'] || node.attrs['url'] || '',
});

/** Contenido incrustado (vídeo, documento). */
export const Embed = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    url: attr('url', 'url', ''),
    proveedor: attr('proveedor', 'proveedor', ''),
  }),
  parseHTML: () => [{ tag: 'div[data-wiki-embed]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['div', mergeAttributes(HTMLAttributes, { 'data-wiki-embed': '' }), node.attrs['url']],
});

/** Base de datos en línea o enlazada. */
export const DatabaseBlock = Node.create({
  name: 'databaseBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    baseDatosId: attr('baseDatosId', 'base-datos-id'),
    baseDatosNotionId: attr('baseDatosNotionId', 'base-datos-notion-id'),
    vistaId: attr('vistaId', 'vista-id'),
    titulo: attr('titulo', 'titulo', ''),
  }),
  parseHTML: () => [{ tag: 'div[data-wiki-database]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['div', mergeAttributes(HTMLAttributes, { 'data-wiki-database': '' }), node.attrs['titulo'] || 'Base de datos'],
});

/** Bloque de Notion sin equivalente. */
export const Unsupported = Node.create({
  name: 'unsupported',
  group: 'block',
  atom: true,
  addAttributes: () => ({
    tipoNotion: attr('tipoNotion', 'tipo-notion', ''),
    texto: attr('texto', 'texto', ''),
  }),
  parseHTML: () => [{ tag: 'div[data-wiki-unsupported]' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-wiki-unsupported': '' }),
    `Contenido de Notion no importado: ${node.attrs['tipoNotion']}`,
  ],
  renderText: ({ node }) => node.attrs['texto'] || '',
});
