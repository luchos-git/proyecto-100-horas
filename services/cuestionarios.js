import pool from '../config/conexion.js';
import { ErrorHttp } from '../config/utiles.js';

// Busca un cuestionario y comprueba que el usuario tenga derecho a verlo o modificarlo.
//  - lectura: el docente dueño y el administrador.
//  - escritura: SOLO el docente dueño (ni siquiera el administrador toca preguntas ajenas).
export const cargarCuestionario = async (idCuestionario, usuario, { escritura = false, conexion = pool, bloquear = false } = {}) => {
  const [filas] = await conexion.query(
    `SELECT q.*, m.nombre AS materia, CONCAT(d.nombre, ' ', d.apellido) AS docente
     FROM cuestionarios q
     INNER JOIN materias m ON m.id_materia = q.id_materia
     INNER JOIN usuarios d ON d.id_usuario = q.id_docente
     WHERE q.id_cuestionario = ? ${bloquear ? 'FOR UPDATE' : ''}`,
    [idCuestionario]
  );
  if (!filas.length) throw new ErrorHttp(404, 'El cuestionario no existe');
  const q = filas[0];
  const esDueno = usuario.rol === 'docente' && q.id_docente === usuario.id_usuario;
  if (escritura ? !esDueno : !(esDueno || usuario.rol === 'administrador')) {
    throw new ErrorHttp(403, 'Este cuestionario pertenece a otro docente');
  }
  return q;
};

export const exigirBorrador = (q) => {
  if (q.estado !== 'borrador') {
    throw new ErrorHttp(409, 'Solo se pueden modificar cuestionarios en borrador. Los publicados y cerrados quedan fijos para conservar los resultados');
  }
};

// Devuelve la lista de problemas que impiden publicar (vacía = se puede publicar).
export const problemasParaPublicar = async (conexion, q) => {
  const problemas = [];
  const [[{ total }]] = await conexion.query('SELECT COUNT(*) AS total FROM preguntas WHERE id_cuestionario = ?', [q.id_cuestionario]);
  if (!total) problemas.push('El cuestionario no tiene preguntas');

  // Preguntas que no tienen entre 2 y 6 opciones o no tienen exactamente 1 correcta.
  const [malas] = await conexion.query(
    `SELECT p.orden, COUNT(o.id_opcion) AS opciones, COALESCE(SUM(o.es_correcta), 0) AS correctas
     FROM preguntas p
     LEFT JOIN opciones o ON o.id_pregunta = p.id_pregunta
     WHERE p.id_cuestionario = ?
     GROUP BY p.id_pregunta, p.orden
     HAVING COUNT(o.id_opcion) NOT BETWEEN 2 AND 6 OR COALESCE(SUM(o.es_correcta), 0) <> 1
     ORDER BY p.orden`,
    [q.id_cuestionario]
  );
  for (const m of malas) {
    problemas.push(`La pregunta ${m.orden} tiene ${m.opciones} opciones y ${m.correctas} correctas (tiene que haber entre 2 y 6 opciones y 1 sola correcta)`);
  }

  const [[{ vencido }]] = await conexion.query(
    'SELECT (? IS NOT NULL AND ? < NOW()) AS vencido', [q.fecha_cierre, q.fecha_cierre]
  );
  if (vencido) problemas.push('La fecha de cierre ya pasó: corregila antes de publicar');
  return problemas;
};
