// Explica en castellano por qué no se pudo conectar a MySQL (lo usan los scripts y el servidor).
export const explicarErrorConexion = (error, { host, port, user, database } = {}) => {
  const donde = `${host}:${port}`;
  switch (error?.code) {
    case 'ECONNREFUSED':
      return `No hay ningún MySQL escuchando en ${donde}.\n` +
        '  - Si es XAMPP: abrí el panel de XAMPP y tocá Start en MySQL (tiene que quedar en verde).\n' +
        '  - Si MySQL ya está en verde, fijate en el panel qué puerto usa (columna Port) y ponelo en MYSQL_ADDON_PORT del .env.';
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `No se encontró el servidor "${host}". Revisá MYSQL_ADDON_HOST en el .env (y tu conexión a internet si es Clever Cloud).`;
    case 'ETIMEDOUT':
      return `El servidor ${donde} no respondió a tiempo. Revisá el host, el puerto y tu conexión a internet.`;
    case 'ER_ACCESS_DENIED_ERROR':
      return `MySQL rechazó el usuario "${user}" o su contraseña. Revisá MYSQL_ADDON_USER y MYSQL_ADDON_PASSWORD en el .env (en XAMPP: root y contraseña vacía).`;
    case 'ER_BAD_DB_ERROR':
      return `La base "${database}" no existe. Corré npm run db:instalar.`;
    default:
      return error?.sqlMessage || error?.message || String(error?.code || error);
  }
};
