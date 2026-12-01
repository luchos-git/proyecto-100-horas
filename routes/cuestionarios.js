import { Router } from 'express';
import { notificarEstudiantesDeMateria } from '../services/notificaciones.js';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, numero, fechaHora } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { cargarCuestionario, exigirBorrador, problemasParaPublicar } from '../services/cuestionarios.js';
import { autoEntregarVencidos } from '../services/correccion.js';

const router = Router();
router.use(soloRoles('docente', 'administrador'));   // los estudiantes usan /api/evaluaciones

// Valida los datos del formulario de un cuestionario.
const leerDatos = (body) => {
  const fecha_apertura = fechaHora(body.fecha_apertura, 'La fecha de apertura');
  const fecha_cierre = fechaHora(body.fecha_cierre, 'La fecha de cierre');
  if (fecha_apertura && fecha_cierre && fecha_apertura >= fecha_cierre) {
    throw new ErrorHttp(400, 'La fecha de cierre tiene que ser posterior a la de apertura');
  }
  return {
    titulo: texto(body.titulo, 'El título', { min: 3, max: 150 }),
    descripcion: texto(body.descripcion, 'La descripción', { max: 2000, opcional: true }),
    fecha_apertura,
    fecha_cierre,
    duracion_minutos: numero(body.duracion_minutos, 'La duración', { min: 1, max: 600, entero: true, opcional: true }),
    intentos_permitidos: numero(body.intentos_permitidos ?? 1, 'Los intentos permitidos', { min: 1, max: 20, entero: true })
  };
};

// Avisa al guardar (y no recién al publicar) si la fecha de cierre ya pasó. Se compara con la hora de MySQL.
const exigirCierreFuturo = async (conexion, fechaCierre) => {
  if (!fechaCierre) return;
  const [[{ pasada, ahora }]] = await conexion.query(
    "SELECT ? <= NOW() AS pasada, DATE_FORMAT(NOW(), '%d/%m/%Y %H:%i') AS ahora", [fechaCierre]
  );
  if (pasada) throw new ErrorHttp(400, `La fecha de cierre ya pasó (ahora son las ${ahora}). Elegí un día y una hora posteriores`);
};

// GET /api/cuestionarios?materia=1&estado=publicado: el docente ve los suyos, el administrador todos.
router.get('/', async (req, res) => {
  const condiciones = [];
  const valores = [];
  if (req.usuario.rol === 'docente') { condiciones.push('q.id_docente = ?'); valores.push(req.usuario.id_usuario); }
  if (req.query.materia) { condiciones.push('q.id_materia = ?'); valores.push(id(req.query.materia, 'id de la materia')); }
  if (['borrador', 'publicado', 'cerrado'].includes(req.query.estado)) { condiciones.push('q.estado = ?'); valores.push(req.query.estado); }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const [filas] = await pool.query(
    `SELECT q.id_cuestionario, q.titulo, q.descripcion, q.estado, q.fecha_apertura, q.fecha_cierre,
            q.duracion_minutos, q.intentos_permitidos, q.creado_en,
            m.id_materia, m.nombre AS materia, q.id_docente, CONCAT(d.nombre, ' ', d.apellido) AS docente,
            (SELECT COUNT(*) FROM preguntas p WHERE p.id_cuestionario = q.id_cuestionario) AS cantidad_preguntas,
            (SELECT COUNT(*) FROM intentos i WHERE i.id_cuestionario = q.id_cuestionario) AS cantidad_intentos
     FROM cuestionarios q
     INNER JOIN materias m ON m.id_materia = q.id_materia
     INNER JOIN usuarios d ON d.id_usuario = q.id_docente
     ${where} ORDER BY q.creado_en DESC, q.id_cuestionario DESC`,
    valores
  );
  res.json(filas);
});

router.get('/:id', async (req, res) => {
  const q = await cargarCuestionario(id(req.params.id), req.usuario);
  const [[cuenta]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM preguntas WHERE id_cuestionario = ?) AS cantidad_preguntas,
            (SELECT COUNT(*) FROM intentos WHERE id_cuestionario = ?) AS cantidad_intentos`,
    [q.id_cuestionario, q.id_cuestionario]
  );
  res.json({ ...q, ...cuenta });
});

// POST /api/cuestionarios: solo docentes, y solo en materias que dictan.
router.post('/', soloRoles('docente'), async (req, res) => {
  const datos = leerDatos(req.body);
  const idMateria = id(req.body.id_materia, 'id de la materia');
  const [permitida] = await pool.query(
    `SELECT 1 FROM docentes_materias dm INNER JOIN materias m ON m.id_materia = dm.id_materia
     WHERE dm.id_docente = ? AND dm.id_materia = ? AND m.activa = 1`,
    [req.usuario.id_usuario, idMateria]
  );
  if (!permitida.length) throw new ErrorHttp(403, 'No dictás esa materia o está desactivada');
  await exigirCierreFuturo(pool, datos.fecha_cierre);

  const [r] = await pool.query(
    `INSERT INTO cuestionarios (id_materia, id_docente, titulo, descripcion, fecha_apertura, fecha_cierre, duracion_minutos, intentos_permitidos)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [idMateria, req.usuario.id_usuario, datos.titulo, datos.descripcion, datos.fecha_apertura, datos.fecha_cierre, datos.duracion_minutos, datos.intentos_permitidos]
  );
  res.status(201).json(await cargarCuestionario(r.insertId, req.usuario, { escritura: true }));
});

// PUT /api/cuestionarios/:id: solo mientras está en borrador.
router.put('/:id', soloRoles('docente'), async (req, res) => {
  const idCuestionario = id(req.params.id);
  const datos = leerDatos(req.body);
  await transaccion(async (conexion) => {
    const q = await cargarCuestionario(idCuestionario, req.usuario, { escritura: true, conexion, bloquear: true });
    exigirBorrador(q);
    await exigirCierreFuturo(conexion, datos.fecha_cierre);
    let idMateria = q.id_materia;
    if (req.body.id_materia !== undefined && Number(req.body.id_materia) !== q.id_materia) {
      idMateria = id(req.body.id_materia, 'id de la materia');
      const [ok] = await conexion.query(
        'SELECT 1 FROM docentes_materias dm INNER JOIN materias m ON m.id_materia = dm.id_materia WHERE dm.id_docente = ? AND dm.id_materia = ? AND m.activa = 1',
        [req.usuario.id_usuario, idMateria]
      );
      if (!ok.length) throw new ErrorHttp(403, 'No dictás esa materia o está desactivada');
    }
    await conexion.query(
      `UPDATE cuestionarios SET id_materia = ?, titulo = ?, descripcion = ?, fecha_apertura = ?, fecha_cierre = ?,
              duracion_minutos = ?, intentos_permitidos = ? WHERE id_cuestionario = ?`,
      [idMateria, datos.titulo, datos.descripcion, datos.fecha_apertura, datos.fecha_cierre, datos.duracion_minutos, datos.intentos_permitidos, idCuestionario]
    );
  });
  res.json(await cargarCuestionario(idCuestionario, req.usuario, { escritura: true }));
});

// DELETE: solo si nadie lo rindió. Si ya tiene intentos hay que cerrarlo (queda el historial).
router.delete('/:id', soloRoles('docente'), async (req, res) => {
  const idCuestionario = id(req.params.id);
  await transaccion(async (conexion) => {
    await cargarCuestionario(idCuestionario, req.usuario, { escritura: true, conexion, bloquear: true });
    const [[{ total }]] = await conexion.query('SELECT COUNT(*) AS total FROM intentos WHERE id_cuestionario = ?', [idCuestionario]);
    if (total) throw new ErrorHttp(409, 'Este cuestionario ya tiene intentos de estudiantes. No se puede borrar: cerralo para conservar las notas');
    await conexion.query('DELETE FROM cuestionarios WHERE id_cuestionario = ?', [idCuestionario]);   // preguntas y opciones se borran en cascada
  });
  res.json({ mensaje: 'Cuestionario eliminado' });
});

// POST /api/cuestionarios/:id/publicar: comprueba que esté completo antes de abrirlo a los estudiantes.
router.post('/:id/publicar', soloRoles('docente'), async (req, res) => {
  const idCuestionario = id(req.params.id);
  await transaccion(async (conexion) => {
    const q = await cargarCuestionario(idCuestionario, req.usuario, { escritura: true, conexion, bloquear: true });
    exigirBorrador(q);
    const problemas = await problemasParaPublicar(conexion, q);
    if (problemas.length) throw new ErrorHttp(422, 'El cuestionario todavía no se puede publicar', problemas);
    await conexion.query("UPDATE cuestionarios SET estado = 'publicado' WHERE id_cuestionario = ?", [idCuestionario]);
    const [[materia]] = await conexion.query('SELECT id_materia, nombre FROM materias WHERE id_materia = ?', [q.id_materia]);
    await notificarEstudiantesDeMateria(conexion, materia, {
      tipo: 'examen_nuevo', mensaje: `Nueva evaluación en ${materia.nombre}: ${q.titulo}`, enlace: `estudiante.html?materia=${materia.id_materia}`
    });
  });
  res.json({ mensaje: 'Cuestionario publicado: los estudiantes ya pueden verlo' });
});

// POST /api/cuestionarios/:id/cerrar: nadie puede empezar nuevos intentos; los que estaban en curso se entregan y corrigen solos.
router.post('/:id/cerrar', soloRoles('docente'), async (req, res) => {
  const idCuestionario = id(req.params.id);
  await transaccion(async (conexion) => {
    const q = await cargarCuestionario(idCuestionario, req.usuario, { escritura: true, conexion, bloquear: true });
    if (q.estado !== 'publicado') throw new ErrorHttp(409, 'Solo se pueden cerrar los cuestionarios publicados');
    await conexion.query("UPDATE cuestionarios SET estado = 'cerrado' WHERE id_cuestionario = ?", [idCuestionario]);
  });
  const entregasAutomaticas = await autoEntregarVencidos({ idCuestionario });
  res.json({ mensaje: 'Cuestionario cerrado', entregas_automaticas: entregasAutomaticas });
});

export default router;
