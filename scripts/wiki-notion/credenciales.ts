// Detecta páginas de Notion que contienen credenciales para no importarlas.
// CLI: tsx credenciales.ts <archivo.md> [titulo] [notionId] → exit 3 si hay que omitirla.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

interface Exclusiones {
  ids: string[];
  titulos: string[];
}

const dir = dirname(fileURLToPath(import.meta.url));
const exclusiones: Exclusiones = JSON.parse(readFileSync(join(dir, 'exclusiones.json'), 'utf8'));

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const sinGuiones = (id: string) => id.replace(/-/g, '').toLowerCase();

const IDS = new Set(exclusiones.ids.map(sinGuiones));
const TITULOS = new Set(exclusiones.titulos.map(normalizar));

// Contraseña con valor: basta una para omitir la página.
// «clave» y «pass» solo como etiqueta (no tras otra palabra: «Mensaje clave:» no cuenta).
const SECRETO =
  /(?:contrasena|contraseña|password|passwd|pwd|api[_ -]?key|secret|(?<!\p{L}[\s*_]*)(?:clave|pass))[*_]*\s*[:=]\s*\S{3,}/iu;

// Usuario o token con valor: cuenta como indicio.
const ETIQUETA = /(?:usuario|user(?:name)?|login|token)\s*[:=]\s*\S{3,}/iu;

// Líneas tipo "usuario / contraseña" con valores separados por barra o tabulación.
const PAR = /\b[\w.+-]+@[\w-]+\.[\w.]+\s*(?:\/|\||\t|—|-)\s*\S{6,}/u;

export type Motivo = 'lista' | 'credenciales' | null;

export function motivoExclusion(markdown: string, titulo = '', notionId = ''): Motivo {
  if (notionId && IDS.has(sinGuiones(notionId))) return 'lista';
  if (titulo && TITULOS.has(normalizar(titulo))) return 'lista';
  let aciertos = 0;
  for (const linea of markdown.split('\n')) {
    if (SECRETO.test(linea)) return 'credenciales';
    if (ETIQUETA.test(linea)) aciertos++;
    else if (PAR.test(linea) && /pass|contrase|clave|pwd/i.test(markdown)) aciertos++;
    if (aciertos >= 2) return 'credenciales';
  }
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [archivo, titulo = '', id = ''] = process.argv.slice(2);
  const motivo = motivoExclusion(readFileSync(archivo, 'utf8'), titulo, id);
  if (motivo) {
    console.log(motivo);
    process.exit(3);
  }
  console.log('ok');
}
