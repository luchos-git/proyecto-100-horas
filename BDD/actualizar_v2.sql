-- Actualización v2 (1/12/2026): las preguntas pueden tener de 2 a 6 opciones (antes, exactamente 4).
-- Solo hace falta si instalaste la base ANTES de esta versión y la actualizás desde phpMyAdmin.
-- Con `npm run db:instalar` no hace falta: el script lo detecta y lo aplica solo.
-- Ejecutalo UNA sola vez (si ya está aplicado, la primera línea da error y no pasa nada).
-- Funciona en MariaDB 10.2 o más (XAMPP) y en MySQL 8.0.19 o más.

ALTER TABLE `opciones` DROP CONSTRAINT `ck_opc_orden`;
ALTER TABLE `opciones` ADD CONSTRAINT `ck_opc_orden` CHECK (`orden` BETWEEN 1 AND 6);
