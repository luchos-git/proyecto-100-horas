import { Router } from 'express';
import bcrypt from 'bcryptjs';
import pool from '../config/conexion.js';
import { ErrorHttp, texto, emailValido, contrasenia } from '../config/utiles.js';
import { autenticar, abrirSesion, cerrarSesionCookie } from '../middleware/autenticar.js';
import { limitar } from '../middleware/limitar.js';

const router = Router();
const publico = (u) => ({ id_usuario: u.id_usuario, nombre: u.nombre, apellido: u.apellido, email: u.email, rol: u.rol, id_curso: u.id_curso ?? null });

// Hash de relleno: así tarda parecido cuando el correo no existe (no se puede adivinar qué correos están registrados).
const HASH_RELLENO = bcrypt.hashSync('relleno-para-igualar-tiempos', 10);

// Intentos fallidos de login: 10 cada 15 minutos por IP + correo (no se bloquea a todo un aula que comparte IP).
const fallos = new Map();
const VENTANA_MS = 15 * 60 * 1000;
const MAX_FALLOS = 10;
const revisarFallos = (clave) => {
  const f = fallos.get(clave);
  if (f && Date.now() - f.desde > VENTANA_MS) fallos.delete(clave);
  if ((fallos.get(clave)?.cantidad || 0) >= MAX_FALLOS) {
    throw new ErrorHttp(429, 'Demasiados intentos fallidos. Esperá unos minutos y probá de nuevo');
  }
};
const anotarFallo = (clave) => {
  const f = fallos.get(clave) || { cantidad: 0, desde: Date.now() };
  f.cantidad++;
  fallos.set(clave, f);
};

// Topes generales por IP (amplios, porque una escuela entera puede salir por la misma IP).
const limiteLogin = limitar({ ventanaMs: VENTANA_MS, max: 300, mensaje: 'Demasiados pedidos de ingreso desde esta red. Esperá unos minutos' });
const limiteRegistro = limitar({ ventanaMs: 60 * 60 * 1000, max: 100, mensaje: 'Se crearon demasiadas cuentas desde esta red. Probá más tarde' });

// Modo de registro (variable REGISTRO_ESTUDIANTES):
//   true       -> el estudiante crea su cuenta y entra enseguida
//   aprobacion -> la cuenta queda pendiente hasta que un administrador la active
//   false      -> no hay registro: las cuentas las crea el administrador
// Se ignoran mayúsculas y tildes: "Aprobación" vale igual que "aprobacion".
const modoRegistro = () => String(process.env.REGISTRO_ESTUDIANTES ?? 'true').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const dominiosPermitidos = () => String(process.env.DOMINIOS_EMAIL_PERMITIDOS || '')
  .split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);

// POST /api/auth/registro: solo crea cuentas de ESTUDIANTE, sin curso.
router.post('/registro', limiteRegistro, async (req, res) => {
  const modo = modoRegistro();
  if (modo === 'false') throw new ErrorHttp(403, 'El registro está cerrado. Pedile al administrador que cree tu cuenta');
  const nombre = texto(req.body.nombre, 'El nombre', { max: 80 });
  const apellido = texto(req.body.apellido, 'El apellido', { max: 80 });
  const email = texto(req.body.email, 'El correo', { max: 150 }).toLowerCase();
  if (!emailValido.test(email)) throw new ErrorHttp(400, 'El correo no tiene un formato válido');
  const dominios = dominiosPermitidos();
  if (dominios.length && !dominios.includes(email.split('@')[1])) {
    throw new ErrorHttp(403, `El registro es solo para correos de la escuela (${dominios.map((d) => '@' + d).join(', ')})`);
  }
  const clave = contrasenia(req.body.password);
  const pendiente = modo === 'aprobacion';
  // El curso (año, burbuja y especialidad) no lo elige el estudiante: lo asigna el administrador
  // en "Asignaciones". Así nadie puede anotarse en un curso ajeno para ver sus materias.
  const idCurso = null;

  const hash = await bcrypt.hash(clave, 10);
  try {
    const [r] = await pool.query(
      "INSERT INTO usuarios (nombre, apellido, email, password_hash, rol, id_curso, activo) VALUES (?, ?, ?, ?, 'estudiante', ?, ?)",
      [nombre, apellido, email, hash, idCurso, pendiente ? 0 : 1]
    );
    if (pendiente) {
      return res.status(202).json({ pendiente: true, mensaje: 'Cuenta creada. Un administrador tiene que aprobarla antes de que puedas ingresar' });
    }
    const usuario = { id_usuario: r.insertId, nombre, apellido, email, rol: 'estudiante', id_curso: idCurso, password_hash: hash };
    const token = abrirSesion(req, res, usuario);
    res.status(201).json({ mensaje: 'Cuenta creada correctamente', token, usuario: publico(usuario) });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new ErrorHttp(409, 'Ya existe una cuenta con ese correo');
    throw error;
  }
});

// POST /api/auth/login: deja la sesión en una cookie HttpOnly (el token también se devuelve para herramientas como Thunder Client).
router.post('/login', limiteLogin, async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const clave = typeof req.body.password === 'string' ? req.body.password : '';
  if (!email || !clave) throw new ErrorHttp(400, 'Ingresá tu correo y tu contraseña');

  const clave_control = `${req.ip}|${email}`;
  revisarFallos(clave_control);

  const [filas] = await pool.query('SELECT * FROM usuarios WHERE email = ?', [email]);
  const usuario = filas[0];
  const coincide = await bcrypt.compare(clave, usuario ? usuario.password_hash : HASH_RELLENO);
  if (!usuario || !coincide) {
    anotarFallo(clave_control);
    console.warn(`[seguridad] login fallido: ${email} desde ${req.ip}`);
    throw new ErrorHttp(401, 'El correo o la contraseña no son correctos');
  }
  if (!usuario.activo) throw new ErrorHttp(403, 'Tu cuenta está desactivada o pendiente de aprobación. Hablá con el administrador');

  fallos.delete(clave_control);
  const token = abrirSesion(req, res, usuario);
  res.json({ token, usuario: publico(usuario) });
});

// POST /api/auth/logout: borra la cookie de sesión.
router.post('/logout', (req, res) => {
  cerrarSesionCookie(req, res);
  res.json({ mensaje: 'Sesión cerrada' });
});

// GET /api/auth/me: devuelve quién es el dueño de la sesión (sirve al recargar la página).
router.get('/me', autenticar, (req, res) => res.json({ usuario: publico(req.usuario) }));

// PUT /api/auth/clave: cada persona cambia su propia contraseña. Las otras sesiones abiertas quedan cerradas.
router.put('/clave', autenticar, async (req, res) => {
  const actual = typeof req.body.clave_actual === 'string' ? req.body.clave_actual : '';
  const nueva = contrasenia(req.body.clave_nueva);
  const [filas] = await pool.query('SELECT * FROM usuarios WHERE id_usuario = ?', [req.usuario.id_usuario]);
  if (!(await bcrypt.compare(actual, filas[0].password_hash))) throw new ErrorHttp(400, 'La contraseña actual no es correcta');
  if (actual === nueva) throw new ErrorHttp(400, 'La contraseña nueva tiene que ser distinta de la actual');
  const hash = await bcrypt.hash(nueva, 10);
  await pool.query('UPDATE usuarios SET password_hash = ? WHERE id_usuario = ?', [hash, req.usuario.id_usuario]);
  abrirSesion(req, res, { ...filas[0], password_hash: hash });   // esta sesión sigue abierta con la huella nueva
  res.json({ mensaje: 'Contraseña actualizada' });
});

export default router;
