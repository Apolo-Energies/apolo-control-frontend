import { test } from 'node:test';
import assert from 'node:assert/strict';
import { motivoExclusion } from './credenciales.ts';

test('excluye por id y por título', () => {
  assert.equal(motivoExclusion('x', '', '26f63053-8c1f-80b7-9618-c1aa2ba88243'), 'lista');
  assert.equal(motivoExclusion('x', '', '26f630538c1f80b79618c1aa2ba88243'), 'lista');
  assert.equal(motivoExclusion('x', 'contraseñas apolo'), 'lista');
  assert.equal(motivoExclusion('x', 'Contrasenas'), 'lista');
});

test('detecta credenciales en el contenido', () => {
  const md = 'Portal Endesa\nUsuario: apolo_admin\nContraseña: Xk93!kdk2\n';
  assert.equal(motivoExclusion(md, 'Portal'), 'credenciales');
  assert.equal(motivoExclusion('Wifi oficina\nPassword: ApoloWifi2026'), 'credenciales');
  const md2 ='tiktok: marketing@example.com / Sup3rSecreta\nclave: 99887766';
  assert.equal(motivoExclusion(md2), 'credenciales');
});

test('no excluye documentación normal', () => {
  const md = [
    '## Proceso de alta',
    'El usuario debe subir el contrato y la factura.',
    'Pedir al cliente su contraseña nunca está permitido.',
    'Token de acceso: se genera desde el portal (ver manual).',
  ].join('\n');
  assert.equal(motivoExclusion(md, 'Proceso Cliente'), null);
});

test('«clave» como adjetivo no es una contraseña', () => {
  assert.equal(motivoExclusion('**Mensaje clave:** somos cercanos\nIdea clave: crecer', 'Bajas'), null);
  assert.equal(motivoExclusion('**Clave**: Xy7#pq', 'Portal'), 'credenciales');
  assert.equal(motivoExclusion('- Pass: hunter22', 'Portal'), 'credenciales');
  assert.equal(motivoExclusion('**Contraseña**: abc123', 'Portal'), 'credenciales');
});
