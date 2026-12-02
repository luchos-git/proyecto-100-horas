import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, numero } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { cargarCuestionario } from '../services/cuestionarios.js';
import { autoEntregarVencidos } from '../services/correccion.js';
import { existeTrigger } from '../config/objetosBD.js';
import { notificar } from '../services/notificaciones.js';
import { conCursos, nombreCurso } from '../services/acceso.js';

const router = Router();

// GET /api/mis-calificaciones: el estudiante ve SOLO las suyas.
// Incluye el promedio del cuestionario (subconsulta) para que pueda compararse; es un número agregado, no datos de otros.
router.get('/mis-calificaciones', soloRoles('estudiante'), async (req, res) => {
  await autoEntregarVencidos({ idEstudiante: req.usuario.id_usuario });
  const [filas] = await pool.query(
    `SELECT v.id_calificacion, v.id_intento, v.id_materia, v.materia, v.id_cuestionario, v.cuestionario, v.numero_intento,
            v.fecha_inicio, v.fecha_entrega, v.puntos_obtenidos, v.puntos_totales, v.porcentaje, v.nota, v.fecha_correccion, v.observacion,
            (SELECT ROUND(AVG(v2.nota), 2) FROM vista_resultados_estudiantes v2 WHERE v2.id_cuestionario = v.id_cuestionario) AS promedio_cuestionario
     FROM vista_resultados_estudiantes v
     WHERE v.id_estudiante = ?
     ORDER BY v.fecha_correccion DESC, v.id_calificacion DESC`,
    [req.usuario.id_usuario]
  );
  res.json(filas);
});

// Con 600 estudiantes no sirve ver todo junto: los resultados se pueden ver por año (?anio=4) o por curso (?curso=ID).
// Devuelve los ids de los cursos elegidos y un nombre para mostrar; null = toda la escuela.
const leerSeleccion = async (query) => {
  if (query.curso) {
    const [[c]] = await pool.query('SELECT * FROM cursos WHERE id_curso = ?', [id(query.curso, 'curso')]);
    if (!c) throw new ErrorHttp(404, 'El curso no existe');
    return { ids: [c.id_curso], nombre: nombreCurso(c), anio: c.anio, id_curso: c.id_curso };
  }
  if (query.anio) {
    const anio = numero(query.anio, 'El año', { min: 1, max: 7, entero: true });
    const [filas] = await pool.query('SELECT id_curso FROM cursos WHERE anio = ?', [anio]);
    // [0] no coincide con ningún curso: un año sin cursos muestra todo en cero.
    return { ids: filas.length ? filas.map((f) => f.id_curso) : [0], nombre: `${anio}° año`, anio, id_curso: null };
  }
  return null;
};

// Materias que llegan a esos cursos: las de esos cursos (también las de todo el año) y las generales.
const MATERIA_DE_CURSOS = `(EXISTS (SELECT 1 FROM materias_cursos mcs WHERE mcs.id_materia = m.id_materia AND mcs.id_curso IN (?))
  OR (NOT EXISTS (SELECT 1 FROM materias_cursos mcs WHERE mcs.id_materia = m.id_materia)
      AND NOT EXISTS (SELECT 1 FROM materias_anios mas WHERE mas.id_materia = m.id_materia)))`;

// GET /api/resultados?anio=&curso=: resumen por cuestionario. El administrador además recibe totales y un resumen por curso.
// Con un año o un curso elegido, las notas que se cuentan son solo las de los estudiantes de esos cursos.
router.get('/resultados', soloRoles('docente', 'administrador'), async (req, res) => {
  const esDocente = req.usuario.rol === 'docente';
  const sel = await leerSeleccion(req.query);
  let cuestionarios;
  if (!sel) {
    [cuestionarios] = await pool.query(
      `SELECT * FROM vista_estadisticas_cuestionarios ${esDocente ? 'WHERE id_docente = ?' : ''} ORDER BY id_cuestionario DESC`,
      esDocente ? [req.usuario.id_usuario] : []
    );
  } else {
    [cuestionarios] = await pool.query(
      `SELECT q.id_cuestionario, q.titulo, q.estado, m.id_materia, m.nombre AS materia, q.id_docente,
              CONCAT(d.nombre, ' ', d.apellido) AS docente,
              (SELECT COUNT(*) FROM preguntas p WHERE p.id_cuestionario = q.id_cuestionario) AS cantidad_preguntas,
              COUNT(ca.id_calificacion) AS entregas, COUNT(DISTINCT i.id_estudiante) AS estudiantes,
              ROUND(AVG(ca.nota), 2) AS nota_promedio, MAX(ca.nota) AS nota_maxima, MIN(ca.nota) AS nota_minima,
              COALESCE(SUM(ca.nota >= 6), 0) AS aprobados, COALESCE(SUM(ca.nota < 6), 0) AS desaprobados
       FROM cuestionarios q
       INNER JOIN materias m ON m.id_materia = q.id_materia
       INNER JOIN usuarios d ON d.id_usuario = q.id_docente
       LEFT JOIN (intentos i
         INNER JOIN calificaciones ca ON ca.id_intento = i.id_intento
         INNER JOIN usuarios e ON e.id_usuario = i.id_estudiante AND e.id_curso IN (?))
         ON i.id_cuestionario = q.id_cuestionario
       WHERE ${MATERIA_DE_CURSOS} ${esDocente ? 'AND q.id_docente = ?' : ''}
       GROUP BY q.id_cuestionario, q.titulo, q.estado, m.id_materia, m.nombre, q.id_docente, d.nombre, d.apellido
       ORDER BY q.id_cuestionario DESC`,
      [sel.ids, sel.ids, ...(esDocente ? [req.usuario.id_usuario] : [])]
    );
  }
  // A quién llega cada materia ("Todo 1° año", "7° Programación · Burbuja 1"...), para mostrarlo al lado.
  const materias = [...new Map(cuestionarios.map((c) => [c.id_materia, { id_materia: c.id_materia }])).values()];
  await conCursos(pool, materias);
  for (const c of cuestionarios) c.cursos_materia = materias.find((m) => m.id_materia === c.id_materia)?.curso ?? '';

  let totales = null;
  let porCurso = null;
  if (!esDocente) {
    const filtroE = sel ? 'AND id_curso IN (?)' : '';
    const [[t]] = await pool.query(
      `SELECT (SELECT COUNT(*) FROM usuarios WHERE rol = 'estudiante' AND activo = 1 ${filtroE}) AS estudiantes,
              (SELECT COUNT(DISTINCT dm.id_docente) FROM docentes_materias dm
                 INNER JOIN usuarios ud ON ud.id_usuario = dm.id_docente AND ud.activo = 1
                 INNER JOIN materias m ON m.id_materia = dm.id_materia ${sel ? `WHERE ${MATERIA_DE_CURSOS}` : ''}) AS docentes,
              (SELECT COUNT(*) FROM cuestionarios q INNER JOIN materias m ON m.id_materia = q.id_materia
                 WHERE q.estado = 'publicado' ${sel ? `AND ${MATERIA_DE_CURSOS}` : ''}) AS cuestionarios_publicados,
              COUNT(ca.id_calificacion) AS entregas, ROUND(AVG(ca.nota), 2) AS promedio_general
       FROM calificaciones ca INNER JOIN intentos i ON i.id_intento = ca.id_intento
       INNER JOIN usuarios e ON e.id_usuario = i.id_estudiante
       ${sel ? 'WHERE e.id_curso IN (?)' : ''}`,
      sel ? [sel.ids, sel.ids, sel.ids, sel.ids] : []
    );
    if (!sel) {
      // Sin filtro, "docentes activos" son todos los docentes activos (tengan materias o no).
      const [[d]] = await pool.query("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'docente' AND activo = 1");
      t.docentes = d.n;
    }
    totales = t;
    // Resumen por curso: una fila por cada curso, para encontrar enseguida dónde están las notas bajas.
    const [filas] = await pool.query(
      `SELECT c.id_curso, c.anio, c.division, c.especialidad, c.activo,
              (SELECT COUNT(*) FROM usuarios u WHERE u.id_curso = c.id_curso AND u.rol = 'estudiante' AND u.activo = 1) AS estudiantes,
              COUNT(ca.id_calificacion) AS entregas, ROUND(AVG(ca.nota), 2) AS promedio,
              COALESCE(SUM(ca.nota >= 6), 0) AS aprobados, COALESCE(SUM(ca.nota < 6), 0) AS desaprobados
       FROM cursos c
       LEFT JOIN (usuarios e
         INNER JOIN intentos i ON i.id_estudiante = e.id_usuario
         INNER JOIN calificaciones ca ON ca.id_intento = i.id_intento)
         ON e.id_curso = c.id_curso AND e.rol = 'estudiante'
       ${sel ? 'WHERE c.id_curso IN (?)' : ''}
       GROUP BY c.id_curso, c.anio, c.division, c.especialidad, c.activo
       ORDER BY c.anio, c.especialidad, c.division`,
      sel ? [sel.ids] : []
    );
    porCurso = filas.map((c) => ({ ...c, nombre: nombreCurso(c) }));
  }
  res.json({ seleccion: sel ? { nombre: sel.nombre, anio: sel.anio, id_curso: sel.id_curso } : null, cuestionarios, totales, por_curso: porCurso });
});

// GET /api/resultados/:id  (id del cuestionario): notas de todos los estudiantes. Solo el docente dueño o el administrador.
router.get('/resultados/:id', soloRoles('docente', 'administrador'), async (req, res) => {
  const idCuestionario = id(req.params.id);
  const q = await cargarCuestionario(idCuestionario, req.usuario);
  await autoEntregarVencidos({ idCuestionario });

  const [[resumen]] = await pool.query(
    `SELECT COUNT(*) AS entregas, COUNT(DISTINCT id_estudiante) AS estudiantes, ROUND(AVG(nota), 2) AS nota_promedio,
            MAX(nota) AS nota_maxima, MIN(nota) AS nota_minima,
            COALESCE(SUM(nota >= 6), 0) AS aprobados, COALESCE(SUM(nota < 6), 0) AS desaprobados
     FROM vista_resultados_estudiantes WHERE id_cuestionario = ?`, [idCuestionario]
  );
  const [calificaciones] = await pool.query(
    `SELECT v.id_calificacion, v.id_intento, v.id_estudiante, v.estudiante_nombre, v.estudiante_apellido, v.estudiante_email,
            v.numero_intento, v.fecha_entrega, v.puntos_obtenidos, v.puntos_totales, v.porcentaje, v.nota, v.observacion,
            c.id_curso, c.anio, c.division, c.especialidad
     FROM vista_resultados_estudiantes v
     INNER JOIN usuarios u ON u.id_usuario = v.id_estudiante
     LEFT JOIN cursos c ON c.id_curso = u.id_curso
     WHERE v.id_cuestionario = ?
     ORDER BY c.anio IS NULL, c.anio, c.especialidad, c.division, v.estudiante_apellido, v.estudiante_nombre, v.numero_intento`, [idCuestionario]
  );
  // Curso de cada estudiante: en una materia de todo el año hay estudiantes de varios cursos.
  const conCurso = (f) => {
    const { anio, division, especialidad, ...resto } = f;
    return { ...resto, curso: f.id_curso ? nombreCurso({ anio, division, especialidad }) : 'Sin curso' };
  };
  // Estudiantes cuya MEJOR nota no llega a 6 (GROUP BY + HAVING).
  const [enRiesgo] = await pool.query(
    `SELECT id_estudiante, estudiante_nombre, estudiante_apellido, MAX(nota) AS mejor_nota, COUNT(*) AS intentos
     FROM vista_resultados_estudiantes WHERE id_cuestionario = ?
     GROUP BY id_estudiante, estudiante_nombre, estudiante_apellido
     HAVING MAX(nota) < 6 ORDER BY mejor_nota`, [idCuestionario]
  );
  const [[{ en_curso }]] = await pool.query(
    "SELECT COUNT(*) AS en_curso FROM intentos WHERE id_cuestionario = ? AND estado = 'en_curso'", [idCuestionario]
  );
  res.json({
    cuestionario: { id_cuestionario: q.id_cuestionario, titulo: q.titulo, materia: q.materia, docente: q.docente, estado: q.estado, intentos_permitidos: q.intentos_permitidos },
    resumen: { ...resumen, en_curso },
    calificaciones: calificaciones.map(conCurso),
    en_riesgo: enRiesgo
  });
});

// PUT /api/calificaciones/:id: ajuste manual de nota u observación (docente dueño o administrador).
// El trigger trg_calificaciones_auditoria guarda quién lo hizo y qué valores había antes
// (si la base no lo tiene, lo hace el servidor dentro de la misma transacción).
router.put('/calificaciones/:id', soloRoles('docente', 'administrador'), async (req, res) => {
  const idCalificacion = id(req.params.id);
  const [filas] = await pool.query(
    `SELECT ca.id_calificacion, ca.nota, ca.observacion, q.id_docente, q.titulo, i.id_intento, i.id_estudiante
     FROM calificaciones ca INNER JOIN intentos i ON i.id_intento = ca.id_intento
     INNER JOIN cuestionarios q ON q.id_cuestionario = i.id_cuestionario
     WHERE ca.id_calificacion = ?`, [idCalificacion]
  );
  if (!filas.length) throw new ErrorHttp(404, 'La calificación no existe');
  const actual = filas[0];
  if (req.usuario.rol === 'docente' && actual.id_docente !== req.usuario.id_usuario) {
    throw new ErrorHttp(403, 'Esa calificación es de un cuestionario de otro docente');
  }
  const nota = Math.round(numero(req.body.nota ?? actual.nota, 'La nota', { min: 0, max: 10 }) * 100) / 100;
  const observacion = req.body.observacion === undefined ? actual.observacion : texto(req.body.observacion, 'La observación', { max: 255, opcional: true });
  if (nota !== Number(actual.nota) && !observacion) {
    throw new ErrorHttp(400, 'Para cambiar una nota tenés que escribir el motivo en la observación');
  }
  await transaccion(async (conexion) => {
    const [[antes]] = await conexion.query('SELECT nota, observacion FROM calificaciones WHERE id_calificacion = ? FOR UPDATE', [idCalificacion]);
    await conexion.query('SET @id_usuario_app = ?', [req.usuario.id_usuario]);   // el trigger lo lee para la auditoría
    await conexion.query('UPDATE calificaciones SET nota = ?, observacion = ? WHERE id_calificacion = ?', [nota, observacion, idCalificacion]);
    await conexion.query('SET @id_usuario_app = NULL');
    // Si la base no tiene el trigger (no se pudo instalar por permisos), la auditoría la registra el servidor.
    const cambio = Number(antes.nota) !== nota || (antes.observacion ?? null) !== (observacion ?? null);
    if (cambio && !(await existeTrigger(conexion, 'trg_calificaciones_auditoria'))) {
      await conexion.query(
        `INSERT INTO auditoria_calificaciones
           (id_calificacion, nota_anterior, nota_nueva, observacion_anterior, observacion_nueva, modificado_por)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [idCalificacion, antes.nota, nota, antes.observacion, observacion ?? null, req.usuario.id_usuario]
      );
    }
    if (cambio) {
      await notificar(conexion, [actual.id_estudiante], {
        tipo: 'nota_examen',
        mensaje: Number(antes.nota) !== nota
          ? `Tu docente ajustó tu nota de «${actual.titulo}»: ${String(nota).replace('.', ',')}`
          : `Tu docente dejó un comentario en «${actual.titulo}»`,
        enlace: `resultados.html?intento=${actual.id_intento}`
      });
    }
  });
  const [c] = await pool.query('SELECT * FROM calificaciones WHERE id_calificacion = ?', [idCalificacion]);
  res.json(c[0]);
});

// GET /api/auditoria: historial de cambios de notas (solo administrador).
// Acepta ?anio= o ?curso= igual que /resultados (los cambios de las notas de esos estudiantes).
router.get('/auditoria', soloRoles('administrador'), async (req, res) => {
  const sel = await leerSeleccion(req.query);
  const [filas] = await pool.query(
    `SELECT a.id_auditoria, a.id_calificacion, a.nota_anterior, a.nota_nueva, a.observacion_anterior, a.observacion_nueva, a.modificado_en,
            CONCAT(u.nombre, ' ', u.apellido) AS modificado_por,
            CONCAT(v.estudiante_apellido, ', ', v.estudiante_nombre) AS estudiante, v.cuestionario,
            c.id_curso, c.anio, c.division, c.especialidad
     FROM auditoria_calificaciones a
     INNER JOIN vista_resultados_estudiantes v ON v.id_calificacion = a.id_calificacion
     INNER JOIN usuarios e ON e.id_usuario = v.id_estudiante
     LEFT JOIN cursos c ON c.id_curso = e.id_curso
     LEFT JOIN usuarios u ON u.id_usuario = a.modificado_por
     ${sel ? 'WHERE e.id_curso IN (?)' : ''}
     ORDER BY a.modificado_en DESC, a.id_auditoria DESC LIMIT 200`,
    sel ? [sel.ids] : []
  );
  res.json(filas.map(({ anio, division, especialidad, ...f }) => ({ ...f, curso: f.id_curso ? nombreCurso({ anio, division, especialidad }) : 'Sin curso' })));
});

export default router;
