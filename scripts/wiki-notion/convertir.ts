// Exportación de Notion (wiki-export/) → paquete de importación de la Wiki (ZIP con import.json y files/).
// Uso: tsx scripts/wiki-notion/convertir.ts <wiki-export> <salida.zip>
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';
import { generateJSON } from '@tiptap/html/server';
import { getSchema, type JSONContent } from '@tiptap/core';
import { Node } from '@tiptap/pm/model';

import { wikiExtensions } from '../../src/app/features/wiki/editor/schema/index';
import { motivoExclusion } from './credenciales';
import { archivoDeRef, conGuiones, notionMdAHtml, type ArchivoRef, type Contexto, type Destino, type Hallazgos } from './notion-md-a-html';

const extensiones = wikiExtensions();
const esquema = getSchema(extensiones);

// ---- Documento ----

/** Página de Notion → documento Tiptap validado contra el esquema. */
export function documento(md: string, ctx: Contexto): { doc: JSONContent; hallazgos: Hallazgos } {
  const { html, hallazgos } = notionMdAHtml(md, ctx);
  const doc = generateJSON(html, extensiones) as JSONContent;
  // La vista de una base enlazada va aparte: el esquema no tiene ese atributo.
  let i = 0;
  const recorrer = (n: JSONContent) => {
    if (n.type === 'databaseBlock') {
      const v = hallazgos.vistas[i++];
      if (v) n.attrs = { ...n.attrs, vistaNotionId: v };
    }
    n.content?.forEach(recorrer);
  };
  recorrer(doc);
  validar(doc);
  return { doc, hallazgos };
}

/** Lanza si el documento no cumple el esquema. */
export function validar(doc: JSONContent): void {
  Node.fromJSON(esquema, doc).check();
}

const docVacio = (): JSONContent => ({ type: 'doc', content: [{ type: 'paragraph' }] });

// ---- Tipos de la exportación ----

interface Entrada {
  id: string;
  tipo: 'pagina' | 'fila' | 'base_datos';
  padreId: string | null;
  baseDatosId: string | null;
  posicion: number;
  titulo: string;
  icono: string | null;
  portada: unknown;
  anchoCompleto: boolean;
  ruta: string;
  avisos?: unknown[];
}

interface Omitida {
  notionId: string;
  titulo: string;
  ruta: string;
  motivo: string;
}

interface VistaNotion {
  url: string;
  config: Record<string, any>;
}

interface BaseExport {
  id: string;
  padreId: string | null;
  enLinea: boolean;
  titulo: string;
  icono: string | null;
  fetch: string;
  dataSources: { url: string; fetch: string; vistas: VistaNotion[] }[];
}

type Fila = Record<string, unknown>;

interface PropNotion {
  name: string;
  type: string;
  options?: { name: string; color?: string }[];
  groups?: Record<string, { name: string; color?: string }[]>;
  number_format?: string;
  format?: string;
  [k: string]: unknown;
}

// ---- Paquete ----

export interface Paquete {
  origen: string;
  generadoEl: string;
  paginas: Record<string, unknown>[];
  basesDatos: Record<string, unknown>[];
  archivos: { notionId: string; ruta: string; nombre: string; tipoMime: string; paginaNotionId: string | null }[];
  archivosPendientes: { archivoNotionId: string; nombre: string; paginaNotionId: string | null; uso: string; ref: string }[];
  omitidas: Omitida[];
  noConvertidos: { paginaNotionId: string; tipo: string }[];
  enlacesExternos: { paginaNotionId: string; url: string }[];
}

export interface Informe {
  paginas: number;
  normales: number;
  filas: number;
  paginasBase: number;
  basesDatos: number;
  vistas: number;
  basesEnlazadas: number;
  filasDuplicadas: number;
  omitidas: Omitida[];
  noConvertidos: Record<string, number>;
  enlacesExternos: number;
  enlacesExternosDistintos: number;
  archivosIncluidos: number;
  archivosPendientes: Record<string, number>;
  iconosDescartados: number;
  formulasSinValor: number;
  personasSinUsuario: number;
  huerfanas: number;
  invalidos: string[];
  avisos: string[];
}

const leerJson = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const leerJsonl = <T>(ruta: string): T[] =>
  readFileSync(ruta, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as T);

export const idEstable = (...partes: string[]) => createHash('sha1').update(partes.join('|')).digest('hex').slice(0, 16);

const idDeVista = (url: string) => url.replace(/^view:\/\//, '');

/** Quita etiquetas y entidades (títulos y valores de texto). */
export function textoPlano(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .trim();
}

const emoji = (s: string) => !/^(\/|https?:|notion:|icons\/|attachment:)/i.test(s) && !/^[\w./-]+$/.test(s);

const COLORES_OPCION = new Set(['default', 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']);
const colorOpcion = (c?: string) => (c && COLORES_OPCION.has(c) ? c : 'default');

const TIPOS: Record<string, string> = {
  title: 'titulo', text: 'texto', rich_text: 'texto', number: 'numero', select: 'select', multi_select: 'multiselect',
  status: 'estado', date: 'fecha', person: 'persona', people: 'persona', checkbox: 'casilla', url: 'url', email: 'email',
  phone_number: 'telefono', file: 'archivos', files: 'archivos', relation: 'relacion', created_time: 'creado_el',
  last_edited_time: 'editado_el', formula: 'calculado', rollup: 'calculado', created_by: 'persona', last_edited_by: 'persona',
};

const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.mp4': 'video/mp4', '.txt': 'text/plain', '.csv': 'text/csv', '.zip': 'application/zip',
};

/** Convierte la exportación completa. `archivosZip`: ruta en disco de cada archivo incluido. */
export function construirPaquete(dir: string): { paquete: Paquete; informe: Informe; archivosZip: Map<string, string> } {
  const informe: Informe = {
    paginas: 0, normales: 0, filas: 0, paginasBase: 0, basesDatos: 0, vistas: 0, basesEnlazadas: 0, filasDuplicadas: 0,
    omitidas: [], noConvertidos: {}, enlacesExternos: 0, enlacesExternosDistintos: 0, archivosIncluidos: 0,
    archivosPendientes: {}, iconosDescartados: 0, formulasSinValor: 0, personasSinUsuario: 0, huerfanas: 0, invalidos: [], avisos: [],
  };
  const dirManifest = join(dir, 'manifest');
  const dirPaginas = join(dir, 'pages');
  const dirBases = join(dir, 'databases');
  const dirArchivos = join(dir, 'files');

  // Manifiestos de todas las ramas; la primera aparición de cada id manda.
  const entradas = new Map<string, Entrada>();
  const omitidas = new Map<string, Omitida>();
  for (const f of readdirSync(dirManifest).filter((f) => f.endsWith('.jsonl')).sort()) {
    if (f.startsWith('omitidas-')) {
      for (const o of leerJsonl<{ id: string; titulo: string; ruta: string; motivo: string }>(join(dirManifest, f)))
        omitidas.set(o.id, { notionId: o.id, titulo: o.titulo, ruta: o.ruta ?? '', motivo: o.motivo });
    } else for (const e of leerJsonl<Entrada>(join(dirManifest, f))) if (!entradas.has(e.id)) entradas.set(e.id, e);
  }
  const usuarios = existsSync(join(dir, 'usuarios.json'))
    ? leerJson<Record<string, { nombre: string; email: string | null }>>(join(dir, 'usuarios.json'))
    : {};

  // Bases de datos y filas.
  const bases = new Map<string, BaseExport>();
  const filasPorFuente = new Map<string, Fila[]>();
  for (const f of readdirSync(dirBases).filter((f) => f.endsWith('.json') && !f.endsWith('.rows.json'))) {
    const b = leerJson<BaseExport>(join(dirBases, f));
    if (!b.dataSources?.length) {
      informe.avisos.push(`base de datos sin data source: ${b.titulo}`);
      continue;
    }
    bases.set(b.id, b);
    const filas = join(dirBases, f.replace(/\.json$/, '.rows.json'));
    if (existsSync(filas))
      for (const [url, lista] of Object.entries(leerJson<Record<string, Fila[]>>(filas)))
        if (!filasPorFuente.has(url) || filasPorFuente.get(url)!.length < lista.length) filasPorFuente.set(url, lista);
    if (b.dataSources.length > 1) informe.avisos.push(`«${b.titulo}» tiene ${b.dataSources.length} data sources; se usa el primero`);
  }

  // Vistas enlazadas: bases que comparten data source. La original es la que nació con él.
  const original = new Map<string, string>();
  const porFuente = new Map<string, BaseExport[]>();
  for (const b of bases.values()) {
    const url = b.dataSources[0].url;
    porFuente.set(url, [...(porFuente.get(url) ?? []), b]);
  }
  for (const [url, grupo] of porFuente) {
    const prefijo = url.replace('collection://', '').slice(0, 8);
    const orden = [...grupo].sort(
      (a, b) =>
        Number(b.id.startsWith(prefijo)) - Number(a.id.startsWith(prefijo)) ||
        b.dataSources[0].vistas.length - a.dataSources[0].vistas.length ||
        a.id.localeCompare(b.id),
    );
    for (const b of grupo) original.set(b.id, orden[0].id);
    informe.basesEnlazadas += grupo.length - 1;
  }
  const canonica = (id: string) => original.get(id) ?? id;
  const esEnlazada = (id: string) => canonica(id) !== id;

  // Candidatas: páginas, filas y páginas de base de datos.
  interface Candidata {
    id: string;
    tipo: 'pagina' | 'fila' | 'base';
    padreId: string | null;
    baseDatosId: string | null;
    posicion: number;
    titulo: string;
    icono: string | null;
    portada: unknown;
    anchoCompleto: boolean;
    ruta: string;
    fila?: Fila;
  }
  const candidatas = new Map<string, Candidata>();
  for (const e of entradas.values()) {
    if (e.tipo === 'pagina')
      candidatas.set(e.id, { id: e.id, tipo: 'pagina', padreId: e.padreId, baseDatosId: null, posicion: e.posicion ?? 0, titulo: textoPlano(e.titulo ?? ''), icono: e.icono, portada: e.portada, anchoCompleto: !!e.anchoCompleto, ruta: e.ruta ?? '' });
  }
  // Base a página completa → página propia con el mismo id; en línea → vive en la página que la contiene.
  for (const b of bases.values()) {
    const e = entradas.get(b.id);
    if (!b.enLinea)
      candidatas.set(b.id, { id: b.id, tipo: 'base', padreId: e?.padreId ?? b.padreId, baseDatosId: null, posicion: e?.posicion ?? 0, titulo: textoPlano(b.titulo || e?.titulo || ''), icono: b.icono ?? e?.icono ?? null, portada: e?.portada ?? null, anchoCompleto: !!e?.anchoCompleto, ruta: e?.ruta ?? '' });
  }
  // Filas: solo en la base original, en el orden de la consulta.
  const vistos = new Set<string>();
  for (const b of bases.values()) {
    if (esEnlazada(b.id)) continue;
    const filas = filasPorFuente.get(b.dataSources[0].url) ?? [];
    const titulo = tituloDe(b);
    filas.forEach((f, i) => {
      const id = idDeUrl(String(f['url'] ?? ''));
      if (!id || vistos.has(id)) return;
      vistos.add(id);
      const e = entradas.get(id);
      candidatas.set(id, { id, tipo: 'fila', padreId: null, baseDatosId: b.id, posicion: i, titulo: textoPlano(String((titulo && f[titulo]) ?? e?.titulo ?? '')), icono: e?.icono ?? null, portada: e?.portada ?? null, anchoCompleto: !!e?.anchoCompleto, ruta: e?.ruta ?? '', fila: f });
    });
  }
  for (const e of entradas.values()) {
    if (e.tipo !== 'fila') continue;
    const baseId = e.baseDatosId ? canonica(e.baseDatosId) : null;
    if (candidatas.has(e.id)) {
      if (e.baseDatosId && esEnlazada(e.baseDatosId)) informe.filasDuplicadas++;
      continue;
    }
    if (!baseId || !bases.has(baseId)) {
      informe.avisos.push(`fila sin base de datos exportada: ${e.titulo}`);
      continue;
    }
    candidatas.set(e.id, { id: e.id, tipo: 'fila', padreId: null, baseDatosId: baseId, posicion: e.posicion ?? 0, titulo: textoPlano(e.titulo ?? ''), icono: e.icono, portada: e.portada, anchoCompleto: !!e.anchoCompleto, ruta: e.ruta ?? '' });
  }

  // Credenciales: cada página vuelve a pasar el filtro; también las bases.
  const textos = new Map<string, string>();
  const omitir = (id: string, titulo: string, ruta: string, motivo: string) => {
    if (!omitidas.has(id)) omitidas.set(id, { notionId: id, titulo, ruta, motivo });
  };
  for (const c of candidatas.values()) {
    const ruta = join(dirPaginas, `${c.id}.md`);
    if (c.tipo === 'base') {
      const b = bases.get(c.id)!;
      const m = motivoExclusion(b.fetch + '\n' + b.dataSources.map((d) => d.fetch).join('\n'), c.titulo, c.id);
      if (m) omitir(c.id, c.titulo, c.ruta, m);
      continue;
    }
    if (!existsSync(ruta)) {
      if (c.tipo === 'fila' && c.fila) {
        const m = motivoExclusion(JSON.stringify(c.fila), c.titulo, c.id);
        if (m) omitir(c.id, c.titulo, c.ruta, m);
        else informe.avisos.push("filas sin .md (solo propiedades)");
        continue;
      }
      omitir(c.id, c.titulo, c.ruta, 'sin .md exportado');
      continue;
    }
    const md = readFileSync(ruta, 'utf8');
    if (md.includes('<content>') && !md.includes('</content>')) informe.avisos.push('páginas sin </content> (¿truncadas o a medio extraer?)');
    const m = motivoExclusion(md, c.titulo, c.id);
    if (m) omitir(c.id, c.titulo, c.ruta, m);
    else textos.set(c.id, md);
  }
  for (const b of bases.values()) {
    if (!b.enLinea) continue;
    const m = motivoExclusion(b.fetch + '\n' + b.dataSources.map((d) => d.fetch).join('\n'), b.titulo, b.id);
    if (m) omitir(b.id, textoPlano(b.titulo), entradas.get(b.id)?.ruta ?? '', m);
  }
  // Lo que cuelga de algo omitido también se omite.
  const padreDe = (id: string): string | null => {
    const c = candidatas.get(id);
    if (c) return c.baseDatosId ?? c.padreId;
    const b = bases.get(id);
    return b ? b.padreId : null;
  };
  for (let cambio = true; cambio; ) {
    cambio = false;
    for (const id of [...candidatas.keys(), ...bases.keys()]) {
      if (omitidas.has(id)) continue;
      const p = padreDe(id);
      if (p && omitidas.has(p)) {
        const c = candidatas.get(id);
        omitir(id, c?.titulo ?? textoPlano(bases.get(id)?.titulo ?? ''), c?.ruta ?? '', 'padre omitido');
        cambio = true;
      }
    }
  }
  for (const id of omitidas.keys()) {
    candidatas.delete(id);
    bases.delete(id);
  }
  // Una base original omitida arrastra a sus vistas enlazadas.
  for (const [id, o] of original) if (!bases.has(o) && bases.has(id)) { bases.delete(id); candidatas.delete(id); }

  // Bloques exportados aparte (ai_block, synced_block): también pasan el filtro de credenciales.
  const bloquesExport = new Map<string, string>();
  const dirBloques = join(dir, 'blocks');
  if (existsSync(dirBloques))
    for (const f of readdirSync(dirBloques).filter((f) => f.endsWith('.md'))) {
      const id = f.replace(/\.md$/, '');
      const md = readFileSync(join(dirBloques, f), 'utf8');
      if (motivoExclusion(md, '', id)) informe.avisos.push('bloque exportado con credenciales: no se inserta');
      else bloquesExport.set(id, md);
    }

  // Contexto de resolución de enlaces.
  const idsCandidatas = new Set(candidatas.keys());
  const tituloBase = (id: string) => textoPlano(bases.get(id)?.titulo ?? '');
  const ctx: Contexto = {
    pagina(id): Destino {
      const o = omitidas.get(id);
      if (o) return { estado: 'omitida', titulo: o.titulo };
      const c = candidatas.get(id);
      if (c) return { estado: 'pagina', notionId: id, titulo: c.titulo };
      const b = bases.get(id);
      if (b?.enLinea && b.padreId && idsCandidatas.has(b.padreId)) return { estado: 'pagina', notionId: b.padreId, titulo: candidatas.get(b.padreId)!.titulo };
      return { estado: 'desconocida' };
    },
    base(id): Destino {
      const o = omitidas.get(id);
      if (o) return { estado: 'omitida', titulo: o.titulo };
      const b = bases.get(id);
      if (!b) return ctx.pagina(id);
      if (!b.enLinea) return { estado: 'pagina', notionId: id, titulo: candidatas.get(id)?.titulo ?? tituloBase(id) };
      return { estado: 'bloque', baseDatosNotionId: canonica(id), vistaNotionId: esEnlazada(id) ? idDeVista(b.dataSources[0].vistas[0]?.url ?? '') || null : null, titulo: tituloBase(id) };
    },
    usuario: (id) => usuarios[id]?.nombre ?? null,
    bloque: (id) => bloquesExport.get(id) ?? null,
  };

  // Archivos: incluidos si están descargados en files/, si no, pendientes.
  const enDisco = new Map<string, string>();
  if (existsSync(dirArchivos))
    for (const f of readdirSync(dirArchivos)) {
      const m = f.match(/^([0-9a-f-]{36})/i);
      if (m) enDisco.set(m[1].toLowerCase(), join(dirArchivos, f));
    }
  const archivos = new Map<string, Paquete['archivos'][number]>();
  const pendientes = new Map<string, Paquete['archivosPendientes'][number]>();
  const archivosZip = new Map<string, string>();
  const usarArchivo = (a: ArchivoRef, paginaId: string | null, uso: string) => {
    const disco = enDisco.get(a.archivoNotionId);
    if (disco) {
      if (archivos.has(a.archivoNotionId)) return;
      const ext = extname(disco).toLowerCase() || extname(a.nombre).toLowerCase();
      const ruta = `files/${a.archivoNotionId}${ext}`;
      archivos.set(a.archivoNotionId, { notionId: a.archivoNotionId, ruta, nombre: a.nombre || basename(disco), tipoMime: MIME[ext] ?? 'application/octet-stream', paginaNotionId: paginaId });
      archivosZip.set(ruta, disco);
      return;
    }
    if (!pendientes.has(a.archivoNotionId)) pendientes.set(a.archivoNotionId, { archivoNotionId: a.archivoNotionId, nombre: a.nombre, paginaNotionId: paginaId, uso, ref: a.ref });
  };

  const icono = (s: string | null, paginaId: string | null) => {
    if (!s) return null;
    const a = archivoDeRef(s);
    if (a) {
      usarArchivo(a, paginaId, 'icono');
      return { tipo: 'archivo', archivoNotionId: a.archivoNotionId };
    }
    if (emoji(s)) return { tipo: 'emoji', valor: s };
    informe.iconosDescartados++;
    return null;
  };

  const portada = (p: unknown, paginaId: string): Record<string, unknown> | null => {
    if (!p) return null;
    const o = (typeof p === 'string' ? { url: p } : p) as Record<string, any>;
    const url: string = o['external']?.url ?? o['file']?.url ?? o['url'] ?? '';
    const posY = typeof o['posicionY'] === 'number' ? o['posicionY'] : typeof o['position'] === 'number' ? o['position'] : undefined;
    const conPos = (r: Record<string, unknown>) => (posY === undefined ? r : { ...r, posicionY: posY });
    const galeria = url.match(/\/images\/page-cover\/([^/?#]+?)\.\w+(?:[?#].*)?$/);
    if (galeria) {
      if (/^(gradients_|solid_)/.test(galeria[1])) return { tipo: 'degradado', valor: galeria[1] };
      return conPos({ tipo: 'url', url: `https://www.notion.so/images/page-cover/${galeria[0].split('/').pop()!.split(/[?#]/)[0]}` });
    }
    const a = archivoDeRef(url);
    const subida = o['type'] === 'file' || /(secure\.notion-static|prod-files-secure|file\.notion\.so)/.test(url);
    if (a || subida) {
      const ref = a ?? { archivoNotionId: url.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0].toLowerCase() ?? idEstable(url), nombre: '', ref: url };
      usarArchivo(ref, paginaId, 'portada');
      return conPos({ tipo: 'archivo', archivoNotionId: ref.archivoNotionId });
    }
    if (/^https:\/\//.test(url)) return conPos({ tipo: 'url', url });
    informe.avisos.push(`portada no reconocida en «${candidatas.get(paginaId)?.titulo ?? ''}»`);
    return null;
  };

  // Bases de datos: propiedades, vistas y valores.
  const fuenteABase = new Map<string, string>();
  for (const b of bases.values()) fuenteABase.set(b.dataSources[0].url, canonica(b.id));
  const esquemas = new Map<string, { defs: Map<string, PropNotion>; props: Record<string, unknown>[]; ids: Map<string, string>; opciones: Map<string, Map<string, string>> }>();

  const basesDatos: Record<string, unknown>[] = [];
  for (const b of bases.values()) {
    if (esEnlazada(b.id)) continue;
    const ds = b.dataSources[0];
    const defs = esquemaDe(ds.fetch);
    const ids = new Map<string, string>();
    const opciones = new Map<string, Map<string, string>>();
    // Orden: título, luego el de la primera vista, luego el resto.
    const orden = [...defs.keys()].sort((x, y) => {
      const v = ds.vistas[0]?.config['displayProperties'] as string[] | undefined;
      const px = defs.get(x)!.type === 'title' ? -2 : v?.includes(x) ? v.indexOf(x) : 999;
      const py = defs.get(y)!.type === 'title' ? -2 : v?.includes(y) ? v.indexOf(y) : 999;
      return px - py;
    });
    const props = orden.map((nombre) => {
      const p = defs.get(nombre)!;
      const nid = idEstable(ds.url, nombre);
      ids.set(nombre, nid);
      const tipo = TIPOS[p.type] ?? 'texto';
      const config: Record<string, unknown> = {};
      const ops = new Map<string, string>();
      const opcion = (o: { name: string; color?: string }) => {
        const id = idEstable(o.name);
        ops.set(o.name, id);
        return { id, nombre: o.name, color: colorOpcion(o.color) };
      };
      if (p.type === 'select' || p.type === 'multi_select') config['opciones'] = (p.options ?? []).map(opcion);
      if (p.type === 'status') {
        const g = p.groups ?? {};
        const lista = [...(g['to_do'] ?? []), ...(g['in_progress'] ?? []), ...(g['complete'] ?? [])];
        config['opciones'] = lista.map(opcion);
        config['grupos'] = {
          pendiente: (g['to_do'] ?? []).map((o) => idEstable(o.name)),
          en_curso: (g['in_progress'] ?? []).map((o) => idEstable(o.name)),
          completado: (g['complete'] ?? []).map((o) => idEstable(o.name)),
        };
      }
      if (p.type === 'number') {
        const f = String(p.number_format ?? p.format ?? '');
        if (f) config['formato'] = /euro/.test(f) ? 'euro' : /percent/.test(f) ? 'porcentaje' : 'numero';
      }
      if (p.type === 'relation') {
        const rel = (p['dataSourceUrl'] ?? p['data_source_url'] ?? (p['relation'] as any)?.data_source_url ?? (p['relation'] as any)?.dataSourceUrl) as string | undefined;
        const destino = rel ? fuenteABase.get(rel) : undefined;
        if (destino) config['baseDatosRelacionadaNotionId'] = destino;
        else informe.avisos.push(`relación sin base exportada: ${textoPlano(b.titulo)} / ${nombre}`);
      }
      if (['formula', 'rollup', 'created_by', 'last_edited_by', 'created_time', 'last_edited_time'].includes(p.type) || !TIPOS[p.type])
        config['soloLectura'] = true;
      opciones.set(nombre, ops);
      return { notionId: nid, nombre, tipo, config };
    });
    esquemas.set(b.id, { defs, props, ids, opciones });

    const vistas = ds.vistas.map((v) => vista(v, defs, ids, opciones, usuarios, informe));
    // Vistas de las bases enlazadas a esta: se suman a la original.
    for (const otra of bases.values())
      if (otra.id !== b.id && canonica(otra.id) === b.id)
        for (const v of otra.dataSources[0].vistas) {
          const x = vista(v, defs, ids, opciones, usuarios, informe);
          if (!x['nombre'] || x['nombre'] === 'Tabla') x['nombre'] = textoPlano(otra.titulo) || 'Vista enlazada';
          if (!vistas.some((y) => y['notionId'] === x['notionId'])) vistas.push(x);
        }
    informe.vistas += vistas.length;
    const desc = ds.fetch.match(/The description of this Data Source is: (.*)/)?.[1]?.trim();
    basesDatos.push({
      notionId: b.id,
      paginaNotionId: b.enLinea ? b.padreId : b.id,
      enLinea: b.enLinea,
      titulo: textoPlano(b.titulo),
      icono: icono(b.icono, b.enLinea ? b.padreId : b.id),
      ...(desc ? { descripcion: desc } : {}),
      propiedades: props,
      vistas,
    });
  }
  informe.basesDatos = basesDatos.length;

  // Páginas.
  const noConvertidos: Paquete['noConvertidos'] = [];
  const enlacesExternos: Paquete['enlacesExternos'] = [];
  const profundidad = (id: string, n = 0): number => {
    const p = padreDe(id);
    return p && n < 50 && (candidatas.has(p) || bases.has(p)) ? profundidad(p, n + 1) : n;
  };
  const paginas: Record<string, unknown>[] = [];
  for (const c of [...candidatas.values()].sort((a, b) => profundidad(a.id) - profundidad(b.id))) {
    let contenido: JSONContent = docVacio();
    if (c.tipo === 'base' && esEnlazada(c.id)) {
      // Página de una vista enlazada: bloque que apunta a la base original con su vista.
      const b = bases.get(c.id)!;
      contenido = { type: 'doc', content: [{ type: 'databaseBlock', attrs: { baseDatosId: null, baseDatosNotionId: canonica(c.id), vistaId: null, titulo: c.titulo, vistaNotionId: idDeVista(b.dataSources[0].vistas[0]?.url ?? '') || null } }] };
      validar(contenido);
    } else if (c.tipo === 'base') contenido = docVacio();
    else {
      const md = textos.get(c.id);
      if (md !== undefined) {
        let r: ReturnType<typeof documento>;
        try {
          r = documento(md, ctx);
        } catch (e) {
          // Sin el mensaje: puede llevar texto de la página.
          informe.invalidos.push(c.id);
          continue;
        }
        contenido = r.doc;
        r.hallazgos.noConvertidos.forEach((tipo) => {
          noConvertidos.push({ paginaNotionId: c.id, tipo });
          informe.noConvertidos[tipo] = (informe.noConvertidos[tipo] ?? 0) + 1;
        });
        r.hallazgos.enlacesExternos.forEach((url) => enlacesExternos.push({ paginaNotionId: c.id, url }));
        r.hallazgos.archivos.forEach((a) => usarArchivo(a, c.id, 'contenido'));
      }
    }
    const padre = c.tipo === 'fila' ? null : c.padreId;
    if (padre && !candidatas.has(padre)) informe.huerfanas++;
    let propiedades: Record<string, unknown> = {};
    if (c.tipo === 'fila' && c.baseDatosId) {
      const fila = c.fila ?? propiedadesDeMd(textos.get(c.id));
      const esq = esquemas.get(c.baseDatosId);
      if (esq && fila) propiedades = valores(fila, esq, usuarios, informe, (a) => usarArchivo(a, c.id, 'propiedad'));
    }
    paginas.push({
      notionId: c.id,
      padreNotionId: padre,
      baseDatosNotionId: c.tipo === 'fila' ? c.baseDatosId : null,
      posicion: c.posicion,
      titulo: c.titulo,
      icono: icono(c.icono, c.id),
      portada: portada(c.portada, c.id),
      anchoCompleto: c.anchoCompleto,
      contenido,
      propiedades,
    });
    informe.paginas++;
    if (c.tipo === 'fila') informe.filas++;
    else if (c.tipo === 'base') informe.paginasBase++;
    else informe.normales++;
  }

  informe.omitidas = [...omitidas.values()];
  informe.enlacesExternos = enlacesExternos.length;
  informe.enlacesExternosDistintos = new Set(enlacesExternos.map((e) => e.url)).size;
  informe.archivosIncluidos = archivos.size;
  for (const p of pendientes.values()) informe.archivosPendientes[p.uso] = (informe.archivosPendientes[p.uso] ?? 0) + 1;

  const paquete: Paquete = {
    origen: 'notion:APOLO ENERGIES',
    generadoEl: new Date().toISOString(),
    paginas,
    basesDatos,
    archivos: [...archivos.values()],
    archivosPendientes: [...pendientes.values()],
    omitidas: informe.omitidas,
    noConvertidos,
    enlacesExternos,
  };
  return { paquete, informe, archivosZip };
}

// ---- Auxiliares de bases de datos ----

function idDeUrl(url: string): string | null {
  const m = url.match(/([0-9a-f]{32})(?:[?#].*)?$/i);
  return m ? conGuiones(m[1]) : null;
}

/** Esquema (`schema` de data-source-state) por nombre de propiedad. */
function esquemaDe(fetch: string): Map<string, PropNotion> {
  const m = fetch.match(/<data-source-state>\s*(\{[\s\S]*?\})\s*<\/data-source-state>/);
  const estado = m ? (JSON.parse(m[1]) as { schema?: Record<string, PropNotion> }) : {};
  return new Map(Object.entries(estado.schema ?? {}).map(([k, v]) => [k, { ...v, name: v.name || k }]));
}

function tituloDe(b: BaseExport): string | null {
  for (const [k, v] of esquemaDe(b.dataSources[0].fetch)) if (v.type === 'title') return k;
  return null;
}

/** `<properties>{…}</properties>` de la página de una fila (si no está en rows.json). */
function propiedadesDeMd(md: string | undefined): Fila | null {
  const m = md?.match(/<properties>\s*(\{[\s\S]*?\})\s*<\/properties>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]) as Fila;
  } catch {
    return null;
  }
}

const lista = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== 'string' || !v.trim()) return [];
  if (v.trim().startsWith('[')) {
    try {
      return (JSON.parse(v) as unknown[]).map(String);
    } catch {
      return [v];
    }
  }
  return [v];
};

function persona(url: string, usuarios: Record<string, { nombre: string; email: string | null }>, informe: Informe) {
  const id = url.replace('user://', '').split('/')[0];
  const u = usuarios[id];
  if (!u) informe.personasSinUsuario++;
  return { email: u?.email ?? null, nombre: u?.nombre ?? 'Usuario de Notion' };
}

/** Valores de una fila (formato plano de Notion) → `{propNotionId: valor}` de data-model.md. */
export function valores(
  fila: Fila,
  esq: { defs: Map<string, PropNotion>; ids: Map<string, string>; opciones: Map<string, Map<string, string>>; props: Record<string, unknown>[] },
  usuarios: Record<string, { nombre: string; email: string | null }>,
  informe: Informe,
  archivo: (a: ArchivoRef) => void,
): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  for (const [nombre, p] of esq.defs) {
    const id = esq.ids.get(nombre)!;
    const v = fila[nombre];
    const ops = esq.opciones.get(nombre) ?? new Map<string, string>();
    // Opción que falta en el esquema: se añade.
    const opcion = (n: string) => {
      let o = ops.get(n);
      if (!o) {
        o = idEstable(n);
        ops.set(n, o);
        const def = esq.props.find((x) => x['notionId'] === id);
        const cfg = (def?.['config'] ?? {}) as { opciones?: unknown[] };
        (cfg.opciones ??= []).push({ id: o, nombre: n, color: 'default' });
      }
      return o;
    };
    switch (p.type) {
      case 'title':
        break;
      case 'date': {
        const ini = fila[`date:${nombre}:start`];
        if (ini) r[id] = { inicio: String(ini), fin: fila[`date:${nombre}:end`] ? String(fila[`date:${nombre}:end`]) : null, conHora: Number(fila[`date:${nombre}:is_datetime`]) === 1 };
        break;
      }
      case 'number':
        if (v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v))) r[id] = Number(v);
        break;
      case 'select':
      case 'status':
        if (typeof v === 'string' && v) r[id] = opcion(v);
        break;
      case 'multi_select': {
        const l = lista(v);
        if (l.length) r[id] = l.map(opcion);
        break;
      }
      case 'person':
      case 'people':
      case 'created_by':
      case 'last_edited_by': {
        const l = lista(v).filter((x) => x.startsWith('user://'));
        if (l.length) r[id] = l.map((u) => persona(u, usuarios, informe));
        break;
      }
      case 'checkbox':
        if (v === '__YES__' || v === true || v === 1 || v === '1') r[id] = true;
        break;
      case 'file':
      case 'files': {
        const ids: string[] = [];
        for (const x of lista(v)) {
          let ref = x;
          if (x.startsWith('file://')) {
            try {
              ref = (JSON.parse(decodeURIComponent(x.slice('file://'.length))) as { source?: string }).source ?? x;
            } catch {
              /* se queda como está */
            }
          }
          const a = archivoDeRef(ref);
          if (a) {
            archivo(a);
            ids.push(a.archivoNotionId);
          }
        }
        if (ids.length) r[id] = ids;
        break;
      }
      case 'relation': {
        const ids = lista(v).map(idDeUrl).filter((x): x is string => !!x);
        if (ids.length) r[id] = ids;
        break;
      }
      case 'formula':
      case 'rollup':
        if (typeof v === 'string' && v.startsWith('formulaResult://')) informe.formulasSinValor++;
        else if (v !== null && v !== undefined && v !== '') r[id] = textoPlano(String(v));
        break;
      default:
        if (v !== null && v !== undefined && v !== '') r[id] = textoPlano(String(v));
    }
  }
  return r;
}

const OPERADORES: Record<string, string> = {
  enum_is: 'es', enum_is_not: 'no_es', enum_contains: 'contiene', enum_does_not_contain: 'no_contiene',
  status_is: 'es', status_is_not: 'no_es', string_is: 'es', string_is_not: 'no_es', string_contains: 'contiene',
  string_does_not_contain: 'no_contiene', is_empty: 'vacio', is_not_empty: 'no_vacio', number_equals: 'es',
  number_does_not_equal: 'no_es', number_greater_than: 'mayor', number_less_than: 'menor', date_is_before: 'antes',
  date_is_after: 'despues', date_is: 'es', relation_contains: 'contiene', relation_does_not_contain: 'no_contiene',
  person_contains: 'contiene', person_does_not_contain: 'no_contiene',
};

/** Vista de Notion → `{notionId, nombre, tipo, config}` (research.md R7). */
export function vista(
  v: VistaNotion,
  defs: Map<string, PropNotion>,
  ids: Map<string, string>,
  opciones: Map<string, Map<string, string>>,
  usuarios: Record<string, { nombre: string; email: string | null }>,
  informe: Informe,
): Record<string, unknown> {
  const c = v.config;
  const tipoNotion = String(c['type'] ?? 'table');
  const tipo = tipoNotion === 'board' ? 'tablero' : 'tabla';
  const pid = (n: unknown) => (typeof n === 'string' ? ids.get(n) : undefined);
  const titulo = [...defs.entries()].find(([, p]) => p.type === 'title')?.[0];
  const config: Record<string, unknown> = {};

  const mostradas = ((c['displayProperties'] as string[] | undefined) ?? []).map(pid).filter((x): x is string => !!x);
  config['visibles'] = tipoNotion === 'list' ? [pid(titulo)].filter(Boolean) : mostradas;
  const anchos = c['columnWidths'] as Record<string, number> | undefined;
  if (anchos) config['anchos'] = Object.fromEntries(Object.entries(anchos).flatMap(([k, w]) => (pid(k) ? [[pid(k)!, Math.round(w)]] : [])));
  const grupo = c['groupBy'] as { property?: string; hideEmptyGroups?: boolean } | undefined;
  if (grupo?.property && pid(grupo.property)) {
    config['agruparPor'] = pid(grupo.property);
    config['ocultarGruposVacios'] = !!grupo.hideEmptyGroups;
  }
  const sorts = c['sorts'] as { property: string; direction: string }[] | undefined;
  if (sorts?.length) config['orden'] = sorts.flatMap((s) => (pid(s.property) ? [{ propiedadId: pid(s.property), dir: s.direction === 'descending' ? 'desc' : 'asc' }] : []));

  const filtros: Record<string, unknown>[] = [];
  for (const f of (c['simpleFilters'] as { filter: Record<string, any> }[] | undefined) ?? []) {
    const { operator, property, value } = f.filter;
    const propiedadId = pid(property);
    if (!propiedadId) continue;
    const crudos = (Array.isArray(value) ? value : value ? [value] : []) as any[];
    // `{type:'exact'}` sin valor: filtro a medio configurar en Notion, no filtra nada.
    const valoresF = crudos.filter((x) => !(x && typeof x === 'object' && !('value' in x))).map((x) => (x && typeof x === 'object' ? x.value : x));
    if (!valoresF.length && !['is_empty', 'is_not_empty'].includes(operator)) continue;
    if (crudos.some((x) => x?.type === 'is_group')) {
      // Grupo de estado («To-do», «In progress», «Complete») → sus opciones.
      const g = String(valoresF[0]).toLowerCase().replace(/[\s-]/g, '_');
      const clave = g.startsWith('to') ? 'to_do' : g.startsWith('in') ? 'in_progress' : 'complete';
      const ids = (defs.get(property)?.groups?.[clave] ?? []).map((o) => idEstable(o.name));
      if (ids.length) filtros.push({ propiedadId, operador: 'es', valor: ids });
      continue;
    }
    if (operator === 'person_contains' && valoresF.includes('me')) {
      filtros.push({ propiedadId, operador: 'persona_contiene_yo' });
      continue;
    }
    if (operator === 'checkbox_is') {
      filtros.push({ propiedadId, operador: valoresF[0] === true || valoresF[0] === 'true' ? 'marcada' : 'no_marcada' });
      continue;
    }
    const operador = OPERADORES[operator];
    if (!operador) {
      informe.avisos.push(`filtro no convertido (${operator}) en la vista «${c['name'] ?? ''}»`);
      continue;
    }
    const ops = opciones.get(property);
    const tipoProp = defs.get(property)?.type ?? '';
    const conv = valoresF.map((x: unknown) => {
      if (['select', 'multi_select', 'status'].includes(tipoProp) && typeof x === 'string') return ops?.get(x) ?? idEstable(x);
      if (tipoProp === 'person' && typeof x === 'string' && x.startsWith('user://')) return persona(x, usuarios, informe).email;
      if (tipoProp === 'relation' && typeof x === 'string') return idDeUrl(x) ?? x;
      return x;
    });
    const filtro: Record<string, unknown> = { propiedadId, operador };
    if (conv.length === 1) filtro['valor'] = conv[0];
    else if (conv.length > 1) filtro['valor'] = conv;
    filtros.push(filtro);
  }
  if (filtros.length) config['filtros'] = filtros;

  const nombre = String(c['name'] ?? '').trim() || (tipo === 'tablero' ? 'Tablero' : 'Tabla');
  return { notionId: idDeVista(v.url), nombre, tipo, config };
}

// ---- ZIP e informe ----

async function escribirZip(salida: string, paquete: Paquete, archivosZip: Map<string, string>): Promise<void> {
  const zip = new ZipArchive({ zlib: { level: 9 } });
  const destino = createWriteStream(salida);
  const fin = new Promise<void>((ok, ko) => {
    destino.on('close', () => ok());
    zip.on('error', ko);
  });
  zip.pipe(destino);
  zip.append(JSON.stringify(paquete), { name: 'import.json' });
  for (const [ruta, disco] of archivosZip) zip.file(disco, { name: ruta });
  await zip.finalize();
  await fin;
}

function imprimir(i: Informe): void {
  const l = (s = '') => console.log(s);
  l('Conversión Notion → Wiki');
  l(`  Páginas: ${i.paginas} (normales ${i.normales}, filas ${i.filas}, páginas de base de datos ${i.paginasBase})`);
  l(`  Bases de datos: ${i.basesDatos} · vistas: ${i.vistas} · vistas enlazadas fusionadas: ${i.basesEnlazadas} · filas duplicadas descartadas: ${i.filasDuplicadas}`);
  l(`  Omitidas: ${i.omitidas.length}`);
  for (const o of i.omitidas) l(`    - ${o.titulo} — ${o.ruta || '(raíz)'} — ${o.motivo}`);
  l(`  Bloques no convertidos: ${Object.values(i.noConvertidos).reduce((a, b) => a + b, 0)}`);
  for (const [t, n] of Object.entries(i.noConvertidos).sort((a, b) => b[1] - a[1])) l(`    - ${t}: ${n}`);
  l(`  Enlaces a Notion no resueltos: ${i.enlacesExternos} (${i.enlacesExternosDistintos} distintos)`);
  l(`  Archivos incluidos: ${i.archivosIncluidos} · pendientes: ${Object.values(i.archivosPendientes).reduce((a, b) => a + b, 0)} ${JSON.stringify(i.archivosPendientes)}`);
  l(`  Iconos descartados (/icons, custom_emoji): ${i.iconosDescartados} · fórmulas sin valor: ${i.formulasSinValor} · personas sin usuario: ${i.personasSinUsuario}`);
  l(`  Documentos que no pasan check(): ${i.invalidos.length}${i.invalidos.length ? ` (${i.invalidos.join(', ')})` : ''}`);
  l(`  Páginas cuyo padre no está en el paquete (quedan como raíz): ${i.huerfanas}`);
  if (i.avisos.length) {
    l(`  Avisos: ${i.avisos.length}`);
    const cuenta = new Map<string, number>();
    i.avisos.forEach((a) => cuenta.set(a, (cuenta.get(a) ?? 0) + 1));
    for (const [a, n] of cuenta) l(`    - ${a}${n > 1 ? ` (×${n})` : ''}`);
  }
}

async function main(): Promise<void> {
  const [dir, salida] = process.argv.slice(2);
  if (!dir || !salida) {
    console.error('Uso: tsx scripts/wiki-notion/convertir.ts <wiki-export> <salida.zip>');
    process.exit(2);
  }
  const { paquete, informe, archivosZip } = construirPaquete(dir);
  await escribirZip(salida, paquete, archivosZip);
  imprimir(informe);
  console.log(`  ZIP: ${salida}`);
  if (informe.invalidos.length) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
