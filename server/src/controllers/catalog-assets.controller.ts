import fs from 'fs';
import path from 'path';
import { Response } from 'express';
import { env } from '../config/env';
import { ConfigModel } from '../models/config.model';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';

export const CATALOG_ASSETS_ROOT = path.join(env.UPLOAD_DIR, 'catalog-assets');
export const CATALOG_ICONS_DIR = path.join(CATALOG_ASSETS_ROOT, 'icons');
export const CATALOG_BANNERS_DIR = path.join(CATALOG_ASSETS_ROOT, 'banners');

function ensureCatalogDirs() {
  for (const dir of [CATALOG_ASSETS_ROOT, CATALOG_ICONS_DIR, CATALOG_BANNERS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function sanitizeBaseName(originalName: string): string {
  const base = path.parse(originalName || 'icon').name;
  const cleaned = base
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'icono';
}

function sanitizeSvgContent(svgRaw: string): string {
  let clean = svgRaw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
  if (!/<svg[\s>]/i.test(clean)) {
    throw new Error('El archivo SVG no es válido');
  }
  return clean;
}

function wrapRasterAsSvg(buffer: Buffer, mimeType: string, label: string): string {
  const b64 = buffer.toString('base64');
  const safeLabel = label.replace(/[<>&"']/g, '');
  const clipId = `clip_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 96 96" width="96" height="96" role="img" aria-label="${safeLabel}">
  <defs>
    <clipPath id="${clipId}">
      <rect x="0" y="0" width="96" height="96" rx="20" ry="20" />
    </clipPath>
  </defs>
  <image href="data:${mimeType};base64,${b64}" width="96" height="96" preserveAspectRatio="xMidYMid meet" clip-path="url(#${clipId})" />
</svg>
`;
}

export class CatalogAssetsController {
  static async listIcons(_req: AuthenticatedRequest, res: Response) {
    try {
      ensureCatalogDirs();
      const files = fs
        .readdirSync(CATALOG_ICONS_DIR)
        .filter((f) => /\.(svg|png|jpg|jpeg|webp)$/i.test(f) && !f.startsWith('.'))
        .map((fileName) => {
          const full = path.join(CATALOG_ICONS_DIR, fileName);
          const stat = fs.statSync(full);
          return {
            fileName,
            url: `/api/catalog-assets/icons/${encodeURIComponent(fileName)}`,
            sizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString(),
            isSvg: fileName.toLowerCase().endsWith('.svg'),
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      return res.json({ success: true, data: files });
    } catch (error: any) {
      console.error('[CatalogAssetsController.listIcons]', error);
      return res.status(500).json({ success: false, message: 'Error al listar iconos personalizados' });
    }
  }

  static async uploadIcon(req: AuthenticatedRequest, res: Response) {
    try {
      ensureCatalogDirs();
      const file = req.file;
      if (!file) {
        return res.status(400).json({ success: false, message: 'Debe seleccionar un archivo PNG, JPG, WEBP o SVG' });
      }

      const allowedMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
      const ext = path.extname(file.originalname || '').toLowerCase();
      const mime = (file.mimetype || '').toLowerCase();
      if (!allowedMimes.includes(mime) && !['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)) {
        return res.status(400).json({
          success: false,
          message: 'Formato no permitido. Use PNG, JPG, WEBP o SVG.',
        });
      }

      const safeBase = sanitizeBaseName(file.originalname);
      const outName = `${safeBase}-${Date.now()}.svg`;
      const outPath = path.join(CATALOG_ICONS_DIR, outName);

      let svgContent = '';
      let convertedFromRaster = false;

      if (mime === 'image/svg+xml' || ext === '.svg') {
        svgContent = sanitizeSvgContent(file.buffer.toString('utf8'));
      } else {
        const normalizedMime =
          mime === 'image/jpg' || ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/png';
        svgContent = wrapRasterAsSvg(file.buffer, normalizedMime, safeBase);
        convertedFromRaster = true;
      }

      fs.writeFileSync(outPath, svgContent, 'utf8');

      return res.status(201).json({
        success: true,
        message: convertedFromRaster
          ? 'Imagen convertida a icono SVG y guardada en FileServer (catalog-assets/icons).'
          : 'Icono SVG guardado correctamente en FileServer (catalog-assets/icons).',
        data: {
          fileName: outName,
          url: `/api/catalog-assets/icons/${encodeURIComponent(outName)}`,
          convertedFromRaster,
        },
      });
    } catch (error: any) {
      console.error('[CatalogAssetsController.uploadIcon]', error);
      return res.status(400).json({ success: false, message: error?.message || 'Error al procesar el icono' });
    }
  }

  static async deleteIcon(req: AuthenticatedRequest, res: Response) {
    try {
      ensureCatalogDirs();
      const rawName = String(req.params.filename || '');
      const safeName = path.basename(decodeURIComponent(rawName));
      if (!safeName || safeName !== rawName || !/\.(svg|png|jpg|jpeg|webp)$/i.test(safeName)) {
        return res.status(400).json({ success: false, message: 'Nombre de archivo inválido' });
      }
      const target = path.join(CATALOG_ICONS_DIR, safeName);
      if (!fs.existsSync(target)) {
        return res.status(404).json({ success: false, message: 'Icono no encontrado' });
      }
      fs.unlinkSync(target);
      return res.json({ success: true, message: 'Icono eliminado del FileServer' });
    } catch (error: any) {
      console.error('[CatalogAssetsController.deleteIcon]', error);
      return res.status(500).json({ success: false, message: 'Error al eliminar icono' });
    }
  }

  static async getBannerConfig(_req: AuthenticatedRequest, res: Response) {
    try {
      const cfg = await ConfigModel.getAll();
      return res.json({
        success: true,
        data: {
          mode: cfg.catalog_banner_mode === 'image' ? 'image' : 'gradient',
          gradient: cfg.catalog_banner_gradient || 'unalm-modern',
          imageUrl: cfg.catalog_banner_image || '',
          overlayOpacity: Number(cfg.catalog_banner_overlay || 55),
        },
      });
    } catch (error: any) {
      console.error('[CatalogAssetsController.getBannerConfig]', error);
      return res.status(500).json({ success: false, message: 'Error al consultar configuración del banner' });
    }
  }

  static async updateBannerConfig(req: AuthenticatedRequest, res: Response) {
    try {
      const mode = req.body?.mode === 'image' ? 'image' : 'gradient';
      const gradient = String(req.body?.gradient || 'unalm-modern').slice(0, 60);
      const imageUrl = req.body?.imageUrl !== undefined ? String(req.body.imageUrl || '').slice(0, 300) : undefined;
      const overlayRaw = Number(req.body?.overlayOpacity ?? 55);
      const overlayOpacity = Number.isFinite(overlayRaw) ? Math.min(85, Math.max(15, Math.round(overlayRaw))) : 55;

      await ConfigModel.set('catalog_banner_mode', mode, 'Modo de fondo del banner del catálogo (gradient o image)');
      await ConfigModel.set('catalog_banner_gradient', gradient, 'Estilo de degradado del banner del catálogo');
      await ConfigModel.set('catalog_banner_overlay', String(overlayOpacity), 'Opacidad de capa oscura sobre imagen del banner (%)');
      if (imageUrl !== undefined) {
        await ConfigModel.set('catalog_banner_image', imageUrl, 'URL de imagen de fondo del banner del catálogo');
      }

      return res.json({
        success: true,
        message: 'Estilo del banner actualizado correctamente',
        data: { mode, gradient, imageUrl, overlayOpacity },
      });
    } catch (error: any) {
      console.error('[CatalogAssetsController.updateBannerConfig]', error);
      return res.status(500).json({ success: false, message: 'Error al guardar configuración del banner' });
    }
  }

  static async uploadBannerImage(req: AuthenticatedRequest, res: Response) {
    try {
      ensureCatalogDirs();
      const file = req.file;
      if (!file) {
        return res.status(400).json({ success: false, message: 'Debe seleccionar una imagen PNG, JPG o WEBP' });
      }
      const extRaw = path.extname(file.originalname || '').toLowerCase();
      const mime = (file.mimetype || '').toLowerCase();
      let ext = '.jpg';
      if (mime === 'image/png' || extRaw === '.png') ext = '.png';
      else if (mime === 'image/webp' || extRaw === '.webp') ext = '.webp';
      else if (mime === 'image/jpeg' || mime === 'image/jpg' || extRaw === '.jpg' || extRaw === '.jpeg') ext = '.jpg';
      else {
        return res.status(400).json({ success: false, message: 'Formato de banner no permitido. Use PNG, JPG o WEBP.' });
      }

      const safeBase = sanitizeBaseName(file.originalname);
      const outName = `banner-${safeBase}-${Date.now()}${ext}`;
      const outPath = path.join(CATALOG_BANNERS_DIR, outName);
      fs.writeFileSync(outPath, file.buffer);

      const url = `/api/catalog-assets/banners/${encodeURIComponent(outName)}`;
      await ConfigModel.set('catalog_banner_image', url, 'URL de imagen de fondo del banner del catálogo');
      await ConfigModel.set('catalog_banner_mode', 'image', 'Modo de fondo del banner del catálogo (gradient o image)');

      return res.status(201).json({
        success: true,
        message: 'Imagen de fondo del banner subida y activada correctamente',
        data: { fileName: outName, url, mode: 'image' },
      });
    } catch (error: any) {
      console.error('[CatalogAssetsController.uploadBannerImage]', error);
      return res.status(500).json({ success: false, message: 'Error al subir imagen del banner' });
    }
  }
}
