-- Actualización v5 (solo para quien actualiza a mano desde phpMyAdmin; `npm run db:instalar` lo hace solo).
-- La columna materias.area pasa a llamarse especialidad (ADO, IPP, Programación...; vacía = formación general).
-- Conserva los datos. Requiere haber aplicado actualizar_v4.sql.
-- Se usa CHANGE COLUMN (y no RENAME COLUMN) porque funciona también en MariaDB 10.4, la de XAMPP.
USE `escuela_jose_hernandez`;
ALTER TABLE `materias` CHANGE COLUMN `area` `especialidad` VARCHAR(60) NULL;
