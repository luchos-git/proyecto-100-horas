import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, fechaHora, enlace, nota } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { accesoMateria, estudiantesDeMateria, CONDICION_MATERIA_ESTUDIANTE } from '../services/acceso.js';
import { notificar, notificarEstudiantesDeMateria, notificarDocentesDeMateria } from '../services/notificaciones.js';

const router = Router();

const cargarTarea = async (conexion, idTarea, { bloquear = false } = {}) => {
  const [[t]] = await conexion.query(
    `SELECT t.*, m.nombre AS materia, (t.fecha_limite IS NOT NULL AND t.fecha_limite < NOW()) AS vencida
     FROM tareas t INNER JOIN materias m ON m.id_materia = t.id_materia WHERE t.id_tarea = ? ${bloquear ? 'FOR UPDATE' : ''}`,
    [idTarea]
  );
  if (!t) throw new ErrorHttp(404, 'La tarea no existe');
  return t;
};

const leerDatos = (body, actual = {}) => ({
  titulo: texto(body.titulo ?? actual.titulo, 'El título', { min: 3, max: 150 }),
  consigna: texto(body.consigna ?? actual.consigna, 'La consigna', { min: 3, max: 10000 }),
  enlace_url: body.enlace_url === undefined ? (actual.enlace_url ?? null) : enlace(body.enlace_url, 'El enlace de la consigna'),
  fecha_limite: body.fecha_limite === undefined ? (actual.fecha_limite ?? null) : fechaHora(body.fecha_limite, 'La fecha límite')
});

const exigirLimiteFuturo = async (conexion, fechaLimite) => {
  if (!fechaLimite) return;
  const [[{ pasada }]] = await conexion.query('SELECT ? <= NOW() AS pasada', [fechaLimite]);
  if (pasada) throw new ErrorHttp(400, 'La fecha límite ya pasó: elegí un día y una hora posteriores');
};

const avisarPublicacion = (conexion, materia, t) => notificarEstudiantesDeMateria(conexion, materia, {
  tipo: 'tarea_nueva', mensaje: `Nueva tarea en ${materia.nombre}: ${t.titulo}`, enlace: `tarea.html?id=${t.id_tarea}`
});

// GET /api/tareas?materia=ID
//  - docente: las de sus materias, con cuántos entregaron y cuántas faltan corregir
//  - administrador: todas (consulta)
//  - estudiante: las publicadas de sus materias, con el estado de su entrega
router.get('/', soloRoles('docente', 'administrador', 'estudiante'), async (req, res) => {
  const { rol, id_usuario: yo, id_curso } = req.usuario;
  const condiciones = [];
  const valores = [];
  if (req.query.materia) { condiciones.push('t.id_materia = ?'); valores.push(id(req.query.materia, 'id de la materia')); }
  if (rol === 'docente') {
    condiciones.push('t.id_materia IN (SELECT id_materia FROM docentes_materias WHERE id_docente = ?)'); valores.push(yo);
  } else if (rol === 'estudiante') {
    condiciones.push("t.estado <> 'borrador'", 'm.activa = 1', CONDICION_MATERIA_ESTUDIANTE); valores.push(id_curso);
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const extra = rol === 'estudiante'
    ? `, e.estado AS mi_estado, e.nota AS mi_nota, e.entregada_en AS mi_entrega`
    : `, (SELECT COUNT(*) FROM entregas_tareas x WHERE x.id_tarea = t.id_tarea) AS entregas,
         (SELECT COUNT(*) FROM entregas_tareas x WHERE x.id_tarea = t.id_tarea AND x.estado = 'entregada') AS sin_corregir`;
  const [filas] = await pool.query(
    `SELECT t.id_tarea, t.id_materia, m.nombre AS materia, m.especialidad, t.titulo, t.estado, t.fecha_limite, t.creado_en,
            (t.fecha_limite IS NOT NULL AND t.fecha_limite < NOW()) AS vencida,
            CONCAT(d.nombre, ' ', d.apellido) AS docente ${extra}
     FROM tareas t
     INNER JOIN materias m ON m.id_materia = t.id_materia
     INNER JOIN usuarios d ON d.id_usuario = t.id_docente
     ${rol === 'estudiante' ? 'LEFT JOIN entregas_tareas e ON e.id_tarea = t.id_tarea AND e.id_estudiante = ?' : ''}
     ${where}
     ORDER BY t.estado = 'cerrada', t.fecha_limite IS NULL, t.fecha_limite, t.creado_en DESC`,
    rol === 'estudiante' ? [yo, ...valores] : valores
  );
  res.json(filas);
});

// POST /api/tareas: la crea un docente de la materia. Con publicar: true se publica y avisa a los estudiantes.
router.post('/', soloRoles('docente'), async (req, res) => {
  const idMateria = id(req.body.id_materia, 'id de la materia');
  const datos = leerDatos(req.body);
  const idTarea = await transaccion(async (conexion) => {
    const materia = await accesoMateria(conexion, req.usuario, idMateria, { editar: true });
    await exigirLimiteFuturo(conexion, datos.fecha_limite);
    const estado = req.body.publicar ? 'publicada' : 'borrador';
    const [r] = await conexion.query(
      'INSERT INTO tareas (id_materia, id_docente, titulo, consigna, enlace_url, fecha_limite, estado) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [idMateria, req.usuario.id_usuario, datos.titulo, datos.consigna, datos.enlace_url, datos.fecha_limite, estado]
    );
    if (estado === 'publicada') await avisarPublicacion(conexion, materia, { id_tarea: r.insertId, titulo: datos.titulo });
    return r.insertId;
  });
  res.status(201).json(await cargarTarea(pool, idTarea));
});

// PUT /api/tareas/:id: se puede corregir la consigna o la fecha aunque esté publicada (no si está cerrada).
router.put('/:id', soloRoles('docente'), async (req, res) => {
  const idTarea = id(req.params.id);
  await transaccion(async (conexion) => {
    const t = await cargarTarea(conexion, idTarea, { bloquear: true });
    await accesoMateria(conexion, req.usuario, t.id_materia, { editar: true });
    if (t.estado === 'cerrada') throw new ErrorHttp(409, 'La tarea está cerrada: no se puede modificar');
    const datos = leerDatos(req.body, t);
    if (req.body.fecha_limite !== undefined) await exigirLimiteFuturo(conexion, datos.fecha_limite);
    await conexion.query('UPDATE tareas SET titulo = ?, consigna = ?, enlace_url = ?, fecha_limite = ? WHERE id_tarea = ?',
      [datos.titulo, datos.consigna, datos.enlace_url, datos.fecha_limite, idTarea]);
  });
  res.json(await cargarTarea(pool, idTarea));
});

router.post('/:id/publicar', soloRoles('docente'), async (req, res) => {
  const idTarea = id(req.params.id);
  await transaccion(async (conexion) => {
    const t = await cargarTarea(conexion, idTarea, { bloquear: true });
    const materia = await accesoMateria(conexion, req.usuario, t.id_materia, { editar: true });
    if (t.estado !== 'borrador') throw new ErrorHttp(409, 'La tarea ya está publicada');
    if (t.vencida) throw new ErrorHttp(422, 'La fecha límite ya pasó: cambiala antes de publicar');
    await conexion.query("UPDATE tareas SET estado = 'publicada' WHERE id_tarea = ?", [idTarea]);
    await avisarPublicacion(conexion, materia, t);
  });
  res.json(await cargarTarea(pool, idTarea));
});

router.post('/:id/cerrar', soloRoles('docente'), async (req, res) => {
  const idTarea = id(req.params.id);
  await transaccion(async (conexion) => {
    const t = await cargarTarea(conexion, idTarea, { bloquear: true });
    await accesoMateria(conexion, req.usuario, t.id_materia, { editar: true });
    await conexion.query("UPDATE tareas SET estado = 'cerrada' WHERE id_tarea = ?", [idTarea]);
  });
  res.json(await cargarTarea(pool, idTarea));
});

router.delete('/:id', soloRoles('docente'), async (req, res) => {
  const idTarea = id(req.params.id);
  await transaccion(async (conexion) => {
    const t = await cargarTarea(conexion, idTarea, { bloquear: true });
    await accesoMateria(conexion, req.usuario, t.id_materia, { editar: true });
    const [[{ n }]] = await conexion.query('SELECT COUNT(*) AS n FROM entregas_tareas WHERE id_tarea = ?', [idTarea]);
    if (n) throw new ErrorHttp(409, 'Esta tarea ya tiene entregas: en lugar de borrarla, cerrala');
    await conexion.query('DELETE FROM tareas WHERE id_tarea = ?', [idTarea]);
  });
  res.json({ mensaje: 'Tarea eliminada' });
});

// GET /api/tareas/:id
//  - estudiante: la consigna y SU entrega (con la corrección si ya la tiene)
//  - docente / administrador: la consigna y la lista de estudiantes, entregaron o no
router.get('/:id', async (req, res) => {
  const t = await cargarTarea(pool, id(req.params.id));
  const materia = await accesoMateria(pool, req.usuario, t.id_materia);
  if (req.usuario.rol === 'estudiante') {
    if (t.estado === 'borrador') throw new ErrorHttp(404, 'La tarea no existe');
    const [[entrega]] = await pool.query('SELECT * FROM entregas_tareas WHERE id_tarea = ? AND id_estudiante = ?', [t.id_tarea, req.usuario.id_usuario]);
    return res.json({ tarea: t, entrega: entrega || null });
  }
  if (req.usuario.rol === 'preceptor') throw new ErrorHttp(403, 'No tenés acceso a las tareas');
  const estudiantes = await estudiantesDeMateria(pool, materia);
  const [entregas] = await pool.query(
    `SELECT e.*, CONCAT(u.nombre, ' ', u.apellido) AS corregida_por_nombre FROM entregas_tareas e
     LEFT JOIN usuarios u ON u.id_usuario = e.corregida_por WHERE e.id_tarea = ?`, [t.id_tarea]
  );
  // También aparecen quienes entregaron aunque ya no estén en el curso.
  const ids = new Set(estudiantes.map((e) => e.id_usuario));
  const faltan = entregas.filter((e) => !ids.has(e.id_estudiante)).map((e) => e.id_estudiante);
  if (faltan.length) {
    const [otros] = await pool.query('SELECT id_usuario, nombre, apellido, email FROM usuarios WHERE id_usuario IN (?)', [faltan]);
    estudiantes.push(...otros);
  }
  res.json({
    tarea: t,
    estudiantes: estudiantes.map((e) => ({ ...e, entrega: entregas.find((x) => x.id_estudiante === e.id_usuario) || null }))
  });
});

// PUT /api/tareas/:id/entrega: el estudiante entrega (o modifica su entrega mientras no esté corregida).
router.put('/:id/entrega', soloRoles('estudiante'), async (req, res) => {
  const idTarea = id(req.params.id);
  const yo = req.usuario;
  const respuesta = texto(req.body.respuesta, 'La respuesta', { max: 20000, opcional: true });
  const enlaceUrl = enlace(req.body.enlace_url, 'El enlace a la foto o archivo');
  if (!respuesta && !enlaceUrl) throw new ErrorHttp(400, 'Escribí tu respuesta o pegá el enlace a tu foto o archivo');

  await transaccion(async (conexion) => {
    const t = await cargarTarea(conexion, idTarea, { bloquear: true });
    await accesoMateria(conexion, yo, t.id_materia);
    if (t.estado === 'borrador') throw new ErrorHttp(404, 'La tarea no existe');
    if (t.estado === 'cerrada') throw new ErrorHttp(409, 'La tarea está cerrada: ya no se puede entregar');
    const [[previa]] = await conexion.query('SELECT * FROM entregas_tareas WHERE id_tarea = ? AND id_estudiante = ? FOR UPDATE', [idTarea, yo.id_usuario]);
    if (previa?.estado === 'corregida') throw new ErrorHttp(409, 'Tu entrega ya fue corregida: no se puede cambiar');
    // Después de la fecha límite solo se puede volver a entregar si el docente la devolvió para rehacer.
    if (t.vencida && previa?.estado !== 'devuelta') throw new ErrorHttp(409, 'La fecha límite ya pasó');
    if (previa) {
      await conexion.query(
        "UPDATE entregas_tareas SET respuesta = ?, enlace_url = ?, estado = 'entregada', entregada_en = NOW() WHERE id_entrega = ?",
        [respuesta, enlaceUrl, previa.id_entrega]
      );
    } else {
      await conexion.query('INSERT INTO entregas_tareas (id_tarea, id_estudiante, respuesta, enlace_url) VALUES (?, ?, ?, ?)', [idTarea, yo.id_usuario, respuesta, enlaceUrl]);
    }
    await notificarDocentesDeMateria(conexion, t.id_materia, {
      tipo: 'entrega',
      mensaje: `${yo.nombre} ${yo.apellido} ${previa ? 'volvió a entregar' : 'entregó'} «${t.titulo}» (${t.materia})`,
      enlace: `docente.html?tarea=${t.id_tarea}`
    });
  });
  const [[entrega]] = await pool.query('SELECT * FROM entregas_tareas WHERE id_tarea = ? AND id_estudiante = ?', [idTarea, yo.id_usuario]);
  res.json(entrega);
});

// PUT /api/tareas/entregas/:id/correccion: el docente pone la nota y los comentarios, o la devuelve para rehacer.
router.put('/entregas/:id/correccion', soloRoles('docente'), async (req, res) => {
  const idEntrega = id(req.params.id);
  const devolver = Boolean(req.body.devolver);
  const notaFinal = devolver ? nota(req.body.nota, 'La nota', { opcional: true }) : nota(req.body.nota);
  const bien = texto(req.body.comentario_bien, 'Lo que estuvo bien', { max: 5000, opcional: true });
  const mejorar = texto(req.body.comentario_mejorar, 'Lo que hay que mejorar', { max: 5000, opcional: true });
  if (devolver && !mejorar) throw new ErrorHttp(400, 'Para devolverla, escribí qué tiene que rehacer');

  await transaccion(async (conexion) => {
    const [[e]] = await conexion.query('SELECT * FROM entregas_tareas WHERE id_entrega = ? FOR UPDATE', [idEntrega]);
    if (!e) throw new ErrorHttp(404, 'La entrega no existe');
    const t = await cargarTarea(conexion, e.id_tarea);
    await accesoMateria(conexion, req.usuario, t.id_materia, { editar: true });
    await conexion.query(
      `UPDATE entregas_tareas SET estado = ?, nota = ?, comentario_bien = ?, comentario_mejorar = ?, corregida_por = ?, corregida_en = NOW()
       WHERE id_entrega = ?`,
      [devolver ? 'devuelta' : 'corregida', notaFinal, bien, mejorar, req.usuario.id_usuario, idEntrega]
    );
    await notificar(conexion, [e.id_estudiante], devolver
      ? { tipo: 'devuelta', mensaje: `Tu docente te devolvió «${t.titulo}» para rehacer`, enlace: `tarea.html?id=${t.id_tarea}` }
      : { tipo: 'corregida', mensaje: `Corrigieron «${t.titulo}» (${t.materia}): tu nota es ${String(notaFinal).replace('.', ',')}`, enlace: `tarea.html?id=${t.id_tarea}` });
  });
  const [[entrega]] = await pool.query('SELECT * FROM entregas_tareas WHERE id_entrega = ?', [idEntrega]);
  res.json(entrega);
});

export default router;
