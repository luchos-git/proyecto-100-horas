import pool, { transaccion } from '../config/conexion.js';

// Error con la misma forma que un SIGNAL SQLSTATE '45000' de MySQL, así lo maneja igual manejarErrores.
const errorComoSignal = (mensaje) => Object.assign(new Error(mensaje), { sqlState: '45000', sqlMessage: mensaje, code: 'ER_SIGNAL_EXCEPTION' });

// Respaldo del procedimiento corregir_intento, para bases donde no se pudo instalar.
// Hace exactamente lo mismo y los cálculos los sigue haciendo MySQL con DECIMAL (mismo redondeo).
// Tiene que llamarse DENTRO de una transacción.
export const corregirEnServidor = async (conexion, idIntento) => {
  // 1) Fila del intento bloqueada.
  const [[intento]] = await conexion.query('SELECT estado, id_cuestionario FROM intentos WHERE id_intento = ? FOR UPDATE', [idIntento]);
  if (!intento) throw errorComoSignal('El intento no existe');

  // 2) No corregir dos veces.
  const [[ya]] = await conexion.query('SELECT COUNT(*) AS n FROM calificaciones WHERE id_intento = ?', [idIntento]);
  if (intento.estado === 'corregido' || ya.n > 0) throw errorComoSignal('Este intento ya fue corregido');

  // 3) Puntos posibles.
  const [[{ totales }]] = await conexion.query(
    'SELECT COALESCE(SUM(puntaje), 0) AS totales FROM preguntas WHERE id_cuestionario = ?', [intento.id_cuestionario]
  );
  if (!(Number(totales) > 0)) throw errorComoSignal('El cuestionario no tiene preguntas con puntaje');

  // 4) y 5) Puntos obtenidos y calificación, calculados en una sola sentencia SQL.
  await conexion.query(
    `INSERT INTO calificaciones (id_intento, puntos_obtenidos, puntos_totales, porcentaje, nota)
     SELECT ?, t.obtenidos, t.totales, ROUND(t.obtenidos / t.totales * 100, 2), ROUND(t.obtenidos / t.totales * 10, 2)
     FROM (
       SELECT
         (SELECT COALESCE(SUM(p.puntaje), 0)
            FROM respuestas r
            INNER JOIN opciones o  ON o.id_opcion = r.id_opcion AND o.id_pregunta = r.id_pregunta AND o.es_correcta = 1
            INNER JOIN preguntas p ON p.id_pregunta = r.id_pregunta
            WHERE r.id_intento = ? AND p.id_cuestionario = ?) AS obtenidos,
         (SELECT COALESCE(SUM(puntaje), 0) FROM preguntas WHERE id_cuestionario = ?) AS totales
     ) t`,
    [idIntento, idIntento, intento.id_cuestionario, intento.id_cuestionario]
  );

  // 6) El intento pasa a corregido.
  await conexion.query(
    "UPDATE intentos SET estado = 'corregido', fecha_entrega = COALESCE(fecha_entrega, NOW()) WHERE id_intento = ?", [idIntento]
  );
};

// Entrega un intento y lo corrige con el procedimiento almacenado.
// Tiene que llamarse DENTRO de una transacción (conexion viene de transaccion()).
export const entregarIntento = async (conexion, idIntento) => {
  // Primero lo marcamos como entregado: desde acá nadie puede cambiar respuestas.
  await conexion.query(
    "UPDATE intentos SET estado = 'entregado', fecha_entrega = NOW() WHERE id_intento = ? AND estado = 'en_curso'",
    [idIntento]
  );
  // El procedimiento suma los puntos con las opciones correctas de MySQL y guarda la calificación.
  // Si la base no lo tiene (no se pudo instalar por permisos), el servidor hace lo mismo.
  try {
    await conexion.query('CALL corregir_intento(?)', [idIntento]);
  } catch (error) {
    if (error.code !== 'ER_SP_DOES_NOT_EXIST') throw error;
    await corregirEnServidor(conexion, idIntento);
  }
  const [filas] = await conexion.query(
    'SELECT id_calificacion, id_intento, puntos_obtenidos, puntos_totales, porcentaje, nota, fecha_correccion FROM calificaciones WHERE id_intento = ?',
    [idIntento]
  );
  return filas[0];
};

// Un intento "vence" cuando se acaba su duración, pasa la fecha de cierre o el docente cierra el cuestionario.
// Se usan 10 segundos de tolerancia para la demora de la red.
export const CONDICION_VENCIDO = `(
  (q.duracion_minutos IS NOT NULL AND DATE_ADD(i.fecha_inicio, INTERVAL (q.duracion_minutos * 60 + 10) SECOND) < NOW())
  OR (q.fecha_cierre IS NOT NULL AND q.fecha_cierre < NOW())
  OR q.estado = 'cerrado')`;

// Busca intentos en curso que ya vencieron y los entrega/corrige solos.
// filtro puede tener: idEstudiante, idCuestionario, idIntento.
export const autoEntregarVencidos = async (filtro = {}) => {
  const condiciones = ["i.estado = 'en_curso'", CONDICION_VENCIDO];
  const valores = [];
  if (filtro.idEstudiante) { condiciones.push('i.id_estudiante = ?'); valores.push(filtro.idEstudiante); }
  if (filtro.idCuestionario) { condiciones.push('i.id_cuestionario = ?'); valores.push(filtro.idCuestionario); }
  if (filtro.idIntento) { condiciones.push('i.id_intento = ?'); valores.push(filtro.idIntento); }

  const [vencidos] = await pool.query(
    `SELECT i.id_intento FROM intentos i
     INNER JOIN cuestionarios q ON q.id_cuestionario = i.id_cuestionario
     WHERE ${condiciones.join(' AND ')}`,
    valores
  );
  let corregidos = 0;
  for (const { id_intento } of vencidos) {
    await transaccion(async (conexion) => {
      // Volvemos a mirar con la fila bloqueada: otro pedido pudo haberlo entregado un instante antes.
      const [[intento]] = await conexion.query('SELECT estado FROM intentos WHERE id_intento = ? FOR UPDATE', [id_intento]);
      if (intento?.estado === 'en_curso') {
        await entregarIntento(conexion, id_intento);
        corregidos++;
      }
    });
  }
  return corregidos;
};
