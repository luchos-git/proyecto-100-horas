// Funciones de validación y manejo de errores que usan todas las rutas.
// Las validaciones se hacen SIEMPRE acá, en el servidor (las del navegador son solo comodidad).

export class ErrorHttp extends Error {
  constructor(estado, mensaje, detalle) {
    super(mensaje);
    this.estado = estado;
    this.detalle = detalle;
  }
}

export const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Convierte un identificador de la URL o del JSON en un entero positivo.
export const id = (valor, nombre = 'identificador') => {
  const n = Number(valor);
  if (!Number.isInteger(n) || n <= 0) throw new ErrorHttp(400, `El ${nombre} no es válido`);
  return n;
};

export const texto = (valor, nombre, { min = 1, max = 255, opcional = false } = {}) => {
  if (valor === undefined || valor === null || (typeof valor === 'string' && !valor.trim())) {
    if (opcional) return null;
    throw new ErrorHttp(400, `${nombre} es obligatorio`);
  }
  if (typeof valor !== 'string') throw new ErrorHttp(400, `${nombre} tiene que ser un texto`);
  const limpio = valor.trim();
  if (limpio.length < min || limpio.length > max) {
    throw new ErrorHttp(400, `${nombre} tiene que tener entre ${min} y ${max} caracteres`);
  }
  return limpio;
};

export const numero = (valor, nombre, { min, max, entero = false, opcional = false } = {}) => {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    throw new ErrorHttp(400, `${nombre} es obligatorio`);
  }
  const n = Number(valor);
  if (!Number.isFinite(n) || (entero && !Number.isInteger(n))) {
    throw new ErrorHttp(400, `${nombre} tiene que ser un número${entero ? ' entero' : ''}`);
  }
  if ((min !== undefined && n < min) || (max !== undefined && n > max)) {
    throw new ErrorHttp(400, `${nombre} tiene que estar entre ${min} y ${max}`);
  }
  return n;
};

// Acepta 'AAAA-MM-DDTHH:MM' (campo datetime-local) o 'AAAA-MM-DD HH:MM:SS' y devuelve el formato de MySQL.
export const fechaHora = (valor, nombre) => {
  if (valor === undefined || valor === null || valor === '') return null;
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?$/.exec(String(valor).trim());
  const normal = m && `${m[1]} ${m[2]}:${m[3] || '00'}`;
  if (!normal || Number.isNaN(Date.parse(normal.replace(' ', 'T')))) {
    throw new ErrorHttp(400, `${nombre} no tiene una fecha válida`);
  }
  return normal;
};

export const contrasenia = (valor) => {
  if (typeof valor !== 'string' || valor.length < 8 || valor.length > 72 || !/[A-Za-z]/.test(valor) || !/\d/.test(valor)) {
    throw new ErrorHttp(400, 'La contraseña tiene que tener entre 8 y 72 caracteres, con al menos una letra y un número');
  }
  return valor;
};

// Manejo central de errores: devuelve siempre JSON con un mensaje entendible.
export const manejarErrores = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ErrorHttp) {
    return res.status(error.estado).json({ error: error.message, ...(error.detalle ? { detalle: error.detalle } : {}) });
  }
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'El JSON enviado no es válido' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Los datos enviados son demasiado grandes' });
  // Errores de MySQL conocidos
  if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ya existe un registro con esos datos' });
  if (error.code === 'ER_ROW_IS_REFERENCED_2') return res.status(409).json({ error: 'No se puede borrar: tiene datos relacionados' });
  if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ error: 'Se hizo referencia a un dato que no existe' });
  // Mensajes propios lanzados desde la base con SIGNAL (procedimientos y triggers)
  if (error.sqlState === '45000') return res.status(409).json({ error: error.sqlMessage });
  console.error('Error inesperado:', error);
  res.status(500).json({ error: 'Ocurrió un error en el servidor. Probá de nuevo en un momento' });
};

// Enlace a una imagen, foto o archivo (Drive, OneDrive, etc.). Solo http y https:
// así nadie puede guardar un "javascript:..." que se ejecute al hacer clic.
export const enlace = (valor, nombre, { opcional = true } = {}) => {
  if (valor === undefined || valor === null || (typeof valor === 'string' && !valor.trim())) {
    if (opcional) return null;
    throw new ErrorHttp(400, `${nombre} es obligatorio`);
  }
  if (typeof valor !== 'string' || valor.trim().length > 500) throw new ErrorHttp(400, `${nombre} no es válido (máximo 500 caracteres)`);
  let url;
  try { url = new URL(valor.trim()); } catch { throw new ErrorHttp(400, `${nombre} no es un enlace válido. Copialo completo, empezando con https://`); }
  if (!['https:', 'http:'].includes(url.protocol)) throw new ErrorHttp(400, `${nombre} tiene que empezar con https://`);
  return url.toString();
};

// Fecha sola (AAAA-MM-DD), por ejemplo para la asistencia.
export const fecha = (valor, nombre) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(valor ?? '').trim());
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!m || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new ErrorHttp(400, `${nombre} no es una fecha válida`);
  return `${m[1]}-${m[2]}-${m[3]}`;
};

// Nota de 0 a 10 con dos decimales (null = sin nota).
export const nota = (valor, nombre = 'La nota', { opcional = false } = {}) => {
  const n = numero(valor, nombre, { min: 0, max: 10, opcional });
  return n === null ? null : Math.round(n * 100) / 100;
};
