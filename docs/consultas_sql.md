# Dónde se usa cada recurso de SQL

Todas las consultas del servidor son **parametrizadas** (`?`): los datos del usuario nunca se pegan dentro del texto SQL.

| Recurso | Dónde se usa |
|---|---|
| SELECT / WHERE / ORDER BY | Todas las rutas; ejemplo con filtros dinámicos: `GET /api/usuarios` (`routes/usuarios.js`) |
| INSERT | Registro y alta de usuarios, materias, cuestionarios, preguntas/opciones, intentos y respuestas |
| UPDATE | Edición de usuarios/materias/cuestionarios, publicar y cerrar, ajuste de notas (`PUT /api/calificaciones/:id`) |
| DELETE | Borrar preguntas y cuestionarios sin intentos, materias sin cuestionarios, respuestas que el estudiante borra |
| COUNT / AVG / SUM | `vista_estadisticas_cuestionarios`, resumen de `GET /api/resultados/:id`, procedimiento `corregir_intento` (SUM de puntajes) |
| MAX / MIN | Nota máxima y mínima de los resultados; `mejor_nota` de cada estudiante |
| GROUP BY | Vista de estadísticas; validación de publicación; estudiantes en riesgo |
| HAVING | `services/cuestionarios.js` (preguntas que no tienen de 2 a 6 opciones o no tienen 1 correcta) y `routes/resultados.js` (estudiantes cuya mejor nota es menor a 6) |
| INNER JOIN | `vista_resultados_estudiantes` (5 tablas), corrección, listados de cuestionarios |
| LEFT JOIN | `vista_estadisticas_cuestionarios` (muestra cuestionarios sin entregas), la validación al publicar (preguntas sin opciones) y el resumen por curso de `GET /api/resultados` (cursos sin notas también aparecen; usa un LEFT JOIN anidado `LEFT JOIN (usuarios INNER JOIN intentos INNER JOIN calificaciones) ON ...`) |
| EXISTS / NOT EXISTS | Qué materias ve cada estudiante (`CONDICION_MATERIA_ESTUDIANTE` en `services/acceso.js`: generales = sin filas en `materias_cursos`, o con la burbuja del estudiante) y el resumen de Asignaciones (materias sin docente, cursos sin preceptor) |
| Subconsultas | `GET /api/evaluaciones/disponibles` (intentos realizados, intento en curso, mejor nota), `GET /api/mis-calificaciones` (promedio del cuestionario), cantidad de preguntas en las vistas |
| Vistas | `BDD/vistas.sql` |
| Procedimiento almacenado | `BDD/procedimientos.sql` → `corregir_intento`, llamado desde `services/correccion.js` |
| Triggers | `BDD/triggers.sql` (auditoría de notas y protección de respuestas) |
| Transacciones | `transaccion()` en `config/conexion.js`: inicio de intento, guardado de respuestas, entrega + corrección, publicar/cerrar, alta de materias con docentes. Si algo falla → `ROLLBACK` |
| Bloqueo de filas | `SELECT ... FOR UPDATE` al iniciar un intento, guardar respuestas y entregar (evita entregas duplicadas) |

## Para probar a mano en phpMyAdmin

```sql
-- Materias con sus cursos: una fila = un curso o burbuja, varias = en conjunto, ninguna = general.
-- "anios" muestra las materias de todo el año (tabla materias_anios). (GROUP_CONCAT + LEFT JOIN)
SELECT m.nombre, m.tipo,
       COALESCE(GROUP_CONCAT(DISTINCT CONCAT(c.anio, '° ', c.division, ' ', c.especialidad) ORDER BY c.division SEPARATOR ' + '), 'General') AS cursos,
       GROUP_CONCAT(DISTINCT CONCAT(ma.anio, '° año')) AS anios,
       COUNT(DISTINCT mc.id_curso) > 1 AS en_conjunto
FROM materias m
LEFT JOIN materias_cursos mc ON mc.id_materia = m.id_materia
LEFT JOIN cursos c ON c.id_curso = mc.id_curso
LEFT JOIN materias_anios ma ON ma.id_materia = m.id_materia
GROUP BY m.id_materia, m.nombre, m.tipo
ORDER BY m.tipo, m.nombre;

-- Resultados por curso (lo que muestra "Resultados por año y curso"): promedio, aprobados y desaprobados
SELECT c.anio, c.division, c.especialidad,
       COUNT(ca.id_calificacion) AS examenes, ROUND(AVG(ca.nota), 2) AS promedio,
       COALESCE(SUM(ca.nota >= 6), 0) AS aprobados, COALESCE(SUM(ca.nota < 6), 0) AS desaprobados
FROM cursos c
LEFT JOIN (usuarios e
  INNER JOIN intentos i ON i.id_estudiante = e.id_usuario
  INNER JOIN calificaciones ca ON ca.id_intento = i.id_intento)
  ON e.id_curso = c.id_curso AND e.rol = 'estudiante'
GROUP BY c.id_curso, c.anio, c.division, c.especialidad
ORDER BY c.anio, c.especialidad, c.division;

-- Estudiantes que todavía no tienen curso (para asignarlos)
SELECT apellido, nombre, email FROM usuarios WHERE rol = 'estudiante' AND id_curso IS NULL ORDER BY apellido;

-- Notas de todos los estudiantes (vista)
SELECT estudiante_apellido, materia, cuestionario, numero_intento, nota
FROM vista_resultados_estudiantes ORDER BY materia, estudiante_apellido;

-- Estadísticas por cuestionario (vista con LEFT JOIN y GROUP BY)
SELECT titulo, entregas, nota_promedio, aprobados, desaprobados FROM vista_estadisticas_cuestionarios;

-- Estudiantes con promedio menor a 6 (GROUP BY + HAVING)
SELECT estudiante_apellido, estudiante_nombre, ROUND(AVG(nota), 2) AS promedio
FROM vista_resultados_estudiantes
GROUP BY id_estudiante, estudiante_apellido, estudiante_nombre
HAVING AVG(nota) < 6;

-- Notas por encima del promedio de su cuestionario (subconsulta)
SELECT v.estudiante_apellido, v.cuestionario, v.nota
FROM vista_resultados_estudiantes v
WHERE v.nota > (SELECT AVG(v2.nota) FROM vista_resultados_estudiantes v2 WHERE v2.id_cuestionario = v.id_cuestionario);

-- Corregir un intento a mano (también lo hace el servidor al entregar)
CALL corregir_intento(1);
```
