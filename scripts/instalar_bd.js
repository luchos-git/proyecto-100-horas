// Instala (o actualiza) la base de datos leyendo los archivos de la carpeta BDD.
// Sirve para XAMPP y también para Clever Cloud (la base ya existe y no se puede crear desde acá).
//   npm run db:instalar                 -> tablas, vistas, procedimiento y triggers
//   npm run db:datos-prueba             -> lo mismo + cuentas y cuestionario de prueba
// Es seguro repetirlo: no borra datos ni elimina la base.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { objetosFaltantes, explicarFaltantes } from '../config/objetosBD.js';
import { explicarErrorConexion } from '../config/errorConexion.js';

process.env.SIN_COMPROBAR_BD = '1';
const { configuracionBD, default: poolSinUsar } = await import('../config/conexion.js');
await poolSinUsar.end();   // este script abre su propia conexión
const carpeta = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'BDD');

const esLocal = ['localhost', '127.0.0.1', '::1'].includes(String(configuracionBD.host).toLowerCase());
if (process.argv.includes('--con-datos-prueba') && !esLocal && !process.argv.includes('--permitir-remota')) {
  console.error(`Por seguridad, los datos de prueba (cuentas con contraseña conocida) no se cargan en una base remota (${configuracionBD.host}).
Si es lo que querés (por ejemplo, para probar en Clever Cloud y borrarlos después con "npm run limpiar-pruebas"), agregá --permitir-remota.`);
  process.exit(1);
}

const archivos = ['escuela_jose_hernandez.sql', 'vistas.sql', 'procedimientos.sql', 'triggers.sql'];
if (process.argv.includes('--con-datos-prueba')) archivos.push('datos_prueba.sql');

// Separa el archivo en sentencias respetando el cambio de DELIMITER de los procedimientos y triggers.
const dividir = (sql) => {
  let delimitador = ';';
  let actual = '';
  const sentencias = [];
  for (const linea of sql.split(/\r?\n/)) {
    const t = linea.trim();
    const cambio = /^DELIMITER\s+(\S+)/i.exec(t);
    if (cambio) { delimitador = cambio[1]; continue; }
    if (t === '' || t.startsWith('--')) continue;
    actual += linea + '\n';
    if (t.endsWith(delimitador)) {
      sentencias.push(actual.trim().slice(0, -delimitador.length).trim());
      actual = '';
    }
  }
  if (actual.trim()) sentencias.push(actual.trim());
  return sentencias;
};

const { database, ...sinBase } = configuracionBD;

// Intentamos crear la base (en XAMPP funciona; en Clever Cloud ya existe y se ignora el error).
try {
  const c = await mysql.createConnection(sinBase);
  await c.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_spanish_ci`);
  await c.end();
} catch (error) {
  if (error.code === 'ER_DBACCESS_DENIED_ERROR' || error.code === 'ER_SPECIFIC_ACCESS_DENIED_ERROR') {
    console.log('(El usuario no puede crear bases: se usa la que ya existe, como en Clever Cloud)');
  }
}

// Errores de permisos al crear procedimientos o triggers. Pasan en bases administradas
// (por ejemplo MySQL 8 con registro binario: error 1419 "You do not have the SUPER privilege").
// No frenan la instalación: el servidor hace esas tareas por su cuenta (ver config/objetosBD.js).
const ERRORES_DE_PERMISO = new Set([
  'ER_BINLOG_CREATE_ROUTINE_NEED_SUPER', 'ER_SPECIFIC_ACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR',
  'ER_TABLEACCESS_DENIED_ERROR', 'ER_PROCACCESS_DENIED_ERROR', 'ER_ACCESS_DENIED_ERROR', 'ER_BINLOG_UNSAFE_ROUTINE'
]);
const OPCIONALES = new Set(['procedimientos.sql', 'triggers.sql']);

// Actualizaciones de bases instaladas con una versión anterior (CREATE TABLE IF NOT EXISTS no modifica tablas que ya existen).
// Cada una revisa primero si hace falta, así se puede ejecutar todas las veces que quieras.
const actualizarBaseExistente = async (conexion) => {
  // v2: las preguntas pueden tener de 2 a 6 opciones (antes, exactamente 4).
  let check;
  try {
    [[check]] = await conexion.query(
      "SELECT CHECK_CLAUSE AS clausula FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'ck_opc_orden'"
    );
  } catch {
    console.warn('AVISO no se pudo revisar la restricción de opciones (versión vieja de MySQL/MariaDB). Si da error al cargar más de 4 opciones, ejecutá BDD/actualizar_v2.sql');
    return;
  }
  if (check && !/\b6\b/.test(check.clausula)) {
    await conexion.query('ALTER TABLE `opciones` DROP CONSTRAINT `ck_opc_orden`');
    await conexion.query('ALTER TABLE `opciones` ADD CONSTRAINT `ck_opc_orden` CHECK (`orden` BETWEEN 1 AND 6)');
    console.log('OK  actualización: las preguntas ahora pueden tener de 2 a 6 opciones');
  }

  // v3: cursos, rol preceptor, materias por curso y área, imagen en las preguntas.
  const hay = async (sql, valores) => (await conexion.query(sql, valores))[0][0].n > 0;
  const columna = (tabla, col) => hay('SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [tabla, col]);
  const indice = (tabla, idx) => hay('SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?', [tabla, idx]);
  const cambios = [];
  const [[{ tipo }]] = await conexion.query(
    "SELECT COLUMN_TYPE AS tipo FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'rol'"
  );
  if (!/preceptor/.test(tipo)) {
    await conexion.query("ALTER TABLE `usuarios` MODIFY `rol` ENUM('administrador','docente','estudiante','preceptor') NOT NULL");
    cambios.push('rol preceptor');
  }
  if (!(await columna('usuarios', 'id_curso'))) {
    await conexion.query('ALTER TABLE `usuarios` ADD COLUMN `id_curso` INT UNSIGNED NULL AFTER `rol`, ADD KEY `idx_usuarios_curso` (`id_curso`)');
    await conexion.query('ALTER TABLE `usuarios` ADD CONSTRAINT `fk_usu_curso` FOREIGN KEY (`id_curso`) REFERENCES `cursos` (`id_curso`) ON DELETE SET NULL');
    cambios.push('curso del estudiante');
  }
  if (!(await columna('materias', 'area')) && !(await columna('materias', 'especialidad'))) {
    await conexion.query('ALTER TABLE `materias` ADD COLUMN `especialidad` VARCHAR(60) NULL AFTER `descripcion`');
    cambios.push('especialidad de las materias');
  }
  if (await indice('materias', 'uq_materias_nombre')) {
    // Antes el nombre no se podía repetir; ahora puede haber "Matemática" en cada curso.
    await conexion.query('ALTER TABLE `materias` DROP INDEX `uq_materias_nombre`');
  }
  if (!(await columna('preguntas', 'imagen_url'))) {
    await conexion.query('ALTER TABLE `preguntas` ADD COLUMN `imagen_url` VARCHAR(500) NULL AFTER `puntaje`');
    cambios.push('imagen en las preguntas');
  }
  if (cambios.length) console.log(`OK  actualización v3: ${cambios.join(', ')}`);

  // v4: tipo de materia (taller, curricular, prácticas) y materias en varias burbujas ("en conjunto").
  // El curso de cada materia pasa de la columna materias.id_curso a la tabla materias_cursos.
  // Cada paso se revisa antes de hacerlo, así se puede volver a correr si algo se corta a la mitad.
  const v4 = [];
  if (!(await columna('materias', 'tipo'))) {
    const despuesDe = (await columna('materias', 'especialidad')) ? 'especialidad' : 'area';
    await conexion.query(`ALTER TABLE \`materias\` ADD COLUMN \`tipo\` ENUM('taller','curricular','practicas') NOT NULL DEFAULT 'curricular' AFTER \`${despuesDe}\``);
    v4.push('tipo de materia');
  }
  if (await columna('materias', 'id_curso')) {
    const [r] = await conexion.query('INSERT IGNORE INTO `materias_cursos` (`id_materia`, `id_curso`) SELECT `id_materia`, `id_curso` FROM `materias` WHERE `id_curso` IS NOT NULL');
    const fk = await hay(
      "SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'materias' AND CONSTRAINT_NAME = 'fk_mat_curso' AND CONSTRAINT_TYPE = 'FOREIGN KEY'"
    );
    if (fk) await conexion.query('ALTER TABLE `materias` DROP FOREIGN KEY `fk_mat_curso`');
    // La clave única (nombre, id_curso) se borra antes que la columna: si no, MySQL la dejaría solo sobre el nombre.
    if (await indice('materias', 'uq_materias_nombre_curso')) await conexion.query('ALTER TABLE `materias` DROP INDEX `uq_materias_nombre_curso`');
    if (await indice('materias', 'idx_materias_curso')) await conexion.query('ALTER TABLE `materias` DROP INDEX `idx_materias_curso`');
    await conexion.query('ALTER TABLE `materias` DROP COLUMN `id_curso`');
    v4.push(`cursos de las materias pasados a materias_cursos (${r.affectedRows})`);
  }
  if (!(await indice('materias', 'idx_materias_nombre'))) await conexion.query('ALTER TABLE `materias` ADD KEY `idx_materias_nombre` (`nombre`)');
  if (v4.length) console.log(`OK  actualización v4: ${v4.join(', ')}`);

  // v5: la columna materias.area pasa a llamarse especialidad (ADO, IPP, Programación...). Conserva los datos.
  // Se usa CHANGE COLUMN porque RENAME COLUMN no existe en MariaDB 10.4 (la de XAMPP).
  if ((await columna('materias', 'area')) && !(await columna('materias', 'especialidad'))) {
    await conexion.query('ALTER TABLE `materias` CHANGE COLUMN `area` `especialidad` VARCHAR(60) NULL');
    console.log('OK  actualización v5: el área de las materias pasó a llamarse especialidad');
  }

  // v6: de 4° a 7° la división es el número de burbuja. Los cursos cargados como "1ª" pasan a "1"
  // (si ya existe uno con ese número, se deja como estaba). La tabla materias_anios la crea el archivo de tablas.
  const [cursosViejos] = await conexion.query("SELECT id_curso, division FROM `cursos` WHERE `anio` >= 4 AND `division` REGEXP '^[0-9]+[^0-9]+$'");
  let v6 = 0;
  for (const c of cursosViejos) {
    const numero = String(Number(c.division.match(/^\d+/)[0]));
    if (!/^[0-9]+\s*[ªºa°.]?$/i.test(c.division.trim())) continue;
    try {
      await conexion.query('UPDATE `cursos` SET `division` = ? WHERE `id_curso` = ?', [numero, c.id_curso]);
      v6++;
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
    }
  }
  if (v6) console.log(`OK  actualización v6: ${v6} burbujas de 4° a 7° pasaron a escribirse con su número`);
};

let conexion;
let avisos = 0;
try {
  conexion = await mysql.createConnection(configuracionBD);
  for (const archivo of archivos) {
    const sentencias = dividir(fs.readFileSync(path.join(carpeta, archivo), 'utf8'))
      .filter((s) => !/^(CREATE DATABASE|USE)\b/i.test(s));   // la base se elige con las variables de entorno
    let fallidas = 0;
    for (const sentencia of sentencias) {
      try {
        await conexion.query(sentencia);
      } catch (error) {
        if (OPCIONALES.has(archivo) && ['ER_SP_ALREADY_EXISTS', 'ER_TRG_ALREADY_EXISTS'].includes(error.code)) {
          // Lo creó otro usuario (por ejemplo desde phpMyAdmin) y este no lo puede reemplazar: se deja el que está.
          console.warn(`AVISO ${archivo}: ya existe y no se pudo reemplazar, se deja el que está (${error.sqlMessage})`);
          continue;
        }
        if (!OPCIONALES.has(archivo) || !ERRORES_DE_PERMISO.has(error.code)) throw error;
        fallidas++;
        const nombre = /CREATE\s+(?:PROCEDURE|TRIGGER)\s+`?(\w+)/i.exec(sentencia)?.[1] || 'sentencia';
        console.warn(`AVISO ${archivo}: no se pudo crear ${nombre} (${error.code})`);
      }
    }
    avisos += fallidas;
    console.log(`${fallidas ? 'AVISO' : 'OK '} ${archivo} (${sentencias.length - fallidas} de ${sentencias.length} sentencias)`);
    if (archivo === 'escuela_jose_hernandez.sql') await actualizarBaseExistente(conexion);
  }
  console.log(`Listo: base "${database}" instalada en ${configuracionBD.host}:${configuracionBD.port}`);
  const faltan = explicarFaltantes(await objetosFaltantes(conexion));
  if (faltan.length) {
    console.log(`
El usuario de esta base no tiene permiso para crear todo (es normal en algunas bases administradas, como Clever Cloud).
El sistema funciona igual:`);
    for (const linea of faltan) console.log('  ' + linea);
    console.log(`Si querés que estén en la base (para mostrarlos funcionando), pedile al proveedor que active
"log_bin_trust_function_creators" o instalalos en tu XAMPP, donde sí se crean.`);
  } else if (!avisos) {
    console.log('Procedimiento y triggers instalados.');
  }
} catch (error) {
  console.error('Falló la instalación:', explicarErrorConexion(error, { ...configuracionBD, database }));
  process.exitCode = 1;
} finally {
  await conexion?.end();
}
