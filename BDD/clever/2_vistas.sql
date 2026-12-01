-- 2_vistas.sql: versión para el phpMyAdmin de Clever Cloud (generada por scripts/archivos_clever.js).
-- Antes de importar, elegí tu base en la columna de la izquierda. Orden: 1, 2, 3 y, si querés cuentas de prueba, 4.
-- triggers.sql no se incluye: Clever no deja crearlos (error 1419) y el sistema hace lo mismo desde el servidor.

-- Vistas de consulta. CREATE OR REPLACE se puede ejecutar todas las veces que haga falta.

-- Una fila por calificación: estudiante, materia, evaluación, puntajes y nota.
CREATE OR REPLACE VIEW `vista_resultados_estudiantes` AS
SELECT
  ca.id_calificacion,
  ca.id_intento,
  u.id_usuario  AS id_estudiante,
  u.nombre      AS estudiante_nombre,
  u.apellido    AS estudiante_apellido,
  u.email       AS estudiante_email,
  m.id_materia,
  m.nombre      AS materia,
  q.id_cuestionario,
  q.titulo      AS cuestionario,
  q.id_docente,
  i.numero_intento,
  i.fecha_inicio,
  i.fecha_entrega,
  ca.puntos_obtenidos,
  ca.puntos_totales,
  ca.porcentaje,
  ca.nota,
  ca.fecha_correccion,
  ca.observacion
FROM calificaciones ca
INNER JOIN intentos i       ON i.id_intento = ca.id_intento
INNER JOIN cuestionarios q  ON q.id_cuestionario = i.id_cuestionario
INNER JOIN materias m       ON m.id_materia = q.id_materia
INNER JOIN usuarios u       ON u.id_usuario = i.id_estudiante;

-- Estadísticas generales: una fila por cuestionario (aunque todavía no tenga entregas).
-- Se aprueba con 6 o más.
CREATE OR REPLACE VIEW `vista_estadisticas_cuestionarios` AS
SELECT
  q.id_cuestionario,
  q.titulo,
  q.estado,
  m.id_materia,
  m.nombre AS materia,
  q.id_docente,
  CONCAT(d.nombre, ' ', d.apellido) AS docente,
  (SELECT COUNT(*) FROM preguntas p WHERE p.id_cuestionario = q.id_cuestionario) AS cantidad_preguntas,
  COUNT(ca.id_calificacion)                 AS entregas,
  COUNT(DISTINCT i.id_estudiante)           AS estudiantes,
  ROUND(AVG(ca.nota), 2)                    AS nota_promedio,
  MAX(ca.nota)                              AS nota_maxima,
  MIN(ca.nota)                              AS nota_minima,
  COALESCE(SUM(ca.nota >= 6), 0)            AS aprobados,
  COALESCE(SUM(ca.nota < 6), 0)             AS desaprobados
FROM cuestionarios q
INNER JOIN materias m  ON m.id_materia = q.id_materia
INNER JOIN usuarios d  ON d.id_usuario = q.id_docente
LEFT JOIN intentos i        ON i.id_cuestionario = q.id_cuestionario
LEFT JOIN calificaciones ca ON ca.id_intento = i.id_intento
GROUP BY q.id_cuestionario, q.titulo, q.estado, m.id_materia, m.nombre, q.id_docente, d.nombre, d.apellido;

-- Resumen de asistencia por estudiante: la diaria del preceptor (id_materia NULL) y la de cada materia.
CREATE OR REPLACE VIEW `vista_asistencia_estudiantes` AS
SELECT
  a.id_estudiante,
  pa.id_curso,
  pa.id_materia,
  COUNT(*)                          AS registros,
  SUM(a.estado = 'presente')        AS presentes,
  SUM(a.estado = 'ausente')         AS ausentes,
  SUM(a.estado = 'tarde')           AS tardes,
  SUM(a.estado = 'justificado')     AS justificadas,
  ROUND(SUM(a.estado IN ('presente', 'tarde')) / COUNT(*) * 100, 1) AS porcentaje_asistencia
FROM asistencias a
INNER JOIN planillas_asistencia pa ON pa.id_planilla = a.id_planilla
GROUP BY a.id_estudiante, pa.id_curso, pa.id_materia;
