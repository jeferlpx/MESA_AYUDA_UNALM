import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticateJWT } from '../middlewares/auth.middleware';
import { loginRateLimiter, registerRateLimiter } from '../middlewares/security.middleware';

const router = Router();

router.post('/login', loginRateLimiter, AuthController.login);
router.post('/ldap-login', loginRateLimiter, AuthController.ldapLogin);
router.get('/ldap-status', AuthController.ldapStatus);
router.post('/register', registerRateLimiter, AuthController.register);
router.post('/solicitar-cuenta', registerRateLimiter, AuthController.solicitarCuenta);
router.get('/me', authenticateJWT, AuthController.me);
router.post('/complete-first-login', authenticateJWT, AuthController.completeFirstLogin);

export default router;
