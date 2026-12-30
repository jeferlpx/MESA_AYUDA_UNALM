import { Router, Request, Response, NextFunction } from 'express';
import { AdminController } from '../controllers/admin.controller';
import { FileServerController } from '../controllers/fileserver.controller';
import { authenticateJWT, authorizeRoles } from '../middlewares/auth.middleware';
import { uploadMiddleware, validateUploadedFilesMiddleware } from '../middlewares/upload.middleware';

const router = Router();

router.use(authenticateJWT);

router.get(
  '/dashboard',
  authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA', 'MESA_AYUDA_SG', 'ESTADISTICA'),
  AdminController.getDashboard
);

router.get(
  '/audit-logs',
  authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'ESTADISTICA'),
  AdminController.getAuditLogs
);
router.get(
  '/audit-logs/:id/trace',
  authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'ESTADISTICA'),
  AdminController.getAuditLogTrace
);
router.get(
  '/online-users',
  authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'ESTADISTICA'),
  AdminController.getOnlineUsers
);

router.get('/security-alerts', authorizeRoles('ADMIN'), AdminController.getSecurityAlerts);
router.get('/security-alerts/trace', authorizeRoles('ADMIN'), AdminController.getSecurityIncidentTrace);
router.post('/security-alerts/unlock', authorizeRoles('ADMIN'), AdminController.unlockSecurityKey);

router.get(
  '/config',
  authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'ESTADISTICA'),
  AdminController.getConfig
);

router.post(
  '/config',
  authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'),
  AdminController.updateConfig
);

router.get(
  '/ad-requests',
  authorizeRoles('ADMIN', 'SUPERVISOR', 'ESTADISTICA'),
  AdminController.getADRequests
);

router.patch(
  '/ad-requests/:id/status',
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  AdminController.updateADRequestStatus
);

router.post(
  '/ad-requests/:id/resend',
  authorizeRoles('ADMIN', 'SUPERVISOR'),
  AdminController.resendADRequest
);

// Explorador FileServer estilo Windows con CRUD + Telemetría de espacio (Exclusivo Admin General)
const handleFileServerUpload = (req: Request, res: Response, next: NextFunction) => {
  uploadMiddleware.any()(req, res, (err: any) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message || 'Error al subir archivo' });
    }
    validateUploadedFilesMiddleware()(req, res, next);
  });
};

router.get('/fileserver/list', authorizeRoles('ADMIN'), FileServerController.listDirectory);
router.post('/fileserver/folder', authorizeRoles('ADMIN'), FileServerController.createFolder);
router.post('/fileserver/upload', authorizeRoles('ADMIN'), handleFileServerUpload, FileServerController.uploadFiles);
router.get('/fileserver/download', authorizeRoles('ADMIN'), FileServerController.downloadOrPreviewFile);
router.put('/fileserver/rename', authorizeRoles('ADMIN'), FileServerController.renameItem);
router.delete('/fileserver/item', authorizeRoles('ADMIN'), FileServerController.deleteItem);

export default router;
