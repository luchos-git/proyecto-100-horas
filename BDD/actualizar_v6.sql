-- Actualización v6 (solo para quien actualiza a mano desde phpMyAdmin; `npm run db:instalar` lo hace solo).
-- 1) Materias de "todo el año": tabla materias_anios.
-- 2) De 4° a 7° la división es el número de burbuja: los cursos cargados como "1ª" pasan a "1".
--    UPDATE IGNORE deja como estaba el curso si ya existe otro con ese número.
-- Requiere haber aplicado actualizar_v5.sql. En Clever Cloud borrá la línea USE (la base ya está elegida).
USE `escuela_jose_hernandez`;

CREATE TABLE IF NOT EXISTS `materias_anios` (
  `id_materia` INT UNSIGNED NOT NULL,
  `anio`       TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (`id_materia`, `anio`),
  CONSTRAINT `fk_ma_materia` FOREIGN KEY (`id_materia`) REFERENCES `materias` (`id_materia`) ON DELETE CASCADE,
  CONSTRAINT `ck_ma_anio` CHECK (`anio` BETWEEN 1 AND 7)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_spanish_ci;

UPDATE IGNORE `cursos`
SET `division` = TRIM(REPLACE(REPLACE(REPLACE(REPLACE(`division`, 'ª', ''), 'º', ''), '°', ''), '.', ''))
WHERE `anio` >= 4 AND `division` REGEXP '^[0-9]+ ?[ªº°.]$';
