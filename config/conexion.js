import mysql from 'mysql2/promise';

// Pool de conexiones reutilizables (mismo patrón que Kuekos).
// En Render se usan las variables MYSQL_ADDON_* de Clever Cloud.
// Si no existen, se usan las DB_* (o valores de XAMPP) para trabajar en la compu.
const zonaHoraria = process.env.ZONA_HORARIA || '-03:00';

export const configuracionBD = {
  host: process.env.MYSQL_ADDON_HOST || process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_ADDON_PORT || process.env.DB_PORT) || 3306,
  user: process.env.MYSQL_ADDON_USER || process.env.DB_USER || 'root',
  password: process.env.MYSQL_ADDON_PASSWORD ?? process.env.DB_PASSWORD ?? '',
  database: process.env.MYSQL_ADDON_DB || process.env.DB_NAME || 'escuela_jose_hernandez',
  charset: 'utf8mb4'
};

const pool = mysql.createPool({
  ...configuracionBD,

  // Las fechas llegan como texto 'AAAA-MM-DD HH:MM:SS' y los DECIMAL como números.
  dateStrings: true,
  decimalNumbers: true,

  // Limitamos las conexiones para no superar el máximo de Clever Cloud.
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 3,
  maxIdle: 2,
  idleTimeout: 10000,
  queueLimit: 0,
  enableKeepAlive: true
});

// Todas las conexiones usan la misma zona horaria, así NOW() da lo mismo en Render y en XAMPP.
pool.pool.on('connection', (conexion) => {
  conexion.query(`SET time_zone = '${zonaHoraria}'`);
});

// Ejecuta varias consultas como una sola unidad: si algo falla se hace ROLLBACK.
export const transaccion = async (trabajo) => {
  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const resultado = await trabajo(conexion);
    await conexion.commit();
    return resultado;
  } catch (error) {
    await conexion.rollback();
    throw error;
  } finally {
    conexion.release();
  }
};

// Comprobamos la conexión al iniciar el servidor.
if (!process.env.SIN_COMPROBAR_BD) {
  pool.getConnection()
    .then(async (c) => {
      console.log('Conexión a la base de datos establecida :3');
      try {
        const { objetosFaltantes, explicarFaltantes } = await import('./objetosBD.js');
        for (const linea of explicarFaltantes(await objetosFaltantes(c))) console.warn(`[base de datos] ${linea}`);
      } catch (error) {
        console.warn('[base de datos] No se pudo revisar el procedimiento y los triggers:', error.message);
      } finally {
        c.release();
      }
    })
    .catch(async (error) => {
      const { explicarErrorConexion } = await import('./errorConexion.js');
      console.error('Error al conectar a la base de datos:', explicarErrorConexion(error, configuracionBD));
    });
}

export default pool;
