// Genera en BDD/clever/ copias de los .sql listas para importar desde el phpMyAdmin de Clever Cloud:
// sin CREATE DATABASE ni USE (en Clever la base ya existe y tiene otro nombre).
// Uso: npm run db:archivos-clever   (volver a correrlo si cambian los .sql originales)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BDD = join(dirname(fileURLToPath(import.meta.url)), '..', 'BDD');
const SALIDA = join(BDD, 'clever');

const archivos = [
  ['escuela_jose_hernandez.sql', '1_tablas.sql'],
  ['vistas.sql', '2_vistas.sql'],
  ['procedimientos.sql', '3_procedimiento.sql'],
  ['datos_prueba.sql', '4_datos_prueba_opcional.sql']
];

const encabezado = (nombre) => `-- ${nombre}: versión para el phpMyAdmin de Clever Cloud (generada por scripts/archivos_clever.js).
-- Antes de importar, elegí tu base en la columna de la izquierda. Orden: 1, 2, 3 y, si querés cuentas de prueba, 4.
-- triggers.sql no se incluye: Clever no deja crearlos (error 1419) y el sistema hace lo mismo desde el servidor.

`;

mkdirSync(SALIDA, { recursive: true });
for (const [origen, destino] of archivos) {
  const sql = readFileSync(join(BDD, origen), 'utf8')
    .replace(/^CREATE DATABASE[^;]*;\s*$/gim, '')
    .replace(/^USE\s+`?[\w]+`?\s*;\s*$/gim, '')
    .replace(/^-- (Importar desde|En Clever Cloud|Orden de importación).*$/gim, '');
  writeFileSync(join(SALIDA, destino), encabezado(destino) + sql.replace(/\n{3,}/g, '\n\n'));
  console.log(`OK  BDD/clever/${destino}`);
}
