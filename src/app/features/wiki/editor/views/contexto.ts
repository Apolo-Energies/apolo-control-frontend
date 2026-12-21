// Servicios que las node views necesitan del lado Angular.
import type { Editor } from '@tiptap/core';
import type { WikiIcono } from '../../data/wiki.models';

export interface ContextoVistas {
  editable: () => boolean;
  /** Navega a una página de la Wiki. */
  abrirPagina: (id: string) => void;
  /** Título e icono actuales de una página (del árbol). */
  pagina: (id: string) => { titulo: string; icono: WikiIcono | null } | undefined;
  /** Avisa cuando cambia el árbol (títulos, iconos o páginas nuevas); devuelve la baja. */
  alCambiarArbol: (fn: () => void) => () => void;
  /** objectURL de un archivo (refcount). */
  archivoUrl: (id: string) => Promise<string>;
  soltarArchivo: (id: string) => void;
  descargar: (id: string, nombre: string) => void;
  /** Monta la base de datos en el host; devuelve la función para desmontarla. */
  montarBaseDatos: (host: HTMLElement, baseDatosId: string, vistaId: string | null) => () => void;
  /** Elige un emoji para el icono del callout. */
  elegirEmoji: (ancla: HTMLElement, alElegir: (emoji: string) => void) => void;
  editor: () => Editor | null;
}
