// Limitador de pedidos en memoria: corta a quien hace demasiados pedidos en poco tiempo.
// Ojo: la memoria es de UN solo servidor. Con varias copias del servicio, cada una cuenta por separado.
export const limitar = ({ ventanaMs, max, mensaje, clave = (req) => req.ip }) => {
  const registros = new Map();
  setInterval(() => {                                   // limpieza periódica
    const ahora = Date.now();
    for (const [k, v] of registros) if (ahora - v.desde > ventanaMs) registros.delete(k);
  }, ventanaMs).unref();

  return (req, res, next) => {
    const k = clave(req);
    const ahora = Date.now();
    let r = registros.get(k);
    if (!r || ahora - r.desde > ventanaMs) { r = { cantidad: 0, desde: ahora }; registros.set(k, r); }
    r.cantidad++;
    if (r.cantidad > max) {
      res.set('Retry-After', String(Math.ceil((r.desde + ventanaMs - ahora) / 1000)));
      return res.status(429).json({ error: mensaje });
    }
    next();
  };
};
