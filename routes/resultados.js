import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, numero } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { cargarCuestionario } from '../services/cuestionarios.js';
import { autoEntregarVencidos } from '../services/correccion.js';
import { existeTrigger } from '../config/objetosBD.js';
import { notificar } from '../services/notificaciones.js';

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

// GET /api/resultados: resumen por cuestionario (vista de estadísticas). El administrador además recibe totales generales.
router.get('/resultados', soloRoles('docente', 'administrador'), async (req, res) => {
  const esDocente = req.usuario.rol === 'docente';
  const [cuestionarios] = await pool.query(
    `SELECT * FROM vista_estadisticas_cuestionarios ${esDocente ? 'WHERE id_docente = ?' : ''} ORDER BY id_cuestionario DESC`,
    esDocente ? [req.usuario.id_usuario] : []
  );
  let totales = null;
  if (!esDocente) {
    const [[t]] = await pool.query(
      `SELECT (SELECT COUNT(*) FROM usuarios WHERE rol = 'estudiante' AND activo = 1) AS estudiantes,
              (SELECT COUNT(*) FROM usuarios WHERE rol = 'docente' AND activo = 1) AS docentes,
              (SELECT COUNT(*) FROM cuestionarios WHERE estado = 'publicado') AS cuestionarios_publicados,
              COUNT(*) AS entregas, ROUND(AVG(nota), 2) AS promedio_general
       FROM calificaciones`
    );
    totales = t;
  }
  res.json({ cuestionarios, totales });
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
    `SELECT id_calificacion, id_intento, id_estudiante, estudiante_nombre, estudiante_apellido, estudiante_email,
            numero_intento, fecha_entrega, puntos_obtenidos, puntos_totales, porcentaje, nota, observacion
     FROM vista_resultados_estudiantes WHERE id_cuestionario = ?
     ORDER BY estudiante_apellido, estudiante_nombre, numero_intento`, [idCuestionario]
  );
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
    calificaciones,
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
router.get('/auditoria', soloRoles('administrador'), async (req, res) => {
  const [filas] = await pool.query(
    `SELECT a.id_auditoria, a.id_calificacion, a.nota_anterior, a.nota_nueva, a.observacion_anterior, a.observacion_nueva, a.modificado_en,
            CONCAT(u.nombre, ' ', u.apellido) AS modificado_por,
            CONCAT(v.estudiante_apellido, ', ', v.estudiante_nombre) AS estudiante, v.cuestionario
     FROM auditoria_calificaciones a
     INNER JOIN vista_resultados_estudiantes v ON v.id_calificacion = a.id_calificacion
     LEFT JOIN usuarios u ON u.id_usuario = a.modificado_por
     ORDER BY a.modificado_en DESC, a.id_auditoria DESC LIMIT 200`
  );
  res.json(filas);
});

export default router;
