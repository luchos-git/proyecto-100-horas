-- Actualización v4 (solo para quien actualiza a mano desde phpMyAdmin).
-- Lo más fácil es correr `npm run db:instalar`: hace estos mismos pasos solo, revisando cada uno, sin borrar datos.
--
-- Qué cambia:
--  1) Las materias tienen tipo: taller, curricular o prácticas profesionalizantes.
--  2) Una materia puede dictarse en varias burbujas a la vez ("en conjunto"): el curso de cada materia
--     pasa de la columna materias.id_curso a la tabla materias_cursos.
--
-- Antes de empezar: exportá la base (pestaña "Exportar") por las dudas.
-- Requiere haber aplicado actualizar_v3.sql. Ejecutá los bloques en orden.
USE `escuela_jose_hernandez`;

-- 1) Tipo de materia
ALTER TABLE `materias` ADD COLUMN `tipo` ENUM('taller','curricular','practicas') NOT NULL DEFAULT 'curricular' AFTER `area`;

-- 2) Tabla puente materias_cursos
CREATE TABLE IF NOT EXISTS `materias_cursos` (
  `id_materia` INT UNSIGNED NOT NULL,
  `id_curso`   INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id_materia`, `id_curso`),
  KEY `idx_mc_curso` (`id_curso`),
  CONSTRAINT `fk_mc_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`) ON DELETE CASCADE,
  CONSTRAINT `fk_mc_curso` FOREIGN KEY (`id_curso`) REFERENCES `cursos` (`id_curso`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

-- 3) Copiar el curso que ya tenía cada materia
INSERT IGNORE INTO `materias_cursos` (`id_materia`, `id_curso`)
SELECT `id_materia`, `id_curso` FROM `materias` WHERE `id_curso` IS NOT NULL;

-- 4) Recién después de copiar: quitar la columna vieja (primero la clave foránea y los índices)
ALTER TABLE `materias` DROP FOREIGN KEY `fk_mat_curso`;
ALTER TABLE `materias` DROP INDEX `uq_materias_nombre_curso`;
ALTER TABLE `materias` DROP INDEX `idx_materias_curso`;
ALTER TABLE `materias` DROP COLUMN `id_curso`;
ALTER TABLE `materias` ADD KEY `idx_materias_nombre` (`nombre`);
