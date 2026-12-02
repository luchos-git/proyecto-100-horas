-- Aula de Evaluaciones - Técnica 7 José Hernández
-- Estructura de tablas. Es segura de repetir: usa IF NOT EXISTS y nunca borra datos.
-- Importar desde phpMyAdmin (pestaña "Importar") o con: mysql -u root < escuela_jose_hernandez.sql
-- En Clever Cloud la base ya existe: usá `npm run db:instalar` (ignora CREATE DATABASE y USE).
-- Orden de importación: este archivo, vistas.sql, procedimientos.sql, triggers.sql y (opcional) datos_prueba.sql
-- Probado en MariaDB 10.11 y en MySQL 8.0 (con ONLY_FULL_GROUP_BY y registro binario, como en Clever Cloud).

CREATE DATABASE IF NOT EXISTS `escuela_jose_hernandez`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_spanish_ci;

USE `escuela_jose_hernandez`;

-- Cursos de la escuela: año (1° a 7°), división y especialidad (ADO, IPP, Programación; vacía en el ciclo básico).
-- De 1° a 3° la división es una letra (1° A, 1° B). De 4° a 7° el año de cada especialidad se parte en burbujas
-- y la división guarda su número (7° Programación · Burbuja 1 y Burbuja 2). Cada combinación es un curso distinto.
CREATE TABLE IF NOT EXISTS `cursos` (
  `id_curso`     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `anio`         TINYINT UNSIGNED NOT NULL,
  `division`     VARCHAR(10)  NOT NULL,
  `especialidad` VARCHAR(60)  NOT NULL DEFAULT '',     -- '' = ciclo básico (sin especialidad)
  `turno`        VARCHAR(20)  NULL,
  `activo`       TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (`id_curso`),
  UNIQUE KEY `uq_curso` (`anio`, `division`, `especialidad`),
  CONSTRAINT `ck_curso_anio` CHECK (`anio` BETWEEN 1 AND 7)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Personas que usan el sistema. Un solo lugar para los cuatro roles.
CREATE TABLE IF NOT EXISTS `usuarios` (
  `id_usuario`    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `nombre`        VARCHAR(80)  NOT NULL,
  `apellido`      VARCHAR(80)  NOT NULL,
  `email`         VARCHAR(150) NOT NULL,
  `password_hash` VARCHAR(100) NOT NULL,            -- bcrypt, nunca la contraseña real
  `rol`           ENUM('administrador','docente','estudiante','preceptor') NOT NULL,
  `id_curso`      INT UNSIGNED NULL,                -- curso del estudiante (NULL para los otros roles)
  `activo`        TINYINT(1)   NOT NULL DEFAULT 1,  -- 0 = desactivada o pendiente de aprobación
  `creado_en`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `uq_usuarios_email` (`email`),
  KEY `idx_usuarios_rol` (`rol`, `activo`),
  KEY `idx_usuarios_curso` (`id_curso`),
  CONSTRAINT `fk_usu_curso` FOREIGN KEY (`id_curso`) REFERENCES `cursos` (`id_curso`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Materias. El tipo marca su peso en la escuela técnica: curricular, taller o prácticas profesionalizantes.
-- La especialidad (ADO, IPP, Programación...) dice a qué orientación pertenece; vacía = formación general.
-- Los cursos de cada materia van en materias_cursos (y los años completos, en materias_anios).
CREATE TABLE IF NOT EXISTS `materias` (
  `id_materia` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `nombre`     VARCHAR(100) NOT NULL,
  `descripcion` VARCHAR(255) NULL,
  `especialidad` VARCHAR(60) NULL,
  `tipo`       ENUM('taller','curricular','practicas') NOT NULL DEFAULT 'curricular',
  `activa`     TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (`id_materia`),
  KEY `idx_materias_nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Tabla auxiliar: en qué cursos se dicta cada materia (muchos a muchos).
--  - una fila: la materia es de ese curso (por ejemplo 1° A o 7° Programación · Burbuja 1);
--  - dos o más filas: clase "en conjunto" (por ejemplo las burbujas 1 y 2 de 7° juntas);
--  - ninguna fila (y ninguna en materias_anios): materia general, la ven todos los estudiantes.
-- Un curso con materias no se puede borrar (RESTRICT): hay que desactivarlo.
CREATE TABLE IF NOT EXISTS `materias_cursos` (
  `id_materia` INT UNSIGNED NOT NULL,
  `id_curso`   INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id_materia`, `id_curso`),
  KEY `idx_mc_curso` (`id_curso`),
  CONSTRAINT `fk_mc_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`) ON DELETE CASCADE,
  CONSTRAINT `fk_mc_curso` FOREIGN KEY (`id_curso`) REFERENCES `cursos` (`id_curso`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Materias de "todo el año": llegan a todos los cursos y burbujas de ese año (si la materia tiene especialidad,
-- solo a los de esa especialidad), también a los que se creen después. El sistema completa materias_cursos solo.
CREATE TABLE IF NOT EXISTS `materias_anios` (
  `id_materia` INT UNSIGNED NOT NULL,
  `anio`       TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (`id_materia`, `anio`),
  CONSTRAINT `fk_ma_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`) ON DELETE CASCADE,
  CONSTRAINT `ck_ma_anio` CHECK (`anio` BETWEEN 1 AND 7)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Tabla auxiliar: qué cursos tiene a cargo cada preceptor (muchos a muchos).
CREATE TABLE IF NOT EXISTS `preceptores_cursos` (
  `id_preceptor` INT UNSIGNED NOT NULL,
  `id_curso`     INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id_preceptor`, `id_curso`),
  KEY `idx_pc_curso` (`id_curso`),
  CONSTRAINT `fk_pc_preceptor` FOREIGN KEY (`id_preceptor`) REFERENCES `usuarios` (`id_usuario`) ON DELETE CASCADE,
  CONSTRAINT `fk_pc_curso` FOREIGN KEY (`id_curso`) REFERENCES `cursos` (`id_curso`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Tabla auxiliar: qué docentes dictan cada materia (relación muchos a muchos).
-- Sirve para "consultar sus materias" y para controlar en qué materias puede crear cuestionarios.
CREATE TABLE IF NOT EXISTS `docentes_materias` (
  `id_docente` INT UNSIGNED NOT NULL,
  `id_materia` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id_docente`, `id_materia`),
  KEY `idx_dm_materia` (`id_materia`),
  CONSTRAINT `fk_dm_docente` FOREIGN KEY (`id_docente`) REFERENCES `usuarios` (`id_usuario`) ON DELETE CASCADE,
  CONSTRAINT `fk_dm_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

CREATE TABLE IF NOT EXISTS `cuestionarios` (
  `id_cuestionario`    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_materia`         INT UNSIGNED NOT NULL,
  `id_docente`         INT UNSIGNED NOT NULL,
  `titulo`             VARCHAR(150) NOT NULL,
  `descripcion`        TEXT NULL,
  `estado`             ENUM('borrador','publicado','cerrado') NOT NULL DEFAULT 'borrador',
  `fecha_apertura`     DATETIME NULL,                 -- NULL = abre apenas se publica
  `fecha_cierre`       DATETIME NULL,                 -- NULL = sin fecha de cierre
  `duracion_minutos`   SMALLINT UNSIGNED NULL,        -- NULL = sin límite de tiempo
  `intentos_permitidos` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `creado_en`          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_cuestionario`),
  KEY `idx_cuest_docente` (`id_docente`, `estado`),
  KEY `idx_cuest_materia` (`id_materia`),
  KEY `idx_cuest_estado` (`estado`),
  CONSTRAINT `fk_cuest_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`),
  CONSTRAINT `fk_cuest_docente` FOREIGN KEY (`id_docente`) REFERENCES `usuarios` (`id_usuario`),
  CONSTRAINT `ck_cuest_intentos` CHECK (`intentos_permitidos` BETWEEN 1 AND 20),
  CONSTRAINT `ck_cuest_duracion` CHECK (`duracion_minutos` IS NULL OR `duracion_minutos` > 0),
  CONSTRAINT `ck_cuest_fechas` CHECK (`fecha_apertura` IS NULL OR `fecha_cierre` IS NULL OR `fecha_apertura` < `fecha_cierre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Si se borra un cuestionario sin intentos, se borran sus preguntas y opciones (CASCADE).
-- Si ya tiene respuestas de estudiantes, los RESTRICT de `respuestas` impiden borrarlo: el historial queda intacto.
CREATE TABLE IF NOT EXISTS `preguntas` (
  `id_pregunta`     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_cuestionario` INT UNSIGNED NOT NULL,
  `enunciado`       TEXT NOT NULL,
  `puntaje`         DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  `imagen_url`      VARCHAR(500) NULL,               -- enlace a una imagen (por ejemplo, un gráfico de matemática)
  `orden`           SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (`id_pregunta`),
  UNIQUE KEY `uq_preg_orden` (`id_cuestionario`, `orden`),
  CONSTRAINT `fk_preg_cuest` FOREIGN KEY (`id_cuestionario`) REFERENCES `cuestionarios` (`id_cuestionario`) ON DELETE CASCADE,
  CONSTRAINT `ck_preg_puntaje` CHECK (`puntaje` > 0 AND `puntaje` <= 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

CREATE TABLE IF NOT EXISTS `opciones` (
  `id_opcion`   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_pregunta` INT UNSIGNED NOT NULL,
  `texto`       VARCHAR(500) NOT NULL,
  `es_correcta` TINYINT(1) NOT NULL DEFAULT 0,
  `orden`       TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (`id_opcion`),
  UNIQUE KEY `uq_opc_orden` (`id_pregunta`, `orden`),
  -- Este índice permite que `respuestas` compruebe que la opción elegida es de ESA pregunta.
  UNIQUE KEY `uq_opc_pregunta` (`id_opcion`, `id_pregunta`),
  CONSTRAINT `fk_opc_preg` FOREIGN KEY (`id_pregunta`) REFERENCES `preguntas` (`id_pregunta`) ON DELETE CASCADE,
  CONSTRAINT `ck_opc_orden` CHECK (`orden` BETWEEN 1 AND 6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

CREATE TABLE IF NOT EXISTS `intentos` (
  `id_intento`      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_cuestionario` INT UNSIGNED NOT NULL,
  `id_estudiante`   INT UNSIGNED NOT NULL,
  `numero_intento`  TINYINT UNSIGNED NOT NULL,
  `estado`          ENUM('en_curso','entregado','corregido') NOT NULL DEFAULT 'en_curso',
  `fecha_inicio`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `fecha_entrega`   DATETIME NULL,
  PRIMARY KEY (`id_intento`),
  UNIQUE KEY `uq_intento_numero` (`id_cuestionario`, `id_estudiante`, `numero_intento`),
  KEY `idx_intento_estudiante` (`id_estudiante`, `estado`),
  CONSTRAINT `fk_int_cuest` FOREIGN KEY (`id_cuestionario`) REFERENCES `cuestionarios` (`id_cuestionario`),
  CONSTRAINT `fk_int_estud` FOREIGN KEY (`id_estudiante`) REFERENCES `usuarios` (`id_usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

CREATE TABLE IF NOT EXISTS `respuestas` (
  `id_respuesta` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_intento`   INT UNSIGNED NOT NULL,
  `id_pregunta`  INT UNSIGNED NOT NULL,
  `id_opcion`    INT UNSIGNED NOT NULL,
  `respondido_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_respuesta`),
  UNIQUE KEY `uq_resp_intento_preg` (`id_intento`, `id_pregunta`),   -- una sola respuesta por pregunta
  KEY `idx_resp_pregunta` (`id_pregunta`),
  CONSTRAINT `fk_resp_intento` FOREIGN KEY (`id_intento`) REFERENCES `intentos` (`id_intento`) ON DELETE CASCADE,
  CONSTRAINT `fk_resp_preg` FOREIGN KEY (`id_pregunta`) REFERENCES `preguntas` (`id_pregunta`),
  -- Clave compuesta: la opción tiene que pertenecer a la pregunta respondida.
  CONSTRAINT `fk_resp_opcion` FOREIGN KEY (`id_opcion`, `id_pregunta`) REFERENCES `opciones` (`id_opcion`, `id_pregunta`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

CREATE TABLE IF NOT EXISTS `calificaciones` (
  `id_calificacion` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_intento`      INT UNSIGNED NOT NULL,
  `puntos_obtenidos` DECIMAL(8,2) NOT NULL,
  `puntos_totales`  DECIMAL(8,2) NOT NULL,
  `porcentaje`      DECIMAL(5,2) NOT NULL,
  `nota`            DECIMAL(4,2) NOT NULL,         -- sobre 10
  `fecha_correccion` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `observacion`     VARCHAR(255) NULL,
  PRIMARY KEY (`id_calificacion`),
  UNIQUE KEY `uq_calif_intento` (`id_intento`),    -- un intento = una sola calificación
  CONSTRAINT `fk_calif_intento` FOREIGN KEY (`id_intento`) REFERENCES `intentos` (`id_intento`),
  CONSTRAINT `ck_calif_puntos` CHECK (`puntos_totales` > 0 AND `puntos_obtenidos` >= 0 AND `puntos_obtenidos` <= `puntos_totales`),
  CONSTRAINT `ck_calif_porc` CHECK (`porcentaje` BETWEEN 0 AND 100),
  CONSTRAINT `ck_calif_nota` CHECK (`nota` BETWEEN 0 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Tabla auxiliar: la completa el trigger `trg_calificaciones_auditoria` cuando un docente
-- o el administrador modifica una nota ya registrada.
CREATE TABLE IF NOT EXISTS `auditoria_calificaciones` (
  `id_auditoria`  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_calificacion` INT UNSIGNED NOT NULL,
  `nota_anterior` DECIMAL(4,2) NOT NULL,
  `nota_nueva`    DECIMAL(4,2) NOT NULL,
  `observacion_anterior` VARCHAR(255) NULL,
  `observacion_nueva`    VARCHAR(255) NULL,
  `modificado_por` INT UNSIGNED NULL,
  `modificado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_auditoria`),
  KEY `idx_aud_calif` (`id_calificacion`),
  CONSTRAINT `fk_aud_calif` FOREIGN KEY (`id_calificacion`) REFERENCES `calificaciones` (`id_calificacion`),
  CONSTRAINT `fk_aud_usuario` FOREIGN KEY (`modificado_por`) REFERENCES `usuarios` (`id_usuario`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- ===================== Tareas, notificaciones, planilla de notas y asistencia =====================

-- Trabajos con respuesta escrita (y opcionalmente un enlace a una foto o archivo). Los corrige el docente.
CREATE TABLE IF NOT EXISTS `tareas` (
  `id_tarea`     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_materia`   INT UNSIGNED NOT NULL,
  `id_docente`   INT UNSIGNED NOT NULL,
  `titulo`       VARCHAR(150) NOT NULL,
  `consigna`     TEXT NOT NULL,
  `enlace_url`   VARCHAR(500) NULL,                  -- material o imagen de la consigna
  `estado`       ENUM('borrador','publicada','cerrada') NOT NULL DEFAULT 'borrador',
  `fecha_limite` DATETIME NULL,                      -- NULL = sin fecha límite
  `creado_en`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_tarea`),
  KEY `idx_tarea_materia` (`id_materia`, `estado`),
  KEY `idx_tarea_docente` (`id_docente`),
  CONSTRAINT `fk_tarea_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`),
  CONSTRAINT `fk_tarea_docente` FOREIGN KEY (`id_docente`) REFERENCES `usuarios` (`id_usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Lo que entrega cada estudiante y la corrección del docente (nota, qué estuvo bien y qué mejorar).
CREATE TABLE IF NOT EXISTS `entregas_tareas` (
  `id_entrega`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_tarea`           INT UNSIGNED NOT NULL,
  `id_estudiante`      INT UNSIGNED NOT NULL,
  `respuesta`          TEXT NULL,
  `enlace_url`         VARCHAR(500) NULL,            -- foto o archivo (Drive, etc.)
  `estado`             ENUM('entregada','corregida','devuelta') NOT NULL DEFAULT 'entregada',
  `entregada_en`       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `nota`               DECIMAL(4,2) NULL,
  `comentario_bien`    TEXT NULL,
  `comentario_mejorar` TEXT NULL,
  `corregida_por`      INT UNSIGNED NULL,
  `corregida_en`       DATETIME NULL,
  PRIMARY KEY (`id_entrega`),
  UNIQUE KEY `uq_entrega` (`id_tarea`, `id_estudiante`),       -- una entrega por estudiante (se puede rehacer si se devuelve)
  KEY `idx_entrega_estudiante` (`id_estudiante`),
  CONSTRAINT `fk_ent_tarea` FOREIGN KEY (`id_tarea`) REFERENCES `tareas` (`id_tarea`),
  CONSTRAINT `fk_ent_estud` FOREIGN KEY (`id_estudiante`) REFERENCES `usuarios` (`id_usuario`),
  CONSTRAINT `fk_ent_corrector` FOREIGN KEY (`corregida_por`) REFERENCES `usuarios` (`id_usuario`) ON DELETE SET NULL,
  CONSTRAINT `ck_ent_nota` CHECK (`nota` IS NULL OR `nota` BETWEEN 0 AND 10),
  CONSTRAINT `ck_ent_contenido` CHECK (`respuesta` IS NOT NULL OR `enlace_url` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Avisos para cada usuario (nueva tarea, entrega recibida, corrección, nota final...).
CREATE TABLE IF NOT EXISTS `notificaciones` (
  `id_notificacion` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_usuario`      INT UNSIGNED NOT NULL,
  `tipo`            VARCHAR(30)  NOT NULL,
  `mensaje`         VARCHAR(255) NOT NULL,
  `enlace`          VARCHAR(255) NULL,                -- página del sitio a la que lleva
  `leida`           TINYINT(1)   NOT NULL DEFAULT 0,
  `creada_en`       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_notificacion`),
  KEY `idx_notif_usuario` (`id_usuario`, `leida`, `creada_en`),
  CONSTRAINT `fk_notif_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuarios` (`id_usuario`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Planilla de notas de una materia (tipo Excel): columnas que agrega el docente
-- (trabajos en papel, examen escrito, taller...). Las de cuestionarios y tareas se calculan solas.
CREATE TABLE IF NOT EXISTS `columnas_planilla` (
  `id_columna` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_materia` INT UNSIGNED NOT NULL,
  `creada_por` INT UNSIGNED NULL,
  `titulo`     VARCHAR(100) NOT NULL,
  `fecha`      DATE NULL,
  `creada_en`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_columna`),
  KEY `idx_col_materia` (`id_materia`),
  CONSTRAINT `fk_col_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`),
  CONSTRAINT `fk_col_docente` FOREIGN KEY (`creada_por`) REFERENCES `usuarios` (`id_usuario`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

CREATE TABLE IF NOT EXISTS `notas_planilla` (
  `id_columna`    INT UNSIGNED NOT NULL,
  `id_estudiante` INT UNSIGNED NOT NULL,
  `nota`          DECIMAL(4,2) NOT NULL,
  `actualizada_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_columna`, `id_estudiante`),
  KEY `idx_np_estudiante` (`id_estudiante`),
  CONSTRAINT `fk_np_columna` FOREIGN KEY (`id_columna`) REFERENCES `columnas_planilla` (`id_columna`) ON DELETE CASCADE,
  CONSTRAINT `fk_np_estud` FOREIGN KEY (`id_estudiante`) REFERENCES `usuarios` (`id_usuario`),
  CONSTRAINT `ck_np_nota` CHECK (`nota` BETWEEN 0 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Nota final de cada estudiante en cada materia. La pone el docente a mano (el sistema le sugiere un promedio).
-- El administrador y el preceptor la consultan, pero no la modifican.
CREATE TABLE IF NOT EXISTS `notas_finales` (
  `id_materia`    INT UNSIGNED NOT NULL,
  `id_estudiante` INT UNSIGNED NOT NULL,
  `nota`          DECIMAL(4,2) NOT NULL,
  `comentario`    VARCHAR(255) NULL,
  `cargada_por`   INT UNSIGNED NULL,
  `actualizada_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_materia`, `id_estudiante`),
  KEY `idx_nf_estudiante` (`id_estudiante`),
  CONSTRAINT `fk_nf_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`),
  CONSTRAINT `fk_nf_estud` FOREIGN KEY (`id_estudiante`) REFERENCES `usuarios` (`id_usuario`),
  CONSTRAINT `fk_nf_docente` FOREIGN KEY (`cargada_por`) REFERENCES `usuarios` (`id_usuario`) ON DELETE SET NULL,
  CONSTRAINT `ck_nf_nota` CHECK (`nota` BETWEEN 0 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- Asistencia: una planilla por curso y día. Si id_materia es NULL la tomó el preceptor (asistencia diaria);
-- si tiene materia, la tomó el docente en su hora. En una clase en conjunto se guarda una planilla por
-- cada burbuja (mismo día y materia). El servidor evita planillas repetidas.
CREATE TABLE IF NOT EXISTS `planillas_asistencia` (
  `id_planilla` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_curso`    INT UNSIGNED NOT NULL,
  `id_materia`  INT UNSIGNED NULL,
  `fecha`       DATE NOT NULL,
  `tomada_por`  INT UNSIGNED NULL,
  `tomada_en`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_planilla`),
  KEY `idx_pa_curso_fecha` (`id_curso`, `fecha`),
  KEY `idx_pa_materia` (`id_materia`, `fecha`),
  CONSTRAINT `fk_pa_curso` FOREIGN KEY (`id_curso`) REFERENCES `cursos` (`id_curso`),
  CONSTRAINT `fk_pa_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`),
  CONSTRAINT `fk_pa_usuario` FOREIGN KEY (`tomada_por`) REFERENCES `usuarios` (`id_usuario`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

CREATE TABLE IF NOT EXISTS `asistencias` (
  `id_planilla`   INT UNSIGNED NOT NULL,
  `id_estudiante` INT UNSIGNED NOT NULL,
  `estado`        ENUM('presente','ausente','tarde','justificado') NOT NULL,
  `observacion`   VARCHAR(150) NULL,
  PRIMARY KEY (`id_planilla`, `id_estudiante`),
  KEY `idx_asis_estudiante` (`id_estudiante`),
  CONSTRAINT `fk_asis_planilla` FOREIGN KEY (`id_planilla`) REFERENCES `planillas_asistencia` (`id_planilla`) ON DELETE CASCADE,
  CONSTRAINT `fk_asis_estud` FOREIGN KEY (`id_estudiante`) REFERENCES `usuarios` (`id_usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;
