import { Router } from 'express';
import bcrypt from 'bcryptjs';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, numero, emailValido, contrasenia } from '../config/utiles.js';
import { nombreCurso } from '../services/acceso.js';
import { soloRoles } from '../middleware/permisos.js';

const router = Router();
router.use(soloRoles('administrador'));   // toda la gestión de usuarios es solo del administrador

const COLUMNAS = `u.id_usuario, u.nombre, u.apellido, u.email, u.rol, u.id_curso, u.activo, u.creado_en,
  c.anio, c.division, c.especialidad`;   // nunca password_hash
const DESDE = 'FROM usuarios u LEFT JOIN cursos c ON c.id_curso = u.id_curso';
const ROLES = ['administrador', 'docente', 'estudiante', 'preceptor'];
const conCurso = (u) => ({ ...u, curso: u.id_curso ? nombreCurso(u) : null });
const buscarUno = async (idU) => conCurso((await pool.query(`SELECT ${COLUMNAS} ${DESDE} WHERE u.id_usuario = ?`, [idU]))[0][0]);

// El curso solo se asigna a estudiantes; tiene que existir.
const validarCurso = async (rol, valor) => {
  if (rol !== 'estudiante' || valor === undefined || valor === null || valor === '') return null;
  const idCurso = id(valor, 'curso');
  const [[c]] = await pool.query('SELECT id_curso FROM cursos WHERE id_curso = ?', [idCurso]);
  if (!c) throw new ErrorHttp(400, 'Ese curso no existe');
  return idCurso;
};

// GET /api/usuarios?rol=estudiante&curso=3&anio=7&especialidad=Programación&q=garcia&activo=1
router.get('/', async (req, res) => {
  const { rol = '', q = '', activo = '', curso = '', anio = '', especialidad = '' } = req.query;
  const condiciones = [];
  const valores = [];
  if (ROLES.includes(rol)) { condiciones.push('u.rol = ?'); valores.push(rol); }
  if (activo === '0' || activo === '1') { condiciones.push('u.activo = ?'); valores.push(Number(activo)); }
  if (curso === 'sin') condiciones.push("u.rol = 'estudiante' AND u.id_curso IS NULL");
  else if (curso) { condiciones.push('u.id_curso = ?'); valores.push(id(curso, 'curso')); }
  if (anio) { condiciones.push('c.anio = ?'); valores.push(numero(anio, 'El año', { min: 1, max: 7, entero: true })); }
  if (typeof especialidad === 'string' && especialidad) { condiciones.push('c.especialidad = ?'); valores.push(especialidad); }
  if (typeof q === 'string' && q.trim()) {
    condiciones.push('(u.nombre LIKE ? OR u.apellido LIKE ? OR u.email LIKE ?)');
    const literal = q.trim().replace(/[\\%_]/g, '\\$&');   // % y _ se buscan como texto común, no como comodines de LIKE
    valores.push(...Array(3).fill(`%${literal}%`));
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const [usuarios] = await pool.query(`SELECT ${COLUMNAS} ${DESDE} ${where} ORDER BY u.apellido, u.nombre`, valores);
  res.json(usuarios.map(conCurso));
});

// POST /api/usuarios: crea docentes, preceptores y estudiantes (los administradores se crean con `npm run crear-admin`).
router.post('/', async (req, res) => {
  const nombre = texto(req.body.nombre, 'El nombre', { max: 80 });
  const apellido = texto(req.body.apellido, 'El apellido', { max: 80 });
  const email = texto(req.body.email, 'El correo', { max: 150 }).toLowerCase();
  if (!emailValido.test(email)) throw new ErrorHttp(400, 'El correo no tiene un formato válido');
  if (!['docente', 'estudiante', 'preceptor'].includes(req.body.rol)) throw new ErrorHttp(400, 'El rol tiene que ser docente, preceptor o estudiante');
  const idCurso = await validarCurso(req.body.rol, req.body.id_curso);
  const hash = await bcrypt.hash(contrasenia(req.body.password), 10);
  try {
    const [r] = await pool.query(
      'INSERT INTO usuarios (nombre, apellido, email, password_hash, rol, id_curso) VALUES (?, ?, ?, ?, ?, ?)',
      [nombre, apellido, email, hash, req.body.rol, idCurso]
    );
    res.status(201).json(await buscarUno(r.insertId));
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new ErrorHttp(409, 'Ya existe una cuenta con ese correo');
    throw error;
  }
});

// PUT /api/usuarios/:id: modifica datos, activa/desactiva y (opcional) cambia la contraseña. El rol no se cambia.
router.put('/:id', async (req, res) => {
  const idUsuario = id(req.params.id);
  const [actual] = await pool.query('SELECT * FROM usuarios WHERE id_usuario = ?', [idUsuario]);
  if (!actual.length) throw new ErrorHttp(404, 'El usuario no existe');
  if (req.body.rol !== undefined && req.body.rol !== actual[0].rol) {
    throw new ErrorHttp(400, 'No se puede cambiar el rol de una cuenta. Creá una cuenta nueva con el rol que necesitás');
  }

  const nombre = texto(req.body.nombre ?? actual[0].nombre, 'El nombre', { max: 80 });
  const apellido = texto(req.body.apellido ?? actual[0].apellido, 'El apellido', { max: 80 });
  const email = texto(req.body.email ?? actual[0].email, 'El correo', { max: 150 }).toLowerCase();
  if (!emailValido.test(email)) throw new ErrorHttp(400, 'El correo no tiene un formato válido');
  const activo = req.body.activo === undefined ? actual[0].activo : (req.body.activo ? 1 : 0);
  if (idUsuario === req.usuario.id_usuario && !activo) throw new ErrorHttp(400, 'No podés desactivar tu propia cuenta');

  const campos = ['nombre = ?', 'apellido = ?', 'email = ?', 'activo = ?'];
  const valores = [nombre, apellido, email, activo];
  if (req.body.id_curso !== undefined && actual[0].rol === 'estudiante') {
    campos.push('id_curso = ?');
    valores.push(await validarCurso('estudiante', req.body.id_curso));
  }
  if (req.body.password) {
    campos.push('password_hash = ?');
    valores.push(await bcrypt.hash(contrasenia(req.body.password), 10));
  }
  try {
    await pool.query(`UPDATE usuarios SET ${campos.join(', ')} WHERE id_usuario = ?`, [...valores, idUsuario]);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new ErrorHttp(409, 'Ya existe otra cuenta con ese correo');
    throw error;
  }
  res.json(await buscarUno(idUsuario));
});

// DELETE /api/usuarios/:id: desactiva la cuenta (no se borra nada, así se conservan las calificaciones).
// DELETE /api/usuarios/:id?definitivo=1: elimina la cuenta de verdad, pero SOLO si no tiene historial
// (ni cuestionarios ni intentos) y no es administrador. Sirve para borrar cuentas de prueba sin usar.
router.delete('/:id', async (req, res) => {
  const idUsuario = id(req.params.id);
  if (idUsuario === req.usuario.id_usuario) throw new ErrorHttp(400, 'No podés desactivar ni eliminar tu propia cuenta');
  const [filas] = await pool.query('SELECT rol FROM usuarios WHERE id_usuario = ?', [idUsuario]);
  if (!filas.length) throw new ErrorHttp(404, 'El usuario no existe');

  if (req.query.definitivo === '1') {
    if (filas[0].rol === 'administrador') throw new ErrorHttp(403, 'Las cuentas de administrador no se eliminan desde el panel');
    try {
      await transaccion((conexion) => conexion.query('DELETE FROM usuarios WHERE id_usuario = ?', [idUsuario]));   // docentes_materias se borra en cascada
    } catch (error) {
      if (error.code === 'ER_ROW_IS_REFERENCED_2') {
        throw new ErrorHttp(409, 'Esta cuenta tiene historial (exámenes, tareas, notas o asistencia), así que no se puede eliminar: desactivala. Para borrar datos de prueba completos usá npm run limpiar-pruebas');
      }
      throw error;
    }
    console.warn(`[seguridad] ${req.usuario.email} eliminó definitivamente la cuenta ${idUsuario}`);
    return res.json({ mensaje: 'Cuenta eliminada definitivamente' });
  }
  await pool.query('UPDATE usuarios SET activo = 0 WHERE id_usuario = ?', [idUsuario]);
  res.json({ mensaje: 'Cuenta desactivada. Puede volver a activarse editando el usuario' });
});

export default router;
