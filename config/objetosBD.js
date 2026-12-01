// Comprueba qué objetos avanzados de la base (procedimiento y triggers) están instalados.
// En algunas bases administradas (por ejemplo MySQL 8 con registro binario, como puede pasar en
// Clever Cloud) el usuario no tiene permiso para crear triggers. En ese caso el sistema sigue
// funcionando: el servidor hace la misma tarea desde Node.js (ver services/correccion.js y
// routes/resultados.js). Esta comprobación avisa en el registro del servidor qué falta.

export const PROCEDIMIENTOS = ['corregir_intento'];
export const TRIGGERS = [
  'trg_calificaciones_auditoria',
  'trg_respuestas_validar_alta',
  'trg_respuestas_validar_cambio',
  'trg_respuestas_bloquear_baja'
];

// Devuelve true si el trigger existe en la base actual.
export const existeTrigger = async (conexion, nombre) => {
  const [[fila]] = await conexion.query(
    'SELECT COUNT(*) AS n FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = ?',
    [nombre]
  );
  return fila.n > 0;
};

// Lista lo que falta. Se usa al arrancar el servidor y al terminar la instalación.
export const objetosFaltantes = async (conexion) => {
  const [rutinas] = await conexion.query(
    "SELECT ROUTINE_NAME AS nombre FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE() AND ROUTINE_TYPE = 'PROCEDURE'"
  );
  const [triggers] = await conexion.query(
    'SELECT TRIGGER_NAME AS nombre FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()'
  );
  const hayRutina = new Set(rutinas.map((r) => r.nombre));
  const hayTrigger = new Set(triggers.map((t) => t.nombre));
  return {
    procedimientos: PROCEDIMIENTOS.filter((n) => !hayRutina.has(n)),
    triggers: TRIGGERS.filter((n) => !hayTrigger.has(n))
  };
};

export const explicarFaltantes = ({ procedimientos, triggers }) => {
  const lineas = [];
  if (procedimientos.length) {
    lineas.push(`Falta el procedimiento ${procedimientos.join(', ')}: la corrección la hace el servidor (mismo cálculo, misma transacción).`);
  }
  if (triggers.length) {
    lineas.push(`Faltan ${triggers.length} trigger(s): ${triggers.join(', ')}.`);
    if (triggers.includes('trg_calificaciones_auditoria')) lineas.push('  La auditoría de notas la registra el servidor.');
    if (triggers.some((t) => t.startsWith('trg_respuestas'))) lineas.push('  Las respuestas las sigue protegiendo el servidor (era la segunda barrera).');
  }
  return lineas;
};
