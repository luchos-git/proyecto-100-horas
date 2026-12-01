-- Actualización v3 (diciembre de 2026): cursos, preceptores, tareas, notificaciones, planilla de notas y asistencia.
-- Solo hace falta si instalaste la base ANTES de esta versión y la actualizás desde phpMyAdmin.
-- Con `npm run db:instalar` NO hace falta: el script detecta lo que falta y lo agrega solo.
--
-- Si lo hacés a mano: 1) importá de nuevo escuela_jose_hernandez.sql (crea las tablas nuevas; las existentes no se tocan),
-- 2) ejecutá este archivo UNA sola vez, 3) importá de nuevo vistas.sql.

ALTER TABLE `usuarios` MODIFY `rol` ENUM('administrador','docente','estudiante','preceptor') NOT NULL;
ALTER TABLE `usuarios` ADD COLUMN `id_curso` INT UNSIGNED NULL AFTER `rol`, ADD KEY `idx_usuarios_curso` (`id_curso`);
ALTER TABLE `usuarios` ADD CONSTRAINT `fk_usu_curso` FOREIGN KEY (`id_curso`) REFERENCES `cursos` (`id_curso`) ON DELETE SET NULL;

ALTER TABLE `materias` ADD COLUMN `id_curso` INT UNSIGNED NULL AFTER `descripcion`, ADD COLUMN `area` VARCHAR(60) NULL AFTER `id_curso`, ADD KEY `idx_materias_curso` (`id_curso`);
ALTER TABLE `materias` ADD CONSTRAINT `fk_mat_curso` FOREIGN KEY (`id_curso`) REFERENCES `cursos` (`id_curso`);
ALTER TABLE `materias` DROP INDEX `uq_materias_nombre`, ADD UNIQUE KEY `uq_materias_nombre_curso` (`nombre`, `id_curso`);

ALTER TABLE `preguntas` ADD COLUMN `imagen_url` VARCHAR(500) NULL AFTER `puntaje`;
