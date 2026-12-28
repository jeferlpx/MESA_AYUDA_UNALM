import { Router } from 'express';
import { EettController } from '../controllers/eett.controller';
import { authenticateJWT, authorizeRoles } from '../middlewares/auth.middleware';
import { uploadMiddleware, validateUploadedFilesMiddleware } from '../middlewares/upload.middleware';

const router = Router();

// Verificación pública ligera mediante código QR impreso en el Anexo N° 02
router.get('/verify-public/:code', EettController.verifyPublicByQr);
router.get('/signer-agent/download', EettController.downloadWindowsSignerAgent);

router.use(authenticateJWT);

// Configuración, permisos granulares y cron nocturno en tiempo real
router.get('/config', EettController.getConfig);
router.put('/config', authorizeRoles('ADMIN'), EettController.updateConfig);
router.get('/access-control', authorizeRoles('ADMIN'), EettController.getAccessControl);
router.put('/access-control/roles', authorizeRoles('ADMIN'), EettController.updateRolesAccess);
router.get('/access-control/users/search', authorizeRoles('ADMIN'), EettController.searchAccessUsers);
router.post('/access-control/users', authorizeRoles('ADMIN'), EettController.upsertUserAccess);
router.delete('/access-control/users/:usuarioId', authorizeRoles('ADMIN'), EettController.deleteUserAccess);
router.post('/test-connection', authorizeRoles('ADMIN'), EettController.testGeminiConnection);

// Base de Conocimiento Interna y Plantillas Parametrizables
router.get('/plantillas', EettController.listPlantillas);
router.post('/plantillas', authorizeRoles('ADMIN'), EettController.createPlantilla);
router.put('/plantillas/:id', authorizeRoles('ADMIN'), EettController.updatePlantilla);
router.delete('/plantillas/:id', authorizeRoles('ADMIN'), EettController.deletePlantilla);

// Generación inteligente con Gemini IA y caché local
router.post('/generate', EettController.generateDraft);

// Mantenimiento completo de Catálogo Curado y Caché Local (CRUD + Renovación IA + Cron Manual)
router.get('/cache', EettController.listCache);
router.post('/cache', authorizeRoles('ADMIN'), EettController.createManualCacheItem);
router.post('/cache/run-auto-refresh', authorizeRoles('ADMIN'), EettController.runAutoRefreshNow);
router.put('/cache/:id', authorizeRoles('ADMIN'), EettController.updateCacheItem);
router.post('/cache/:id/refresh', authorizeRoles('ADMIN'), EettController.refreshCacheItem);
router.delete('/cache/expired', authorizeRoles('ADMIN'), EettController.purgeExpiredCache);
router.delete('/cache/:id', authorizeRoles('ADMIN'), EettController.deleteCacheItem);

// Bandeja, Validación OTIC (CRUD Admin) y Firma Digital V°B° (PDF firmado / Certificado PC / Token)
router.get('/solicitudes', EettController.listSolicitudes);
router.post('/solicitudes', EettController.createSolicitud);
router.put('/solicitudes/:id', EettController.updateAndValidateSolicitud);
router.delete('/solicitudes/:id', authorizeRoles('ADMIN'), EettController.deleteSolicitud);
router.post(
  '/solicitudes/:id/digital-sign',
  uploadMiddleware.single('signedPdf'),
  validateUploadedFilesMiddleware(),
  EettController.uploadSignedPdf
);
router.post('/solicitudes/:id/browser-sign', EettController.signFromBrowser);
router.get('/solicitudes/:id/signed-pdf', EettController.downloadSignedPdf);
router.get('/solicitudes/:id/official-pdf', EettController.downloadOfficialPdf);
router.post('/official-pdf-preview', EettController.previewOfficialPdf);

export default router;
