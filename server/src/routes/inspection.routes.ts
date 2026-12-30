import { Router } from 'express';
import { InspectionController } from '../controllers/inspection.controller';
import { authenticateJWT, authorizeRoles } from '../middlewares/auth.middleware';

const router = Router();

const READ_ROLES = ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA_SG', 'TECNICO_SG', 'ESTADISTICA'] as const;
const WRITE_ROLES = ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA_SG', 'TECNICO_SG'] as const;

router.use(authenticateJWT);

router.get('/', authorizeRoles(...READ_ROLES), InspectionController.listInspections);
router.get('/:id', authorizeRoles(...READ_ROLES), InspectionController.getInspectionDetail);
router.post('/:id/generate-tickets', authorizeRoles(...WRITE_ROLES), InspectionController.generateTicketsForInspection);
router.post('/findings/:findingId/create-ticket', authorizeRoles(...WRITE_ROLES), InspectionController.createTicketForFinding);
router.post('/generate-all-critical', authorizeRoles(...WRITE_ROLES), InspectionController.generateAllCriticalTickets);

export default router;
