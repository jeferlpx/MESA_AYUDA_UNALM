import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticateJWT } from '../middlewares/auth.middleware';
import { loginRateLimiter, loginIpRateLimiter, registerRateLimiter, createRateLimiter } from '../middlewares/security.middleware';

const checkUserRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Demasiadas consultas de validación. Intente nuevamente en un minuto.',
});

const router = Router();

router.post('/login', loginIpRateLimiter, loginRateLimiter, AuthController.login);
router.post('/ldap-login', loginIpRateLimiter, loginRateLimiter, AuthController.ldapLogin);
router.get('/ldap-status', AuthController.ldapStatus);
router.get('/check-user', checkUserRateLimiter, AuthController.checkUserExists);
router.post('/register', registerRateLimiter, AuthController.register);
router.get('/registro-challenge', AuthController.getRegistroChallenge);
router.post('/solicitar-cuenta', registerRateLimiter, AuthController.solicitarCuenta);
router.get('/me', authenticateJWT, AuthController.me);
router.post('/logout', authenticateJWT, AuthController.logout);
router.post('/complete-first-login', authenticateJWT, AuthController.completeFirstLogin);

export default router;
