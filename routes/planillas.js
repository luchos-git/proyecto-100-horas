import { Router } from 'express';
import pool, { transaccion } from '../config/conexion.js';
import { ErrorHttp, id, texto, nota } from '../config/utiles.js';
import { soloRoles } from '../middleware/permisos.js';
import { accesoMateria, estudiantesDeMateria } from '../services/acceso.js';
import { planillaExcel } from '../services/excel.js';
import { notificar } from '../services/notificaciones.js';

const router = Router();
const fechaSimple = (valor) => {
  if (valor === undefined || valor === null || valor === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(valor))) throw new ErrorHttp(400, 'La fecha no es válida');
  return String(valor);
};

// Arma la planilla de una materia: una fila por estudiante y una columna por cada examen, tarea y
// nota cargada a mano, más el promedio (sugerido) y la nota final (la pone el docente).
// Con idEstudiante devuelve solo la fila de ese estudiante (lo que ve el propio estudiante).
export const armarPlanilla = async (conexion, materia, { idEstudiante = null } = {}) => {
  const [cuestionarios] = await conexion.query(
    "SELECT id_cuestionario AS id, titulo, creado_en FROM cuestionarios WHERE id_materia = ? AND estado <> 'borrador' ORDER BY creado_en, id_cuestionario", [materia.id_materia]
  );
  const [tareas] = await conexion.query(
    "SELECT id_tarea AS id, titulo, creado_en FROM tareas WHERE id_materia = ? AND estado <> 'borrador' ORDER BY creado_en, id_tarea", [materia.id_materia]
  );
  const [manuales] = await conexion.query(
    'SELECT id_columna AS id, titulo, fecha, creada_en FROM columnas_planilla WHERE id_materia = ? ORDER BY fecha IS NULL, fecha, id_columna', [materia.id_materia]
  );
  const filtro = idEstudiante ? 'AND x.id_estudiante = ?' : '';
  const extra = idEstudiante ? [idEstudiante] : [];
  const [notasCuest] = await conexion.query(
    `SELECT x.id_cuestionario AS id, x.id_estudiante, MAX(ca.nota) AS nota   -- la mejor nota de sus intentos
     FROM calificaciones ca INNER JOIN intentos x ON x.id_intento = ca.id_intento
     INNER JOIN cuestionarios q ON q.id_cuestionario = x.id_cuestionario
     WHERE q.id_materia = ? ${filtro} GROUP BY x.id_cuestionario, x.id_estudiante`, [materia.id_materia, ...extra]
  );
  const [notasTareas] = await conexion.query(
    `SELECT x.id_tarea AS id, x.id_estudiante, x.nota FROM entregas_tareas x INNER JOIN tareas t ON t.id_tarea = x.id_tarea
     WHERE t.id_materia = ? AND x.estado = 'corregida' ${filtro}`, [materia.id_materia, ...extra]
  );
  const [notasManuales] = await conexion.query(
    `SELECT x.id_columna AS id, x.id_estudiante, x.nota FROM notas_planilla x INNER JOIN columnas_planilla c ON c.id_columna = x.id_columna
     WHERE c.id_materia = ? ${filtro}`, [materia.id_materia, ...extra]
  );
  const [finales] = await conexion.query(
    `SELECT x.id_estudiante, x.nota, x.comentario, x.actualizada_en, CONCAT(u.nombre, ' ', u.apellido) AS cargada_por
     FROM notas_finales x LEFT JOIN usuarios u ON u.id_usuario = x.cargada_por WHERE x.id_materia = ? ${filtro}`, [materia.id_materia, ...extra]
  );

  const columnas = [
    ...cuestionarios.map((c) => ({ clave: `c${c.id}`, id: c.id, tipo: 'examen', titulo: c.titulo })),
    ...tareas.map((t) => ({ clave: `t${t.id}`, id: t.id, tipo: 'tarea', titulo: t.titulo })),
    ...manuales.map((m) => ({ clave: `m${m.id}`, id: m.id, tipo: 'manual', titulo: m.titulo, fecha: m.fecha }))
  ];
  let estudiantes;
  if (idEstudiante) {
    const [[e]] = await conexion.query('SELECT id_usuario, nombre, apellido, email FROM usuarios WHERE id_usuario = ?', [idEstudiante]);
    estudiantes = [e];
  } else {
    estudiantes = await estudiantesDeMateria(conexion, materia);
  }
  const filas = estudiantes.map((e) => {
    const notas = {};
    for (const n of notasCuest) if (n.id_estudiante === e.id_usuario) notas[`c${n.id}`] = Number(n.nota);
    for (const n of notasTareas) if (n.id_estudiante === e.id_usuario) notas[`t${n.id}`] = Number(n.nota);
    for (const n of notasManuales) if (n.id_estudiante === e.id_usuario) notas[`m${n.id}`] = Number(n.nota);
    const valores = Object.values(notas);
    const promedio = valores.length ? Math.round((valores.reduce((s, v) => s + v, 0) / valores.length) * 100) / 100 : null;
    const final = finales.find((f) => f.id_estudiante === e.id_usuario) || null;
    return { ...e, notas, promedio, final: final && { nota: Number(final.nota), comentario: final.comentario, cargada_por: final.cargada_por, actualizada_en: final.actualizada_en } };
  });
  return { materia, columnas, estudiantes: filas };
};

// GET /api/planillas/:idMateria: docente de la materia (puede editar), administrador y preceptor del curso (solo consulta).
router.get('/:idMateria', soloRoles('docente', 'administrador', 'preceptor'), async (req, res) => {
  const materia = await accesoMateria(pool, req.usuario, id(req.params.idMateria));
  const planilla = await armarPlanilla(pool, materia);
  res.json({ ...planilla, puede_editar: req.usuario.rol === 'docente' });
});

// Descarga como Excel (.xlsx) con formato: filas alternadas, filtros, anchos justos y encabezado fijo.
router.get('/:idMateria/xlsx', soloRoles('docente', 'administrador', 'preceptor'), async (req, res) => {
  const materia = await accesoMateria(pool, req.usuario, id(req.params.idMateria));
  const p = await armarPlanilla(pool, materia);
  const archivo = await planillaExcel(p);
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${nombreArchivo(materia, p)}.xlsx"`
  });
  res.send(Buffer.from(archivo));
});

const nombreArchivo = (materia, p) =>
  `notas_${materia.nombre}_${p.materia.curso}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

// Descarga en formato CSV (texto, para Google Sheets u otros programas).
const celda = (v) => {
  if (v === null || v === undefined) return '';
  let t = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;   // evita que Excel lo tome como fórmula
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
router.get('/:idMateria/csv', soloRoles('docente', 'administrador', 'preceptor'), async (req, res) => {
  const materia = await accesoMateria(pool, req.usuario, id(req.params.idMateria));
  const p = await armarPlanilla(pool, materia);
  const lineas = [
    ['Apellido', 'Nombre', 'Curso', 'Correo', ...p.columnas.map((c) => `${c.titulo} (${c.tipo})`), 'Promedio sugerido', 'Nota final', 'Comentario'],
    ...p.estudiantes.map((e) => [e.apellido, e.nombre, e.curso, e.email, ...p.columnas.map((c) => e.notas[c.clave] ?? null), e.promedio, e.final?.nota ?? null, e.final?.comentario ?? null])
  ].map((fila) => fila.map(celda).join(';'));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombreArchivo(materia, p)}.csv"` });
  res.send('﻿' + lineas.join('\r\n'));   // el BOM hace que Excel muestre bien las tildes
});

// Columnas que agrega el docente (trabajos en papel, examen escrito, taller...).
router.post('/:idMateria/columnas', soloRoles('docente'), async (req, res) => {
  const materia = await accesoMateria(pool, req.usuario, id(req.params.idMateria), { editar: true });
  const titulo = texto(req.body.titulo, 'El nombre de la columna', { max: 100 });
  const [r] = await pool.query('INSERT INTO columnas_planilla (id_materia, creada_por, titulo, fecha) VALUES (?, ?, ?, ?)',
    [materia.id_materia, req.usuario.id_usuario, titulo, fechaSimple(req.body.fecha)]);
  res.status(201).json({ id_columna: r.insertId, titulo });
});

const columnaEditable = async (conexion, usuario, idColumna) => {
  const [[c]] = await conexion.query('SELECT * FROM columnas_planilla WHERE id_columna = ?', [idColumna]);
  if (!c) throw new ErrorHttp(404, 'La columna no existe');
  const materia = await accesoMateria(conexion, usuario, c.id_materia, { editar: true });
  return { columna: c, materia };
};

router.put('/columnas/:id', soloRoles('docente'), async (req, res) => {
  const { columna } = await columnaEditable(pool, req.usuario, id(req.params.id));
  const titulo = texto(req.body.titulo ?? columna.titulo, 'El nombre de la columna', { max: 100 });
  const f = req.body.fecha === undefined ? columna.fecha : fechaSimple(req.body.fecha);
  await pool.query('UPDATE columnas_planilla SET titulo = ?, fecha = ? WHERE id_columna = ?', [titulo, f, columna.id_columna]);
  res.json({ mensaje: 'Columna actualizada' });
});

router.delete('/columnas/:id', soloRoles('docente'), async (req, res) => {
  const { columna } = await columnaEditable(pool, req.usuario, id(req.params.id));
  await pool.query('DELETE FROM columnas_planilla WHERE id_columna = ?', [columna.id_columna]);   // sus notas se borran en cascada
  res.json({ mensaje: 'Columna eliminada' });
});

// PUT /api/planillas/columnas/:id/notas  { id_estudiante, nota }  (nota vacía = se borra)
router.put('/columnas/:id/notas', soloRoles('docente'), async (req, res) => {
  const idEstudiante = id(req.body.id_estudiante, 'estudiante');
  const valor = nota(req.body.nota, 'La nota', { opcional: true });
  await transaccion(async (conexion) => {
    const { columna, materia } = await columnaEditable(conexion, req.usuario, id(req.params.id));
    const alumnos = await estudiantesDeMateria(conexion, materia);
    if (!alumnos.some((a) => a.id_usuario === idEstudiante)) throw new ErrorHttp(400, 'Ese estudiante no cursa esta materia');
    if (valor === null) await conexion.query('DELETE FROM notas_planilla WHERE id_columna = ? AND id_estudiante = ?', [columna.id_columna, idEstudiante]);
    else await conexion.query('INSERT INTO notas_planilla (id_columna, id_estudiante, nota) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE nota = VALUES(nota)', [columna.id_columna, idEstudiante, valor]);
  });
  res.json({ mensaje: 'Nota guardada' });
});

// PUT /api/planillas/:idMateria/finales/:idEstudiante  { nota, comentario }: nota final, solo el docente. Avisa al estudiante.
router.put('/:idMateria/finales/:idEstudiante', soloRoles('docente'), async (req, res) => {
  const idEstudiante = id(req.params.idEstudiante, 'estudiante');
  const valor = nota(req.body.nota, 'La nota final', { opcional: true });
  const comentario = texto(req.body.comentario, 'El comentario', { max: 255, opcional: true });
  await transaccion(async (conexion) => {
    const materia = await accesoMateria(conexion, req.usuario, id(req.params.idMateria), { editar: true });
    const alumnos = await estudiantesDeMateria(conexion, materia);
    if (!alumnos.some((a) => a.id_usuario === idEstudiante)) throw new ErrorHttp(400, 'Ese estudiante no cursa esta materia');
    const [[antes]] = await conexion.query('SELECT nota FROM notas_finales WHERE id_materia = ? AND id_estudiante = ? FOR UPDATE', [materia.id_materia, idEstudiante]);
    if (valor === null) {
      await conexion.query('DELETE FROM notas_finales WHERE id_materia = ? AND id_estudiante = ?', [materia.id_materia, idEstudiante]);
      return;
    }
    await conexion.query(
      `INSERT INTO notas_finales (id_materia, id_estudiante, nota, comentario, cargada_por) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE nota = VALUES(nota), comentario = VALUES(comentario), cargada_por = VALUES(cargada_por)`,
      [materia.id_materia, idEstudiante, valor, comentario, req.usuario.id_usuario]
    );
    if (!antes || Number(antes.nota) !== valor) {
      await notificar(conexion, [idEstudiante], {
        tipo: 'nota_final',
        mensaje: `${antes ? 'Se actualizó' : 'Se cargó'} tu nota final de ${materia.nombre}: ${String(valor).replace('.', ',')}`,
        enlace: `estudiante.html?materia=${materia.id_materia}`
      });
    }
  });
  res.json({ mensaje: 'Nota final guardada' });
});

export default router;
