-- Triggers: auditoría de notas y protección de las respuestas.
-- En XAMPP se crean sin problema. En bases administradas con MySQL 8 y registro binario (puede ser
-- el caso de Clever Cloud) un usuario sin privilegio SUPER recibe el error 1419 al crearlos.
-- Si pasa, `npm run db:instalar` avisa y sigue: el servidor registra la auditoría y valida las
-- respuestas por su cuenta (config/objetosBD.js), así que el sistema funciona igual.
USE `escuela_jose_hernandez`;

DELIMITER $$

-- Auditoría: cada vez que cambia la nota o la observación de una calificación queda registrado
-- el valor anterior, el nuevo y quién lo hizo. El servidor guarda al usuario en @id_usuario_app
-- justo antes de modificar la nota.
DROP TRIGGER IF EXISTS `trg_calificaciones_auditoria`$$
CREATE TRIGGER `trg_calificaciones_auditoria` AFTER UPDATE ON `calificaciones`
FOR EACH ROW
BEGIN
  IF NOT (OLD.nota <=> NEW.nota) OR NOT (OLD.observacion <=> NEW.observacion) THEN
    INSERT INTO auditoria_calificaciones
      (id_calificacion, nota_anterior, nota_nueva, observacion_anterior, observacion_nueva, modificado_por)
    VALUES
      (OLD.id_calificacion, OLD.nota, NEW.nota, OLD.observacion, NEW.observacion, @id_usuario_app);
  END IF;
END$$

-- Integridad de las respuestas (segunda barrera, además de las validaciones del servidor):
-- 1) solo se pueden cargar respuestas mientras el intento está en curso;
-- 2) la pregunta tiene que ser del cuestionario al que pertenece el intento.
DROP TRIGGER IF EXISTS `trg_respuestas_validar_alta`$$
CREATE TRIGGER `trg_respuestas_validar_alta` BEFORE INSERT ON `respuestas`
FOR EACH ROW
BEGIN
  DECLARE v_estado VARCHAR(20);
  DECLARE v_cuestionario INT UNSIGNED;
  DECLARE v_pertenece INT;

  SELECT estado, id_cuestionario INTO v_estado, v_cuestionario FROM intentos WHERE id_intento = NEW.id_intento;
  IF v_estado <> 'en_curso' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El examen ya fue entregado: no se pueden cambiar las respuestas';
  END IF;

  SELECT COUNT(*) INTO v_pertenece FROM preguntas
  WHERE id_pregunta = NEW.id_pregunta AND id_cuestionario = v_cuestionario;
  IF v_pertenece = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La pregunta no pertenece al cuestionario de este intento';
  END IF;
END$$

DROP TRIGGER IF EXISTS `trg_respuestas_validar_cambio`$$
CREATE TRIGGER `trg_respuestas_validar_cambio` BEFORE UPDATE ON `respuestas`
FOR EACH ROW
BEGIN
  DECLARE v_estado VARCHAR(20);
  DECLARE v_cuestionario INT UNSIGNED;
  DECLARE v_pertenece INT;

  SELECT estado, id_cuestionario INTO v_estado, v_cuestionario FROM intentos WHERE id_intento = NEW.id_intento;
  IF v_estado <> 'en_curso' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El examen ya fue entregado: no se pueden cambiar las respuestas';
  END IF;

  SELECT COUNT(*) INTO v_pertenece FROM preguntas
  WHERE id_pregunta = NEW.id_pregunta AND id_cuestionario = v_cuestionario;
  IF v_pertenece = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La pregunta no pertenece al cuestionario de este intento';
  END IF;
END$$

DROP TRIGGER IF EXISTS `trg_respuestas_bloquear_baja`$$
CREATE TRIGGER `trg_respuestas_bloquear_baja` BEFORE DELETE ON `respuestas`
FOR EACH ROW
BEGIN
  DECLARE v_estado VARCHAR(20);
  SELECT estado INTO v_estado FROM intentos WHERE id_intento = OLD.id_intento;
  IF v_estado <> 'en_curso' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El examen ya fue entregado: no se pueden borrar respuestas';
  END IF;
END$$

DELIMITER ;
