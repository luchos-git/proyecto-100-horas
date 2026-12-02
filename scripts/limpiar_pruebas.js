// Borra las cuentas de PRUEBA y todo lo que dependa de ellas (cuestionarios, intentos, respuestas, notas, auditoría),
// para dejar la base limpia antes de usarla de verdad. No toca la estructura ni las demás cuentas.
//
//   npm run limpiar-pruebas                          -> solo MUESTRA qué se borraría
//   npm run limpiar-pruebas -- --confirmar           -> borra de verdad
//   npm run limpiar-pruebas -- --patron "%@mi-prueba.com" --confirmar    (se puede repetir --patron)
//   --incluir-admins                                 -> también borra administradores que coincidan (nunca el último activo)
//
// Por defecto se borran los correos que terminan en @prueba.tecnica7.local o @prueba.local, y las materias que terminan en "(prueba)".
import 'dotenv/config';
import { explicarErrorConexion } from '../config/errorConexion.js';

process.env.SIN_COMPROBAR_BD = '1';
const { default: pool, transaccion, configuracionBD } = await import('../config/conexion.js');

const args = process.argv.slice(2);
const confirmar = args.includes('--confirmar');
const incluirAdmins = args.includes('--incluir-admins');
const patrones = args.flatMap((a, i) => (a === '--patron' && args[i + 1] ? [args[i + 1]] : []));
if (!patrones.length) patrones.push('%@prueba.tecnica7.local', '%@prueba.local');

try {
  console.log(`Base: ${configuracionBD.database} en ${configuracionBD.host}`);
  const [usuarios] = await pool.query(
    `SELECT id_usuario, nombre, apellido, email, rol, activo FROM usuarios
     WHERE (${patrones.map(() => 'email LIKE ?').join(' OR ')}) ${incluirAdmins ? '' : "AND rol <> 'administrador'"}
     ORDER BY rol, email`, patrones
  );
  if (!usuarios.length) { console.log('No hay cuentas que coincidan con', patrones.join(' / ')); process.exit(0); }
  console.table(usuarios.map((u) => ({ id: u.id_usuario, rol: u.rol, correo: u.email, activo: u.activo })));

  const ids = usuarios.map((u) => u.id_usuario);
  const [[{ quedan }]] = await pool.query("SELECT COUNT(*) AS quedan FROM usuarios WHERE rol = 'administrador' AND activo = 1 AND id_usuario NOT IN (?)", [ids]);
  if (!quedan) throw new Error('Esto dejaría al sistema sin ningún administrador activo. No se borra nada.');

  const [cuestionarios] = await pool.query('SELECT id_cuestionario FROM cuestionarios WHERE id_docente IN (?)', [ids]);
  const idsC = cuestionarios.map((c) => c.id_cuestionario);
  const [intentos] = await pool.query(
    `SELECT id_intento FROM intentos WHERE id_estudiante IN (?) ${idsC.length ? 'OR id_cuestionario IN (?)' : ''}`, idsC.length ? [ids, idsC] : [ids]
  );
  const idsI = intentos.map((i) => i.id_intento);
  const [calificaciones] = idsI.length ? await pool.query('SELECT id_calificacion FROM calificaciones WHERE id_intento IN (?)', [idsI]) : [[]];
  const idsK = calificaciones.map((k) => k.id_calificacion);
  // Materias y cursos de prueba: los que terminan en "(prueba)".
  const [materiasP] = await pool.query("SELECT id_materia FROM materias WHERE nombre LIKE '%(prueba)'");
  const idsM = materiasP.map((m) => m.id_materia);
  const [tareas] = await pool.query(
    `SELECT id_tarea FROM tareas WHERE id_docente IN (?) ${idsM.length ? 'OR id_materia IN (?)' : ''}`, idsM.length ? [ids, idsM] : [ids]
  );
  const idsT = tareas.map((t) => t.id_tarea);
  const [[{ entregas }]] = await pool.query(
    `SELECT COUNT(*) AS entregas FROM entregas_tareas WHERE id_estudiante IN (?) ${idsT.length ? 'OR id_tarea IN (?)' : ''}`, idsT.length ? [ids, idsT] : [ids]
  );
  console.log(`\nSe borrarían: ${ids.length} cuentas, ${idsC.length} cuestionarios, ${idsI.length} intentos, ${idsK.length} calificaciones, ${idsT.length} tareas y ${entregas} entregas, además de sus notas, asistencia y avisos.`);

  if (!confirmar) { console.log('\nNo se borró nada. Si está todo bien, repetí el comando agregando --confirmar'); process.exit(0); }

  const { materias, cursos } = await transaccion(async (c) => {
    if (idsK.length) {
      await c.query('DELETE FROM auditoria_calificaciones WHERE id_calificacion IN (?)', [idsK]);
      await c.query('DELETE FROM calificaciones WHERE id_calificacion IN (?)', [idsK]);
    }
    if (idsI.length) await c.query('DELETE FROM intentos WHERE id_intento IN (?)', [idsI]);              // sus respuestas se borran en cascada
    if (idsC.length) await c.query('DELETE FROM cuestionarios WHERE id_cuestionario IN (?)', [idsC]);    // preguntas y opciones en cascada
    // Tareas y entregas
    await c.query(`DELETE FROM entregas_tareas WHERE id_estudiante IN (?) ${idsT.length ? 'OR id_tarea IN (?)' : ''}`, idsT.length ? [ids, idsT] : [ids]);
    if (idsT.length) await c.query('DELETE FROM tareas WHERE id_tarea IN (?)', [idsT]);
    // Planilla de notas, notas finales y asistencia de esas cuentas y de las materias de prueba
    await c.query('DELETE FROM notas_planilla WHERE id_estudiante IN (?)', [ids]);
    await c.query('DELETE FROM notas_finales WHERE id_estudiante IN (?)', [ids]);
    await c.query('DELETE FROM asistencias WHERE id_estudiante IN (?)', [ids]);
    if (idsM.length) {
      await c.query('DELETE FROM columnas_planilla WHERE id_materia IN (?)', [idsM]);       // sus notas en cascada
      await c.query('DELETE FROM notas_finales WHERE id_materia IN (?)', [idsM]);
      await c.query('DELETE FROM planillas_asistencia WHERE id_materia IN (?)', [idsM]);    // sus registros en cascada
    }
    await c.query("DELETE FROM planillas_asistencia WHERE id_curso IN (SELECT id_curso FROM cursos WHERE especialidad LIKE '%(prueba)') AND id_materia IS NULL");
    await c.query('DELETE FROM usuarios WHERE id_usuario IN (?)', [ids]);   // docentes_materias, preceptores_cursos y notificaciones en cascada
    const [m] = await c.query(
      `DELETE FROM materias WHERE nombre LIKE '%(prueba)'
       AND NOT EXISTS (SELECT 1 FROM cuestionarios q WHERE q.id_materia = materias.id_materia)
       AND NOT EXISTS (SELECT 1 FROM tareas t WHERE t.id_materia = materias.id_materia)
       AND NOT EXISTS (SELECT 1 FROM planillas_asistencia p WHERE p.id_materia = materias.id_materia)`
    );
    // Las materias reales de "todo el año" también abarcan los cursos de prueba: se los saca de ahí.
    await c.query(
      `DELETE FROM materias_cursos WHERE id_materia IN (SELECT id_materia FROM materias_anios)
       AND id_curso IN (SELECT id_curso FROM cursos WHERE especialidad LIKE '%(prueba)')`
    );
    const [k] = await c.query(
      `DELETE FROM cursos WHERE especialidad LIKE '%(prueba)'
       AND NOT EXISTS (SELECT 1 FROM materias_cursos x WHERE x.id_curso = cursos.id_curso)
       AND NOT EXISTS (SELECT 1 FROM planillas_asistencia p WHERE p.id_curso = cursos.id_curso)`
    );
    return { materias: m.affectedRows, cursos: k.affectedRows };
  });
  console.log(`Listo: se borraron ${ids.length} cuentas de prueba con sus datos, ${materias} materias y ${cursos} cursos de prueba.`);
} catch (error) {
  console.error('No se pudo limpiar:', explicarErrorConexion(error, pool.pool.config.connectionConfig));
  process.exitCode = 1;
} finally {
  await pool.end();
}
