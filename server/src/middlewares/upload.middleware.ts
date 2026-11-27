import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';

// Asegurar que el directorio de uploads existe
if (!fs.existsSync(env.UPLOAD_DIR)) {
  fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, env.UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = crypto.randomBytes(16).toString('hex');
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uniqueSuffix}${ext}`);
  },
});

// Mapa estricto extensión -> MIME types permitidos (SVG y formatos activos excluidos por seguridad XSS)
const EXT_TO_MIMES: Record<string, string[]> = {
  '.pdf': ['application/pdf'],
  '.jpg': ['image/jpeg', 'image/pjpeg'],
  '.jpeg': ['image/jpeg', 'image/pjpeg'],
  '.jfif': ['image/jpeg', 'image/pjpeg'],
  '.png': ['image/png'],
  '.webp': ['image/webp'],
  '.gif': ['image/gif'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.jfif', '.png', '.webp', '.gif']);
const allowedExtensions = Object.keys(EXT_TO_MIMES);

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: env.MAX_FILE_SIZE_BYTES, // 10MB por defecto
    files: 10,
    fieldSize: 2 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();

    const validMimesForExt = EXT_TO_MIMES[ext];
    if (validMimesForExt && validMimesForExt.includes(mime)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Tipo de archivo no permitido o extensión inconsistente. Formatos válidos: ${allowedExtensions.join(', ')}`
        )
      );
    }
  },
});

function verifyMagicBytes(filePath: string, ext: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const headerBuf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, headerBuf, 0, 16, 0);
    if (bytesRead < 4) return false;

    const hex = headerBuf.subarray(0, bytesRead).toString('hex').toLowerCase();

    let magicValid = false;
    switch (ext) {
      case '.jpg':
      case '.jpeg':
      case '.jfif':
        magicValid = hex.startsWith('ffd8ff');
        break;
      case '.png':
        magicValid = hex.startsWith('89504e470d0a1a0a');
        break;
      case '.gif':
        magicValid = hex.startsWith('47494638'); // GIF8
        break;
      case '.webp':
        magicValid =
          bytesRead >= 12 &&
          headerBuf.subarray(0, 4).toString('ascii') === 'RIFF' &&
          headerBuf.subarray(8, 12).toString('ascii') === 'WEBP';
        break;
      case '.pdf':
        magicValid = headerBuf.subarray(0, 4).toString('ascii') === '%PDF';
        break;
      case '.docx':
        magicValid = hex.startsWith('504b0304'); // PK.. ZIP container
        break;
      default:
        magicValid = false;
    }

    if (!magicValid) return false;

    // Bloquear payloads políglotas HTML/SVG/PHP dentro de imágenes
    if (IMAGE_EXTENSIONS.has(ext)) {
      const scanBuf = Buffer.alloc(4096);
      const scanRead = fs.readSync(fd, scanBuf, 0, 4096, 0);
      const headText = scanBuf.subarray(0, scanRead).toString('latin1').toLowerCase();
      if (
        headText.includes('<script') ||
        headText.includes('<svg') ||
        headText.includes('<?php') ||
        headText.includes('<html') ||
        headText.includes('<iframe')
      ) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

function cleanupUploadedFiles(files: Express.Multer.File[]) {
  for (const f of files) {
    if (f?.path && fs.existsSync(f.path)) {
      try {
        fs.unlinkSync(f.path);
      } catch {}
    }
  }
}

/**
 * Valida la firma binaria real (magic bytes) de los archivos subidos por multer.
 * Elimina inmediatamente cualquier archivo fraudulento o políglota.
 */
export function validateUploadedFilesMiddleware(options?: { imagesOnly?: boolean }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const files: Express.Multer.File[] = [];
    if (req.file) files.push(req.file);
    if (req.files && Array.isArray(req.files)) {
      for (const f of req.files) {
        if (!files.includes(f)) files.push(f);
      }
    }

    if (files.length === 0) {
      return next();
    }

    for (const f of files) {
      const ext = path.extname(f.originalname).toLowerCase();
      if (options?.imagesOnly && !IMAGE_EXTENSIONS.has(ext)) {
        cleanupUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: 'Solo se permiten archivos de imagen válidos (JPG, PNG, WEBP, GIF).',
        });
      }

      if (!verifyMagicBytes(f.path, ext)) {
        cleanupUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: `El archivo "${path.basename(f.originalname)}" fue rechazado porque su contenido real no coincide con el formato permitido.`,
        });
      }
    }

    return next();
  };
}
