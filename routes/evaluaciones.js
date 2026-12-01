import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { entregarIntento, autoEntregarVencidos, CONDICION_VENCIDO } from '../services/correccion.js';
import { CONDICION_MATERIA_ESTUDIANTE } from '../services/acceso.js';

const router = Router();

// GET /api/evaluaciones/disponibles: cuestionarios publicados que el estudiante puede ver.
router.get('/evaluaciones/disponibles', soloRoles('estudiante'), async (req, res) => {
  const yo = req.usuario.id_usuario;
  await autoEntregarVencidos({ idEstudiante: yo });   // si se le pasó el tiempo a algún intento, se corrige antes de contar
  const [filas] = await pool.query(
    `SELECT q.id_cuestionario, q.titulo, q.descripcion, m.id_materia, m.nombre AS materia, m.especialidad,
            CONCAT(d.nombre, ' ', d.apellido) AS docente,
            q.fecha_apertura, q.fecha_cierre, q.duracion_minutos, q.intentos_permitidos,
            (q.fecha_apertura IS NULL OR q.fecha_apertura <= NOW()) AS abierta,
            (SELECT COUNT(*) FROM preguntas p WHERE p.id_cuestionario = q.id_cuestionario) AS cantidad_preguntas,
            (SELECT COUNT(*) FROM intentos i WHERE i.id_cuestionario = q.id_cuestionario AND i.id_estudiante = ?) AS intentos_realizados,
            (SELECT i.id_intento FROM intentos i WHERE i.id_cuestionario = q.id_cuestionario AND i.id_estudiante = ? AND i.estado = 'en_curso' LIMIT 1) AS id_intento_en_curso,
            (SELECT MAX(ca.nota) FROM calificaciones ca INNER JOIN intentos i ON i.id_intento = ca.id_intento
              WHERE i.id_cuestionario = q.id_cuestionario AND i.id_estudiante = ?) AS mejor_nota
     FROM cuestionarios q
     INNER JOIN materias m ON m.id_materia = q.id_materia AND m.activa = 1
     INNER JOIN usuarios d ON d.id_usuario = q.id_docente
     WHERE q.estado = 'publicado' AND (q.fecha_cierre IS NULL OR q.fecha_cierre >= NOW()) AND ${CONDICION_MATERIA_ESTUDIANTE}
     ORDER BY abierta DESC, q.fecha_cierre IS NULL, q.fecha_cierre, q.titulo`,
    [yo, yo, yo, req.usuario.id_curso]
  );
  res.json(filas);
});

// POST /api/evaluaciones/:id/iniciar: crea el intento (o devuelve el que ya estaba en curso).
router.post('/evaluaciones/:id/iniciar', soloRoles('estudiante'), async (req, res) => {
  const idCuestionario = id(req.params.id);
  const yo = req.usuario.id_usuario;
  await autoEntregarVencidos({ idEstudiante: yo, idCuestionario });

  const resultado = await transaccion(async (conexion) => {
    // Bloqueamos el cuestionario: dos pedidos simultáneos del mismo estudiante se atienden de a uno.
    const [filas] = await conexion.query(
      `SELECT q.estado, q.intentos_permitidos,
              (q.fecha_apertura IS NULL OR q.fecha_apertura <= NOW()) AS abierta,
              (q.fecha_cierre IS NULL OR q.fecha_cierre >= NOW()) AS vigente,
              (m.activa = 1 AND ${CONDICION_MATERIA_ESTUDIANTE}) AS de_su_curso
       FROM cuestionarios q INNER JOIN materias m ON m.id_materia = q.id_materia
       WHERE q.id_cuestionario = ? FOR UPDATE`,
      [req.usuario.id_curso, idCuestionario]
    );
    const q = filas[0];
    // Un estudiante solo puede rendir las evaluaciones de las materias de su curso (o las generales).
    if (!q || q.estado !== 'publicado' || !q.de_su_curso) throw new ErrorHttp(404, 'Esa evaluación no está disponible');
    if (!q.abierta) throw new ErrorHttp(409, 'Esa evaluación todavía no abrió');
    if (!q.vigente) throw new ErrorHttp(409, 'Esa evaluación ya cerró');

    const [enCurso] = await conexion.query(
      "SELECT id_intento FROM intentos WHERE id_cuestionario = ? AND id_estudiante = ? AND estado = 'en_curso'", [idCuestionario, yo]
    );
    if (enCurso.length) return { id_intento: enCurso[0].id_intento, reanudado: true };

    const [[{ realizados }]] = await conexion.query(
      'SELECT COUNT(*) AS realizados FROM intentos WHERE id_cuestionario = ? AND id_estudiante = ?', [idCuestionario, yo]
    );
    if (realizados >= q.intentos_permitidos) throw new ErrorHttp(409, 'Ya usaste todos los intentos de esta evaluación');
    const [[{ preguntas }]] = await conexion.query('SELECT COUNT(*) AS preguntas FROM preguntas WHERE id_cuestionario = ?', [idCuestionario]);
    if (!preguntas) throw new ErrorHttp(409, 'Esta evaluación no tiene preguntas');

    const [r] = await conexion.query(
      'INSERT INTO intentos (id_cuestionario, id_estudiante, numero_intento) VALUES (?, ?, ?)',
      [idCuestionario, yo, realizados + 1]
    );
    return { id_intento: r.insertId, reanudado: false };
  });
  res.status(resultado.reanudado ? 200 : 201).json(resultado);
});

// GET /api/intentos/:id
//  - En curso: preguntas SIN la respuesta correcta + lo que el estudiante ya guardó.
//  - Corregido: calificación y revisión (las correctas se muestran solo cuando corresponde).
router.get('/intentos/:id', async (req, res) => {
  const idIntento = id(req.params.id);
  await autoEntregarVencidos({ idIntento });
  const [filas] = await pool.query(
    `SELECT i.id_intento, i.id_cuestionario, i.id_estudiante, i.numero_intento, i.estado, i.fecha_inicio, i.fecha_entrega,
            q.titulo, q.descripcion, q.estado AS estado_cuestionario, q.duracion_minutos, q.intentos_permitidos, q.id_docente,
            m.nombre AS materia, CONCAT(d.nombre, ' ', d.apellido) AS docente, CONCAT(e.nombre, ' ', e.apellido) AS estudiante,
            TIMESTAMPDIFF(SECOND, NOW(), DATE_ADD(i.fecha_inicio, INTERVAL q.duracion_minutos MINUTE)) AS seg_duracion,
            TIMESTAMPDIFF(SECOND, NOW(), q.fecha_cierre) AS seg_cierre,
            (SELECT COUNT(*) FROM intentos x WHERE x.id_cuestionario = i.id_cuestionario AND x.id_estudiante = i.id_estudiante) AS intentos_realizados
     FROM intentos i
     INNER JOIN cuestionarios q ON q.id_cuestionario = i.id_cuestionario
     INNER JOIN materias m ON m.id_materia = q.id_materia
     INNER JOIN usuarios d ON d.id_usuario = q.id_docente
     INNER JOIN usuarios e ON e.id_usuario = i.id_estudiante
     WHERE i.id_intento = ?`,
    [idIntento]
  );
  if (!filas.length) throw new ErrorHttp(404, 'El intento no existe');
  const i = filas[0];
  const { rol, id_usuario } = req.usuario;
  const permitido = (rol === 'estudiante' && i.id_estudiante === id_usuario)
    || (rol === 'docente' && i.id_docente === id_usuario) || rol === 'administrador';
  if (!permitido) throw new ErrorHttp(403, 'No tenés permiso para ver este intento');

  const [preguntas] = await pool.query(
    'SELECT id_pregunta, enunciado, puntaje, imagen_url, orden FROM preguntas WHERE id_cuestionario = ? ORDER BY orden', [i.id_cuestionario]
  );
  const [opciones] = await pool.query(
    `SELECT o.id_opcion, o.id_pregunta, o.texto, o.orden, o.es_correcta
     FROM opciones o INNER JOIN preguntas p ON p.id_pregunta = o.id_pregunta
     WHERE p.id_cuestionario = ? ORDER BY o.orden`, [i.id_cuestionario]
  );
  const [guardadas] = await pool.query('SELECT id_pregunta, id_opcion FROM respuestas WHERE id_intento = ?', [idIntento]);
  const respuestas = Object.fromEntries(guardadas.map((r) => [r.id_pregunta, r.id_opcion]));

  const enCurso = i.estado === 'en_curso';
  // El estudiante ve cuáles eran las correctas recién cuando ya no puede volver a intentarlo
  // (usó todos sus intentos o el docente cerró el cuestionario). Docentes y administrador siempre las ven.
  const revelar = !enCurso && (rol !== 'estudiante' || i.estado_cuestionario === 'cerrado' || i.intentos_realizados >= i.intentos_permitidos);

  for (const p of preguntas) {
    p.opciones = opciones.filter((o) => o.id_pregunta === p.id_pregunta).map((o) => {
      const { es_correcta, id_pregunta, ...visible } = o;
      return revelar ? { ...visible, es_correcta: Boolean(es_correcta) } : visible;   // en curso nunca se envía es_correcta
    });
    if (revelar) {
      const elegida = opciones.find((o) => o.id_opcion === respuestas[p.id_pregunta]);
      p.acertada = Boolean(elegida?.es_correcta);
    }
  }

  let calificacion = null;
  if (i.estado === 'corregido') {
    const [c] = await pool.query(
      'SELECT id_calificacion, puntos_obtenidos, puntos_totales, porcentaje, nota, fecha_correccion, observacion FROM calificaciones WHERE id_intento = ?', [idIntento]
    );
    calificacion = c[0] || null;
  }
  const limites = [i.seg_duracion, i.seg_cierre].filter((s) => s !== null);
  res.json({
    id_intento: i.id_intento,
    estado: i.estado,
    numero_intento: i.numero_intento,
    fecha_inicio: i.fecha_inicio,
    fecha_entrega: i.fecha_entrega,
    estudiante: i.estudiante,
    cuestionario: {
      id_cuestionario: i.id_cuestionario, titulo: i.titulo, descripcion: i.descripcion, materia: i.materia, docente: i.docente,
      estado: i.estado_cuestionario, duracion_minutos: i.duracion_minutos, intentos_permitidos: i.intentos_permitidos
    },
    segundos_restantes: enCurso && limites.length ? Math.max(0, Math.min(...limites)) : null,
    preguntas,
    respuestas,
    calificacion,
    correctas_visibles: revelar
  });
});

// PUT /api/intentos/:id/respuestas: guarda una respuesta ({id_pregunta, id_opcion}) o varias ({respuestas: [...]}).
// Con id_opcion = null se borra la respuesta de esa pregunta.
router.put('/intentos/:id/respuestas', soloRoles('estudiante'), async (req, res) => {
  const idIntento = id(req.params.id);
  const lista = Array.isArray(req.body.respuestas) ? req.body.respuestas : [req.body];
  if (!lista.length || lista.length > 200) throw new ErrorHttp(400, 'Enviá entre 1 y 200 respuestas');

  const resultado = await transaccion(async (conexion) => {
    const [[intento]] = await conexion.query('SELECT * FROM intentos WHERE id_intento = ? FOR UPDATE', [idIntento]);
    if (!intento || intento.id_estudiante !== req.usuario.id_usuario) throw new ErrorHttp(403, 'Ese intento no es tuyo');
    if (intento.estado !== 'en_curso') throw new ErrorHttp(409, 'Este examen ya fue entregado: no se pueden cambiar las respuestas');

    // Si se terminó el tiempo, se entrega solo y no se acepta la respuesta nueva.
    const [vencido] = await conexion.query(
      `SELECT 1 FROM intentos i INNER JOIN cuestionarios q ON q.id_cuestionario = i.id_cuestionario
       WHERE i.id_intento = ? AND ${CONDICION_VENCIDO}`, [idIntento]
    );
    if (vencido.length) {
      await entregarIntento(conexion, idIntento);
      return { vencido: true };
    }

    for (const r of lista) {
      const idPregunta = id(r?.id_pregunta, 'id de la pregunta');
      if (r.id_opcion === null) {
        await conexion.query('DELETE FROM respuestas WHERE id_intento = ? AND id_pregunta = ?', [idIntento, idPregunta]);
        continue;
      }
      const idOpcion = id(r.id_opcion, 'id de la opción');
      // La opción tiene que ser de esa pregunta, y la pregunta de ESTE cuestionario.
      const [ok] = await conexion.query(
        `SELECT o.id_opcion FROM opciones o INNER JOIN preguntas p ON p.id_pregunta = o.id_pregunta
         WHERE o.id_opcion = ? AND o.id_pregunta = ? AND p.id_cuestionario = ?`,
        [idOpcion, idPregunta, intento.id_cuestionario]
      );
      if (!ok.length) throw new ErrorHttp(400, 'La opción elegida no corresponde a esa pregunta de este cuestionario');
      await conexion.query(
        'INSERT INTO respuestas (id_intento, id_pregunta, id_opcion) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE id_opcion = VALUES(id_opcion)',
        [idIntento, idPregunta, idOpcion]
      );
    }
    return { vencido: false, guardadas: lista.length };
  });
  if (resultado.vencido) throw new ErrorHttp(409, 'Se terminó el tiempo: tu examen se entregó y corrigió automáticamente');
  res.json({ guardadas: resultado.guardadas });
});

// POST /api/intentos/:id/entregar: cierra el intento y lo corrige en el servidor.
// La nota NUNCA viene del navegador: se calcula con las respuestas guardadas y las opciones correctas de MySQL.
router.post('/intentos/:id/entregar', soloRoles('estudiante'), async (req, res) => {
  const idIntento = id(req.params.id);
  const calificacion = await transaccion(async (conexion) => {
    const [[intento]] = await conexion.query('SELECT * FROM intentos WHERE id_intento = ? FOR UPDATE', [idIntento]);
    if (!intento || intento.id_estudiante !== req.usuario.id_usuario) throw new ErrorHttp(403, 'Ese intento no es tuyo');
    if (intento.estado !== 'en_curso') throw new ErrorHttp(409, 'Este examen ya fue entregado. No se puede entregar dos veces');
    return entregarIntento(conexion, idIntento);
  });
  res.json({ mensaje: 'Examen entregado y corregido', id_intento: idIntento, calificacion });
});

export default router;
