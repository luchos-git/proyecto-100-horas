// Deja pasar solo a los roles indicados. Se usa después de autenticar.
// Ejemplo: router.post('/', autenticar, soloRoles('docente'), ...)
export const soloRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.usuario.rol)) {
    return res.status(403).json({ error: 'No tenés permiso para hacer esto' });
  }
  next();
};
