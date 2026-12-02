import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto } from '../config/utiles.js';
import { conCursos, CONDICION_MATERIA_ESTUDIANTE, TIPOS_MATERIA, sincronizarAnios, nombreAnios } from '../services/acceso.js';
import { soloRoles } from '../middleware/permisos.js';

const router = Router();

// Comprueba que todos los ids sean de docentes activos.
const validarDocentes = async (conexion, lista) => {
  if (lista === undefined) return undefined;
  if (!Array.isArray(lista)) throw new ErrorHttp(400, 'La lista de docentes no es válida');
  const ids = [...new Set(lista.map((d) => id(d, 'docente')))];
  if (ids.length) {
    const [ok] = await conexion.query("SELECT id_usuario FROM usuarios WHERE rol = 'docente' AND activo = 1 AND id_usuario IN (?)", [ids]);
    if (ok.length !== ids.length) throw new ErrorHttp(400, 'Alguno de los docentes elegidos no existe o está desactivado');
  }
  return ids;
};

const guardarDocentes = async (conexion, idMateria, ids) => {
  if (ids === undefined) return;
  await conexion.query('DELETE FROM docentes_materias WHERE id_materia = ?', [idMateria]);
  if (ids.length) await conexion.query('INSERT INTO docentes_materias (id_docente, id_materia) VALUES ?', [ids.map((d) => [d, idMateria])]);
};

const ORDEN_TIPO = { taller: 0, curricular: 1, practicas: 2 };
// Orden de las listas: por curso (las generales al final), después por tipo, área y nombre.
const ordenar = (a, b) => {
  const ca = a.cursos[0] || (a.anios.length ? { anio: a.anios[0], especialidad: a.especialidad || '', division: '' } : null);
  const cb = b.cursos[0] || (b.anios.length ? { anio: b.anios[0], especialidad: b.especialidad || '', division: '' } : null);
  if (!ca !== !cb) return ca ? -1 : 1;
  if (ca && cb) {
    const d = ca.anio - cb.anio || ca.especialidad.localeCompare(cb.especialidad, 'es') || ca.division.localeCompare(cb.division, 'es', { numeric: true });
    if (d) return d;
  }
  return ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] || (a.especialidad ?? '~').localeCompare(b.especialidad ?? '~', 'es') || a.nombre.localeCompare(b.nombre, 'es');
};

// GET /api/materias?curso=ID&tipo=taller: cada rol ve lo que le corresponde.
//  - administrador: todas, con sus docentes. - docente: las que dicta. - estudiante: las de su curso y las generales.
//  - preceptor: las de sus cursos.
router.get('/', async (req, res) => {
  const { rol, id_usuario, id_curso } = req.usuario;
  const condiciones = [];
  const valores = [];
  let desde = 'FROM materias m';
  // Para el docente, la cantidad de cuestionarios cuenta solo los suyos (el primer ? va en la subconsulta).
  const filtroDocente = rol === 'docente' ? 'AND q.id_docente = ?' : '';
  if (rol === 'docente') {
    valores.push(id_usuario, id_usuario);
    desde += ' INNER JOIN docentes_materias dm ON dm.id_materia = m.id_materia AND dm.id_docente = ?';
    condiciones.push('m.activa = 1');
  } else if (rol === 'estudiante') {
    condiciones.push('m.activa = 1', CONDICION_MATERIA_ESTUDIANTE);
    valores.push(id_curso);
  } else if (rol === 'preceptor') {
    condiciones.push('EXISTS (SELECT 1 FROM materias_cursos mc INNER JOIN preceptores_cursos pc ON pc.id_curso = mc.id_curso WHERE mc.id_materia = m.id_materia AND pc.id_preceptor = ?)');
    valores.push(id_usuario);
  } else if (req.query.activa === '1') {
    condiciones.push('m.activa = 1');
  }
  if (req.query.curso) {
    condiciones.push('EXISTS (SELECT 1 FROM materias_cursos mc WHERE mc.id_materia = m.id_materia AND mc.id_curso = ?)');
    valores.push(id(req.query.curso, 'curso'));
  }
  if (req.query.tipo) { condiciones.push('m.tipo = ?'); valores.push(leerTipo(req.query.tipo)); }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const [materias] = await pool.query(
    `SELECT m.id_materia, m.nombre, m.descripcion, m.activa, m.especialidad, m.tipo,
            (SELECT COUNT(*) FROM cuestionarios q WHERE q.id_materia = m.id_materia ${filtroDocente}) AS cuestionarios,
            (SELECT COUNT(*) FROM tareas t WHERE t.id_materia = m.id_materia) AS tareas
     ${desde} ${where}`,
    valores
  );
  await conCursos(pool, materias);
  materias.sort(ordenar);
  if (rol === 'administrador') {
    const [docentes] = await pool.query(
      `SELECT dm.id_materia, u.id_usuario, u.nombre, u.apellido
       FROM docentes_materias dm INNER JOIN usuarios u ON u.id_usuario = dm.id_docente
       ORDER BY u.apellido, u.nombre`
    );
    for (const m of materias) m.docentes = docentes.filter((d) => d.id_materia === m.id_materia);
  }
  res.json(materias);
});

// Especialidad de la materia (ADO, IPP, Programación...; vacía = formación general).
// Acepta también "area", el nombre que tenía antes. Si no viene ninguno, deja la que tenía.
const leerEspecialidad = (body, actual) => {
  const valor = body.especialidad !== undefined ? body.especialidad : body.area;
  if (valor === undefined) return actual;
  return texto(valor, 'La especialidad', { max: 60, opcional: true });
};

const leerTipo = (valor) => {
  if (!Object.hasOwn(TIPOS_MATERIA, valor)) throw new ErrorHttp(400, 'El tipo de materia tiene que ser taller, curricular o prácticas profesionalizantes');
  return valor;
};

// A quién llega la materia. Acepta:
//  { anios: [4] }      todo el año (todos sus cursos y burbujas, también los que se creen después)
//  { cursos: [1, 2] }  cursos o burbujas concretos (uno solo, o varios = en conjunto)
//  { cursos: [] }      general (todos los estudiantes)
//  o el formato anterior { id_curso: 1 | null }. Si no viene nada, deja lo que tenía.
const leerAlcance = async (conexion, body, actual = { ids_cursos: [], anios: [] }) => {
  if (body.anios !== undefined && body.anios !== null) {
    if (!Array.isArray(body.anios)) throw new ErrorHttp(400, 'La lista de años no es válida');
    const anios = [...new Set(body.anios.map(Number))].sort((a, b) => a - b);
    if (anios.some((a) => !Number.isInteger(a) || a < 1 || a > 7)) throw new ErrorHttp(400, 'Los años van de 1° a 7°');
    if (anios.length) return { anios, cursos: null };
  }
  let lista;
  if (body.cursos !== undefined) {
    if (!Array.isArray(body.cursos)) throw new ErrorHttp(400, 'La lista de cursos no es válida');
    lista = body.cursos;
  } else if (body.id_curso !== undefined) {
    lista = body.id_curso === null || body.id_curso === '' ? [] : [body.id_curso];
  } else if (body.anios !== undefined) {
    lista = [];
  } else {
    return { anios: actual.anios, cursos: actual.anios.length ? null : actual.ids_cursos };
  }
  const ids = [...new Set(lista.map((c) => id(c, 'curso')))];
  if (ids.length) {
    const [ok] = await conexion.query('SELECT id_curso FROM cursos WHERE id_curso IN (?)', [ids]);
    if (ok.length !== ids.length) throw new ErrorHttp(400, 'Alguno de los cursos elegidos no existe');
  }
  return { anios: [], cursos: ids };
};

// Cursos que abarca hoy una materia de "todo el año" (según su especialidad).
const cursosDeAnios = async (conexion, anios, especialidad) => {
  const [filas] = await conexion.query(
    "SELECT id_curso FROM cursos WHERE anio IN (?) AND (? IS NULL OR ? = '' OR especialidad = ?)",
    [anios, especialidad, especialidad, especialidad]
  );
  return filas.map((f) => f.id_curso);
};

// No puede haber dos materias con el mismo nombre en el mismo curso (ni dos generales con el mismo nombre).
// Se revisa acá porque una clave única no puede abarcar las tablas materias_cursos y materias_anios.
const exigirNombreLibre = async (conexion, nombre, alcance, especialidad, idMateria = 0) => {
  const [otras] = await conexion.query('SELECT id_materia, especialidad FROM materias WHERE nombre = ? AND id_materia <> ? FOR UPDATE', [nombre, idMateria]);
  if (!otras.length) return;
  await conCursos(conexion, otras);
  const general = !alcance.anios.length && !alcance.cursos.length;
  for (const o of otras) {
    if (general && o.general) throw new ErrorHttp(409, 'Ya existe una materia general con ese nombre');
    const repetido = o.cursos.find((c) => alcance.cursos.includes(c.id_curso));
    if (repetido) throw new ErrorHttp(409, `Ya existe una materia con ese nombre en ${repetido.nombre}`);
    const anio = o.anios.find((a) => alcance.anios.includes(a));
    if (anio && (o.especialidad || '') === (especialidad || '')) throw new ErrorHttp(409, `Ya existe una materia con ese nombre en ${nombreAnios([anio], especialidad)}`);
  }
};

// Guarda a quién llega la materia. Si es de "todo el año", sus cursos se calculan solos.
const guardarAlcance = async (conexion, idMateria, alcance) => {
  await conexion.query('DELETE FROM materias_anios WHERE id_materia = ?', [idMateria]);
  if (alcance.anios.length) {
    await conexion.query('INSERT INTO materias_anios (id_materia, anio) VALUES ?', [alcance.anios.map((a) => [idMateria, a])]);
    await conexion.query('DELETE FROM materias_cursos WHERE id_materia = ?', [idMateria]);
    await sincronizarAnios(conexion, { idMateria });
    return;
  }
  await conexion.query('DELETE FROM materias_cursos WHERE id_materia = ?', [idMateria]);
  if (alcance.cursos.length) await conexion.query('INSERT INTO materias_cursos (id_materia, id_curso) VALUES ?', [alcance.cursos.map((c) => [idMateria, c])]);
};

// Para revisar nombres repetidos, una materia de "todo el año" cuenta con los cursos que abarca hoy.
const conCursosCalculados = async (conexion, alcance, especialidad) =>
  (alcance.anios.length ? { anios: alcance.anios, cursos: await cursosDeAnios(conexion, alcance.anios, especialidad) } : alcance);

const devolverMateria = async (idMateria) => {
  const [[m]] = await pool.query('SELECT * FROM materias WHERE id_materia = ?', [idMateria]);
  await conCursos(pool, [m]);
  return m;
};

router.post('/', soloRoles('administrador'), async (req, res) => {
  const nombre = texto(req.body.nombre, 'El nombre de la materia', { max: 100 });
  const descripcion = texto(req.body.descripcion, 'La descripción', { max: 255, opcional: true });
  const especialidad = leerEspecialidad(req.body, null);
  const tipo = req.body.tipo === undefined || req.body.tipo === '' ? 'curricular' : leerTipo(req.body.tipo);
  const creada = await transaccion(async (conexion) => {
    const docentes = await validarDocentes(conexion, req.body.docentes);
    const alcance = await leerAlcance(conexion, req.body);
    await exigirNombreLibre(conexion, nombre, await conCursosCalculados(conexion, alcance, especialidad), especialidad);
    const [r] = await conexion.query('INSERT INTO materias (nombre, descripcion, especialidad, tipo) VALUES (?, ?, ?, ?)', [nombre, descripcion, especialidad, tipo]);
    await guardarAlcance(conexion, r.insertId, alcance);
    await guardarDocentes(conexion, r.insertId, docentes);
    return r.insertId;
  });
  res.status(201).json(await devolverMateria(creada));
});

router.put('/:id', soloRoles('administrador'), async (req, res) => {
  const idMateria = id(req.params.id);
  await transaccion(async (conexion) => {
    const [[actual]] = await conexion.query('SELECT * FROM materias WHERE id_materia = ? FOR UPDATE', [idMateria]);
    if (!actual) throw new ErrorHttp(404, 'La materia no existe');
    await conCursos(conexion, [actual]);
    const nombre = texto(req.body.nombre ?? actual.nombre, 'El nombre de la materia', { max: 100 });
    const descripcion = req.body.descripcion === undefined ? actual.descripcion : texto(req.body.descripcion, 'La descripción', { max: 255, opcional: true });
    const especialidad = leerEspecialidad(req.body, actual.especialidad);
    const tipo = req.body.tipo === undefined ? actual.tipo : leerTipo(req.body.tipo);
    const activa = req.body.activa === undefined ? actual.activa : (req.body.activa ? 1 : 0);
    const docentes = await validarDocentes(conexion, req.body.docentes);
    const alcance = await leerAlcance(conexion, req.body, actual);
    await exigirNombreLibre(conexion, nombre, await conCursosCalculados(conexion, alcance, especialidad), especialidad, idMateria);
    await conexion.query('UPDATE materias SET nombre = ?, descripcion = ?, activa = ?, especialidad = ?, tipo = ? WHERE id_materia = ?', [nombre, descripcion, activa, especialidad, tipo, idMateria]);
    await guardarAlcance(conexion, idMateria, alcance);
    await guardarDocentes(conexion, idMateria, docentes);
  });
  res.json(await devolverMateria(idMateria));
});

// DELETE: solo si la materia no tiene cuestionarios. Si los tiene, hay que desactivarla (PUT activa=0).
router.delete('/:id', soloRoles('administrador'), async (req, res) => {
  const idMateria = id(req.params.id);
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM cuestionarios WHERE id_materia = ?', [idMateria]);
  if (total) throw new ErrorHttp(409, 'La materia tiene cuestionarios: en lugar de borrarla, desactivala');
  let r;
  try {
    [r] = await pool.query('DELETE FROM materias WHERE id_materia = ?', [idMateria]);
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') throw new ErrorHttp(409, 'La materia tiene tareas, notas o asistencia: en lugar de borrarla, desactivala');
    throw error;
  }
  if (!r.affectedRows) throw new ErrorHttp(404, 'La materia no existe');
  res.json({ mensaje: 'Materia eliminada' });
});

export default router;
