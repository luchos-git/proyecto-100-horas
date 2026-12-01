// Apartado "Asignaciones" del administrador: ubica a cada estudiante en su curso (año, burbuja y especialidad),
// asigna las materias a cada docente y los cursos a cada preceptor. Todo pasa por acá en un solo lugar.
import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id } from '../config/utiles.js';
import { conCursos, nombreCurso } from '../services/acceso.js';
import { notificar } from '../services/notificaciones.js';

const router = Router();

const listaIds = (valor, nombre) => {
  if (!Array.isArray(valor)) throw new ErrorHttp(400, `La lista de ${nombre} no es válida`);
  return [...new Set(valor.map((v) => id(v, nombre)))];
};

// GET /api/asignaciones: lo que falta asignar (para mostrar avisos arriba del apartado).
router.get('/', async (req, res) => {
  const [[{ sinCurso }]] = await pool.query("SELECT COUNT(*) AS sinCurso FROM usuarios WHERE rol = 'estudiante' AND id_curso IS NULL");
  const [materiasSinDocente] = await pool.query(
    'SELECT m.id_materia, m.nombre, m.tipo FROM materias m WHERE m.activa = 1 AND NOT EXISTS (SELECT 1 FROM docentes_materias dm WHERE dm.id_materia = m.id_materia) ORDER BY m.nombre'
  );
  await conCursos(pool, materiasSinDocente);
  const [cursosSinPreceptor] = await pool.query(
    'SELECT c.* FROM cursos c WHERE c.activo = 1 AND NOT EXISTS (SELECT 1 FROM preceptores_cursos pc WHERE pc.id_curso = c.id_curso) ORDER BY c.anio, c.especialidad, c.division'
  );
  res.json({
    estudiantes_sin_curso: Number(sinCurso),
    materias_sin_docente: materiasSinDocente.map((m) => ({ id_materia: m.id_materia, nombre: m.nombre, curso: m.curso })),
    cursos_sin_preceptor: cursosSinPreceptor.map((c) => ({ id_curso: c.id_curso, nombre: nombreCurso(c) }))
  });
});

// PUT /api/asignaciones/estudiantes  { estudiantes: [ids], id_curso: 3 | null }
// Pone a varios estudiantes en un curso (o los deja sin curso). A cada uno le llega un aviso.
router.put('/estudiantes', async (req, res) => {
  const ids = listaIds(req.body.estudiantes, 'estudiantes');
  if (!ids.length) throw new ErrorHttp(400, 'Elegí al menos un estudiante');
  if (ids.length > 500) throw new ErrorHttp(400, 'Asigná de a 500 estudiantes como máximo');
  const idCurso = req.body.id_curso === null || req.body.id_curso === '' || req.body.id_curso === undefined ? null : id(req.body.id_curso, 'curso');
  const resultado = await transaccion(async (conexion) => {
    let curso = null;
    if (idCurso) {
      [[curso]] = await conexion.query('SELECT * FROM cursos WHERE id_curso = ?', [idCurso]);
      if (!curso) throw new ErrorHttp(400, 'Ese curso no existe');
      if (!curso.activo) throw new ErrorHttp(400, 'Ese curso está desactivado: activalo antes de asignarle estudiantes');
    }
    const [filas] = await conexion.query("SELECT id_usuario, rol, id_curso FROM usuarios WHERE id_usuario IN (?) FOR UPDATE", [ids]);
    if (filas.length !== ids.length || filas.some((f) => f.rol !== 'estudiante')) throw new ErrorHttp(400, 'Solo se pueden asignar cuentas de estudiantes que existan');
    const cambian = filas.filter((f) => f.id_curso !== idCurso).map((f) => f.id_usuario);
    if (cambian.length) {
      await conexion.query('UPDATE usuarios SET id_curso = ? WHERE id_usuario IN (?)', [idCurso, cambian]);
      await notificar(conexion, cambian, {
        tipo: 'asignacion',
        mensaje: curso ? `La escuela te asignó al curso ${nombreCurso(curso)}` : 'La escuela te quitó el curso asignado: consultá en preceptoría',
        enlace: 'estudiante.html'
      });
    }
    return { cambiados: cambian.length, sin_cambios: ids.length - cambian.length };
  });
  res.json({ mensaje: idCurso ? 'Estudiantes asignados al curso' : 'Estudiantes sin curso', ...resultado });
});

// GET /api/asignaciones/docentes: cada docente con las materias que dicta.
router.get('/docentes', async (req, res) => {
  const [docentes] = await pool.query("SELECT id_usuario, nombre, apellido, email, activo FROM usuarios WHERE rol = 'docente' ORDER BY apellido, nombre");
  const [rel] = await pool.query('SELECT id_docente, id_materia FROM docentes_materias');
  res.json(docentes.map((d) => ({ ...d, materias: rel.filter((r) => r.id_docente === d.id_usuario).map((r) => r.id_materia) })));
});

// PUT /api/asignaciones/docentes/:id  { materias: [ids] }: reemplaza las materias que dicta ese docente.
router.put('/docentes/:id', async (req, res) => {
  const idDocente = id(req.params.id, 'docente');
  const materias = listaIds(req.body.materias, 'materias');
  const resultado = await transaccion(async (conexion) => {
    const [[d]] = await conexion.query('SELECT id_usuario, rol FROM usuarios WHERE id_usuario = ? FOR UPDATE', [idDocente]);
    if (!d || d.rol !== 'docente') throw new ErrorHttp(404, 'Ese docente no existe');
    let nombres = [];
    if (materias.length) {
      [nombres] = await conexion.query('SELECT id_materia, nombre FROM materias WHERE id_materia IN (?)', [materias]);
      if (nombres.length !== materias.length) throw new ErrorHttp(400, 'Alguna de las materias elegidas no existe');
    }
    const [antes] = await conexion.query('SELECT id_materia FROM docentes_materias WHERE id_docente = ?', [idDocente]);
    const tenia = new Set(antes.map((a) => a.id_materia));
    const nuevas = nombres.filter((m) => !tenia.has(m.id_materia));
    await conexion.query('DELETE FROM docentes_materias WHERE id_docente = ?', [idDocente]);
    if (materias.length) await conexion.query('INSERT INTO docentes_materias (id_docente, id_materia) VALUES ?', [materias.map((m) => [idDocente, m])]);
    if (nuevas.length) {
      await notificar(conexion, [idDocente], {
        tipo: 'asignacion',
        mensaje: `La dirección te asignó ${nuevas.length === 1 ? 'la materia' : 'las materias'}: ${nuevas.map((m) => m.nombre).join(', ')}`,
        enlace: 'docente.html#materias'
      });
    }
    return { materias: materias.length, nuevas: nuevas.length, quitadas: [...tenia].filter((m) => !materias.includes(m)).length };
  });
  res.json({ mensaje: 'Materias del docente guardadas', ...resultado });
});

// GET /api/asignaciones/preceptores: cada preceptor con sus cursos.
router.get('/preceptores', async (req, res) => {
  const [preceptores] = await pool.query("SELECT id_usuario, nombre, apellido, email, activo FROM usuarios WHERE rol = 'preceptor' ORDER BY apellido, nombre");
  const [rel] = await pool.query('SELECT id_preceptor, id_curso FROM preceptores_cursos');
  res.json(preceptores.map((p) => ({ ...p, cursos: rel.filter((r) => r.id_preceptor === p.id_usuario).map((r) => r.id_curso) })));
});

// PUT /api/asignaciones/preceptores/:id  { cursos: [ids] }
router.put('/preceptores/:id', async (req, res) => {
  const idPreceptor = id(req.params.id, 'preceptor');
  const cursos = listaIds(req.body.cursos, 'cursos');
  await transaccion(async (conexion) => {
    const [[p]] = await conexion.query('SELECT id_usuario, rol FROM usuarios WHERE id_usuario = ? FOR UPDATE', [idPreceptor]);
    if (!p || p.rol !== 'preceptor') throw new ErrorHttp(404, 'Ese preceptor no existe');
    if (cursos.length) {
      const [ok] = await conexion.query('SELECT id_curso FROM cursos WHERE id_curso IN (?)', [cursos]);
      if (ok.length !== cursos.length) throw new ErrorHttp(400, 'Alguno de los cursos elegidos no existe');
    }
    await conexion.query('DELETE FROM preceptores_cursos WHERE id_preceptor = ?', [idPreceptor]);
    if (cursos.length) await conexion.query('INSERT INTO preceptores_cursos (id_preceptor, id_curso) VALUES ?', [cursos.map((c) => [idPreceptor, c])]);
  });
  res.json({ mensaje: 'Cursos del preceptor guardados', cursos: cursos.length });
});

export default router;
