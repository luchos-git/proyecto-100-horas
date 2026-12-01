import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import pool from '../config/conexion.js';

const SECRETO_EJEMPLO = 'CAMBIAR_POR_UNA_CLAVE_PRIVADA';
const SECRETO = process.env.JWT_SECRET || SECRETO_EJEMPLO;
export const NOMBRE_COOKIE = 'aula_sesion';

// En producción (Render) no dejamos arrancar con la clave de ejemplo.
const enProduccion = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
if (enProduccion && (SECRETO === SECRETO_EJEMPLO || SECRETO.length < 16)) {
  throw new Error('Configurá JWT_SECRET con una clave privada de al menos 16 caracteres en las variables de entorno');
}
if (SECRETO === SECRETO_EJEMPLO) console.warn('Aviso: estás usando la clave JWT de ejemplo. Cambiala en tu .env');

// "Huella" de la contraseña: va dentro del token. Si la contraseña cambia (la cambia la persona o la
// restablece el administrador), todas las sesiones abiertas con la contraseña vieja dejan de servir.
const huella = (passwordHash) => crypto.createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);

export const firmarToken = (usuario) =>
  jwt.sign({ id: usuario.id_usuario, rol: usuario.rol, v: huella(usuario.password_hash) }, SECRETO, {
    algorithm: 'HS256',
    expiresIn: process.env.JWT_EXPIRA || '8h'
  });

// ---- Cookie de sesión ----
// HttpOnly: JavaScript de la página NO puede leerla (aunque alguien lograra meter código, no se roba la sesión).
// SameSite=Strict: el navegador no la envía en pedidos que vienen de otros sitios (frena CSRF).
// Secure: solo por HTTPS (se activa sola en Render, que usa HTTPS).
const opcionesCookie = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' });

export const abrirSesion = (req, res, usuario) => {
  const token = firmarToken(usuario);
  res.cookie(NOMBRE_COOKIE, token, { ...opcionesCookie(req), maxAge: jwt.decode(token).exp * 1000 - Date.now() });
  return token;
};
export const cerrarSesionCookie = (req, res) => res.clearCookie(NOMBRE_COOKIE, opcionesCookie(req));

const leerCookie = (req, nombre) => {
  for (const parte of (req.headers.cookie || '').split(';')) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i).trim() === nombre) {
      try { return decodeURIComponent(parte.slice(i + 1).trim()); } catch { return ''; }
    }
  }
  return '';
};

// Contra CSRF: un pedido que modifica datos tiene que venir del mismo sitio.
// (Además de SameSite=Strict, se comprueba el encabezado Origin.)
export const protegerOrigen = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origen = req.headers.origin;
  let ajeno = req.headers['sec-fetch-site'] === 'cross-site';
  if (origen) {
    try { ajeno = new URL(origen).host !== req.get('host'); } catch { ajeno = true; }
  }
  if (ajeno) return res.status(403).json({ error: 'Pedido rechazado: no viene de este sitio' });
  next();
};

// Comprueba la sesión (cookie, o encabezado Bearer para herramientas como Thunder Client)
// y vuelve a leer al usuario en MySQL: una cuenta desactivada deja de funcionar en el acto.
export const autenticar = async (req, res, next) => {
  const cabecera = req.headers.authorization || '';
  const token = cabecera.startsWith('Bearer ') ? cabecera.slice(7) : leerCookie(req, NOMBRE_COOKIE);
  if (!token) return res.status(401).json({ error: 'Tenés que iniciar sesión para hacer esto' });

  let datos;
  try {
    datos = jwt.verify(token, SECRETO, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Tu sesión venció. Ingresá de nuevo' });
  }

  const [filas] = await pool.query(
    'SELECT id_usuario, nombre, apellido, email, rol, id_curso, activo, password_hash FROM usuarios WHERE id_usuario = ?',
    [datos.id]
  );
  const u = filas[0];
  if (!u || !u.activo) return res.status(401).json({ error: 'Esta cuenta no está disponible. Hablá con el administrador' });
  if (datos.v !== huella(u.password_hash)) return res.status(401).json({ error: 'La contraseña cambió. Ingresá de nuevo' });

  const { password_hash, ...sinClave } = u;
  req.usuario = sinClave;
  next();
};
