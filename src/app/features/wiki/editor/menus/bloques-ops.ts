// Operaciones sobre bloques: convertir, color, mover, duplicar, borrar.
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';

import type { IconName } from '../../../../shared/icons/icon';

export type TipoBloque =
  | 'paragraph' | 'h1' | 'h2' | 'h3' | 'bulletList' | 'orderedList' | 'taskList' | 'details' | 'blockquote' | 'callout' | 'codeBlock';

export const TIPOS_BLOQUE: { tipo: TipoBloque; titulo: string; icono?: IconName; marca?: string }[] = [
  { tipo: 'paragraph', titulo: 'Texto', icono: 'type' },
  { tipo: 'h1', titulo: 'Encabezado 1', marca: 'H1' },
  { tipo: 'h2', titulo: 'Encabezado 2', marca: 'H2' },
  { tipo: 'h3', titulo: 'Encabezado 3', marca: 'H3' },
  { tipo: 'bulletList', titulo: 'Lista con viñetas', icono: 'list' },
  { tipo: 'orderedList', titulo: 'Lista numerada', icono: 'list-ordered' },
  { tipo: 'taskList', titulo: 'Lista de tareas', icono: 'square-check' },
  { tipo: 'details', titulo: 'Lista desplegable', icono: 'chevron-right' },
  { tipo: 'blockquote', titulo: 'Cita', icono: 'quote' },
  { tipo: 'callout', titulo: 'Bloque destacado', marca: '💡' },
  { tipo: 'codeBlock', titulo: 'Código', icono: 'code' },
];

/** Tipo «Convertir en» de un nodo. */
export function tipoDe(n: PMNode | null | undefined): TipoBloque | null {
  if (!n) return null;
  if (n.type.name === 'heading') return (`h${n.attrs['level']}` as TipoBloque);
  return TIPOS_BLOQUE.some((t) => t.tipo === n.type.name) ? (n.type.name as TipoBloque) : null;
}

/** Tipo del bloque donde está el cursor (el contenedor más externo reconocible). */
export function tipoActual(editor: Editor): TipoBloque | null {
  const { $from } = editor.state.selection;
  for (let d = 1; d <= $from.depth; d++) {
    const t = tipoDe($from.node(d));
    if (t && t !== 'paragraph') return t;
  }
  return 'paragraph';
}

/** Aplica el tipo a la selección actual. */
export function convertirSeleccion(editor: Editor, tipo: TipoBloque): void {
  const c = editor.chain().focus().clearNodes();
  switch (tipo) {
    case 'paragraph': c.setParagraph(); break;
    case 'h1': c.setHeading({ level: 1 }); break;
    case 'h2': c.setHeading({ level: 2 }); break;
    case 'h3': c.setHeading({ level: 3 }); break;
    case 'bulletList': c.toggleBulletList(); break;
    case 'orderedList': c.toggleOrderedList(); break;
    case 'taskList': c.toggleTaskList(); break;
    case 'details': c.setDetails(); break;
    case 'blockquote': c.setBlockquote(); break;
    case 'callout': c.wrapIn('callout'); break;
    case 'codeBlock': c.setCodeBlock(); break;
  }
  c.run();
}

/** Selecciona el contenido del bloque en `pos` y lo convierte. */
export function convertirBloque(editor: Editor, pos: number, tipo: TipoBloque): void {
  const n = editor.state.doc.nodeAt(pos);
  if (!n) return;
  const tr = editor.state.tr;
  const desde = Math.min(pos + 1, tr.doc.content.size);
  const hasta = Math.max(desde, pos + n.nodeSize - 1);
  tr.setSelection(TextSelection.between(tr.doc.resolve(desde), tr.doc.resolve(hasta)));
  editor.view.dispatch(tr);
  convertirSeleccion(editor, tipo);
}

/** Color de bloque (token o null). */
export function colorBloque(editor: Editor, pos: number, color: string | null): void {
  const n = editor.state.doc.nodeAt(pos);
  if (!n || !('color' in n.attrs)) return;
  editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, color: color ?? (n.type.name === 'callout' ? 'gray_bg' : null) }));
  editor.commands.focus();
}

export function duplicarBloque(editor: Editor, pos: number): void {
  const n = editor.state.doc.nodeAt(pos);
  if (!n) return;
  const tr = editor.state.tr.insert(pos + n.nodeSize, n.copy(n.content));
  editor.view.dispatch(tr);
}

export function borrarBloque(editor: Editor, pos: number): void {
  const n = editor.state.doc.nodeAt(pos);
  if (!n) return;
  editor.view.dispatch(editor.state.tr.delete(pos, pos + n.nodeSize));
  editor.commands.focus();
}

/** Inserta un párrafo vacío tras el bloque y deja el cursor en él. */
export function bloqueDebajo(editor: Editor, pos: number, texto = ''): void {
  const n = editor.state.doc.nodeAt(pos);
  if (!n) return;
  const destino = pos + n.nodeSize;
  const p = editor.schema.nodes['paragraph'].create(null, texto ? editor.schema.text(texto) : null);
  const tr = editor.state.tr.insert(destino, p);
  tr.setSelection(TextSelection.create(tr.doc, destino + 1 + texto.length));
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
}

/** Mueve el bloque de primer nivel de la selección una posición arriba o abajo. */
export function moverBloque(editor: Editor, dir: -1 | 1): boolean {
  const { $from } = editor.state.selection;
  if ($from.depth < 1) return false;
  const i = $from.index(0);
  const doc = editor.state.doc;
  const j = i + dir;
  if (j < 0 || j >= doc.childCount) return true;
  const inicio = $from.before(1);
  const actual = doc.child(i);
  const otro = doc.child(j);
  const tr = editor.state.tr;
  const offset = $from.pos - inicio;
  if (dir === -1) {
    const posOtro = inicio - otro.nodeSize;
    tr.delete(inicio, inicio + actual.nodeSize).insert(posOtro, actual);
    tr.setSelection(TextSelection.near(tr.doc.resolve(posOtro + offset)));
  } else {
    tr.delete(inicio, inicio + actual.nodeSize);
    const posNueva = inicio + otro.nodeSize;
    tr.insert(posNueva, actual);
    tr.setSelection(TextSelection.near(tr.doc.resolve(posNueva + offset)));
  }
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}
