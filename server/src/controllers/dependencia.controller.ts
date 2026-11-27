import { Request, Response } from 'express';
import { DependenciaModel } from '../models/dependencia.model';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';

export class DependenciaController {
  // Público: Listado activo para formulario de registro AD, perfiles y selección de usuarios
  static async getPublicDependencias(_req: Request, res: Response) {
    try {
      const list = await DependenciaModel.findAllActive();
      return res.json({
        success: true,
        data: list,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Error al consultar el listado de facultades y dependencias',
      });
    }
  }

  // Solo Administrador General: Listado completo con conteo de usuarios y categorías
  static async getAllAdmin(_req: AuthenticatedRequest, res: Response) {
    try {
      const [dependencias, categorias] = await Promise.all([
        DependenciaModel.findAll(),
        DependenciaModel.getCategorias(),
      ]);

      return res.json({
        success: true,
        data: dependencias,
        categorias,
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Error al consultar el catálogo de dependencias UNALM',
      });
    }
  }

  static async createDependencia(req: AuthenticatedRequest, res: Response) {
    try {
      const { nombre, categoria, sigla, activo, orden } = req.body;

      if (!nombre || !nombre.trim() || !categoria || !categoria.trim()) {
        return res.status(400).json({
          success: false,
          message: 'El nombre de la facultad/dependencia y su categoría (órgano padre) son obligatorios',
        });
      }

      const newId = await DependenciaModel.create({
        nombre: nombre.trim(),
        categoria: categoria.trim(),
        sigla: sigla ? String(sigla).trim() : null,
        activo: activo !== undefined ? Boolean(activo) : true,
        orden: orden !== undefined && orden !== '' ? parseInt(String(orden), 10) : undefined,
      });

      const created = await DependenciaModel.findById(newId);

      return res.status(201).json({
        success: true,
        message: 'Facultad, dependencia o unidad orgánica registrada exitosamente',
        data: created,
      });
    } catch (error: any) {
      if (error?.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          success: false,
          message: 'Ya existe una facultad, dependencia o unidad orgánica con ese mismo nombre',
        });
      }
      return res.status(500).json({
        success: false,
        message: error.message || 'Error al registrar dependencia',
      });
    }
  }

  static async updateDependencia(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id, 10);
      if (Number.isNaN(id)) {
        return res.status(400).json({ success: false, message: 'ID inválido' });
      }

      const existing = await DependenciaModel.findById(id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: 'Facultad, dependencia o unidad orgánica no encontrada',
        });
      }

      const { nombre, categoria, sigla, activo, orden } = req.body;

      if (nombre !== undefined && !String(nombre).trim()) {
        return res.status(400).json({
          success: false,
          message: 'El nombre no puede estar vacío',
        });
      }
      if (categoria !== undefined && !String(categoria).trim()) {
        return res.status(400).json({
          success: false,
          message: 'La categoría (órgano padre) no puede estar vacía',
        });
      }

      await DependenciaModel.update(id, {
        nombre: nombre !== undefined ? String(nombre).trim() : undefined,
        categoria: categoria !== undefined ? String(categoria).trim() : undefined,
        sigla: sigla !== undefined ? (sigla ? String(sigla).trim() : null) : undefined,
        activo: activo !== undefined ? Boolean(activo) : undefined,
        orden: orden !== undefined && orden !== '' ? parseInt(String(orden), 10) : undefined,
      });

      const updated = await DependenciaModel.findById(id);

      return res.json({
        success: true,
        message: 'Dependencia actualizada exitosamente',
        data: updated,
      });
    } catch (error: any) {
      if (error?.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          success: false,
          message: 'Ya existe otra dependencia registrada con ese nombre',
        });
      }
      return res.status(500).json({
        success: false,
        message: error.message || 'Error al actualizar dependencia',
      });
    }
  }

  static async deleteDependencia(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id, 10);
      if (Number.isNaN(id)) {
        return res.status(400).json({ success: false, message: 'ID inválido' });
      }

      const existing = await DependenciaModel.findById(id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: 'Dependencia no encontrada',
        });
      }

      await DependenciaModel.delete(id);

      return res.json({
        success: true,
        message: `Dependencia "${existing.nombre}" eliminada del listado`,
      });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        message: error.message || 'Error al eliminar dependencia',
      });
    }
  }
}
