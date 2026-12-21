// Comandos del menú «/», en el orden y con los nombres de Notion.
import type { Editor, Range } from '@tiptap/core';

import { normalizar } from '../../data/texto';
import { TIPOS_BLOQUE, TipoBloque, convertirSeleccion } from './bloques-ops';
import type { Sugerencia } from './menu-sugerencias';

/** Acciones del menú que necesitan la página o la API. */
export interface AccionesSlash {
  subpagina: (editor: Editor) => void;
  enlacePagina: (editor: Editor) => void;
  subir: (editor: Editor, tipo: 'imagen' | 'archivo') => void;
  baseDatos: (editor: Editor, enLinea: boolean) => void;
}

interface Comando {
  id: string;
  titulo: string;
  desc: string;
  grupo: string;
  alias: string;
  icono?: Sugerencia['icono'];
  marca?: string;
  atajo?: string;
  run: (e: Editor, quitar: () => void) => void;
}

const columnas = (n: number) => ({
  type: 'columnList',
  content: Array.from({ length: n }, () => ({ type: 'column', content: [{ type: 'paragraph' }] })),
});

/** Texto del menú «/» para cada tipo de «Convertir en». */
const SLASH_BLOQUE: Record<TipoBloque, { id: string; desc: string; alias: string; atajo?: string }> = {
  paragraph: { id: 'texto', desc: 'Empieza a escribir con texto sin formato.', alias: 'parrafo text plain' },
  h1: { id: 'h1', desc: 'Encabezado de sección grande.', alias: 'titulo h1 heading', atajo: '#' },
  h2: { id: 'h2', desc: 'Encabezado de sección mediano.', alias: 'subtitulo h2 heading', atajo: '##' },
  h3: { id: 'h3', desc: 'Encabezado de sección pequeño.', alias: 'h3 heading', atajo: '###' },
  bulletList: { id: 'viñetas', desc: 'Crea una lista sencilla con viñetas.', alias: 'bullet ul vinetas', atajo: '-' },
  orderedList: { id: 'numerada', desc: 'Crea una lista con numeración.', alias: 'ordenada ol numbered', atajo: '1.' },
  taskList: { id: 'tareas', desc: 'Lleva un control de tareas con una lista de pendientes.', alias: 'todo checkbox casilla to-do', atajo: '[]' },
  details: { id: 'desplegable', desc: 'Los desplegables pueden ocultar y mostrar contenido.', alias: 'toggle details', atajo: '>' },
  blockquote: { id: 'cita', desc: 'Escribe una cita.', alias: 'quote blockquote', atajo: '"' },
  callout: { id: 'callout', desc: 'Haz que el texto destaque.', alias: 'callout aviso nota' },
  codeBlock: { id: 'codigo', desc: 'Escribe un fragmento de código.', alias: 'code', atajo: '```' },
};

function comandos(a: AccionesSlash | null): Comando[] {
  const basicos = 'Bloques básicos';
  // Mismos tipos y conversión que «Convertir en».
  const lista: Comando[] = TIPOS_BLOQUE.map((t) => ({
    ...SLASH_BLOQUE[t.tipo],
    titulo: t.titulo,
    grupo: basicos,
    icono: t.icono,
    marca: t.marca,
    run: (e, q) => { q(); convertirSeleccion(e, t.tipo); },
  }));
  const tras = (id: string, c: Comando) => lista.splice(lista.findIndex((x) => x.id === id) + 1, 0, c);
  tras('desplegable', { id: 'tabla', titulo: 'Tabla', desc: 'Añade una tabla sencilla a la página.', grupo: basicos, alias: 'table grid', icono: 'table',
    run: (e, q) => { q(); e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: false }).run(); } });
  tras('cita', { id: 'separador', titulo: 'Separador', desc: 'Divide los bloques visualmente.', grupo: basicos, alias: 'divider hr linea', icono: 'minus', atajo: '---',
    run: (e, q) => { q(); e.chain().focus().setHorizontalRule().run(); } });
  if (a) {
    lista.splice(1, 0, { id: 'pagina', titulo: 'Página', desc: 'Inserta una subpágina dentro de esta página.', grupo: basicos, alias: 'page subpagina', icono: 'file-text',
      run: (e, q) => { q(); a.subpagina(e); } });
    lista.push({ id: 'enlace', titulo: 'Enlace a página', desc: 'Enlaza a una página existente.', grupo: basicos, alias: 'link mencion page', icono: 'corner-up-right',
      run: (e, q) => { q(); a.enlacePagina(e); } });
  }
  const media = 'Multimedia';
  if (a) {
    lista.push(
      { id: 'imagen', titulo: 'Imagen', desc: 'Sube una imagen.', grupo: media, alias: 'image foto picture', icono: 'image',
        run: (e, q) => { q(); a.subir(e, 'imagen'); } },
      { id: 'archivo', titulo: 'Archivo', desc: 'Sube un archivo.', grupo: media, alias: 'file pdf adjunto', icono: 'paperclip',
        run: (e, q) => { q(); a.subir(e, 'archivo'); } },
    );
  }
  lista.push(
    { id: 'marcador', titulo: 'Marcador web', desc: 'Guarda un enlace como marcador visual.', grupo: media, alias: 'bookmark url link', icono: 'globe',
      run: (e, q) => { q(); e.chain().focus().insertContent({ type: 'bookmark', attrs: { url: '' } }).run(); } },
    { id: 'insertar', titulo: 'Insertar', desc: 'Inserta un vídeo, un mapa o un documento.', grupo: media, alias: 'embed video youtube iframe', icono: 'play',
      run: (e, q) => { q(); e.chain().focus().insertContent({ type: 'embed', attrs: { url: '' } }).run(); } },
  );
  if (a) {
    const bd = 'Base de datos';
    lista.push(
      { id: 'tabla-bd', titulo: 'Base de datos: en línea', desc: 'Añade una base de datos de tabla en esta página.', grupo: bd, alias: 'database inline tabla', icono: 'database',
        run: (e, q) => { q(); a.baseDatos(e, true); } },
      { id: 'pagina-bd', titulo: 'Base de datos: página completa', desc: 'Añade una base de datos en una subpágina.', grupo: bd, alias: 'database full page', icono: 'database',
        run: (e, q) => { q(); a.baseDatos(e, false); } },
    );
  }
  const diseno = 'Diseño';
  for (const n of [2, 3, 4]) {
    lista.push({ id: `col${n}`, titulo: `${n} columnas`, desc: `Crea ${n} columnas de bloques.`, grupo: diseno, alias: 'columns columnas layout', icono: 'columns',
      run: (e, q) => { q(); e.chain().focus().insertContent(columnas(n)).run(); } });
  }
  return lista;
}

/** Opciones del menú «/» filtradas por la consulta. */
export function itemsSlash(q: string, editor: Editor, rango: () => Range, a: AccionesSlash | null): Sugerencia[] {
  const nq = normalizar(q);
  const quitar = () => editor.chain().focus().deleteRange(rango()).run();
  return comandos(a)
    .filter((c) => !nq || normalizar(`${c.titulo} ${c.alias}`).includes(nq))
    .map((c) => ({
      id: c.id,
      titulo: c.titulo,
      grupo: nq ? undefined : c.grupo,
      icono: c.icono,
      marca: c.marca,
      atajo: c.atajo,
      accion: () => c.run(editor, quitar),
    }));
}
