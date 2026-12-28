import fs from 'fs';
import path from 'path';
import { Response } from 'express';
import { env } from '../config/env';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';

function getRootDir(): string {
  const root = path.resolve(env.UPLOAD_DIR);
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
  return root;
}

/** Resuelve una ruta relativa dentro del FileServer impidiendo Path Traversal (..). */
function resolveSafePath(relPath = ''): { root: string; target: string; normalizedRel: string } {
  const root = getRootDir();
  const raw = String(relPath || '').replace(/\0/g, '').trim();
  const cleaned = raw.replace(/^[/\\]+/, '');
  const target = path.resolve(root, cleaned);

  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error('Acceso denegado: ruta fuera del repositorio autorizado');
  }

  const normalizedRel = target === root ? '' : path.relative(root, target).replace(/\\/g, '/');
  return { root, target, normalizedRel };
}

function sanitizeSingleName(name: string): string {
  const clean = String(name || '').replace(/\0/g, '').trim();
  if (!clean || clean === '.' || clean === '..' || /[/\\]/.test(clean)) {
    throw new Error('Nombre de archivo o carpeta inválido');
  }
  return clean;
}

function getDiskTelemetry(root: string) {
  try {
    const stats = fs.statfsSync(root);
    const bsize = Number(stats.bsize) || 4096;
    const totalBytes = Number(stats.blocks) * bsize;
    const freeBytes = Number(stats.bavail) * bsize;
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const usedPercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0;
    return { totalBytes, freeBytes, usedBytes, usedPercent };
  } catch {
    return { totalBytes: 0, freeBytes: 0, usedBytes: 0, usedPercent: 0 };
  }
}

export class FileServerController {
  static async listDirectory(req: AuthenticatedRequest, res: Response) {
    try {
      const relPath = String(req.query.path || '');
      const { root, target, normalizedRel } = resolveSafePath(relPath);

      if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
        return res.status(404).json({ success: false, message: 'Carpeta no encontrada en el FileServer' });
      }

      const dirents = fs.readdirSync(target, { withFileTypes: true });
      const items = dirents
        .filter((d) => !d.name.startsWith('.'))
        .map((d) => {
          const full = path.join(target, d.name);
          const itemRel = normalizedRel ? `${normalizedRel}/${d.name}` : d.name;
          let size = 0;
          let modifiedAt = new Date().toISOString();
          try {
            const st = fs.statSync(full);
            size = d.isDirectory() ? 0 : st.size;
            modifiedAt = st.mtime.toISOString();
          } catch {
            // Ignorar error puntual de stat
          }
          return {
            name: d.name,
            path: itemRel,
            isDirectory: d.isDirectory(),
            size,
            modifiedAt,
            extension: d.isDirectory() ? '' : path.extname(d.name).toLowerCase().replace('.', ''),
          };
        })
        .sort((a, b) => {
          if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
          return a.name.localeCompare(b.name, 'es');
        });

      const disk = getDiskTelemetry(root);

      return res.json({
        success: true,
        data: {
          currentPath: normalizedRel,
          rootLabel: 'FileServer UNALM',
          disk,
          items,
        },
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, message: error.message || 'Error al explorar FileServer' });
    }
  }

  static async createFolder(req: AuthenticatedRequest, res: Response) {
    try {
      const { parentPath, name } = req.body || {};
      const folderName = sanitizeSingleName(name);
      const { target: parentDir } = resolveSafePath(parentPath || '');

      if (!fs.existsSync(parentDir) || !fs.statSync(parentDir).isDirectory()) {
        return res.status(404).json({ success: false, message: 'Carpeta padre no encontrada' });
      }

      const newDir = path.join(parentDir, folderName);
      if (fs.existsSync(newDir)) {
        return res.status(409).json({ success: false, message: 'Ya existe una carpeta o archivo con ese nombre' });
      }

      fs.mkdirSync(newDir, { recursive: false });
      return res.status(201).json({ success: true, message: `Carpeta "${folderName}" creada` });
    } catch (error: any) {
      return res.status(400).json({ success: false, message: error.message || 'Error al crear carpeta' });
    }
  }

  static async uploadFiles(req: AuthenticatedRequest, res: Response) {
    try {
      const relPath = String(req.body?.path || req.query?.path || '');
      const { target: destDir } = resolveSafePath(relPath);

      if (!fs.existsSync(destDir) || !fs.statSync(destDir).isDirectory()) {
        return res.status(404).json({ success: false, message: 'Carpeta destino no encontrada' });
      }

      const files = (req.files as Express.Multer.File[]) || (req.file ? [req.file] : []);
      if (files.length === 0) {
        return res.status(400).json({ success: false, message: 'Debe seleccionar al menos un archivo' });
      }

      const uploadedNames: string[] = [];
      for (const f of files) {
        const cleanBase = sanitizeSingleName(path.basename(f.originalname));
        let destFile = path.join(destDir, cleanBase);
        if (fs.existsSync(destFile)) {
          const ext = path.extname(cleanBase);
          const base = path.basename(cleanBase, ext);
          destFile = path.join(destDir, `${base}_${Date.now()}${ext}`);
        }
        fs.renameSync(f.path, destFile);
        uploadedNames.push(path.basename(destFile));
      }

      return res.status(201).json({
        success: true,
        message: `${uploadedNames.length} archivo(s) subido(s) correctamente`,
        data: uploadedNames,
      });
    } catch (error: any) {
      return res.status(400).json({ success: false, message: error.message || 'Error al subir archivos' });
    }
  }

  static async downloadOrPreviewFile(req: AuthenticatedRequest, res: Response) {
    try {
      const relPath = String(req.query.path || '');
      const inline = req.query.inline === '1' || req.query.inline === 'true';
      const { target } = resolveSafePath(relPath);

      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        return res.status(404).json({ success: false, message: 'Archivo no encontrado' });
      }

      const filename = path.basename(target);
      if (inline) {
        return res.sendFile(target);
      }
      return res.download(target, filename);
    } catch (error: any) {
      return res.status(400).json({ success: false, message: error.message || 'Error al descargar archivo' });
    }
  }

  static async renameItem(req: AuthenticatedRequest, res: Response) {
    try {
      const { path: itemPath, newName } = req.body || {};
      const cleanNewName = sanitizeSingleName(newName);
      const { root, target } = resolveSafePath(itemPath || '');

      if (target === root) {
        return res.status(400).json({ success: false, message: 'No se puede renombrar la carpeta raíz' });
      }
      if (!fs.existsSync(target)) {
        return res.status(404).json({ success: false, message: 'Elemento no encontrado' });
      }

      const newTarget = path.join(path.dirname(target), cleanNewName);
      if (fs.existsSync(newTarget)) {
        return res.status(409).json({ success: false, message: 'Ya existe un elemento con ese nombre' });
      }

      fs.renameSync(target, newTarget);
      return res.json({ success: true, message: `Renombrado a "${cleanNewName}" correctamente` });
    } catch (error: any) {
      return res.status(400).json({ success: false, message: error.message || 'Error al renombrar elemento' });
    }
  }

  static async deleteItem(req: AuthenticatedRequest, res: Response) {
    try {
      const relPath = String(req.body?.path || req.query?.path || '');
      const { root, target } = resolveSafePath(relPath);

      if (target === root) {
        return res.status(400).json({ success: false, message: 'No se puede eliminar la raíz del FileServer' });
      }
      if (!fs.existsSync(target)) {
        return res.status(404).json({ success: false, message: 'Elemento no encontrado' });
      }

      const st = fs.statSync(target);
      if (st.isDirectory()) {
        fs.rmSync(target, { recursive: true, force: false });
      } else {
        fs.unlinkSync(target);
      }

      return res.json({ success: true, message: 'Elemento eliminado del FileServer correctamente' });
    } catch (error: any) {
      return res.status(400).json({ success: false, message: error.message || 'Error al eliminar elemento' });
    }
  }
}
