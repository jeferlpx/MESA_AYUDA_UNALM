import { Router } from 'express';
import multer from 'multer';
import { CatalogController } from '../controllers/catalog.controller';
import { CatalogAssetsController } from '../controllers/catalog-assets.controller';
import { authenticateJWT, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();
const catalogUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(authenticateJWT);

// Banner & iconos personalizados del catálogo (almacenados aparte en uploads/catalog-assets/)
router.get('/banner-config', CatalogAssetsController.getBannerConfig);
router.put('/banner-config', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'), CatalogAssetsController.updateBannerConfig);
router.post('/assets/banner', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'), catalogUpload.single('file'), CatalogAssetsController.uploadBannerImage);
router.get('/assets/icons', CatalogAssetsController.listIcons);
router.post('/assets/icons', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'), catalogUpload.single('file'), CatalogAssetsController.uploadIcon);
router.delete('/assets/icons/:filename', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'), CatalogAssetsController.deleteIcon);

router.get('/categories', CatalogController.getCategories);
router.get('/categories/all', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'ESTADISTICA'), CatalogController.getAllCategoriesAdmin);
router.put('/categories/reorder', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'), CatalogController.reorderCategories);
router.post('/categories', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'), CatalogController.createCategory);
router.put('/categories/:id', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'), CatalogController.updateCategory);
router.delete('/categories/:id', authorizeRoles('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'), CatalogController.deleteCategory);

export default router;

