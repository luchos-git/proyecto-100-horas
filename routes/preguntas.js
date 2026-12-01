import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, numero, enlace } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { cargarCuestionario, exigirBorrador } from '../services/cuestionarios.js';

const router = Router();
const MAX_PREGUNTAS = 100;

// Cada pregunta lleva entre 2 y 6 opciones y una sola correcta.
export const MIN_OPCIONES = 2;
export const MAX_OPCIONES = 6;
const validarOpciones = (opciones) => {
  if (!Array.isArray(opciones) || opciones.length < MIN_OPCIONES || opciones.length > MAX_OPCIONES) {
    throw new ErrorHttp(400, `Cada pregunta necesita entre ${MIN_OPCIONES} y ${MAX_OPCIONES} opciones`);
  }
  const limpias = opciones.map((o, i) => ({
    texto: texto(o?.texto, `El texto de la opción ${i + 1}`, { max: 500 }),
    es_correcta: [true, 1, '1', 'true'].includes(o?.es_correcta) ? 1 : 0
  }));
  if (limpias.filter((o) => o.es_correcta).length !== 1) throw new ErrorHttp(400, 'Tiene que haber una única opción correcta');
  return limpias;
};

// Devuelve las preguntas de un cuestionario con sus opciones (incluye cuál es la correcta: solo para docentes y administrador).
const preguntasConOpciones = async (conexion, idCuestionario, idPregunta = null) => {
  const [preguntas] = await conexion.query(
    `SELECT id_pregunta, id_cuestionario, enunciado, puntaje, imagen_url, orden FROM preguntas
     WHERE id_cuestionario = ? ${idPregunta ? 'AND id_pregunta = ?' : ''} ORDER BY orden`,
    idPregunta ? [idCuestionario, idPregunta] : [idCuestionario]
  );
  const [opciones] = await conexion.query(
    `SELECT o.id_opcion, o.id_pregunta, o.texto, o.es_correcta, o.orden
     FROM opciones o INNER JOIN preguntas p ON p.id_pregunta = o.id_pregunta
     WHERE p.id_cuestionario = ? ORDER BY o.orden`,
    [idCuestionario]
  );
  for (const p of preguntas) p.opciones = opciones.filter((o) => o.id_pregunta === p.id_pregunta);
  return preguntas;
};

router.get('/cuestionarios/:id/preguntas', soloRoles('docente', 'administrador'), async (req, res) => {
  const q = await cargarCuestionario(id(req.params.id), req.usuario);
  res.json(await preguntasConOpciones(pool, q.id_cuestionario));
});

router.post('/cuestionarios/:id/preguntas', soloRoles('docente'), async (req, res) => {
  const idCuestionario = id(req.params.id);
  const enunciado = texto(req.body.enunciado, 'El enunciado', { min: 3, max: 2000 });
  const puntaje = numero(req.body.puntaje ?? 1, 'El puntaje', { min: 0.01, max: 100 });
  const imagen = enlace(req.body.imagen_url, 'El enlace de la imagen');
  const opciones = validarOpciones(req.body.opciones);

  const idPregunta = await transaccion(async (conexion) => {
    const q = await cargarCuestionario(idCuestionario, req.usuario, { escritura: true, conexion, bloquear: true });
    exigirBorrador(q);
    const [[{ siguiente, total }]] = await conexion.query(
      'SELECT COALESCE(MAX(orden), 0) + 1 AS siguiente, COUNT(*) AS total FROM preguntas WHERE id_cuestionario = ?', [idCuestionario]
    );
    if (total >= MAX_PREGUNTAS) throw new ErrorHttp(409, `Un cuestionario puede tener hasta ${MAX_PREGUNTAS} preguntas`);
    const [r] = await conexion.query(
      'INSERT INTO preguntas (id_cuestionario, enunciado, puntaje, imagen_url, orden) VALUES (?, ?, ?, ?, ?)',
      [idCuestionario, enunciado, puntaje, imagen, siguiente]
    );
    await conexion.query(
      'INSERT INTO opciones (id_pregunta, texto, es_correcta, orden) VALUES ?',
      [opciones.map((o, i) => [r.insertId, o.texto, o.es_correcta, i + 1])]
    );
    return r.insertId;
  });
  const [pregunta] = await preguntasConOpciones(pool, idCuestionario, idPregunta);
  res.status(201).json(pregunta);
});

router.put('/preguntas/:id', soloRoles('docente'), async (req, res) => {
  const idPregunta = id(req.params.id);
  const [filas] = await pool.query('SELECT * FROM preguntas WHERE id_pregunta = ?', [idPregunta]);
  if (!filas.length) throw new ErrorHttp(404, 'La pregunta no existe');
  const actual = filas[0];
  const enunciado = texto(req.body.enunciado ?? actual.enunciado, 'El enunciado', { min: 3, max: 2000 });
  const puntaje = numero(req.body.puntaje ?? actual.puntaje, 'El puntaje', { min: 0.01, max: 100 });
  const imagen = req.body.imagen_url === undefined ? actual.imagen_url : enlace(req.body.imagen_url, 'El enlace de la imagen');
  const opciones = req.body.opciones === undefined ? null : validarOpciones(req.body.opciones);

  await transaccion(async (conexion) => {
    const q = await cargarCuestionario(actual.id_cuestionario, req.usuario, { escritura: true, conexion, bloquear: true });
    exigirBorrador(q);
    await conexion.query('UPDATE preguntas SET enunciado = ?, puntaje = ?, imagen_url = ? WHERE id_pregunta = ?', [enunciado, puntaje, imagen, idPregunta]);
    if (opciones) {
      // Se actualizan las opciones por su posición (así conservan su id), se agregan las nuevas y se borran las que sobran.
      // Solo se edita en borrador, así que todavía no hay respuestas que apunten a estas opciones.
      const [existentes] = await conexion.query('SELECT id_opcion FROM opciones WHERE id_pregunta = ? ORDER BY orden', [idPregunta]);
      for (let i = 0; i < opciones.length; i++) {
        if (existentes[i]) {
          await conexion.query('UPDATE opciones SET texto = ?, es_correcta = ?, orden = ? WHERE id_opcion = ?', [opciones[i].texto, opciones[i].es_correcta, i + 1, existentes[i].id_opcion]);
        } else {
          await conexion.query('INSERT INTO opciones (id_pregunta, texto, es_correcta, orden) VALUES (?, ?, ?, ?)', [idPregunta, opciones[i].texto, opciones[i].es_correcta, i + 1]);
        }
      }
      const sobrantes = existentes.slice(opciones.length).map((o) => o.id_opcion);
      if (sobrantes.length) await conexion.query('DELETE FROM opciones WHERE id_opcion IN (?)', [sobrantes]);
    }
  });
  const [pregunta] = await preguntasConOpciones(pool, actual.id_cuestionario, idPregunta);
  res.json(pregunta);
});

router.delete('/preguntas/:id', soloRoles('docente'), async (req, res) => {
  const idPregunta = id(req.params.id);
  const [filas] = await pool.query('SELECT id_cuestionario FROM preguntas WHERE id_pregunta = ?', [idPregunta]);
  if (!filas.length) throw new ErrorHttp(404, 'La pregunta no existe');
  await transaccion(async (conexion) => {
    const q = await cargarCuestionario(filas[0].id_cuestionario, req.usuario, { escritura: true, conexion, bloquear: true });
    exigirBorrador(q);
    await conexion.query('DELETE FROM preguntas WHERE id_pregunta = ?', [idPregunta]);   // sus opciones se borran en cascada
  });
  res.json({ mensaje: 'Pregunta eliminada' });
});

export default router;
