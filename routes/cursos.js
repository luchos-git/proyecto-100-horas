import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, numero } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { accesoCurso, estudiantesDeCurso, nombreCurso, conCursos } from '../services/acceso.js';

const router = Router();

const CAMPOS = `c.id_curso, c.anio, c.division, c.especialidad, c.turno, c.activo,
  (SELECT COUNT(*) FROM usuarios u WHERE u.id_curso = c.id_curso AND u.rol = 'estudiante' AND u.activo = 1) AS estudiantes,
  (SELECT COUNT(*) FROM materias_cursos mc WHERE mc.id_curso = c.id_curso) AS materias`;

const conNombre = (filas) => filas.map((c) => ({ ...c, nombre: nombreCurso(c) }));

// GET /api/cursos: el administrador ve todos; el preceptor, los suyos; el docente, los de sus materias; el estudiante, el propio.
router.get('/', async (req, res) => {
  const { rol, id_usuario: yo, id_curso } = req.usuario;
  let sql = `SELECT ${CAMPOS} FROM cursos c`;
  const valores = [];
  if (rol === 'preceptor') { sql += ' INNER JOIN preceptores_cursos pc ON pc.id_curso = c.id_curso AND pc.id_preceptor = ?'; valores.push(yo); }
  else if (rol === 'docente') { sql += ' WHERE c.id_curso IN (SELECT mc.id_curso FROM materias_cursos mc INNER JOIN docentes_materias dm ON dm.id_materia = mc.id_materia WHERE dm.id_docente = ?)'; valores.push(yo); }
  else if (rol === 'estudiante') { sql += ' WHERE c.id_curso <=> ?'; valores.push(id_curso); }
  const [filas] = await pool.query(`${sql} ORDER BY c.anio, c.division, c.especialidad`, valores);
  if (rol === 'administrador') {
    const [prec] = await pool.query(
      "SELECT pc.id_curso, u.id_usuario, u.nombre, u.apellido FROM preceptores_cursos pc INNER JOIN usuarios u ON u.id_usuario = pc.id_preceptor ORDER BY u.apellido"
    );
    for (const c of filas) c.preceptores = prec.filter((p) => p.id_curso === c.id_curso);
  }
  res.json(conNombre(filas));
});

const leerCurso = (body, actual = {}) => ({
  anio: numero(body.anio ?? actual.anio, 'El año', { min: 1, max: 7, entero: true }),
  division: texto(body.division ?? actual.division, 'La división', { max: 10 }),
  especialidad: texto(body.especialidad === undefined ? actual.especialidad : body.especialidad, 'La especialidad', { max: 60, opcional: true }) || '',
  turno: texto(body.turno === undefined ? actual.turno : body.turno, 'El turno', { max: 20, opcional: true }),
  activo: body.activo === undefined ? (actual.activo ?? 1) : (body.activo ? 1 : 0)
});

const validarPreceptores = async (conexion, lista) => {
  if (lista === undefined) return undefined;
  if (!Array.isArray(lista)) throw new ErrorHttp(400, 'La lista de preceptores no es válida');
  const ids = [...new Set(lista.map((p) => id(p, 'preceptor')))];
  if (ids.length) {
    const [ok] = await conexion.query("SELECT id_usuario FROM usuarios WHERE rol = 'preceptor' AND id_usuario IN (?)", [ids]);
    if (ok.length !== ids.length) throw new ErrorHttp(400, 'Alguno de los preceptores elegidos no existe');
  }
  return ids;
};
const guardarPreceptores = async (conexion, idCurso, ids) => {
  if (ids === undefined) return;
  await conexion.query('DELETE FROM preceptores_cursos WHERE id_curso = ?', [idCurso]);
  if (ids.length) await conexion.query('INSERT INTO preceptores_cursos (id_preceptor, id_curso) VALUES ?', [ids.map((p) => [p, idCurso])]);
};

router.post('/', soloRoles('administrador'), async (req, res) => {
  const c = leerCurso(req.body);
  const idCurso = await transaccion(async (conexion) => {
    const preceptores = await validarPreceptores(conexion, req.body.preceptores);
    let r;
    try {
      [r] = await conexion.query('INSERT INTO cursos (anio, division, especialidad, turno, activo) VALUES (?, ?, ?, ?, ?)', [c.anio, c.division, c.especialidad, c.turno, c.activo]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw new ErrorHttp(409, 'Ya existe ese curso');
      throw error;
    }
    await guardarPreceptores(conexion, r.insertId, preceptores);
    return r.insertId;
  });
  const [[nuevo]] = await pool.query(`SELECT ${CAMPOS} FROM cursos c WHERE c.id_curso = ?`, [idCurso]);
  res.status(201).json(conNombre([nuevo])[0]);
});

router.put('/:id', soloRoles('administrador'), async (req, res) => {
  const idCurso = id(req.params.id);
  const [[actual]] = await pool.query('SELECT * FROM cursos WHERE id_curso = ?', [idCurso]);
  if (!actual) throw new ErrorHttp(404, 'El curso no existe');
  const c = leerCurso(req.body, actual);
  await transaccion(async (conexion) => {
    const preceptores = await validarPreceptores(conexion, req.body.preceptores);
    try {
      await conexion.query('UPDATE cursos SET anio = ?, division = ?, especialidad = ?, turno = ?, activo = ? WHERE id_curso = ?', [c.anio, c.division, c.especialidad, c.turno, c.activo, idCurso]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw new ErrorHttp(409, 'Ya existe ese curso');
      throw error;
    }
    await guardarPreceptores(conexion, idCurso, preceptores);
  });
  const [[cambiado]] = await pool.query(`SELECT ${CAMPOS} FROM cursos c WHERE c.id_curso = ?`, [idCurso]);
  res.json(conNombre([cambiado])[0]);
});

// Solo se borra un curso vacío (sin materias ni asistencia). Si no, se desactiva.
router.delete('/:id', soloRoles('administrador'), async (req, res) => {
  const idCurso = id(req.params.id);
  try {
    const [r] = await pool.query('DELETE FROM cursos WHERE id_curso = ?', [idCurso]);
    if (!r.affectedRows) throw new ErrorHttp(404, 'El curso no existe');
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') throw new ErrorHttp(409, 'El curso tiene materias o asistencia registrada: en lugar de borrarlo, desactivalo');
    throw error;
  }
  res.json({ mensaje: 'Curso eliminado (sus estudiantes quedaron sin curso)' });
});

// GET /api/cursos/:id/estudiantes
router.get('/:id/estudiantes', soloRoles('administrador', 'preceptor', 'docente'), async (req, res) => {
  const curso = await accesoCurso(pool, req.usuario, id(req.params.id));
  res.json({ curso: { ...curso, nombre: nombreCurso(curso) }, estudiantes: await estudiantesDeCurso(pool, curso.id_curso) });
});

// GET /api/cursos/:id/boletin: notas finales de todas las materias del curso (solo lectura; dirección y preceptoría).
router.get('/:id/boletin', soloRoles('administrador', 'preceptor'), async (req, res) => {
  const curso = await accesoCurso(pool, req.usuario, id(req.params.id));
  const [materias] = await pool.query(
    `SELECT m.id_materia, m.nombre, m.especialidad, m.tipo FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia
     WHERE mc.id_curso = ? ORDER BY m.tipo, m.especialidad IS NULL, m.especialidad, m.nombre`, [curso.id_curso]
  );
  await conCursos(pool, materias);
  const estudiantes = await estudiantesDeCurso(pool, curso.id_curso);
  const [notas] = await pool.query(
    `SELECT nf.id_materia, nf.id_estudiante, nf.nota, nf.comentario FROM notas_finales nf
     INNER JOIN materias_cursos mc ON mc.id_materia = nf.id_materia WHERE mc.id_curso = ?`, [curso.id_curso]
  );
  const [asis] = await pool.query(
    'SELECT id_estudiante, registros, ausentes, porcentaje_asistencia FROM vista_asistencia_estudiantes WHERE id_curso = ? AND id_materia IS NULL', [curso.id_curso]
  );
  res.json({
    curso: { ...curso, nombre: nombreCurso(curso) },
    materias,
    estudiantes: estudiantes.map((e) => ({
      ...e,
      finales: Object.fromEntries(notas.filter((n) => n.id_estudiante === e.id_usuario).map((n) => [n.id_materia, { nota: n.nota, comentario: n.comentario }])),
      asistencia: asis.find((a) => a.id_estudiante === e.id_usuario) || null
    }))
  });
});

export default router;
