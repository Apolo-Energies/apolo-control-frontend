// Motor de vista de bases de datos: filtrar, ordenar y agrupar filas (funciones puras).
import type {
  WikiFecha, WikiFila, WikiFiltro, WikiOpcion, WikiOperador, WikiOrden, WikiPersona, WikiPropiedad,
  WikiTipoPropiedad, WikiValor,
} from '../data/wiki.models';
import { normalizar } from '../data/texto';
import { GRUPOS_ESTADO } from './propiedad-tipos';

/** Operadores que no llevan valor. */
const SIN_VALOR: ReadonlySet<WikiOperador> = new Set(['vacio', 'no_vacio', 'marcada', 'no_marcada', 'persona_contiene_yo']);

const TIPOS_FECHA: ReadonlySet<WikiTipoPropiedad> = new Set(['fecha', 'creado_el', 'editado_el']);

export const operadorSinValor = (op: WikiOperador): boolean => SIN_VALOR.has(op);

/** Propiedades o vistas en su orden (`posicion`). */
export function porPosicion<T extends { posicion: string }>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => (a.posicion < b.posicion ? -1 : a.posicion > b.posicion ? 1 : 0));
}

/** Valor de una propiedad en una fila (título y auditoría salen de la fila). */
export function valorDe(fila: WikiFila, p: WikiPropiedad): WikiValor {
  switch (p.tipo) {
    case 'titulo':
      return fila.titulo ?? '';
    case 'creado_el':
      return fila.creadoEl ?? null;
    case 'editado_el':
      return fila.editadoEl ?? null;
    default:
      return fila.propiedades?.[p.id] ?? null;
  }
}

export const opcionesDe = (p: WikiPropiedad): WikiOpcion[] => p.config?.opciones ?? [];

/** Opciones en orden; en estado, por grupos (pendiente, en curso, completado). */
export function opcionesOrdenadas(p: WikiPropiedad): WikiOpcion[] {
  const ops = opcionesDe(p);
  const g = p.config?.grupos;
  if (p.tipo !== 'estado' || !g) return ops;
  const pos = new Map(GRUPOS_ESTADO.flatMap(({ clave }) => g[clave] ?? []).map((id, i) => [id, i]));
  return [...ops].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
}

/** Opción por id (o por nombre, si el valor viene del nombre). */
export function opcionDe(p: WikiPropiedad, ref: unknown): WikiOpcion | undefined {
  if (typeof ref !== 'string' || !ref) return undefined;
  const ops = opcionesDe(p);
  return ops.find((o) => o.id === ref) ?? ops.find((o) => o.nombre === ref);
}

const idOpcion = (p: WikiPropiedad, ref: unknown): string | null =>
  opcionDe(p, ref)?.id ?? (typeof ref === 'string' && ref ? ref : null);

export function estaVacio(v: WikiValor | undefined): boolean {
  if (v === null || v === undefined || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return !(v as WikiFecha).inicio;
  return false;
}

const dos = (n: number): string => String(n).padStart(2, '0');

/** Día local (aaaa-mm-dd) de una fecha ISO. */
export function diaLocal(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?$/.test(iso)) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** Inicio de una fecha (valor de fecha o ISO de auditoría). */
function inicioFecha(v: WikiValor): string | null {
  if (typeof v === 'string') return v || null;
  if (v && typeof v === 'object' && !Array.isArray(v)) return (v as WikiFecha).inicio || null;
  return null;
}

const instante = (iso: string): number => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).getTime();

const personas = (v: WikiValor): WikiPersona[] =>
  Array.isArray(v) ? (v as unknown[]).filter((x): x is WikiPersona => !!x && typeof x === 'object') : [];

/** Texto plano de un valor, para buscar y comparar. */
export function textoDe(v: WikiValor, p: WikiPropiedad): string {
  if (estaVacio(v)) return '';
  switch (p.tipo) {
    case 'select':
    case 'estado':
      return opcionDe(p, v)?.nombre ?? String(v);
    case 'multiselect':
      return (Array.isArray(v) ? (v as string[]) : []).map((id) => opcionDe(p, id)?.nombre ?? id).join(', ');
    case 'persona':
      return personas(v).map((x) => [x.nombre, x.email].filter(Boolean).join(' ')).join(', ');
    case 'fecha':
    case 'creado_el':
    case 'editado_el':
      return inicioFecha(v) ?? '';
    case 'casilla':
      return v === true ? 'true' : '';
    default:
      return Array.isArray(v) ? v.map(String).join(', ') : String(v);
  }
}

/** true si la fila cumple el filtro. Un filtro sin valor que lo necesite no filtra. */
export function cumple(fila: WikiFila, f: WikiFiltro, p: WikiPropiedad, usuarioEmail: string | null): boolean {
  const v = valorDe(fila, p);
  const fv = f.valor ?? null;
  switch (f.operador) {
    case 'vacio':
      return p.tipo === 'casilla' ? v !== true : estaVacio(v);
    case 'no_vacio':
      return p.tipo === 'casilla' ? v === true : !estaVacio(v);
    case 'marcada':
      return v === true;
    case 'no_marcada':
      return v !== true;
    case 'persona_contiene_yo': {
      const yo = usuarioEmail?.toLowerCase();
      return !!yo && personas(v).some((x) => x.email?.toLowerCase() === yo);
    }
  }
  if (estaVacio(fv) && p.tipo !== 'casilla') return true;
  switch (f.operador) {
    case 'es':
      return es(v, fv, p);
    case 'no_es':
      return !es(v, fv, p);
    case 'contiene':
      return contiene(v, fv, p);
    case 'no_contiene':
      return !contiene(v, fv, p);
    case 'mayor':
    case 'despues':
      return compararConFiltro(v, fv, p) > 0;
    case 'menor':
    case 'antes':
      return compararConFiltro(v, fv, p) < 0;
    default:
      return true;
  }
}

function es(v: WikiValor, fv: WikiValor, p: WikiPropiedad): boolean {
  switch (p.tipo) {
    case 'select':
    case 'estado':
      return !estaVacio(v) && idOpcion(p, v) === idOpcion(p, fv);
    case 'multiselect':
      return contiene(v, fv, p);
    case 'numero':
      return !estaVacio(v) && Number(v) === Number(fv);
    case 'casilla':
      return (v === true) === (fv === true || fv === 'true');
    case 'fecha':
    case 'creado_el':
    case 'editado_el': {
      const d = inicioFecha(v);
      const df = inicioFecha(fv);
      return !!d && !!df && diaLocal(d) === diaLocal(df);
    }
    default:
      return normalizar(textoDe(v, p)) === normalizar(textoDe(fv, { ...p, tipo: 'texto' }));
  }
}

function contiene(v: WikiValor, fv: WikiValor, p: WikiPropiedad): boolean {
  switch (p.tipo) {
    case 'multiselect': {
      const buscado = idOpcion(p, fv);
      return Array.isArray(v) && (v as string[]).some((id) => idOpcion(p, id) === buscado);
    }
    case 'relacion':
    case 'archivos':
      return Array.isArray(v) && (v as string[]).includes(String(fv));
    default:
      return normalizar(textoDe(v, p)).includes(normalizar(String(fv)));
  }
}

/** Signo de v frente al valor del filtro (números y fechas); NaN si no se puede. */
function compararConFiltro(v: WikiValor, fv: WikiValor, p: WikiPropiedad): number {
  if (estaVacio(v)) return Number.NaN;
  if (TIPOS_FECHA.has(p.tipo)) {
    const d = inicioFecha(v);
    const df = inicioFecha(fv);
    if (!d || !df) return Number.NaN;
    const a = diaLocal(d);
    const b = diaLocal(df);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return Math.sign(Number(v) - Number(fv));
}

/** Filas que cumplen todos los filtros (los de propiedades que ya no existen se ignoran). */
export function filtrar(
  filas: readonly WikiFila[],
  filtros: readonly WikiFiltro[] | undefined,
  propiedades: readonly WikiPropiedad[],
  usuarioEmail: string | null,
): WikiFila[] {
  const porId = new Map(propiedades.map((p) => [p.id, p]));
  const activos = (filtros ?? []).filter((f) => porId.has(f.propiedadId));
  if (!activos.length) return [...filas];
  return filas.filter((fila) => activos.every((f) => cumple(fila, f, porId.get(f.propiedadId)!, usuarioEmail)));
}

/** Compara dos valores no vacíos de la misma propiedad. */
export function comparar(a: WikiValor, b: WikiValor, p: WikiPropiedad): number {
  switch (p.tipo) {
    case 'numero':
      return Number(a) - Number(b);
    case 'casilla':
      return (a === true ? 1 : 0) - (b === true ? 1 : 0);
    case 'select':
    case 'estado':
    case 'multiselect': {
      const orden = opcionesOrdenadas(p).map((o) => o.id);
      const indice = (v: WikiValor): number => {
        const ids = (Array.isArray(v) ? (v as string[]) : [v as string]).map((x) => orden.indexOf(idOpcion(p, x) ?? ''));
        const validos = ids.filter((i) => i >= 0);
        return validos.length ? Math.min(...validos) : orden.length;
      };
      return indice(a) - indice(b);
    }
    case 'fecha':
    case 'creado_el':
    case 'editado_el':
      return instante(inicioFecha(a) ?? '') - instante(inicioFecha(b) ?? '');
    default:
      return textoDe(a, p).localeCompare(textoDe(b, p), 'es', { numeric: true, sensitivity: 'base' });
  }
}

/** Filas ordenadas por las reglas; los vacíos van siempre al final. Estable. */
export function ordenar(
  filas: readonly WikiFila[],
  orden: readonly WikiOrden[] | undefined,
  propiedades: readonly WikiPropiedad[],
): WikiFila[] {
  const porId = new Map(propiedades.map((p) => [p.id, p]));
  const reglas = (orden ?? []).filter((o) => porId.has(o.propiedadId));
  if (!reglas.length) return [...filas];
  return filas
    .map((fila, i) => ({ fila, i }))
    .sort((x, y) => {
      for (const r of reglas) {
        const p = porId.get(r.propiedadId)!;
        const a = valorDe(x.fila, p);
        const b = valorDe(y.fila, p);
        const va = p.tipo === 'casilla' ? false : estaVacio(a);
        const vb = p.tipo === 'casilla' ? false : estaVacio(b);
        if (va && vb) continue;
        if (va) return 1;
        if (vb) return -1;
        const c = comparar(a, b, p);
        if (c) return r.dir === 'desc' ? -c : c;
      }
      return x.i - y.i;
    })
    .map((x) => x.fila);
}

export interface WikiGrupo {
  /** Id de la opción; null = «Sin …». */
  clave: string | null;
  opcion: WikiOpcion | null;
  filas: WikiFila[];
}

/** Tipos por los que se agrupa el tablero. */
export const tipoAgrupable = (t: WikiTipoPropiedad): boolean => t === 'select' || t === 'estado';

/** Grupos del tablero en el orden de las opciones; «Sin …» primero. */
export function agrupar(filas: readonly WikiFila[], p: WikiPropiedad, ocultarGruposVacios = false): WikiGrupo[] {
  const grupos: WikiGrupo[] = [
    { clave: null, opcion: null, filas: [] },
    ...opcionesOrdenadas(p).map((o) => ({ clave: o.id, opcion: o, filas: [] as WikiFila[] })),
  ];
  const porClave = new Map(grupos.map((g) => [g.clave, g]));
  for (const fila of filas) {
    const clave = estaVacio(valorDe(fila, p)) ? null : idOpcion(p, valorDe(fila, p));
    (porClave.get(clave) ?? grupos[0]).filas.push(fila);
  }
  return ocultarGruposVacios ? grupos.filter((g) => g.filas.length) : grupos;
}

/** Valores iniciales de una fila nueva según los filtros activos (como Notion). */
export function valoresDeFiltros(
  filtros: readonly WikiFiltro[] | undefined,
  propiedades: readonly WikiPropiedad[],
): Record<string, WikiValor> {
  const out: Record<string, WikiValor> = {};
  const porId = new Map(propiedades.map((p) => [p.id, p]));
  for (const f of filtros ?? []) {
    const p = porId.get(f.propiedadId);
    if (!p) continue;
    if ((p.tipo === 'select' || p.tipo === 'estado') && f.operador === 'es' && !estaVacio(f.valor ?? null)) {
      out[p.id] = idOpcion(p, f.valor);
    } else if (p.tipo === 'multiselect' && f.operador === 'contiene' && !estaVacio(f.valor ?? null)) {
      out[p.id] = [idOpcion(p, f.valor)!];
    } else if (p.tipo === 'casilla' && f.operador === 'marcada') {
      out[p.id] = true;
    }
  }
  return out;
}

/** Columnas visibles: el título primero y luego `visibles` en su orden (o todas por posición). */
export function columnasVisibles(propiedades: readonly WikiPropiedad[], visibles: readonly string[] | undefined): WikiPropiedad[] {
  const ordenadas = porPosicion(propiedades);
  const titulo = ordenadas.filter((p) => p.tipo === 'titulo');
  if (!visibles) return [...titulo, ...ordenadas.filter((p) => p.tipo !== 'titulo')];
  const porId = new Map(ordenadas.map((p) => [p.id, p]));
  const resto = visibles.map((id) => porId.get(id)).filter((p): p is WikiPropiedad => !!p && p.tipo !== 'titulo');
  return [...titulo, ...new Set(resto)];
}

/** Propiedad por la que se agrupa el tablero: la elegida o, si no, el primer estado o select. */
export function propiedadAgrupacion(propiedades: readonly WikiPropiedad[], agruparPor: string | null | undefined): WikiPropiedad | null {
  return (
    propiedades.find((p) => p.id === agruparPor && tipoAgrupable(p.tipo)) ??
    propiedades.find((p) => p.tipo === 'estado') ??
    propiedades.find((p) => p.tipo === 'select') ??
    null
  );
}
