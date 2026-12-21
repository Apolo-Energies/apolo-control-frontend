// Tipos de /api/wiki (specs/015-wiki-notion/contracts/api.md).
import type { JSONContent } from '@tiptap/core';

export type WikiIcono = { tipo: 'emoji'; valor: string } | { tipo: 'archivo'; archivoId: string };

export type WikiPortada =
  | { tipo: 'archivo'; archivoId: string; posicionY?: number }
  | { tipo: 'url'; url: string; posicionY?: number }
  | { tipo: 'degradado'; valor: string };

export interface WikiMiga {
  id: string;
  titulo: string;
  icono: WikiIcono | null;
}

export interface WikiNodoArbol {
  id: string;
  padreId: string | null;
  titulo: string;
  icono: WikiIcono | null;
  posicion: string;
  tieneHijos: boolean;
  esBaseDatos: boolean;
}

export interface WikiPagina {
  id: string;
  padreId: string | null;
  baseDatosId: string | null;
  baseDatosContenidaId: string | null;
  titulo: string;
  icono: WikiIcono | null;
  portada: WikiPortada | null;
  anchoCompleto: boolean;
  contenido: JSONContent;
  propiedades: Record<string, WikiValor>;
  version: number;
  ruta: WikiMiga[];
  creadoPor: string | null;
  creadoEl: string | null;
  editadoPor: string | null;
  editadoEl: string | null;
}

export interface WikiGuardarPagina {
  version: number;
  titulo?: string;
  icono?: WikiIcono | null;
  portada?: WikiPortada | null;
  anchoCompleto?: boolean;
  contenido?: JSONContent;
  propiedades?: Record<string, WikiValor>;
}

export interface WikiGuardado {
  version: number;
  editadoEl: string;
}

export interface WikiCrearPagina {
  padreId?: string | null;
  baseDatosId?: string | null;
  titulo?: string;
  despuesDe?: string | null;
  propiedades?: Record<string, WikiValor>;
}

export interface WikiMover {
  padreId: string | null;
  antesDe?: string | null;
  despuesDe?: string | null;
}

export interface WikiPapeleraItem {
  id: string;
  titulo: string;
  icono: WikiIcono | null;
  rutaOriginal: WikiMiga[];
  enPapeleraEl: string;
}

// ── Bases de datos ──

export type WikiTipoPropiedad =
  | 'titulo' | 'texto' | 'numero' | 'select' | 'multiselect' | 'estado' | 'fecha' | 'persona'
  | 'casilla' | 'url' | 'email' | 'telefono' | 'archivos' | 'relacion' | 'creado_el' | 'editado_el'
  | 'calculado';

export type WikiColor =
  | 'default' | 'gray' | 'brown' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'red';

export interface WikiOpcion {
  id: string;
  nombre: string;
  color: WikiColor;
}

export interface WikiPropiedadConfig {
  opciones?: WikiOpcion[];
  grupos?: { pendiente?: string[]; en_curso?: string[]; completado?: string[] };
  formato?: 'numero' | 'euro' | 'porcentaje';
  baseDatosRelacionadaId?: string;
  soloLectura?: boolean;
}

export interface WikiPropiedad {
  id: string;
  nombre: string;
  tipo: WikiTipoPropiedad;
  config: WikiPropiedadConfig;
  posicion: string;
}

export interface WikiFecha {
  inicio: string;
  fin: string | null;
  conHora: boolean;
}

export interface WikiPersona {
  email: string | null;
  nombre: string;
}

export type WikiValor = string | number | boolean | string[] | WikiFecha | WikiPersona[] | null;

export type WikiOperador =
  | 'es' | 'no_es' | 'contiene' | 'no_contiene' | 'vacio' | 'no_vacio' | 'mayor' | 'menor'
  | 'antes' | 'despues' | 'marcada' | 'no_marcada' | 'persona_contiene_yo';

export interface WikiFiltro {
  propiedadId: string;
  operador: WikiOperador;
  valor?: WikiValor;
}

export interface WikiOrden {
  propiedadId: string;
  dir: 'asc' | 'desc';
}

export interface WikiVistaConfig {
  filtros?: WikiFiltro[];
  orden?: WikiOrden[];
  agruparPor?: string | null;
  visibles?: string[];
  anchos?: Record<string, number>;
  ocultarGruposVacios?: boolean;
}

export interface WikiVista {
  id: string;
  nombre: string;
  tipo: 'tabla' | 'tablero';
  config: WikiVistaConfig;
  posicion: string;
}

export interface WikiFila {
  id: string;
  titulo: string;
  icono: WikiIcono | null;
  propiedades: Record<string, WikiValor>;
  posicion: string;
  editadoEl: string | null;
  creadoEl?: string | null;
  version: number;
}

export interface WikiBaseDatos {
  id: string;
  titulo: string;
  icono: WikiIcono | null;
  descripcion: string | null;
  paginaId: string;
  enLinea: boolean;
  propiedades: WikiPropiedad[];
  vistas: WikiVista[];
  filas: WikiFila[];
  version: number;
}

// ── Búsqueda, archivos, importación ──

export interface WikiResultadoBusqueda {
  id: string;
  titulo: string;
  icono: WikiIcono | null;
  ruta: WikiMiga[];
  fragmento: string;
  esFila: boolean;
}

export interface WikiArchivo {
  id: string;
  nombre: string;
  tipoMime: string;
  tamano: number;
}

export interface WikiInforme {
  paginas?: { creadas: number; actualizadas: number };
  basesDatos?: number;
  filas?: number;
  archivos?: number;
  omitidas?: { titulo: string; ruta: string; motivo: string }[];
  noConvertidos?: { paginaId?: string; paginaNotionId?: string; tipo: string }[];
  enlacesExternos?: { paginaId?: string; paginaNotionId?: string; url: string }[];
  error?: string;
}

export interface WikiImportacion {
  id: string;
  estado: 'en_curso' | 'completada' | 'fallida';
  inicio?: string;
  fin?: string | null;
  lanzadaPor?: string;
  informe?: WikiInforme | null;
}
