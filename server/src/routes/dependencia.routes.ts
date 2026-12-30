import { Router } from 'express';
import { DependenciaController } from '../controllers/dependencia.controller';
import { authenticateJWT, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

// Público: listado activo para registro de cuentas AD, perfiles, etc.
router.get('/', DependenciaController.getPublicDependencias);

// Lectura para ADMIN y ESTADISTICA; CRUD exclusivo para Administrador General (ADMIN)
router.get('/admin', authenticateJWT, authorizeRoles('ADMIN', 'ESTADISTICA'), DependenciaController.getAllAdmin);
router.post('/', authenticateJWT, authorizeRoles('ADMIN'), DependenciaController.createDependencia);
router.put('/:id', authenticateJWT, authorizeRoles('ADMIN'), DependenciaController.updateDependencia);
router.delete('/:id', authenticateJWT, authorizeRoles('ADMIN'), DependenciaController.deleteDependencia);

export default router;
