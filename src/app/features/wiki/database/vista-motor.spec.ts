// Tests del motor de vista. Ejecutar: node node_modules/.bin/tsx --test src/app/features/wiki/database/vista-motor.spec.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { WikiFila, WikiPropiedad, WikiValor } from '../data/wiki.models';
import { agrupar, columnasVisibles, filtrar, ordenar, valoresDeFiltros } from './vista-motor';

const prop = (id: string, tipo: WikiPropiedad['tipo'], config: WikiPropiedad['config'] = {}, posicion = id): WikiPropiedad =>
  ({ id, nombre: id, tipo, config, posicion });

const titulo = prop('titulo', 'titulo', {}, 'a');
const estado = prop('estado', 'estado', {
  opciones: [
    { id: 'hecho', nombre: 'Hecho', color: 'green' },
    { id: 'pend', nombre: 'Pendiente', color: 'gray' },
    { id: 'curso', nombre: 'En curso', color: 'blue' },
  ],
  grupos: { pendiente: ['pend'], en_curso: ['curso'], completado: ['hecho'] },
}, 'b');
const plazo = prop('plazo', 'fecha', {}, 'c');
const importe = prop('importe', 'numero', {}, 'd');
const asignado = prop('asignado', 'persona', {}, 'e');
const hecho = prop('hecho', 'casilla', {}, 'f');
const etiquetas = prop('etiquetas', 'multiselect', { opciones: [{ id: 'x', nombre: 'X', color: 'red' }, { id: 'y', nombre: 'Y', color: 'blue' }] }, 'g');
const props = [titulo, estado, plazo, importe, asignado, hecho, etiquetas];

const fila = (id: string, t: string, p: Record<string, WikiValor>): WikiFila =>
  ({ id, titulo: t, icono: null, propiedades: p, posicion: id, editadoEl: null });

const filas = [
  fila('1', 'Llamar a cliente', { estado: 'curso', plazo: { inicio: '2026-12-20', fin: null, conHora: false }, importe: 10,
    asignado: [{ email: 'Ana@apolo.es', nombre: 'Ana' }], etiquetas: ['x'] }),
  fila('2', 'Enviar contrato', { estado: 'hecho', plazo: { inicio: '2026-12-01', fin: null, conHora: false }, importe: 2.5, hecho: true }),
  fila('3', 'Revisar factura', { estado: 'pend', importe: 100, etiquetas: ['x', 'y'] }),
  fila('4', 'Sin estado', {}),
];
const ids = (fs: WikiFila[]) => fs.map((f) => f.id);

test('filtrar por select, texto, número y fecha', () => {
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'estado', operador: 'es', valor: 'hecho' }], props, null)), ['2']);
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'estado', operador: 'es', valor: 'Hecho' }], props, null)), ['2']);
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'estado', operador: 'no_es', valor: 'hecho' }], props, null)), ['1', '3', '4']);
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'titulo', operador: 'contiene', valor: 'FACTURA' }], props, null)), ['3']);
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'importe', operador: 'mayor', valor: 5 }], props, null)), ['1', '3']);
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'plazo', operador: 'antes', valor: '2026-12-10' }], props, null)), ['2']);
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'plazo', operador: 'vacio' }], props, null)), ['3', '4']);
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'etiquetas', operador: 'contiene', valor: 'y' }], props, null)), ['3']);
  assert.deepEqual(ids(filtrar(filas, [{ propiedadId: 'hecho', operador: 'marcada' }], props, null)), ['2']);
});

test('filtro incompleto o de propiedad borrada no filtra', () => {
  assert.equal(filtrar(filas, [{ propiedadId: 'titulo', operador: 'contiene', valor: '' }], props, null).length, 4);
  assert.equal(filtrar(filas, [{ propiedadId: 'nada', operador: 'es', valor: 'x' }], props, null).length, 4);
});

test('persona_contiene_yo compara el email sin mayúsculas', () => {
  const f = [{ propiedadId: 'asignado', operador: 'persona_contiene_yo' as const }];
  assert.deepEqual(ids(filtrar(filas, f, props, 'ana@apolo.es')), ['1']);
  assert.deepEqual(ids(filtrar(filas, f, props, null)), []);
});

test('ordenar por fecha, número y estado (por grupos); vacíos al final', () => {
  assert.deepEqual(ids(ordenar(filas, [{ propiedadId: 'plazo', dir: 'asc' }], props)), ['2', '1', '3', '4']);
  assert.deepEqual(ids(ordenar(filas, [{ propiedadId: 'plazo', dir: 'desc' }], props)), ['1', '2', '3', '4']);
  assert.deepEqual(ids(ordenar(filas, [{ propiedadId: 'importe', dir: 'desc' }], props)), ['3', '1', '2', '4']);
  assert.deepEqual(ids(ordenar(filas, [{ propiedadId: 'estado', dir: 'asc' }], props)), ['3', '1', '2', '4']);
  assert.deepEqual(ids(ordenar(filas, [], props)), ['1', '2', '3', '4']);
});

test('agrupar en el orden de las opciones con grupo «Sin …»', () => {
  const g = agrupar(filas, estado);
  assert.deepEqual(g.map((x) => x.clave), [null, 'pend', 'curso', 'hecho']);
  assert.deepEqual(g.map((x) => ids(x.filas)), [['4'], ['3'], ['1'], ['2']]);
  const sinVacios = agrupar(filas.slice(0, 2), estado, true);
  assert.deepEqual(sinVacios.map((x) => x.clave), ['curso', 'hecho']);
});

test('valores iniciales desde filtros y columnas visibles', () => {
  assert.deepEqual(
    valoresDeFiltros([{ propiedadId: 'estado', operador: 'es', valor: 'Pendiente' }, { propiedadId: 'hecho', operador: 'marcada' }], props),
    { estado: 'pend', hecho: true },
  );
  assert.deepEqual(columnasVisibles(props, ['importe', 'titulo', 'estado']).map((p) => p.id), ['titulo', 'importe', 'estado']);
  assert.equal(columnasVisibles(props, undefined).length, props.length);
});
