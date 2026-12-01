// Crea avisos para los usuarios. Se llama desde las rutas, dentro de la misma transacción que el cambio
// (si el cambio falla, el aviso tampoco se guarda).

import { estudiantesDeMateria } from './acceso.js';

const recortar = (t, max) => (t.length > max ? t.slice(0, max - 1) + '…' : t);

export const notificar = async (conexion, idsUsuarios, { tipo, mensaje, enlace = null }) => {
  const ids = [...new Set(idsUsuarios.filter(Boolean))];
  if (!ids.length) return 0;
  await conexion.query(
    'INSERT INTO notificaciones (id_usuario, tipo, mensaje, enlace) VALUES ?',
    [ids.map((idU) => [idU, tipo, recortar(mensaje, 255), enlace])]
  );
  return ids.length;
};

// A todos los estudiantes activos que cursan la materia.
// (Si la materia es en conjunto, les llega a las dos burbujas; si es general, a todos.)
export const notificarEstudiantesDeMateria = async (conexion, materia, aviso) => {
  const estudiantes = await estudiantesDeMateria(conexion, materia);
  return notificar(conexion, estudiantes.map((e) => e.id_usuario), aviso);
};

// A los docentes que dictan la materia.
export const notificarDocentesDeMateria = async (conexion, idMateria, aviso) => {
  const [filas] = await conexion.query(
    "SELECT dm.id_docente FROM docentes_materias dm INNER JOIN usuarios u ON u.id_usuario = dm.id_docente AND u.activo = 1 WHERE dm.id_materia = ?",
    [idMateria]
  );
  return notificar(conexion, filas.map((f) => f.id_docente), aviso);
};
