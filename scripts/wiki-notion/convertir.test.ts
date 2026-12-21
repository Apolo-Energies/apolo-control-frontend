// Test del conversor: tsx --test scripts/wiki-notion/convertir.test.ts
// ACTUALIZAR=1 reescribe los .expected.json (revisarlos a mano después).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { construirPaquete, documento, validar } from './convertir';
import type { Contexto, Destino } from './notion-md-a-html';

const dirFixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

interface ContextoFixture {
  paginas: Record<string, string>;
  omitidas: Record<string, string>;
  bases: Record<string, { titulo: string; enLinea: boolean; original?: string; vista?: string }>;
  usuarios: Record<string, string>;
  bloques: Record<string, string>;
}

/** Mismo criterio que convertir.ts, sobre contexto.json. */
function contexto(): Contexto {
  const c = JSON.parse(readFileSync(join(dirFixtures, 'contexto.json'), 'utf8')) as ContextoFixture;
  const ctx: Contexto = {
    pagina(id): Destino {
      if (c.omitidas[id]) return { estado: 'omitida', titulo: c.omitidas[id] };
      if (c.paginas[id]) return { estado: 'pagina', notionId: id, titulo: c.paginas[id] };
      const b = c.bases[id];
      if (b && !b.enLinea) return { estado: 'pagina', notionId: id, titulo: b.titulo };
      return { estado: 'desconocida' };
    },
    base(id): Destino {
      const b = c.bases[id];
      if (!b) return ctx.pagina(id);
      if (!b.enLinea) return { estado: 'pagina', notionId: id, titulo: b.titulo };
      return { estado: 'bloque', baseDatosNotionId: b.original ?? id, vistaNotionId: b.vista ?? null, titulo: b.titulo };
    },
    usuario: (id) => c.usuarios[id] ?? null,
    bloque: (id) => (c.bloques[id] ? readFileSync(join(dirFixtures, c.bloques[id]), 'utf8') : null),
  };
  return ctx;
}

const fixtures = readdirSync(dirFixtures).filter((f) => f.endsWith('.md')).sort();

for (const f of fixtures) {
  test(`fixture ${f}`, () => {
    const { doc, hallazgos } = documento(readFileSync(join(dirFixtures, f), 'utf8'), contexto());
    const obtenido = {
      contenido: doc,
      noConvertidos: hallazgos.noConvertidos,
      enlacesExternos: hallazgos.enlacesExternos,
      archivos: hallazgos.archivos.map((a) => ({ archivoNotionId: a.archivoNotionId, nombre: a.nombre })),
    };
    const ruta = join(dirFixtures, f.replace(/\.md$/, '.expected.json'));
    if (process.env['ACTUALIZAR']) writeFileSync(ruta, JSON.stringify(obtenido, null, 2) + '\n');
    assert.deepEqual(JSON.parse(JSON.stringify(obtenido)), JSON.parse(readFileSync(ruta, 'utf8')));
    assert.doesNotThrow(() => validar(doc));
  });
}

// ---- Exportación mínima sintética ----

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const URL = (id: string) => `https://app.notion.com/p/${id.replace(/-/g, '')}`;
const FUENTE = 'collection://00000000-0000-4000-8000-0000000000aa';

function exportSintetica(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wiki-export-'));
  for (const d of ['manifest', 'pages', 'databases']) mkdirSync(join(dir, d));
  const raiz = ID(1), secreta = ID(2), hijaSecreta = ID(3), base = ID(10), enlazada = ID(11), fila1 = ID(20), fila2 = ID(21);
  const entrada = (o: Record<string, unknown>) =>
    JSON.stringify({ baseDatosId: null, icono: null, portada: null, anchoCompleto: false, ruta: '', avisos: [], ...o });
  writeFileSync(join(dir, 'manifest', 'rama.jsonl'), [
    entrada({ id: raiz, tipo: 'pagina', padreId: null, posicion: 0, titulo: 'Raíz', icono: '🏠', portada: { type: 'external', external: { url: 'https://www.notion.so/images/page-cover/gradients_8.png' } } }),
    entrada({ id: secreta, tipo: 'pagina', padreId: raiz, posicion: 1, titulo: 'Notas', ruta: 'Raíz' }),
    entrada({ id: hijaSecreta, tipo: 'pagina', padreId: secreta, posicion: 0, titulo: 'Hija', ruta: 'Raíz / Notas' }),
    entrada({ id: base, tipo: 'base_datos', padreId: raiz, posicion: 2, titulo: 'Tareas', ruta: 'Raíz' }),
    entrada({ id: enlazada, tipo: 'base_datos', padreId: raiz, posicion: 3, titulo: 'Vista de Tareas', ruta: 'Raíz' }),
    entrada({ id: fila1, tipo: 'fila', padreId: null, baseDatosId: base, posicion: 0, titulo: 'Tarea uno', icono: 'attachment:0f000000-0000-4000-8000-000000000001:logo.png' }),
    entrada({ id: fila2, tipo: 'fila', padreId: null, baseDatosId: enlazada, posicion: 1, titulo: 'Tarea dos' }),
  ].join('\n'));
  writeFileSync(join(dir, 'manifest', 'omitidas-rama.jsonl'), '');
  writeFileSync(join(dir, 'usuarios.json'), JSON.stringify({ [ID(90)]: { nombre: 'Persona Uno', email: 'persona@example.com' } }));
  const pagina = (id: string, cuerpo: string) =>
    writeFileSync(join(dir, 'pages', `${id}.md`), `<page url="${URL(id)}">\n<content>\n${cuerpo}\n</content>\n</page>`);
  pagina(raiz, `Inicio <mention-page url="${URL(secreta)}"/>\n\n<page url="${URL(secreta)}">\nNotas\n</page>\n\n<database url="${URL(base)}" inline="false">\nTareas\n</database>\n\n<database url="${URL(enlazada)}" inline="false"></database>`);
  // Credencial falsa construida en tiempo de ejecución: no queda en ningún fixture.
  pagina(secreta, `Acceso\n\n${'pass'}${'word'}: ${'x'.repeat(10)}`);
  pagina(hijaSecreta, 'Texto de la hija');
  pagina(fila1, 'Detalle de la tarea');
  pagina(fila2, 'Otra tarea');
  const estado = {
    schema: {
      Nombre: { name: 'Nombre', type: 'title' },
      Estado: { name: 'Estado', type: 'status', groups: { to_do: [{ name: 'Sin empezar' }], in_progress: [{ name: 'En curso', color: 'blue' }], complete: [{ name: 'Hecho', color: 'green' }] } },
      Prioridad: { name: 'Prioridad', type: 'select', options: [{ name: 'Alta', color: 'red' }] },
      Responsable: { name: 'Responsable', type: 'person' },
      Plazo: { name: 'Plazo', type: 'date' },
      Hecha: { name: 'Hecha', type: 'checkbox' },
      Retraso: { name: 'Retraso', type: 'formula' },
    },
  };
  const fetchFuente = `<data-source url="${FUENTE}">\nThe description of this Data Source is: Descripción\n<data-source-state>\n${JSON.stringify(estado)}\n</data-source-state>\n</data-source>`;
  const vistas = [
    { url: 'view://00000000-0000-4000-8000-0000000000b1', config: { name: 'Todas', type: 'table', displayProperties: ['Nombre', 'Estado', 'Responsable'], columnWidths: { Nombre: 300.4 } } },
    { url: 'view://00000000-0000-4000-8000-0000000000b2', config: { name: 'Por estado', type: 'board', displayProperties: ['Nombre'], groupBy: { property: 'Estado', hideEmptyGroups: true } } },
    { url: 'view://00000000-0000-4000-8000-0000000000b3', config: { name: 'Mías', type: 'list', displayProperties: ['Nombre', 'Estado'], simpleFilters: [{ filter: { operator: 'person_contains', property: 'Responsable', value: { type: 'relative', value: 'me' } } }], sorts: [{ property: 'Plazo', direction: 'descending' }] } },
    { url: 'view://00000000-0000-4000-8000-0000000000b4', config: { name: 'Calendario', type: 'calendar', displayProperties: ['Nombre'], simpleFilters: [{ filter: { operator: 'enum_is', property: 'Prioridad', value: [{ type: 'exact', value: 'Alta' }] } }] } },
  ];
  const bd = (id: string, titulo: string, vs: unknown[]) =>
    writeFileSync(join(dir, 'databases', `${id}.json`), JSON.stringify({ id, padreId: raiz, enLinea: false, titulo, icono: '/icons/check.svg', fetch: `<database url="${URL(id)}">`, dataSources: [{ url: FUENTE, fetch: fetchFuente, vistas: vs }] }));
  bd(base, 'Tareas', vistas);
  bd(enlazada, 'Vista de Tareas', [{ url: 'view://00000000-0000-4000-8000-0000000000c1', config: { name: '', type: 'table', displayProperties: ['Nombre'] } }]);
  const filas = [
    { url: URL(fila1), Nombre: 'Tarea uno', Estado: 'En curso', Prioridad: 'Alta', Responsable: `["user://${ID(90)}"]`, 'date:Plazo:start': '2026-12-20', 'date:Plazo:is_datetime': 0, Hecha: '__YES__', Retraso: 'formulaResult://x/y/z' },
    { url: URL(fila2), Nombre: 'Tarea dos', Estado: 'Desconocido', Responsable: `["user://${ID(91)}"]` },
  ];
  writeFileSync(join(dir, 'databases', `${base}.rows.json`), JSON.stringify({ [FUENTE]: filas }));
  writeFileSync(join(dir, 'databases', `${enlazada}.rows.json`), JSON.stringify({ [FUENTE]: filas }));
  return dir;
}

test('exportación sintética: credenciales, vista enlazada, propiedades y vistas', () => {
  const dir = exportSintetica();
  try {
    const { paquete, informe } = construirPaquete(dir);
    const porId = new Map(paquete.paginas.map((p) => [p['notionId'] as string, p]));

    // Credenciales: se omite la página y lo que cuelga de ella; su texto no aparece en el paquete.
    assert.deepEqual(paquete.omitidas.map((o) => [o.titulo, o.motivo]), [['Notas', 'credenciales'], ['Hija', 'padre omitido']]);
    assert.ok(!porId.has(ID(2)) && !porId.has(ID(3)));
    const json = JSON.stringify(paquete);
    assert.ok(!json.includes('x'.repeat(10)) && !json.includes('Texto de la hija'));
    assert.ok(json.includes('Notas (no importada)'));

    // Vista enlazada: una sola base; la página enlazada lleva un databaseBlock a la original.
    assert.equal(paquete.basesDatos.length, 1);
    assert.equal(informe.basesEnlazadas, 1);
    const base = paquete.basesDatos[0] as any;
    assert.equal(base.notionId, ID(10));
    assert.equal(base.paginaNotionId, ID(10));
    const enlazada = porId.get(ID(11)) as any;
    assert.deepEqual(enlazada.contenido.content[0].attrs.baseDatosNotionId, ID(10));
    assert.equal(enlazada.contenido.content[0].attrs.vistaNotionId, '00000000-0000-4000-8000-0000000000c1');
    const filas = paquete.paginas.filter((p) => p['baseDatosNotionId'] === ID(10));
    assert.equal(filas.length, 2);

    // Raíz: enlaces a las páginas de base de datos, icono y portada.
    const raiz = porId.get(ID(1)) as any;
    assert.deepEqual(raiz.icono, { tipo: 'emoji', valor: '🏠' });
    assert.deepEqual(raiz.portada, { tipo: 'degradado', valor: 'gradients_8' });
    assert.deepEqual(raiz.contenido.content.filter((n: any) => n.type === 'pageLink').map((n: any) => n.attrs.notionId), [ID(10), ID(11)]);

    // Propiedades y valores.
    const prop = (n: string) => base.propiedades.find((p: any) => p.nombre === n);
    assert.equal(prop('Nombre').tipo, 'titulo');
    assert.equal(prop('Estado').tipo, 'estado');
    assert.equal(prop('Retraso').tipo, 'calculado');
    const estado = prop('Estado').config;
    assert.equal(estado.grupos.en_curso.length, 1);
    const f1 = porId.get(ID(20)) as any;
    assert.equal(f1.propiedades[prop('Estado').notionId], estado.grupos.en_curso[0]);
    assert.deepEqual(f1.propiedades[prop('Responsable').notionId], [{ email: 'persona@example.com', nombre: 'Persona Uno' }]);
    assert.deepEqual(f1.propiedades[prop('Plazo').notionId], { inicio: '2026-12-20', fin: null, conHora: false });
    assert.equal(f1.propiedades[prop('Hecha').notionId], true);
    assert.ok(!(prop('Retraso').notionId in f1.propiedades));
    assert.deepEqual(f1.icono, { tipo: 'archivo', archivoNotionId: '0f000000-0000-4000-8000-000000000001' });
    assert.ok(paquete.archivosPendientes.some((a) => a.uso === 'icono'));
    // Opción que no estaba en el esquema: se añade.
    const f2 = porId.get(ID(21)) as any;
    assert.ok(estado.opciones.some((o: any) => o.id === f2.propiedades[prop('Estado').notionId] && o.nombre === 'Desconocido'));
    assert.deepEqual(f2.propiedades[prop('Responsable').notionId], [{ email: null, nombre: 'Usuario de Notion' }]);

    // Vistas.
    const vista = (n: string) => base.vistas.find((v: any) => v.nombre === n);
    assert.equal(vista('Por estado').tipo, 'tablero');
    assert.equal(vista('Por estado').config.agruparPor, prop('Estado').notionId);
    assert.equal(vista('Por estado').config.ocultarGruposVacios, true);
    assert.deepEqual(vista('Mías').config.visibles, [prop('Nombre').notionId]);
    assert.deepEqual(vista('Mías').config.filtros, [{ propiedadId: prop('Responsable').notionId, operador: 'persona_contiene_yo' }]);
    assert.deepEqual(vista('Mías').config.orden, [{ propiedadId: prop('Plazo').notionId, dir: 'desc' }]);
    assert.equal(vista('Calendario').tipo, 'tabla');
    assert.deepEqual(vista('Calendario').config.filtros, [{ propiedadId: prop('Prioridad').notionId, operador: 'es', valor: prop('Prioridad').config.opciones[0].id }]);
    assert.equal(vista('Todas').config.anchos[prop('Nombre').notionId], 300);
    assert.ok(vista('Vista de Tareas'), 'la vista enlazada se suma a la original');

    for (const p of paquete.paginas) validar(p['contenido'] as any);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
