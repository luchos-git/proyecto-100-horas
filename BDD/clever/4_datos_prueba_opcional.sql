-- 4_datos_prueba_opcional.sql: versión para el phpMyAdmin de Clever Cloud (generada por scripts/archivos_clever.js).
-- Antes de importar, elegí tu base en la columna de la izquierda. Orden: 1, 2, 3 y, si querés cuentas de prueba, 4.
-- triggers.sql no se incluye: Clever no deja crearlos (error 1419) y el sistema hace lo mismo desde el servidor.

-- DATOS DE PRUEBA (opcional). Sirven para probar el sistema sin cargar todo a mano.
-- NO los importes en la base real de la escuela: las cuentas usan una contraseña conocida.
-- Todas las cuentas de prueba tienen la contraseña: Prueba1234
-- Cuentas: admin, docente, preceptor, estudiante1 y estudiante2 (7° 1ª), estudiante4 (7° 2ª), estudiante3 (6° 1ª)
-- y estudiante5 (sin curso, para asignarlo) @prueba.tecnica7.local
-- Se borran con: npm run limpiar-pruebas -- --confirmar
--
-- Se puede ejecutar varias veces sin duplicar nada. Los datos se buscan por correo y por nombre, NUNCA por número
-- de id: así no se mezclan con cuentas o materias reales que se hayan creado antes o después.

-- Hash bcrypt de Prueba1234 (nunca se guarda la contraseña real).
SET @clave = '$2b$10$FW6lY96tl8tUQhQKmb/8huZT8OC47CMzPk.hhhRSK1cSvwY1WL7Ua';

-- Cursos de prueba (la especialidad termina en "(prueba)" para que limpiar_pruebas.js los reconozca).
-- 7° tiene dos burbujas (1ª y 2ª) que comparten algunas clases "en conjunto".
INSERT IGNORE INTO cursos (anio, division, especialidad, turno) VALUES
 (7, '1ª', 'Programación (prueba)', 'Vespertino'),
 (7, '2ª', 'Programación (prueba)', 'Vespertino'),
 (6, '1ª', 'Programación (prueba)', 'Vespertino');
SET @curso7  = (SELECT id_curso FROM cursos WHERE anio = 7 AND division = '1ª' AND especialidad = 'Programación (prueba)');
SET @curso72 = (SELECT id_curso FROM cursos WHERE anio = 7 AND division = '2ª' AND especialidad = 'Programación (prueba)');
SET @curso6  = (SELECT id_curso FROM cursos WHERE anio = 6 AND division = '1ª' AND especialidad = 'Programación (prueba)');

-- estudiante5 queda sin curso a propósito: sirve para probar el apartado "Asignaciones" del administrador.
INSERT IGNORE INTO usuarios (nombre, apellido, email, password_hash, rol, id_curso) VALUES
 ('Admin',     'De Prueba',  'admin@prueba.tecnica7.local',       @clave, 'administrador', NULL),
 ('Laura',     'Docente',    'docente@prueba.tecnica7.local',     @clave, 'docente', NULL),
 ('Martín',    'Estudiante', 'estudiante1@prueba.tecnica7.local', @clave, 'estudiante', @curso7),
 ('Sofía',     'Estudiante', 'estudiante2@prueba.tecnica7.local', @clave, 'estudiante', @curso7),
 ('Carlos',    'Preceptor',  'preceptor@prueba.tecnica7.local',   @clave, 'preceptor', NULL),
 ('Lucía',     'Estudiante', 'estudiante3@prueba.tecnica7.local', @clave, 'estudiante', @curso6),
 ('Tomás',     'Estudiante', 'estudiante4@prueba.tecnica7.local', @clave, 'estudiante', @curso72),
 ('Valentina', 'Estudiante', 'estudiante5@prueba.tecnica7.local', @clave, 'estudiante', NULL);
-- Si la base ya tenía estas cuentas de una versión anterior (sin curso), se les asigna.
UPDATE usuarios SET id_curso = @curso7 WHERE email IN ('estudiante1@prueba.tecnica7.local', 'estudiante2@prueba.tecnica7.local') AND id_curso IS NULL;

SET @docente   = (SELECT id_usuario FROM usuarios WHERE email = 'docente@prueba.tecnica7.local');
SET @preceptor = (SELECT id_usuario FROM usuarios WHERE email = 'preceptor@prueba.tecnica7.local');

INSERT IGNORE INTO preceptores_cursos (id_preceptor, id_curso) VALUES (@preceptor, @curso7), (@preceptor, @curso72), (@preceptor, @curso6);

-- Materias. Como no hay clave única por nombre, cada una se crea solo si todavía no está en ese curso:
-- si se creó, ROW_COUNT() vale 1 y se toma LAST_INSERT_ID(); si ya estaba, se busca por nombre y curso.
INSERT INTO materias (nombre, descripcion, especialidad, tipo)
SELECT 'Bases de Datos (prueba)', 'Materia de ejemplo para probar el sistema', 'Programación', 'curricular' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Bases de Datos (prueba)' AND mc.id_curso = @curso7);
SET @bd = IF(ROW_COUNT() > 0, LAST_INSERT_ID(),
  (SELECT MIN(m.id_materia) FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Bases de Datos (prueba)' AND mc.id_curso = @curso7));
INSERT IGNORE INTO materias_cursos (id_materia, id_curso) VALUES (@bd, @curso7);

INSERT INTO materias (nombre, descripcion, especialidad, tipo)
SELECT 'Programación (prueba)', 'Taller de ejemplo para probar el sistema', 'Programación', 'taller' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Programación (prueba)' AND mc.id_curso = @curso7);
SET @prog = IF(ROW_COUNT() > 0, LAST_INSERT_ID(),
  (SELECT MIN(m.id_materia) FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Programación (prueba)' AND mc.id_curso = @curso7));
INSERT IGNORE INTO materias_cursos (id_materia, id_curso) VALUES (@prog, @curso7);

INSERT INTO materias (nombre, descripcion, especialidad, tipo)
SELECT 'Matemática (prueba)', 'Materia de ejemplo para probar el sistema', NULL, 'curricular' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Matemática (prueba)' AND mc.id_curso = @curso7);
SET @mat7 = IF(ROW_COUNT() > 0, LAST_INSERT_ID(),
  (SELECT MIN(m.id_materia) FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Matemática (prueba)' AND mc.id_curso = @curso7));
INSERT IGNORE INTO materias_cursos (id_materia, id_curso) VALUES (@mat7, @curso7);

INSERT INTO materias (nombre, descripcion, especialidad, tipo)
SELECT 'Matemática (prueba)', 'Materia de ejemplo para probar el sistema', NULL, 'curricular' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Matemática (prueba)' AND mc.id_curso = @curso6);
SET @mat6 = IF(ROW_COUNT() > 0, LAST_INSERT_ID(),
  (SELECT MIN(m.id_materia) FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Matemática (prueba)' AND mc.id_curso = @curso6));
INSERT IGNORE INTO materias_cursos (id_materia, id_curso) VALUES (@mat6, @curso6);

-- Clase en conjunto: las dos burbujas de 7° juntas.
INSERT INTO materias (nombre, descripcion, especialidad, tipo)
SELECT 'Prácticas Profesionalizantes (prueba)', 'Clase en conjunto de las dos burbujas de 7°', 'Programación', 'practicas' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Prácticas Profesionalizantes (prueba)' AND mc.id_curso = @curso7);
SET @pp = IF(ROW_COUNT() > 0, LAST_INSERT_ID(),
  (SELECT MIN(m.id_materia) FROM materias m INNER JOIN materias_cursos mc ON mc.id_materia = m.id_materia WHERE m.nombre = 'Prácticas Profesionalizantes (prueba)' AND mc.id_curso = @curso7));
INSERT IGNORE INTO materias_cursos (id_materia, id_curso) VALUES (@pp, @curso7), (@pp, @curso72);

-- Si la base venía de una versión anterior, el taller de prueba pasa a ser de tipo "taller"
-- y Matemática queda como formación general (sin especialidad).
UPDATE materias SET tipo = 'taller' WHERE id_materia = @prog;
UPDATE materias SET especialidad = NULL WHERE id_materia IN (@mat7, @mat6) AND especialidad = 'Matemática';
UPDATE materias SET tipo = 'practicas' WHERE id_materia = @pp;
UPDATE materias SET especialidad = 'Programación' WHERE id_materia IN (@bd, @prog, @pp) AND especialidad IS NULL;

INSERT IGNORE INTO docentes_materias (id_docente, id_materia) VALUES (@docente, @bd), (@docente, @prog), (@docente, @mat7), (@docente, @mat6), (@docente, @pp);

-- Un cuestionario publicado de 5 preguntas (solo si todavía no existe).
INSERT INTO cuestionarios (id_materia, id_docente, titulo, descripcion, estado, duracion_minutos, intentos_permitidos)
SELECT @bd, @docente, 'Introducción a SQL (prueba)', 'Cinco preguntas sobre las consultas básicas de SQL.', 'publicado', 15, 2 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM cuestionarios WHERE titulo = 'Introducción a SQL (prueba)');
SET @cuest = (SELECT MIN(id_cuestionario) FROM cuestionarios WHERE titulo = 'Introducción a SQL (prueba)');

-- Preguntas y opciones: la clave única (cuestionario, orden) y (pregunta, orden) evita duplicados.
INSERT IGNORE INTO preguntas (id_cuestionario, enunciado, puntaje, orden) VALUES
 (@cuest, '¿Qué sentencia se usa para consultar datos de una tabla?', 2, 1),
 (@cuest, '¿Qué cláusula filtra las filas antes de agrupar?', 2, 2),
 (@cuest, '¿Qué función calcula el promedio de una columna?', 2, 3),
 (@cuest, '¿Qué tipo de JOIN devuelve solo las filas que coinciden en ambas tablas?', 2, 4),
 (@cuest, '¿Qué restricción impide valores repetidos en una columna?', 2, 5);
SET @p1 = (SELECT id_pregunta FROM preguntas WHERE id_cuestionario = @cuest AND orden = 1);
SET @p2 = (SELECT id_pregunta FROM preguntas WHERE id_cuestionario = @cuest AND orden = 2);
SET @p3 = (SELECT id_pregunta FROM preguntas WHERE id_cuestionario = @cuest AND orden = 3);
SET @p4 = (SELECT id_pregunta FROM preguntas WHERE id_cuestionario = @cuest AND orden = 4);
SET @p5 = (SELECT id_pregunta FROM preguntas WHERE id_cuestionario = @cuest AND orden = 5);
INSERT IGNORE INTO opciones (id_pregunta, texto, es_correcta, orden) VALUES
 (@p1, 'SELECT', 1, 1), (@p1, 'INSERT', 0, 2), (@p1, 'UPDATE', 0, 3), (@p1, 'DELETE', 0, 4),
 (@p2, 'HAVING', 0, 1), (@p2, 'ORDER BY', 0, 2), (@p2, 'WHERE', 1, 3), (@p2, 'LIMIT', 0, 4),
 (@p3, 'SUM', 0, 1), (@p3, 'COUNT', 0, 2), (@p3, 'MAX', 0, 3), (@p3, 'AVG', 1, 4),
 (@p4, 'LEFT JOIN', 0, 1), (@p4, 'INNER JOIN', 1, 2), (@p4, 'RIGHT JOIN', 0, 3), (@p4, 'CROSS JOIN', 0, 4),
 (@p5, 'NOT NULL', 0, 1), (@p5, 'DEFAULT', 0, 2), (@p5, 'UNIQUE', 1, 3), (@p5, 'CHECK', 0, 4);

-- Una tarea publicada de Matemática y una columna de la planilla para notas en papel.
INSERT INTO tareas (id_materia, id_docente, titulo, consigna, estado)
SELECT @mat7, @docente, 'Ecuaciones de primer grado (prueba)',
  'Resolvé las ecuaciones y explicá cada paso:\n1) 2x + 3 = 11\n2) 5x - 4 = 3x + 6\nPodés escribir la respuesta o subir una foto de tu hoja a Drive y pegar el enlace.', 'publicada' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM tareas WHERE titulo = 'Ecuaciones de primer grado (prueba)');

INSERT INTO columnas_planilla (id_materia, creada_por, titulo)
SELECT @mat7, @docente, 'Trabajo práctico en papel 1 (prueba)' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM columnas_planilla WHERE titulo = 'Trabajo práctico en papel 1 (prueba)');
