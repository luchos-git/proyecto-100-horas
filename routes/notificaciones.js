import { Router } from 'express';
import pool from '../config/conexion.js';
import { id } from '../config/utiles.js';

const router = Router();

// GET /api/notificaciones: las últimas 40 y cuántas no se leyeron.
router.get('/', async (req, res) => {
  const yo = req.usuario.id_usuario;
  // La base gratuita es chica: los avisos leídos de hace más de 60 días se borran solos.
  await pool.query('DELETE FROM notificaciones WHERE id_usuario = ? AND leida = 1 AND creada_en < NOW() - INTERVAL 60 DAY', [yo]);
  const [lista] = await pool.query(
    'SELECT id_notificacion, tipo, mensaje, enlace, leida, creada_en FROM notificaciones WHERE id_usuario = ? ORDER BY creada_en DESC, id_notificacion DESC LIMIT 40', [yo]
  );
  const [[{ sinLeer }]] = await pool.query('SELECT COUNT(*) AS sinLeer FROM notificaciones WHERE id_usuario = ? AND leida = 0', [yo]);
  res.json({ sin_leer: sinLeer, notificaciones: lista });
});

router.put('/leer-todas', async (req, res) => {
  await pool.query('UPDATE notificaciones SET leida = 1 WHERE id_usuario = ? AND leida = 0', [req.usuario.id_usuario]);
  res.json({ mensaje: 'Listo' });
});

// Solo puede marcar las propias (el WHERE incluye al usuario).
router.put('/:id/leida', async (req, res) => {
  await pool.query('UPDATE notificaciones SET leida = 1 WHERE id_notificacion = ? AND id_usuario = ?', [id(req.params.id), req.usuario.id_usuario]);
  res.json({ mensaje: 'Listo' });
});

export default router;
