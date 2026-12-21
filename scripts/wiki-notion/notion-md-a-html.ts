// Markdown de Notion (salida de notion-fetch) → HTML que entienden los parseHTML del esquema de la Wiki.
import MarkdownIt from 'markdown-it';
import { Window } from 'happy-dom';

/** Destino de un enlace a página o base de datos de Notion. */
export type Destino =
  | { estado: 'pagina'; notionId: string; titulo: string }
  | { estado: 'bloque'; baseDatosNotionId: string; vistaNotionId: string | null; titulo: string }
  | { estado: 'omitida'; titulo: string }
  | { estado: 'desconocida' };

/** Lo que el conversor sabe del resto de la exportación. */
export interface Contexto {
  /** Página, fila o base de datos (su página o la que la contiene) por id de Notion. */
  pagina(id: string): Destino;
  /** Base de datos de un bloque `<database>`: bloque en línea o página. */
  base(id: string): Destino;
  /** Nombre visible de un usuario de Notion. */
  usuario(id: string): string | null;
  /** Texto exportado de un bloque (ai_block, synced_block) por id; null si no está. */
  bloque?(id: string): string | null;
}

export interface ArchivoRef {
  archivoNotionId: string;
  nombre: string;
  ref: string;
}

/** Lo que se encuentra al convertir una página. */
export interface Hallazgos {
  noConvertidos: string[];
  enlacesExternos: string[];
  archivos: ArchivoRef[];
  /** vistaNotionId de cada databaseBlock, en orden de documento. */
  vistas: (string | null)[];
}

const md = new MarkdownIt({ html: true, breaks: true, linkify: false });
md.disable('code'); // la sangría de Notion no es código

const ventana = new Window({
  settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true },
});
const documento = ventana.document;

// Etiquetas de formato en línea que se dejan tal cual; el resto se renombra a n-<nombre>.
const EN_LINEA = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'del', 'strike', 'code', 'span', 'a', 'br', 'sub', 'sup', 'mark']);
const VACIAS = new Set(['br', 'hr', 'img']);
/** Bloques internos de Notion: sin contenido exportado se descartan. */
const INTERNOS = new Set(['ai_block', 'synced_block', 'copy_indicator']);
const ETIQUETA = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;

const ID = /([0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

/** 32 hex → 8-4-4-4-12 en minúscula. */
export function conGuiones(id: string): string {
  const s = id.replace(/-/g, '').toLowerCase();
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** Id de página de una URL de Notion (app.notion.com/p/…, notion.so/Titulo-…, /id). null si no lo es. */
export function idDeUrlNotion(url: string | null | undefined): string | null {
  if (!url) return null;
  const sinAncla = url.split('#')[0].split('?')[0];
  const esNotion = /^(https?:\/\/)?([\w-]+\.)?(notion\.so|notion\.site|app\.notion\.com)\//i.test(sinAncla) || /^\/[0-9a-f-]{32,36}$/i.test(sinAncla);
  if (!esNotion) return null;
  const ids = sinAncla.match(new RegExp(ID.source, 'gi'));
  return ids ? conGuiones(ids[ids.length - 1]) : null;
}

/** Contenido entre `<content>` y `</content>`; si no hay, el texto entero. */
export function extraerContenido(texto: string): string {
  const ini = texto.indexOf('<content>');
  const fin = texto.lastIndexOf('</content>');
  // <content> sin cierre: hasta el final.
  if (ini >= 0 && fin < ini) return texto.slice(ini + '<content>'.length).replace(/<\/page>\s*$/, '').replace(/^\n/, '');
  if (ini < 0) {
    // Página sin <content> (p. ej. en blanco): fuera envoltorio y cabeceras.
    if (!/^\s*<page[\s>]/.test(texto) || !/<(ancestor-path|properties)>/.test(texto)) return texto;
    return texto
      .replace(/^\s*<page[^>]*>\n?/, '')
      .replace(/<\/page>\s*$/, '')
      .replace(/<(ancestor-path|properties|iconMetadata)>[\s\S]*?<\/\1>\n?/g, '');
  }
  return texto.slice(ini + '<content>'.length, fin).replace(/^\n/, '');
}

/** Paso 1: renombra etiquetas y separa cada línea en su propio bloque (en Notion cada línea es un bloque). */
export function preparar(contenido: string): string {
  const renombrar = (linea: string) =>
    linea.replace(ETIQUETA, (todo, cierre: string, nombre: string, attrs: string, auto: string) => {
      const n = nombre.toLowerCase();
      if (EN_LINEA.has(n) || VACIAS.has(n)) return todo;
      if (cierre) return `</n-${n}>`;
      return auto ? `<n-${n}${attrs}></n-${n}>` : `<n-${n}${attrs}>`;
    });
  const salida: string[] = [];
  let enCodigo = false;
  let anterior = '';
  for (let linea of contenido.split('\n')) {
    const t = linea.trim();
    const valla = t.startsWith('```');
    if (enCodigo) {
      salida.push(linea);
      if (valla) enCodigo = false;
      anterior = valla ? t : '';
      continue;
    }
    if (valla) enCodigo = true;
    else {
      linea = renombrar(linea);
      // Color de bloque `{color="x"}` al final de la línea.
      linea = linea.replace(/\s*\{color="([a-z_]+)"\}\s*$/, (_m, c: string) => `<n-bc data-c="${c}"></n-bc>`);
    }
    const seguido = (t.startsWith('>') && anterior.startsWith('>')) || (t.startsWith('|') && anterior.startsWith('|'));
    if (t && anterior && !seguido) salida.push('');
    salida.push(linea);
    anterior = t;
  }
  return salida.join('\n');
}

/** Convierte el texto de una página de Notion en HTML del esquema de la Wiki. */
export function notionMdAHtml(texto: string, ctx: Contexto): { html: string; hallazgos: Hallazgos } {
  const hallazgos: Hallazgos = { noConvertidos: [], enlacesExternos: [], archivos: [], vistas: [] };
  const html = new Conversor(ctx, hallazgos).bloques(nodosDe(texto));
  return { html, hallazgos };
}

/** Texto de Notion → nodos DOM. */
function nodosDe(texto: string): Nodo[] {
  const raiz = documento.createElement('div');
  raiz.innerHTML = md.render(preparar(extraerContenido(texto)));
  return Array.from(raiz.childNodes) as unknown as Nodo[];
}

// ---- DOM → HTML del esquema ----

type Nodo = { nodeType: number; textContent: string | null; childNodes: ArrayLike<Nodo> };
type Elemento = Nodo & { tagName: string; getAttribute(n: string): string | null; children: ArrayLike<Elemento> };

const esElemento = (n: Nodo): n is Elemento => n.nodeType === 1;
const nombre = (e: Elemento) => e.tagName.toLowerCase();
const hijos = (n: Nodo) => Array.from(n.childNodes);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s: string) => esc(s).replace(/"/g, '&quot;');
const attrs = (o: Record<string, string | number | boolean | null | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escAttr(String(v))}"`))
    .join('');

const BLOQUES_HTML = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'table', 'div', 'details']);
const EN_LINEA_N = new Set(['n-mention', 'n-mention-page', 'n-mention-user', 'n-mention-date', 'n-mention-database', 'n-mention-data-source', 'n-date', 'n-bc']);

const esBloque = (n: Nodo) => {
  if (!esElemento(n)) return false;
  const t = nombre(n);
  if (BLOQUES_HTML.has(t)) return true;
  return t.startsWith('n-') && !EN_LINEA_N.has(t);
};

/** Hijos elemento, sacando los que llegan envueltos en <p> (etiquetas de una sola línea). */
const hijosPlanos = (e: Elemento) =>
  (Array.from(e.children) as Elemento[]).flatMap((c) => (nombre(c) === 'p' ? (Array.from(c.children) as Elemento[]) : [c]));

const blanco = (n: Nodo) => n.nodeType === 3 && !(n.textContent ?? '').trim();
const emoji = (s: string | null) => !!s && !/^(\/|https?:|notion:|icons\/|attachment:)/.test(s);

/** Fecha ISO → dd/mm/aaaa [hh:mm]. */
function fecha(iso: string | null): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}

/** Referencia de archivo de Notion → id estable; null si es una URL pública. */
export function archivoDeRef(ref: string | null): ArchivoRef | null {
  if (!ref) return null;
  let m = ref.match(/^notion-file-block:\/\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\?(.*))?$/i);
  if (m) {
    const nombre = new URLSearchParams(m[3] ?? '').get('name') ?? '';
    return { archivoNotionId: m[2].toLowerCase(), nombre, ref };
  }
  m = ref.match(/^attachment:([0-9a-f-]{36}):(.*)$/i);
  if (m) return { archivoNotionId: m[1].toLowerCase(), nombre: decodeURIComponent(m[2]), ref };
  if (/^(file|notion|notion-file-block):/i.test(ref)) return { archivoNotionId: ref, nombre: '', ref };
  return null;
}

class Conversor {
  /** Bloques en línea abiertos (evita ciclos). */
  private abiertos = new Set<string>();

  constructor(private ctx: Contexto, private h: Hallazgos) {}

  /** Contexto de bloque: agrupa lo que va en línea en párrafos. */
  bloques(nodos: Nodo[], attrsParrafo = ''): string {
    let r = '';
    let linea: Nodo[] = [];
    const vaciar = () => {
      if (linea.some((n) => !blanco(n))) r += `<p${attrsParrafo}>${this.enLinea(linea).trim()}</p>`;
      linea = [];
    };
    for (let i = 0; i < nodos.length; i++) {
      const n = nodos[i];
      if (!esBloque(n)) {
        linea.push(n);
        continue;
      }
      vaciar();
      const e = n as Elemento;
      // Tareas seguidas → una sola lista.
      if (nombre(e) === 'n-todo') {
        const grupo = [e];
        while (i + 1 < nodos.length && (blanco(nodos[i + 1]) || (esElemento(nodos[i + 1]) && nombre(nodos[i + 1] as Elemento) === 'n-todo'))) {
          i++;
          if (!blanco(nodos[i])) grupo.push(nodos[i] as Elemento);
        }
        r += `<ul data-type="taskList">${grupo.map((t) => this.tarea(t.getAttribute('checked') === 'true', hijos(t))).join('')}</ul>`;
        continue;
      }
      r += this.bloque(e);
    }
    vaciar();
    return r;
  }

  private contenedor(nodos: Nodo[]): string {
    return this.bloques(nodos) || '<p></p>';
  }

  /** Contenido en línea de un bloque que puede traer párrafos dentro (n-p, n-h1…). */
  private plano(nodos: Nodo[]): string {
    const partes: string[] = [];
    let linea: Nodo[] = [];
    const vaciar = () => {
      if (linea.some((n) => !blanco(n))) partes.push(this.enLinea(linea).trim());
      linea = [];
    };
    for (const n of nodos) {
      if (esBloque(n)) {
        vaciar();
        partes.push(this.plano(hijos(n)));
      } else linea.push(n);
    }
    vaciar();
    return partes.filter(Boolean).join('<br>');
  }

  /** Color de bloque marcado con n-bc dentro de los nodos. */
  private colorDe(nodos: Nodo[]): string | null {
    for (const n of nodos) {
      if (!esElemento(n)) continue;
      if (nombre(n) === 'n-bc') return n.getAttribute('data-c');
      if (nombre(n) === 'p') {
        const c = this.colorDe(hijos(n));
        if (c) return c;
      }
    }
    return null;
  }

  private bloque(e: Elemento): string {
    const t = nombre(e);
    const hs = hijos(e);
    switch (t) {
      case 'p':
      case 'n-p': {
        const color = e.getAttribute('color') ?? this.colorDe(hs);
        if (t === 'n-p') return `<p${attrs({ 'data-block-color': color })}>${this.plano(hs)}</p>`;
        // Un párrafo de markdown puede llevar bloques de Notion dentro (línea suelta).
        return hs.some(esBloque) ? this.bloques(hs, attrs({ 'data-block-color': color })) : `<p${attrs({ 'data-block-color': color })}>${this.enLinea(hs).trim()}</p>`;
      }
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
      case 'n-h1': case 'n-h2': case 'n-h3': case 'n-h4': case 'n-h5': case 'n-h6': {
        const nivel = Math.min(3, Number(t.slice(-1)));
        const color = e.getAttribute('color') ?? this.colorDe(hs);
        return `<h${nivel}${attrs({ 'data-block-color': color })}>${this.plano(hs)}</h${nivel}>`;
      }
      case 'ul': case 'ol': case 'n-ul': case 'n-ol':
        return this.lista(e);
      case 'li': case 'n-li':
        return this.lista(e, [e]);
      case 'blockquote': case 'n-quote': case 'n-blockquote':
        return `<blockquote>${this.contenedor(hs)}</blockquote>`;
      case 'hr': case 'n-divider':
        return '<hr>';
      case 'pre': {
        const code = hs.find((n) => esElemento(n) && nombre(n) === 'code') as Elemento | undefined;
        const lang = code?.getAttribute('class')?.match(/language-(\S+)/)?.[1];
        return `<pre><code${attrs({ class: lang ? `language-${lang}` : null })}>${esc((code ?? e).textContent ?? '').replace(/\n$/, '')}</code></pre>`;
      }
      case 'table':
        return this.tablaMd(e);
      case 'n-table':
        return this.tabla(e);
      case 'n-callout': {
        const icono = e.getAttribute('icon');
        return `<div${attrs({ 'data-wiki-callout': true, 'data-icono': emoji(icono) ? icono : '💡', 'data-color': e.getAttribute('color') || 'gray_bg' })}>${this.contenedor(hs)}</div>`;
      }
      case 'n-columns': {
        const cols = hs.filter((n) => esElemento(n) && nombre(n) === 'n-column') as Elemento[];
        if (cols.length < 2) return this.bloques(cols.length ? hijos(cols[0]) : hs);
        return `<div data-wiki-columns>${cols
          .map((c) => `<div${attrs({ 'data-wiki-column': true, 'data-ancho': Number(c.getAttribute('ratio')) || 1 })}>${this.contenedor(hijos(c))}</div>`)
          .join('')}</div>`;
      }
      case 'n-column':
        return this.bloques(hs);
      case 'n-toggle': case 'n-details':
        return this.desplegable(e);
      case 'n-todo':
        return `<ul data-type="taskList">${this.tarea(e.getAttribute('checked') === 'true', hs)}</ul>`;
      case 'n-page':
        return this.pagina(e.getAttribute('url'), (e.textContent ?? '').trim());
      case 'n-database':
        return this.baseDatos(e);
      case 'n-image':
        return this.imagen(e);
      case 'n-file': case 'n-pdf': case 'n-video': case 'n-audio':
        return this.archivo(e, t.slice(2));
      case 'n-embed': {
        const url = e.getAttribute('source') || e.getAttribute('url');
        return url ? `<div${attrs({ 'data-wiki-embed': true, 'data-url': url })}></div>` : this.noConvertido('embed');
      }
      case 'n-bookmark': case 'n-link-preview': {
        const url = e.getAttribute('source') || e.getAttribute('url') || '';
        return `<div${attrs({ 'data-wiki-bookmark': true, 'data-url': url, 'data-titulo': (e.textContent ?? '').trim() })}></div>`;
      }
      case 'n-unknown':
        return this.bloqueExportado(e) ?? this.noConvertido(e.getAttribute('alt') || 'unknown');
      case 'n-synced-block-reference':
        return this.noConvertido('synced_block');
      case 'n-blank-page':
        return '';
      case 'n-empty-block': case 'n-br':
        return '<p></p>';
      case 'n-summary':
        return `<p>${this.plano(hs)}</p>`;
      case 'n-colgroup': case 'n-col': case 'n-tr': case 'n-td': case 'n-th':
        return this.bloques(hs);
      case 'div':
        return this.bloques(hs);
      default: {
        // Bloque de Notion desconocido: se conserva su contenido si lo tiene.
        const tipo = t.replace(/^n-/, '');
        if ((e.textContent ?? '').trim()) {
          this.h.noConvertidos.push(tipo);
          return this.bloques(hs);
        }
        return this.noConvertido(tipo);
      }
    }
  }

  /** ai_block / synced_block con su contenido exportado: se inserta en su sitio (el de IA, en un marco). */
  private bloqueExportado(e: Elemento): string | null {
    const tipo = e.getAttribute('alt');
    if (tipo !== 'ai_block' && tipo !== 'synced_block') return null;
    const id = (e.getAttribute('url') ?? '').match(/#([0-9a-f]{32})$/i)?.[1];
    const texto = id ? this.ctx.bloque?.(conGuiones(id)) : null;
    if (!id || !texto || this.abiertos.has(id)) return null;
    this.abiertos.add(id);
    const html = this.bloques(nodosDe(texto));
    this.abiertos.delete(id);
    if (!html) return '';
    return tipo === 'ai_block' ? `<div data-wiki-marco>${html}</div>` : html;
  }

  private noConvertido(tipo: string): string {
    if (INTERNOS.has(tipo)) return ''; // interno y sin contenido: se descarta
    this.h.noConvertidos.push(tipo);
    return `<div${attrs({ 'data-wiki-unsupported': true, 'data-tipo-notion': tipo })}></div>`;
  }

  /** Lista; separa en tramos las tareas `[ ]`/`[x]` de markdown. */
  private lista(e: Elemento, items?: Elemento[]): string {
    const t = nombre(e);
    const ordenada = t === 'ol' || t === 'n-ol';
    const lis = items ?? hijosPlanos(e).filter((n) => /^(n-)?li$/.test(nombre(n)));
    const tramos: { tarea: boolean; html: string[] }[] = [];
    for (const li of lis) {
      const marca = this.marcaTarea(li);
      const tarea = marca !== null;
      const html = tarea ? this.tarea(marca, hijos(li)) : this.itemLista(li);
      const ultimo = tramos[tramos.length - 1];
      if (ultimo && ultimo.tarea === tarea) ultimo.html.push(html);
      else tramos.push({ tarea, html: [html] });
    }
    const inicio = e.getAttribute('start');
    return tramos
      .map((tr) =>
        tr.tarea
          ? `<ul data-type="taskList">${tr.html.join('')}</ul>`
          : ordenada
            ? `<ol${attrs({ start: inicio && inicio !== '1' ? inicio : null })}>${tr.html.join('')}</ol>`
            : `<ul>${tr.html.join('')}</ul>`,
      )
      .join('');
  }

  private itemLista(li: Elemento): string {
    const color = li.getAttribute('color') ?? this.colorDe(hijos(li));
    return `<li${attrs({ 'data-block-color': color })}>${this.contenedor(hijos(li))}</li>`;
  }

  /** true/false si el item empieza por `[x] `/`[ ] `; null si no es tarea. Quita la marca. */
  private marcaTarea(li: Elemento): boolean | null {
    let n: Nodo | undefined = hijos(li).find((x) => !blanco(x));
    if (n && esElemento(n) && nombre(n) === 'p') n = hijos(n)[0];
    if (!n || n.nodeType !== 3) return null;
    const m = (n.textContent ?? '').match(/^\s*\[( |x|X)\]\s?/);
    if (!m) return null;
    (n as unknown as { textContent: string }).textContent = (n.textContent ?? '').slice(m[0].length);
    return m[1] !== ' ';
  }

  private tarea(marcada: boolean, nodos: Nodo[]): string {
    return `<li data-type="taskItem" data-checked="${marcada}">${this.contenedor(nodos)}</li>`;
  }

  private desplegable(e: Elemento): string {
    const hs = hijos(e).filter((n) => !blanco(n));
    let resumen = '';
    let resto = hs;
    const primero = hs[0];
    if (primero && esElemento(primero) && ['n-summary', 'p'].includes(nombre(primero))) {
      resumen = this.plano(hijos(primero)).replace(/<br>/g, ' ');
      resto = hs.slice(1);
    } else if (primero && !esBloque(primero)) {
      const corte = hs.findIndex(esBloque);
      resumen = this.enLinea(corte < 0 ? hs : hs.slice(0, corte)).trim();
      resto = corte < 0 ? [] : hs.slice(corte);
    }
    return `<details><summary>${resumen}</summary><div data-type="detailsContent">${this.contenedor(resto)}</div></details>`;
  }

  private tabla(e: Elemento): string {
    const cabFila = e.getAttribute('header-row') === 'true';
    const cabCol = e.getAttribute('header-column') === 'true';
    const anchos = hijosPlanos(e)
      .filter((c) => nombre(c) === 'n-colgroup')
      .flatMap((g) => hijosPlanos(g).filter((c) => nombre(c) === 'n-col').map((c) => Number(c.getAttribute('width')) || 0));
    const filas = hijosPlanos(e).flatMap((c) =>
      nombre(c) === 'n-tr' ? [c] : nombre(c) === 'n-tbody' || nombre(c) === 'n-thead' ? hijosPlanos(c).filter((x) => nombre(x) === 'n-tr') : [],
    );
    const cuerpo = filas
      .map((tr, i) => {
        const celdas = hijosPlanos(tr)
          .filter((c) => /^n-t[dh]$/.test(nombre(c)));
        return `<tr>${celdas
          .map((td, j) => {
            const tag = (cabFila && i === 0) || (cabCol && j === 0) || nombre(td) === 'n-th' ? 'th' : 'td';
            const ancho = anchos[j] ? Math.round(anchos[j]) : null;
            return `<${tag}${attrs({ colwidth: ancho })}>${this.contenedor(hijos(td))}</${tag}>`;
          })
          .join('')}</tr>`;
      })
      .join('');
    return filas.length ? `<table><tbody>${cuerpo}</tbody></table>` : '';
  }

  /** Tabla de markdown (`| a | b |`). */
  private tablaMd(e: Elemento): string {
    const filas = Array.from((e as unknown as { querySelectorAll(s: string): ArrayLike<Elemento> }).querySelectorAll('tr'));
    return `<table><tbody>${filas
      .map((tr) => `<tr>${(Array.from(tr.children) as Elemento[]).map((c) => {
        const tag = nombre(c) === 'th' ? 'th' : 'td';
        return `<${tag}>${this.contenedor(hijos(c))}</${tag}>`;
      }).join('')}</tr>`)
      .join('')}</tbody></table>`;
  }

  private pagina(url: string | null, texto: string): string {
    const id = idDeUrlNotion(url);
    const d = id ? this.ctx.pagina(id) : ({ estado: 'desconocida' } as Destino);
    return this.bloqueEnlace(d, id, texto);
  }

  private bloqueEnlace(d: Destino, id: string | null, texto: string): string {
    switch (d.estado) {
      case 'pagina':
        return `<div${attrs({ 'data-wiki-page-link': true, 'data-notion-id': d.notionId, 'data-titulo': d.titulo || texto })}></div>`;
      case 'bloque':
        this.h.vistas.push(d.vistaNotionId);
        return `<div${attrs({ 'data-wiki-database': true, 'data-base-datos-notion-id': d.baseDatosNotionId, 'data-titulo': d.titulo || texto })}></div>`;
      case 'omitida':
        return `<p>${esc(d.titulo || texto)} (no importada)</p>`;
      default: {
        if (!id) return texto ? `<p>${esc(texto)}</p>` : '';
        const ext = `https://app.notion.com/p/${id.replace(/-/g, '')}`;
        this.h.enlacesExternos.push(ext);
        return `<p><a href="${ext}">${esc(texto || 'Página de Notion')}</a></p>`;
      }
    }
  }

  private baseDatos(e: Elemento): string {
    const id = idDeUrlNotion(e.getAttribute('url'));
    const texto = (e.textContent ?? '').trim();
    const d = id ? this.ctx.base(id) : ({ estado: 'desconocida' } as Destino);
    return this.bloqueEnlace(d, id, texto);
  }

  private imagen(e: Elemento): string {
    const src = e.getAttribute('source') || e.getAttribute('src');
    if (!src) return this.noConvertido('image');
    const leyenda = (e.textContent ?? '').trim();
    const arch = archivoDeRef(src);
    if (arch) {
      this.h.archivos.push(arch);
      return `<figure${attrs({ 'data-wiki-image': true, 'data-archivo-notion-id': arch.archivoNotionId, 'data-leyenda': leyenda })}></figure>`;
    }
    return `<figure${attrs({ 'data-wiki-image': true, 'data-src': src, 'data-leyenda': leyenda })}></figure>`;
  }

  private archivo(e: Elemento, tipo: string): string {
    const src = e.getAttribute('source') || e.getAttribute('src');
    if (!src) return this.noConvertido(tipo);
    const arch = archivoDeRef(src);
    if (arch) {
      this.h.archivos.push(arch);
      return `<div${attrs({ 'data-wiki-file': true, 'data-archivo-notion-id': arch.archivoNotionId, 'data-nombre': arch.nombre || (e.textContent ?? '').trim() })}></div>`;
    }
    if (tipo === 'video' && /youtu\.?be|vimeo|loom/.test(src))
      return `<div${attrs({ 'data-wiki-embed': true, 'data-url': src, 'data-proveedor': src.match(/youtu|vimeo|loom/)?.[0].replace('youtu', 'youtube') })}></div>`;
    return `<div${attrs({ 'data-wiki-bookmark': true, 'data-url': src, 'data-titulo': (e.textContent ?? '').trim() })}></div>`;
  }

  // ---- En línea ----

  enLinea(nodos: Nodo[]): string {
    return nodos.map((n) => this.nodoEnLinea(n)).join('');
  }

  private nodoEnLinea(n: Nodo): string {
    if (n.nodeType === 3) return esc(n.textContent ?? '');
    if (!esElemento(n)) return '';
    const t = nombre(n);
    const dentro = () => this.enLinea(hijos(n));
    switch (t) {
      case 'b': case 'strong': return `<strong>${dentro()}</strong>`;
      case 'i': case 'em': return `<em>${dentro()}</em>`;
      case 'u': return `<u>${dentro()}</u>`;
      case 's': case 'del': case 'strike': return `<s>${dentro()}</s>`;
      case 'code': return `<code>${esc(n.textContent ?? '')}</code>`;
      case 'br': return '<br>';
      case 'span': {
        const color = n.getAttribute('color');
        let r = dentro();
        if (n.getAttribute('underline') === 'true') r = `<u>${r}</u>`;
        return color ? `<span data-color="${escAttr(color)}">${r}</span>` : r;
      }
      case 'a': return this.enlace(n.getAttribute('href'), dentro(), n.textContent ?? '');
      case 'n-mention': case 'n-mention-page': case 'n-mention-database': case 'n-mention-data-source': {
        const url = n.getAttribute('url') ?? '';
        if (url.startsWith('user://')) return this.persona(url, n.textContent);
        const id = idDeUrlNotion(url);
        if (!id) return esc(n.textContent ?? '');
        return this.mencion(id, n.textContent ?? '');
      }
      case 'n-mention-user':
        return this.persona(n.getAttribute('url') ?? '', n.textContent);
      case 'n-mention-date': case 'n-date': {
        const ini = fecha(n.getAttribute('start'));
        const fin = fecha(n.getAttribute('end'));
        return esc(fin ? `${ini} → ${fin}` : ini || (n.textContent ?? ''));
      }
      case 'n-bc': return '';
      default:
        return esBloque(n) ? ` ${this.plano(hijos(n))} ` : dentro();
    }
  }

  private persona(url: string, texto: string | null): string {
    const id = url.replace('user://', '').split('/')[0];
    const nombre = this.ctx.usuario(id) ?? (texto ?? '').replace(/^@/, '').trim();
    return esc(`@${nombre || 'Usuario'}`);
  }

  private mencion(id: string, texto: string): string {
    const d = this.ctx.pagina(id);
    if (d.estado === 'pagina')
      return `<span${attrs({ 'data-wiki-mention': true, 'data-notion-id': d.notionId, 'data-titulo': d.titulo || texto.trim() })}></span>`;
    if (d.estado === 'omitida') return esc(`${d.titulo || texto.trim()} (no importada)`);
    const ext = `https://app.notion.com/p/${id.replace(/-/g, '')}`;
    this.h.enlacesExternos.push(ext);
    return `<a href="${ext}">${esc(texto.trim() || 'Página de Notion')}</a>`;
  }

  /** Enlace con texto propio: a una página del paquete queda como enlace interno; el backend cambia el id. */
  private enlace(href: string | null, html: string, texto: string): string {
    const id = idDeUrlNotion(href);
    if (id) {
      const d = this.ctx.pagina(id);
      // Prefijo /wiki/notion/: debe coincidir con ENLACE_NOTION de WikiImportService (backend)
      if (d.estado === 'pagina') return `<a href="/wiki/notion/${d.notionId}">${html}</a>`;
      if (d.estado === 'omitida') return html;
      return this.mencion(id, texto);
    }
    if (!href) return html;
    return `<a href="${escAttr(href)}">${html}</a>`;
  }
}
