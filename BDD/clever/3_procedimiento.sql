-- 3_procedimiento.sql: versión para el phpMyAdmin de Clever Cloud (generada por scripts/archivos_clever.js).
-- Antes de importar, elegí tu base en la columna de la izquierda. Orden: 1, 2, 3 y, si querés cuentas de prueba, 4.
-- triggers.sql no se incluye: Clever no deja crearlos (error 1419) y el sistema hace lo mismo desde el servidor.

-- Corrección automática de un intento.
-- DELIMITER cambia el símbolo que termina cada sentencia, para poder escribir ; dentro del procedimiento.
-- (phpMyAdmin y el cliente mysql lo entienden; `npm run db:instalar` también.)
-- Si la base no permite crearlo, el servidor hace el mismo cálculo (services/correccion.js).

DELIMITER $$

DROP PROCEDURE IF EXISTS `corregir_intento`$$
CREATE PROCEDURE `corregir_intento`(IN p_id_intento INT UNSIGNED)
BEGIN
  DECLARE v_estado      VARCHAR(20);
  DECLARE v_cuestionario INT UNSIGNED;
  DECLARE v_totales     DECIMAL(8,2);
  DECLARE v_obtenidos   DECIMAL(8,2);

  -- 1) Bloqueamos la fila del intento: dos correcciones simultáneas se hacen en fila, no a la vez.
  SET v_estado = NULL;
  SELECT estado, id_cuestionario INTO v_estado, v_cuestionario
  FROM intentos WHERE id_intento = p_id_intento FOR UPDATE;

  IF v_estado IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El intento no existe';
  END IF;

  -- 2) Evitamos corregir dos veces el mismo intento.
  IF v_estado = 'corregido'
     OR EXISTS (SELECT 1 FROM calificaciones WHERE id_intento = p_id_intento) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Este intento ya fue corregido';
  END IF;

  -- 3) Puntos posibles: suma de los puntajes de todas las preguntas del cuestionario.
  SELECT COALESCE(SUM(puntaje), 0) INTO v_totales
  FROM preguntas WHERE id_cuestionario = v_cuestionario;

  IF v_totales <= 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El cuestionario no tiene preguntas con puntaje';
  END IF;

  -- 4) Puntos obtenidos: solo suman las respuestas cuya opción es la correcta de esa pregunta.
  --    Sin respuesta = no hay fila = no suma. No se descuenta por errores.
  SELECT COALESCE(SUM(p.puntaje), 0) INTO v_obtenidos
  FROM respuestas r
  INNER JOIN opciones o   ON o.id_opcion = r.id_opcion AND o.id_pregunta = r.id_pregunta AND o.es_correcta = 1
  INNER JOIN preguntas p  ON p.id_pregunta = r.id_pregunta
  WHERE r.id_intento = p_id_intento AND p.id_cuestionario = v_cuestionario;

  -- 5) Guardamos la calificación: nota = (puntos obtenidos / puntos totales) * 10, con 2 decimales.
  INSERT INTO calificaciones (id_intento, puntos_obtenidos, puntos_totales, porcentaje, nota)
  VALUES (p_id_intento, v_obtenidos, v_totales,
          ROUND(v_obtenidos / v_totales * 100, 2),
          ROUND(v_obtenidos / v_totales * 10, 2));

  -- 6) El intento pasa a corregido.
  UPDATE intentos
  SET estado = 'corregido', fecha_entrega = COALESCE(fecha_entrega, NOW())
  WHERE id_intento = p_id_intento;
END$$

DELIMITER ;
