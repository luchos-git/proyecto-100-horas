// Crea una cuenta de administrador (no existe registro público para administradores).
//   npm run crear-admin -- correo@dominio.com MiClave123 "Nombre" "Apellido"
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { explicarErrorConexion } from '../config/errorConexion.js';

process.env.SIN_COMPROBAR_BD = '1';
const { default: pool } = await import('../config/conexion.js');
const { emailValido, contrasenia } = await import('../config/utiles.js');

const [email, clave, nombre = 'Administrador', apellido = 'Escuela'] = process.argv.slice(2);
try {
  if (!email || !emailValido.test(email) || !clave) {
    throw new Error('Uso: npm run crear-admin -- correo@dominio.com Clave123 "Nombre" "Apellido"');
  }
  contrasenia(clave);
  const hash = await bcrypt.hash(clave, 10);
  await pool.query(
    "INSERT INTO usuarios (nombre, apellido, email, password_hash, rol) VALUES (?, ?, ?, ?, 'administrador')",
    [nombre, apellido, email.trim().toLowerCase(), hash]
  );
  console.log(`Administrador creado: ${email}`);
} catch (error) {
  console.error(error.code === 'ER_DUP_ENTRY' ? 'Ya existe una cuenta con ese correo' : explicarErrorConexion(error, pool.pool.config.connectionConfig));
  process.exitCode = 1;
} finally {
  await pool.end();
}
