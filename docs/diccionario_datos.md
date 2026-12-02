# Diccionario de datos – base `escuela_jose_hernandez`

Motor: MySQL 8 / MariaDB 10.x (InnoDB, `utf8mb4`, collation `utf8mb4_spanish_ci`). Diagrama: [DER.png](DER.png) (fuente en [DER.puml](DER.puml)).

Todas las fechas son `DATETIME` en hora de Argentina (la conexión fija `time_zone = -03:00`).

## Tablas principales (las 8 pedidas)

### usuarios
Todas las personas del sistema. El rol decide qué puede hacer.

| Campo | Tipo | Restricciones | Descripción |
|---|---|---|---|
| id_usuario | INT UNSIGNED | PK, AUTO_INCREMENT | Identificador |
| nombre, apellido | VARCHAR(80) | NOT NULL | |
| email | VARCHAR(150) | NOT NULL, **UNIQUE** | Se guarda en minúsculas; es el usuario de ingreso |
| password_hash | VARCHAR(100) | NOT NULL | Hash **bcrypt**. Nunca se guarda ni se devuelve la contraseña |
| rol | ENUM | NOT NULL | `administrador`, `docente`, `estudiante` |
| activo | TINYINT(1) | NOT NULL, default 1 | 0 = cuenta desactivada (no se borran usuarios: se conservan las notas) |
| creado_en | DATETIME | default ahora | |

### materias
| Campo | Tipo | Restricciones | Descripción |
|---|---|---|---|
| id_materia | INT UNSIGNED | PK | |
| nombre | VARCHAR(100) | NOT NULL, índice | Se puede repetir en otro curso, no en el mismo (lo controla el servidor) |
| descripcion | VARCHAR(255) | NULL | |
| especialidad | VARCHAR(60) | NULL | ADO, IPP, Programación… Vacía = formación general (Matemática, Lengua…). Hasta la v4 se llamaba `area` |
| tipo | ENUM('taller','curricular','practicas') | default 'curricular' | Taller, materia curricular o prácticas profesionalizantes |
| activa | TINYINT(1) | default 1 | Una materia con cuestionarios no se borra: se desactiva |

A quién llega cada materia está en `materias_anios` (todo el año) y `materias_cursos` (cursos concretos); ver abajo.

### cuestionarios
| Campo | Tipo | Restricciones | Descripción |
|---|---|---|---|
| id_cuestionario | INT UNSIGNED | PK | |
| id_materia | INT UNSIGNED | FK → materias | |
| id_docente | INT UNSIGNED | FK → usuarios | Docente responsable (dueño) |
| titulo | VARCHAR(150) | NOT NULL | |
| descripcion | TEXT | NULL | |
| estado | ENUM | default `borrador` | `borrador` → `publicado` → `cerrado` |
| fecha_apertura / fecha_cierre | DATETIME | NULL | NULL = sin límite. CHECK: apertura < cierre |
| duracion_minutos | SMALLINT UNSIGNED | NULL, CHECK > 0 | NULL = sin límite de tiempo |
| intentos_permitidos | TINYINT UNSIGNED | default 1, CHECK 1..20 | |
| creado_en | DATETIME | | |

Índices: `(id_docente, estado)`, `(id_materia)`, `(estado)`.

### preguntas
| Campo | Tipo | Restricciones | Descripción |
|---|---|---|---|
| id_pregunta | INT UNSIGNED | PK | |
| id_cuestionario | INT UNSIGNED | FK → cuestionarios, ON DELETE CASCADE | |
| enunciado | TEXT | NOT NULL | |
| puntaje | DECIMAL(5,2) | CHECK 0 < puntaje ≤ 100 | |
| orden | SMALLINT UNSIGNED | **UNIQUE (id_cuestionario, orden)** | Posición en el examen |

### opciones
| Campo | Tipo | Restricciones | Descripción |
|---|---|---|---|
| id_opcion | INT UNSIGNED | PK | |
| id_pregunta | INT UNSIGNED | FK → preguntas, ON DELETE CASCADE | |
| texto | VARCHAR(500) | NOT NULL | |
| es_correcta | TINYINT(1) | default 0 | Una sola por pregunta (lo valida el servidor al cargar y al publicar) |
| orden | TINYINT UNSIGNED | CHECK 1..6, **UNIQUE (id_pregunta, orden)** | A a F (de 2 a 6 por pregunta) |

Además tiene `UNIQUE (id_opcion, id_pregunta)`: es la clave a la que apunta `respuestas` para garantizar que la opción elegida pertenezca a la pregunta respondida.

### intentos
| Campo | Tipo | Restricciones | Descripción |
|---|---|---|---|
| id_intento | INT UNSIGNED | PK | |
| id_cuestionario | INT UNSIGNED | FK → cuestionarios | |
| id_estudiante | INT UNSIGNED | FK → usuarios | |
| numero_intento | TINYINT UNSIGNED | **UNIQUE (id_cuestionario, id_estudiante, numero_intento)** | 1, 2, 3... |
| estado | ENUM | default `en_curso` | `en_curso` → `entregado` → `corregido` |
| fecha_inicio | DATETIME | default ahora | Desde acá corre el tiempo |
| fecha_entrega | DATETIME | NULL | |

### respuestas
| Campo | Tipo | Restricciones | Descripción |
|---|---|---|---|
| id_respuesta | INT UNSIGNED | PK | |
| id_intento | INT UNSIGNED | FK → intentos, ON DELETE CASCADE | |
| id_pregunta | INT UNSIGNED | FK → preguntas | |
| id_opcion | INT UNSIGNED | **FK compuesta (id_opcion, id_pregunta) → opciones** | La opción tiene que ser de esa pregunta |
| respondido_en | DATETIME | se actualiza solo al cambiar | |

`UNIQUE (id_intento, id_pregunta)`: una sola respuesta por pregunta (cambiar de opinión = actualizar). Una pregunta sin respuesta simplemente no tiene fila.

### calificaciones
| Campo | Tipo | Restricciones | Descripción |
|---|---|---|---|
| id_calificacion | INT UNSIGNED | PK | |
| id_intento | INT UNSIGNED | FK → intentos, **UNIQUE** | Un intento = una calificación |
| puntos_obtenidos / puntos_totales | DECIMAL(8,2) | CHECK 0 ≤ obtenidos ≤ totales, totales > 0 | |
| porcentaje | DECIMAL(5,2) | CHECK 0..100 | `obtenidos / totales * 100` |
| nota | DECIMAL(4,2) | CHECK 0..10 | `obtenidos / totales * 10`, 2 decimales |
| fecha_correccion | DATETIME | | |
| observacion | VARCHAR(255) | NULL | Motivo de un ajuste del docente |

## Tablas auxiliares (justificadas)

### docentes_materias
Relación muchos a muchos entre docentes y materias. Hace falta para "consultar sus materias" y para que un docente solo pueda crear cuestionarios en materias que dicta. PK `(id_docente, id_materia)`.

### cursos
Un curso es un **año** (1 a 7), una **división** y una **especialidad** (ADO, IPP, Programación; vacía en el ciclo básico). `UNIQUE (anio, division, especialidad)`. De 1° a 3° la división es una **letra** (1° A, 1° B) y no hay especialidad; de 4° a 7° cada especialidad se parte en **burbujas** y `division` guarda su número (7° Programación · Burbuja 1 y Burbuja 2 son dos cursos). El servidor normaliza lo que se escribe ("a" → A, "1ª" o "Burbuja 1" → 1). El estudiante tiene su curso en `usuarios.id_curso` y se lo asigna la dirección (apartado Asignaciones), no lo elige al registrarse.

### materias_anios
Materias de **todo el año**. PK `(id_materia, anio)`, FK a `materias` con `ON DELETE CASCADE`, `CHECK (anio BETWEEN 1 AND 7)`. La materia llega a todos los cursos y burbujas de ese año (si tiene especialidad, solo a los de esa especialidad), también a los que se creen después: el servidor completa `materias_cursos` al guardar la materia y al crear o cambiar un curso (`sincronizarAnios` en `services/acceso.js`). Así el docente no se queda sin estudiantes porque faltó marcar una burbuja.

### materias_cursos
Relación muchos a muchos entre materias y cursos (divisiones o burbujas). PK `(id_materia, id_curso)`; FK a `materias` con `ON DELETE CASCADE` y a `cursos` sin cascada (un curso con materias no se borra: se desactiva).
- **Una fila**: la materia es de ese curso o burbuja.
- **Dos o más filas**: clase **en conjunto** (por ejemplo, las dos burbujas de 7° juntas). Las ven los estudiantes de todas esas burbujas, y la asistencia se guarda en una planilla por burbuja.
- **Ninguna fila** (y ninguna en `materias_anios`): materia general, la ven todos los estudiantes. Una materia de todo el año de un año que todavía no tiene cursos no es general: no la ve nadie hasta que se crea el curso.

### preceptores_cursos
Relación muchos a muchos entre preceptores y cursos. PK `(id_preceptor, id_curso)`.

### auditoria_calificaciones
La completa el trigger `trg_calificaciones_auditoria` cuando cambia la nota u observación de una calificación: guarda valor anterior, valor nuevo, quién lo hizo (`modificado_por`) y cuándo.

## Vistas, procedimiento y triggers

| Objeto | Para qué sirve |
|---|---|
| `vista_resultados_estudiantes` | Una fila por calificación con estudiante, materia, cuestionario, intento, puntajes y nota (5 JOIN) |
| `vista_estadisticas_cuestionarios` | Una fila por cuestionario: preguntas, entregas, promedio, máxima, mínima, aprobados (≥ 6) y desaprobados |
| `corregir_intento(p_id_intento)` | Corrige un intento: bloquea la fila, evita doble corrección, suma puntos con las opciones correctas, guarda la calificación y pasa el intento a `corregido` |
| `trg_calificaciones_auditoria` | AFTER UPDATE en `calificaciones`: registra los cambios de nota |
| `trg_respuestas_validar_alta` / `_cambio` | BEFORE INSERT/UPDATE en `respuestas`: solo con el intento `en_curso` y con una pregunta del mismo cuestionario |
| `trg_respuestas_bloquear_baja` | BEFORE DELETE en `respuestas`: no se borran respuestas de un intento entregado |

## Reglas de integridad: dónde se garantiza cada una

| Regla | Dónde |
|---|---|
| Email único | `UNIQUE` en `usuarios.email` |
| Un intento = una calificación | `UNIQUE` en `calificaciones.id_intento` + procedimiento |
| Numerar los intentos sin repetir | `UNIQUE (id_cuestionario, id_estudiante, numero_intento)` |
| La opción elegida es de la pregunta respondida | FK compuesta en `respuestas` |
| La pregunta es del cuestionario del intento | Servidor + trigger `trg_respuestas_validar_*` |
| No cambiar respuestas después de entregar | Servidor (409) + triggers |
| De 2 a 6 opciones y 1 correcta | Servidor al cargar la pregunta y de nuevo al publicar (`GROUP BY ... HAVING`) |
| No borrar historial | FK sin CASCADE entre `respuestas`/`calificaciones` y el resto: un cuestionario con intentos no se puede borrar |
| Nota entre 0 y 10, porcentaje entre 0 y 100 | `CHECK` |
| Una materia no se repite con el mismo nombre en la misma burbuja | Servidor (bloquea las materias con ese nombre con `FOR UPDATE` antes de comparar sus burbujas) |
| Un estudiante solo ve las materias de su curso | Servidor (`CONDICION_MATERIA_ESTUDIANTE` en `services/acceso.js`, con `materias_cursos`) |
