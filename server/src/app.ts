// Fijar zona horaria institucional Perú (-05:00) antes de inicializar módulos de fechas/cron
process.env.TZ = process.env.TZ || 'America/Lima';

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { env } from './config/env';
import { checkDatabaseConnection } from './config/db';
import { errorHandler } from './middlewares/error.middleware';
import { apiRateLimiter, sanitizeInputMiddleware } from './middlewares/security.middleware';

import authRoutes from './routes/auth.routes';
import userRoutes from './routes/user.routes';
import catalogRoutes from './routes/catalog.routes';
import ticketRoutes from './routes/ticket.routes';
import adminRoutes from './routes/admin.routes';
import inspectionRoutes from './routes/inspection.routes';
import materialRoutes from './routes/material.routes';
import dependenciaRoutes from './routes/dependencia.routes';
import eettRoutes from './routes/eett.routes';
import { EettSchedulerService } from './services/eett-scheduler.service';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Middlewares de seguridad y parsing
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'", 'http://127.0.0.1:48596', 'http://localhost:48596'],
      frameSrc: ["'self'", 'blob:'],
      objectSrc: ["'self'", 'blob:'],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

app.use(cors({
  origin: env.ALLOWED_ORIGIN === '*' ? true : env.ALLOWED_ORIGIN,
  credentials: true,
}));

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(sanitizeInputMiddleware);

// Bloquear ejecución de archivos activos o SVG en rutas de uploads y forzar sandbox/descarga segura
const safeUploadStaticGuard = (req: Request, res: Response, next: NextFunction) => {
  const reqPath = req.path.toLowerCase();
  if (/\.(svg|html|htm|xhtml|js|mjs|php|sh|exe|bat|cmd|xml)$/i.test(reqPath)) {
    return res.status(403).json({
      success: false,
      message: 'Acceso denegado a este tipo de archivo por política de seguridad.',
    });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  if (!/\.(jpg|jpeg|jfif|png|webp|gif)$/i.test(reqPath)) {
    res.setHeader('Content-Disposition', 'attachment');
  }
  next();
};

const staticUploadOptions = {
  dotfiles: 'deny' as const,
  index: false,
};

// Servir estáticamente archivos adjuntos subidos
app.use('/uploads', safeUploadStaticGuard, express.static(env.UPLOAD_DIR, staticUploadOptions));
app.use('/app/uploads', safeUploadStaticGuard, express.static(env.UPLOAD_DIR, staticUploadOptions));
app.use('/pruebas1/david/mesa_ayuda/uploads', safeUploadStaticGuard, express.static(env.UPLOAD_DIR, staticUploadOptions));

// Carpeta separada para iconos SVG y banners del Catálogo (solo subidos por Admin/Supervisor)
const catalogAssetsGuard = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const reqPath = req.path.toLowerCase();
  if (!/\.(svg|png|jpg|jpeg|webp)$/i.test(reqPath)) {
    return res.status(403).json({ success: false, message: 'Formato no permitido en catalog-assets.' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");
  res.setHeader('Cache-Control', 'public, max-age=86400');
  next();
};
const catalogAssetsDir = path.join(env.UPLOAD_DIR, 'catalog-assets');
app.use('/api/catalog-assets', catalogAssetsGuard, express.static(catalogAssetsDir, staticUploadOptions));
app.use('/catalog-assets', catalogAssetsGuard, express.static(catalogAssetsDir, staticUploadOptions));
app.use('/pruebas1/david/mesa_ayuda/api/catalog-assets', catalogAssetsGuard, express.static(catalogAssetsDir, staticUploadOptions));

// Servir estáticamente manuales y video tutoriales
const manualDir = path.join(__dirname, '../../manual');
app.use('/manual', express.static(manualDir, { dotfiles: 'deny' }));
app.use('/pruebas1/david/mesa_ayuda/manual', express.static(manualDir, { dotfiles: 'deny' }));

// Endpoint de Health check
app.get('/health', (_req, res) => {
  res.json({
    status: 'UP',
    system: 'Mesa de Ayuda OTIC UNALM',
    timestamp: new Date().toISOString(),
  });
});

// Rutas de API REST (Soporta /api y la ruta de subdirectorio /pruebas1/david/mesa_ayuda/api)
const mountRoutes = (prefix: string) => {
  app.use(prefix, apiRateLimiter);
  app.use(`${prefix}/auth`, authRoutes);
  app.use(`${prefix}/users`, userRoutes);
  app.use(`${prefix}/catalog`, catalogRoutes);
  app.use(`${prefix}/tickets`, ticketRoutes);
  app.use(`${prefix}/admin`, adminRoutes);
  app.use(`${prefix}/inspections`, inspectionRoutes);
  app.use(`${prefix}/materials`, materialRoutes);
  app.use(`${prefix}/dependencias`, dependenciaRoutes);
  app.use(`${prefix}/eett`, eettRoutes);
};

mountRoutes(env.API_PREFIX); // /api
mountRoutes('/pruebas1/david/mesa_ayuda/api'); // Subdirectorio institucional

// Servir la aplicación React desde el mismo servidor Express
const clientDist = path.join(__dirname, '../../client/dist');
app.use(express.static(clientDist));
app.use('/pruebas1/david/mesa_ayuda', express.static(clientDist));

// Handling de errores globales
app.use(errorHandler);

// Iniciar servidor
const PORT = parseInt(env.PORT, 10);

app.listen(PORT, async () => {
  console.log(`=============================================================`);
  console.log(` MESA DE AYUDA IN-HOUSE OTIC UNALM`);
  console.log(` Servidor ejecutándose en el puerto: ${PORT}`);
  console.log(` Rango API Prefix: ${env.API_PREFIX}`);
  console.log(` Directiva Uploads: ${env.UPLOAD_DIR}`);
  console.log(`=============================================================`);

  await checkDatabaseConnection();
  EettSchedulerService.start();
});

export default app;
