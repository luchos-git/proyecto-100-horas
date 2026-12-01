import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, fecha } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { accesoMateria, accesoCurso, estudiantesDeCurso, nombreCurso } from '../services/acceso.js';

const router = Router();
const ESTADOS = ['presente', 'ausente', 'tarde', 'justificado'];

// Resuelve de qué planilla se habla: la diaria de un curso (la toma el preceptor)
// o la de una materia (la toma el docente). Una materia en conjunto abarca varias burbujas:
// se muestran todos sus estudiantes juntos y se guarda una planilla por burbuja.
const resolver = async (conexion, usuario, { curso, materia }) => {
  if (materia) {
    const m = await accesoMateria(conexion, usuario, id(materia, 'id de la materia'));
    if (!m.cursos.length) throw new ErrorHttp(400, 'Esta materia no tiene curso asignado: pedile al administrador que se lo asigne para tomar asistencia');
    return { cursos: m.cursos, materia: m, nombre: m.curso, puedeEditar: usuario.rol === 'docente' };
  }
  if (!curso) throw new ErrorHttp(400, 'Elegí un curso o una materia');
  if (usuario.rol === 'estudiante') throw new ErrorHttp(403, 'No tenés acceso a esa planilla');
  const c = await accesoCurso(conexion, usuario, id(curso, 'id del curso'));
  return { cursos: [c], materia: null, nombre: nombreCurso(c), puedeEditar: usuario.rol === 'preceptor' };
};

// Estudiantes de todas las burbujas, con el nombre de su curso.
const estudiantesDe = async (conexion, cursos) => {
  const lista = [];
  for (const c of cursos) {
    for (const e of await estudiantesDeCurso(conexion, c.id_curso)) lista.push({ ...e, id_curso: c.id_curso, curso: nombreCurso(c) });
  }
  return lista;
};

const hoy = async () => (await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS hoy"))[0][0].hoy;

// GET /api/asistencia?curso=1&fecha=2026-12-01  (diaria)   o   ?materia=3&fecha=...  (de una materia)
router.get('/', soloRoles('preceptor', 'docente', 'administrador'), async (req, res) => {
  const { cursos, materia, nombre, puedeEditar } = await resolver(pool, req.usuario, req.query);
  const dia = req.query.fecha ? fecha(req.query.fecha, 'La fecha') : await hoy();
  const [planillas] = await pool.query(
    `SELECT p.id_planilla, p.id_curso, p.tomada_en, CONCAT(u.nombre, ' ', u.apellido) AS tomada_por
     FROM planillas_asistencia p LEFT JOIN usuarios u ON u.id_usuario = p.tomada_por
     WHERE p.id_curso IN (?) AND p.id_materia <=> ? AND p.fecha = ? ORDER BY p.tomada_en DESC, p.id_planilla`,
    [cursos.map((c) => c.id_curso), materia?.id_materia ?? null, dia]
  );
  const registros = planillas.length
    ? (await pool.query('SELECT id_estudiante, estado, observacion FROM asistencias WHERE id_planilla IN (?)', [planillas.map((p) => p.id_planilla)]))[0]
    : [];
  const estudiantes = await estudiantesDe(pool, cursos);
  res.json({
    curso: { nombre, id_curso: cursos.length === 1 ? cursos[0].id_curso : null },
    cursos: cursos.map((c) => ({ id_curso: c.id_curso, nombre: nombreCurso(c) })),
    en_conjunto: cursos.length > 1,
    materia: materia && { id_materia: materia.id_materia, nombre: materia.nombre },
    fecha: dia,
    planilla: planillas[0] || null,   // la última guardada (para mostrar quién la tomó)
    puede_editar: puedeEditar,
    estudiantes: estudiantes.map((e) => {
      const r = registros.find((x) => x.id_estudiante === e.id_usuario);
      return { ...e, estado: r?.estado ?? null, observacion: r?.observacion ?? null };
    })
  });
});

// PUT /api/asistencia  { id_curso | id_materia, fecha, registros: [{ id_estudiante, estado, observacion }] }
// Guarda la planilla del día completa (si ya existía, la reemplaza). En una clase en conjunto, una por burbuja.
router.put('/', soloRoles('preceptor', 'docente'), async (req, res) => {
  const dia = fecha(req.body.fecha, 'La fecha');
  if (!Array.isArray(req.body.registros) || !req.body.registros.length) throw new ErrorHttp(400, 'No hay estudiantes en la planilla');
  const registros = req.body.registros.map((r) => {
    if (!ESTADOS.includes(r?.estado)) throw new ErrorHttp(400, 'Cada estudiante tiene que estar presente, ausente, tarde o justificado');
    return { id_estudiante: id(r.id_estudiante, 'estudiante'), estado: r.estado, observacion: texto(r.observacion, 'La observación', { max: 150, opcional: true }) };
  });
  if (new Set(registros.map((r) => r.id_estudiante)).size !== registros.length) throw new ErrorHttp(400, 'Hay estudiantes repetidos en la planilla');

  const resultado = await transaccion(async (conexion) => {
    const { cursos, materia, puedeEditar } = await resolver(conexion, req.usuario, { curso: req.body.id_curso, materia: req.body.id_materia });
    if (!puedeEditar) throw new ErrorHttp(403, 'No podés tomar esta asistencia');
    const [[{ futura }]] = await conexion.query('SELECT ? > CURDATE() AS futura', [dia]);
    if (futura) throw new ErrorHttp(400, 'No se puede tomar asistencia de un día que todavía no llegó');
    // Bloqueamos los cursos (siempre en el mismo orden): si dos personas guardan la misma planilla a la vez,
    // se atienden de a una y no se duplica.
    const idsCursos = cursos.map((c) => c.id_curso).sort((a, b) => a - b);
    await conexion.query('SELECT id_curso FROM cursos WHERE id_curso IN (?) ORDER BY id_curso FOR UPDATE', [idsCursos]);
    const cursoDe = new Map((await estudiantesDe(conexion, cursos)).map((e) => [e.id_usuario, e.id_curso]));
    if (registros.some((r) => !cursoDe.has(r.id_estudiante))) throw new ErrorHttp(400, 'Hay estudiantes que no son de este curso');

    const planillas = [];
    for (const idCurso of idsCursos) {
      const deEsteCurso = registros.filter((r) => cursoDe.get(r.id_estudiante) === idCurso);
      if (!deEsteCurso.length) continue;
      const [[existente]] = await conexion.query(
        'SELECT id_planilla FROM planillas_asistencia WHERE id_curso = ? AND id_materia <=> ? AND fecha = ?', [idCurso, materia?.id_materia ?? null, dia]
      );
      let idPlanilla = existente?.id_planilla;
      if (idPlanilla) {
        await conexion.query('UPDATE planillas_asistencia SET tomada_por = ?, tomada_en = NOW() WHERE id_planilla = ?', [req.usuario.id_usuario, idPlanilla]);
        await conexion.query('DELETE FROM asistencias WHERE id_planilla = ?', [idPlanilla]);
      } else {
        const [r] = await conexion.query('INSERT INTO planillas_asistencia (id_curso, id_materia, fecha, tomada_por) VALUES (?, ?, ?, ?)',
          [idCurso, materia?.id_materia ?? null, dia, req.usuario.id_usuario]);
        idPlanilla = r.insertId;
      }
      await conexion.query('INSERT INTO asistencias (id_planilla, id_estudiante, estado, observacion) VALUES ?',
        [deEsteCurso.map((r) => [idPlanilla, r.id_estudiante, r.estado, r.observacion])]);
      planillas.push(idPlanilla);
    }
    return { id_planilla: planillas[0], planillas, presentes: registros.filter((r) => r.estado !== 'ausente').length, total: registros.length };
  });
  res.json({ mensaje: 'Asistencia guardada', ...resultado });
});

// GET /api/asistencia/resumen?curso=1   o   ?materia=3 : totales por estudiante y días registrados.
router.get('/resumen', soloRoles('preceptor', 'docente', 'administrador'), async (req, res) => {
  const { cursos, materia, nombre } = await resolver(pool, req.usuario, req.query);
  const ids = cursos.map((c) => c.id_curso);
  const estudiantes = await estudiantesDe(pool, cursos);
  // Se suma por estudiante: si cambió de burbuja durante el año, tiene registros en las dos.
  const [totales] = await pool.query(
    `SELECT id_estudiante, SUM(registros) AS registros, SUM(presentes) AS presentes, SUM(ausentes) AS ausentes,
            SUM(tardes) AS tardes, SUM(justificadas) AS justificadas,
            ROUND((SUM(presentes) + SUM(tardes)) / SUM(registros) * 100, 1) AS porcentaje_asistencia
     FROM vista_asistencia_estudiantes WHERE id_curso IN (?) AND id_materia <=> ? GROUP BY id_estudiante`,
    [ids, materia?.id_materia ?? null]
  );
  const [fechas] = await pool.query(
    "SELECT DISTINCT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha FROM planillas_asistencia WHERE id_curso IN (?) AND id_materia <=> ? ORDER BY fecha DESC LIMIT 60",
    [ids, materia?.id_materia ?? null]
  );
  const numeros = (t) => t && Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v === null ? null : Number(v)]));
  res.json({
    curso: { nombre },
    en_conjunto: cursos.length > 1,
    materia: materia && { id_materia: materia.id_materia, nombre: materia.nombre },
    fechas: fechas.map((f) => f.fecha),
    estudiantes: estudiantes.map((e) => ({ ...e, totales: numeros(totales.find((t) => t.id_estudiante === e.id_usuario)) || null }))
  });
});

// GET /api/asistencia/mia: el estudiante ve su propia asistencia (diaria y por materia).
router.get('/mia', soloRoles('estudiante'), async (req, res) => {
  const [filas] = await pool.query(
    `SELECT v.id_materia, COALESCE(m.nombre, 'Asistencia diaria (preceptoría)') AS materia,
            SUM(v.registros) AS registros, SUM(v.presentes) AS presentes, SUM(v.ausentes) AS ausentes,
            SUM(v.tardes) AS tardes, SUM(v.justificadas) AS justificadas,
            ROUND((SUM(v.presentes) + SUM(v.tardes)) / SUM(v.registros) * 100, 1) AS porcentaje_asistencia
     FROM vista_asistencia_estudiantes v LEFT JOIN materias m ON m.id_materia = v.id_materia
     WHERE v.id_estudiante = ? GROUP BY v.id_materia, m.nombre ORDER BY v.id_materia IS NOT NULL, m.nombre`, [req.usuario.id_usuario]
  );
  res.json(filas.map((f) => ({ ...f, registros: Number(f.registros), presentes: Number(f.presentes), ausentes: Number(f.ausentes),
    tardes: Number(f.tardes), justificadas: Number(f.justificadas), porcentaje_asistencia: f.porcentaje_asistencia === null ? null : Number(f.porcentaje_asistencia) })));
});

export default router;
