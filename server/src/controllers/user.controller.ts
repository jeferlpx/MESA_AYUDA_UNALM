import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { UserModel } from '../models/user.model';
import { validateUnalmEmail, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { isSafeAvatarPath, parsePositiveInt } from '../middlewares/security.middleware';
import { validatePeruvianPhone } from '../utils/phoneValidator';

export class UserController {
  static async getTechnicians(req: AuthenticatedRequest, res: Response) {
    try {
      const { modulo } = req.query;
      const technicians = await UserModel.findAllTechnicians(modulo as any);
      return res.json({
        success: true,
        data: technicians.map((t) => ({
          id: t.id,
          nombres: t.nombres,
          apellidos: t.apellidos,
          email: t.email,
          facultadDependencia: t.facultad_dependencia,
          telefono: t.telefono,
          fotoPerfil: t.foto_perfil,
          rol: t.rol_codigo,
          roles: t.roles || [t.rol_codigo],
          promedioCalificacion: t.promedio_calificacion ?? 5.0,
          totalCalificaciones: t.total_calificaciones ?? 0,
          totalResueltos: t.total_resueltos ?? 0,
        })),
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al listar personal técnico' });
    }
  }

  static async getSolicitants(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });

      const search = (req.query.search as string) || '';
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 40;

      const solicitants = await UserModel.findSolicitants(search, limit);
      return res.json({
        success: true,
        data: solicitants.map((u) => ({
          id: u.id,
          nombres: u.nombres,
          apellidos: u.apellidos,
          email: u.email,
          rol: u.rol_codigo,
          rolNombre: u.rol_nombre,
          facultadDependencia: u.facultad_dependencia,
          telefono: u.telefono,
          anexo: u.anexo,
          cargo: u.cargo,
          fotoPerfil: u.foto_perfil,
        })),
      });
    } catch (error: any) {
      console.error('[getSolicitants error]:', error);
      return res.status(500).json({ success: false, message: 'Error al buscar solicitantes' });
    }
  }

  static async getProfile(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const user = await UserModel.findById(req.user.id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
      }
      return res.json({
        success: true,
        data: {
          id: user.id,
          nombres: user.nombres,
          apellidos: user.apellidos,
          email: user.email,
          rolId: user.rol_id,
          rol: user.rol_codigo,
          rolNombre: user.rol_nombre,
          roles: user.roles || [user.rol_codigo],
          rolesIds: user.roles_ids || [user.rol_id],
          facultadDependencia: user.facultad_dependencia || 'Comunidad Universitaria UNALM',
          ubicacionReferencia: user.ubicacion_referencia || '',
          telefono: user.telefono,
          anexo: user.anexo,
          fotoPerfil: user.foto_perfil,
          temaPreferido: user.tema_preferido === 'dark' ? 'dark' : 'light',
          debeCambiarPassword: Boolean(user.debe_cambiar_password),
          correoPendiente: Boolean(user.correo_pendiente),
          puedeDerivarArea: Boolean(user.puede_derivar_area),
          promedioCalificacion: user.promedio_calificacion ?? 5.0,
          totalCalificaciones: user.total_calificaciones ?? 0,
          totalResueltos: user.total_resueltos ?? 0,
        },
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al obtener perfil' });
    }
  }

  static async updateProfile(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const { telefono, anexo, facultadDependencia, ubicacionReferencia } = req.body;
      
      let cleanTelefono: string | undefined = undefined;
      if (telefono !== undefined && String(telefono).trim() !== '') {
        const phoneVal = validatePeruvianPhone(String(telefono), true);
        if (!phoneVal.isValid) {
          return res.status(400).json({ success: false, message: `Número de celular no válido: ${phoneVal.error}` });
        }
        cleanTelefono = phoneVal.cleanNumber;
      }

      await UserModel.updateProfile(req.user.id, {
        telefono: cleanTelefono,
        anexo: anexo !== undefined ? String(anexo).trim() : undefined,
        facultadDependencia: facultadDependencia !== undefined ? String(facultadDependencia).trim() : undefined,
        ubicacionReferencia: ubicacionReferencia !== undefined ? String(ubicacionReferencia).trim() : undefined,
      });

      const updatedUser = await UserModel.findById(req.user.id);
      if (!updatedUser) {
        return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
      }

      const formattedUser = {
        id: updatedUser.id,
        nombres: updatedUser.nombres,
        apellidos: updatedUser.apellidos,
        email: updatedUser.email,
        rolId: updatedUser.rol_id,
        rol: updatedUser.rol_codigo,
        rolNombre: updatedUser.rol_nombre,
        facultadDependencia: updatedUser.facultad_dependencia,
        ubicacionReferencia: updatedUser.ubicacion_referencia || '',
        telefono: updatedUser.telefono,
        anexo: updatedUser.anexo,
        fotoPerfil: updatedUser.foto_perfil,
        temaPreferido: updatedUser.tema_preferido === 'dark' ? 'dark' : 'light',
        promedioCalificacion: updatedUser.promedio_calificacion ?? 5.0,
        totalCalificaciones: updatedUser.total_calificaciones ?? 0,
        totalResueltos: updatedUser.total_resueltos ?? 0,
        debeCambiarPassword: Boolean(updatedUser.debe_cambiar_password),
        correoPendiente: Boolean(updatedUser.correo_pendiente),
        puedeDerivarArea: Boolean(updatedUser.puede_derivar_area),
      };

      return res.json({
        success: true,
        message: 'Información de perfil actualizada exitosamente',
        data: formattedUser,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error.message || 'Error al actualizar perfil' });
    }
  }

  static async updateProfilePhoto(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }

      let fotoUrl: string | undefined;

      if (req.file) {
        fotoUrl = `uploads/${req.file.filename}`;
      } else if (req.body.fotoPerfil !== undefined) {
        const candidate = String(req.body.fotoPerfil || '').trim();
        if (candidate && !isSafeAvatarPath(candidate)) {
          return res.status(400).json({ success: false, message: 'Ruta de imagen de perfil no permitida' });
        }
        fotoUrl = candidate;
      }

      if (fotoUrl === undefined) {
        return res.status(400).json({ success: false, message: 'No se envió ninguna imagen válida' });
      }

      await UserModel.updateProfilePhoto(req.user.id, fotoUrl || null);

      return res.json({
        success: true,
        message: 'Foto de perfil actualizada correctamente',
        data: { fotoPerfil: fotoUrl },
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al actualizar foto de perfil' });
    }
  }

  static async updateThemePreference(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }
      const theme = req.body?.theme === 'dark' ? 'dark' : req.body?.theme === 'light' ? 'light' : null;
      if (!theme) {
        return res.status(400).json({ success: false, message: 'Tema inválido. Use "light" o "dark".' });
      }
      await UserModel.updateThemePreference(req.user.id, theme);
      return res.json({
        success: true,
        message: 'Preferencia de tema guardada',
        data: { temaPreferido: theme },
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al guardar preferencia de tema' });
    }
  }

  static async createUser(req: AuthenticatedRequest, res: Response) {
    try {
      const { nombres, apellidos, email, password, rolId, rolesIds, facultadDependencia, cargo, telefono, anexo, fotoPerfil, puedeDerivarArea } = req.body;

      if (!nombres || !apellidos || !email || !password || !rolId || !facultadDependencia) {
        return res.status(400).json({ success: false, message: 'Faltan campos obligatorios para registrar usuario' });
      }

      if (!validateUnalmEmail(email)) {
        return res.status(400).json({ success: false, message: 'El correo debe ser dominio @lamolina.edu.pe' });
      }

      const existingUser = await UserModel.findByEmail(email);
      if (existingUser) {
        const ownerName = `${existingUser.nombres} ${existingUser.apellidos}`.trim();
        return res.status(409).json({
          success: false,
          code: 'EMAIL_IN_USE',
          conflictUser: {
            id: existingUser.id,
            nombreCompleto: ownerName,
            email: existingUser.email,
            adUsername: (existingUser as any).ad_username || null,
            rolNombre: existingUser.rol_nombre || existingUser.rol_codigo,
            estado: existingUser.estado,
          },
          message: `El correo "${email.toLowerCase().trim()}" ya está en uso por ${ownerName}${existingUser.rol_nombre ? ` (${existingUser.rol_nombre})` : ''} [ID #${existingUser.id}]. Edita primero esa cuenta o utiliza otro correo.`,
        });
      }

      if (telefono && String(telefono).trim() !== '') {
        const phoneVal = validatePeruvianPhone(String(telefono), false);
        if (!phoneVal.isValid) {
          return res.status(400).json({ success: false, message: `Número de celular no válido: ${phoneVal.error}` });
        }
      }

      const passwordHash = await bcrypt.hash(password, 10);

      const parsedRolesIds = Array.isArray(rolesIds) ? rolesIds.map((r: any) => parseInt(r, 10)).filter((r: number) => !isNaN(r)) : undefined;

      const userId = await UserModel.createUser({
        nombres,
        apellidos,
        email,
        passwordHash,
        rolId: parseInt(rolId, 10),
        rolesIds: parsedRolesIds,
        facultadDependencia,
        cargo,
        telefono,
        anexo,
        fotoPerfil,
        puedeDerivarArea: Boolean(puedeDerivarArea),
      });

      return res.status(201).json({
        success: true,
        message: 'Usuario registrado exitosamente en el sistema OTIC',
        data: { userId },
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al crear usuario' });
    }
  }

  static async getAllUsers(req: AuthenticatedRequest, res: Response) {
    try {
      const { rolId, estado, search } = req.query;
      const users = await UserModel.findAll({
        rolId: rolId ? parseInt(rolId as string, 10) : undefined,
        estado: estado as string,
        search: search as string,
      });

      return res.json({
        success: true,
        data: users.map((u) => ({
          id: u.id,
          nombres: u.nombres,
          apellidos: u.apellidos,
          email: u.email,
          rolId: u.rol_id,
          rol: u.rol_codigo,
          rolNombre: u.rol_nombre,
          roles: u.roles || [u.rol_codigo],
          rolesIds: u.roles_ids || [u.rol_id],
          facultadDependencia: u.facultad_dependencia,
          cargo: u.cargo,
          debeCambiarPassword: Boolean(u.debe_cambiar_password),
          correoPendiente: Boolean(u.correo_pendiente),
          puedeDerivarArea: Boolean(u.puede_derivar_area),
          telefono: u.telefono,
          anexo: u.anexo,
          fotoPerfil: u.foto_perfil,
          promedioCalificacion: u.promedio_calificacion ?? 5.0,
          totalCalificaciones: u.total_calificaciones ?? 0,
          totalResueltos: u.total_resueltos ?? 0,
          estado: u.estado,
          ultimoAcceso: u.ultimo_acceso,
          creadoEn: u.creado_en,
          fechaRegistroAd: (u as any).fecha_registro_ad || u.creado_en,
          adUsername: (u as any).ad_username || null,
          editadoManualAdmin: Boolean((u as any).editado_manual_admin),
        })),
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al obtener lista de usuarios' });
    }
  }

  static async getUserById(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id, 10);
      const user = await UserModel.findById(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
      }
      return res.json({
        success: true,
        data: {
          id: user.id,
          nombres: user.nombres,
          apellidos: user.apellidos,
          email: user.email,
          rolId: user.rol_id,
          rol: user.rol_codigo,
          rolNombre: user.rol_nombre,
          roles: user.roles || [user.rol_codigo],
          rolesIds: user.roles_ids || [user.rol_id],
          facultadDependencia: user.facultad_dependencia,
          cargo: user.cargo,
          debeCambiarPassword: Boolean(user.debe_cambiar_password),
          correoPendiente: Boolean(user.correo_pendiente),
          puedeDerivarArea: Boolean(user.puede_derivar_area),
          telefono: user.telefono,
          anexo: user.anexo,
          fotoPerfil: user.foto_perfil,
          promedioCalificacion: user.promedio_calificacion ?? 5.0,
          totalCalificaciones: user.total_calificaciones ?? 0,
          totalResueltos: user.total_resueltos ?? 0,
          estado: user.estado,
          ultimoAcceso: user.ultimo_acceso,
          creadoEn: user.creado_en,
        },
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al consultar usuario' });
    }
  }

  static async updateUser(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id, 10);
      const { nombres, apellidos, email, rolId, rolesIds, facultadDependencia, cargo, telefono, anexo, fotoPerfil, estado, puedeDerivarArea } = req.body;

      const user = await UserModel.findById(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
      }

      if (email && !email.toLowerCase().startsWith('sin_correo_') && !validateUnalmEmail(email)) {
        return res.status(400).json({ success: false, message: 'El correo debe ser @lamolina.edu.pe' });
      }

      const normalizedNewEmail = (email || user.email).toLowerCase().trim();
      if (normalizedNewEmail !== user.email.toLowerCase().trim()) {
        const duplicateOwner = await UserModel.findByEmail(normalizedNewEmail);
        if (duplicateOwner && duplicateOwner.id !== id) {
          const ownerName = `${duplicateOwner.nombres} ${duplicateOwner.apellidos}`.trim();
          const ownerAd = (duplicateOwner as any).ad_username ? ` • usuario AD: ${(duplicateOwner as any).ad_username}` : '';
          return res.status(409).json({
            success: false,
            code: 'EMAIL_IN_USE',
            conflictUser: {
              id: duplicateOwner.id,
              nombreCompleto: ownerName,
              email: duplicateOwner.email,
              adUsername: (duplicateOwner as any).ad_username || null,
              rolNombre: duplicateOwner.rol_nombre || duplicateOwner.rol_codigo,
              estado: duplicateOwner.estado,
            },
            message: `El correo "${normalizedNewEmail}" ya está en uso por ${ownerName}${ownerAd} [ID #${duplicateOwner.id}, ${duplicateOwner.estado}]. Para asignarlo aquí, primero libera o cambia el correo en la cuenta de ${ownerName}.`,
          });
        }
      }

      let cleanTelefono = user.telefono;
      if (telefono !== undefined) {
        if (String(telefono).trim() !== '') {
          const phoneVal = validatePeruvianPhone(String(telefono), false);
          if (!phoneVal.isValid) {
            return res.status(400).json({ success: false, message: `Número de celular no válido: ${phoneVal.error}` });
          }
          cleanTelefono = phoneVal.cleanNumber;
        } else {
          cleanTelefono = undefined;
        }
      }

      const parsedRolesIds = Array.isArray(rolesIds) ? rolesIds.map((r: any) => parseInt(r, 10)).filter((r: number) => !isNaN(r)) : undefined;
      const inferredAdUsername = user.email?.includes('@')
        ? user.email.split('@')[0].toLowerCase().trim()
        : null;

      await UserModel.updateUser(id, {
        nombres: nombres || user.nombres,
        apellidos: apellidos || user.apellidos,
        email: normalizedNewEmail,
        rolId: rolId ? parseInt(rolId, 10) : user.rol_id,
        rolesIds: parsedRolesIds,
        facultadDependencia: facultadDependencia || user.facultad_dependencia,
        cargo: cargo !== undefined ? cargo : user.cargo,
        telefono: cleanTelefono,
        anexo: anexo !== undefined ? anexo : user.anexo,
        fotoPerfil: fotoPerfil !== undefined ? fotoPerfil : user.foto_perfil,
        estado: estado || user.estado,
        puedeDerivarArea: puedeDerivarArea !== undefined ? Boolean(puedeDerivarArea) : undefined,
        preserveAdUsername: inferredAdUsername,
      });

      return res.json({
        success: true,
        message: 'Usuario actualizado exitosamente (datos protegidos frente a futuras sincronizaciones AD)',
      });
    } catch (error: any) {
      console.error('[UserController.updateUser error]:', error);
      return res.status(500).json({
        success: false,
        message: error?.code === 'ER_DUP_ENTRY'
          ? 'El correo electrónico ya se encuentra registrado en otra cuenta.'
          : (error?.message || 'Error al actualizar usuario'),
      });
    }
  }

  static async updatePassword(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id, 10);
      const { password } = req.body;

      if (!password || password.length < 6) {
        return res.status(400).json({ success: false, message: 'La contraseña debe tener al menos 6 caracteres' });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      await UserModel.updatePassword(id, passwordHash);

      return res.json({
        success: true,
        message: 'Contraseña restablecida exitosamente',
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al cambiar contraseña' });
    }
  }

  static async deleteUser(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        return res.status(400).json({ success: false, message: 'ID de usuario inválido' });
      }

      const currentAdminId = req.user?.id;
      await UserModel.deleteUserPermanently(id, currentAdminId);

      return res.json({
        success: true,
        message: 'Usuario eliminado definitivamente de la base de datos',
      });
    } catch (error: any) {
      console.error('[deleteUser error]:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Error al eliminar usuario de la base de datos',
      });
    }
  }

  static async updateUserPhotoByAdmin(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id, 10);
      const user = await UserModel.findById(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
      }

      let fotoUrl: string | null = null;
      if (req.file) {
        fotoUrl = `uploads/${req.file.filename}`;
      } else if (req.body.fotoPerfil !== undefined) {
        const candidate = String(req.body.fotoPerfil || '').trim();
        if (candidate && !isSafeAvatarPath(candidate)) {
          return res.status(400).json({ success: false, message: 'Ruta de imagen de perfil no permitida' });
        }
        fotoUrl = candidate || null;
      }

      await UserModel.updateProfilePhoto(id, fotoUrl);

      return res.json({
        success: true,
        message: fotoUrl ? 'Foto de usuario actualizada correctamente' : 'Foto eliminada correctamente',
        data: { fotoPerfil: fotoUrl },
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Error al actualizar foto del usuario' });
    }
  }

  static async getTechnicianHistory(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        return res.status(400).json({ success: false, message: 'ID de especialista inválido' });
      }
      const data = await UserModel.getTechnicianHistory(id);
      if (!data) {
        return res.status(404).json({ success: false, message: 'Especialista no encontrado' });
      }
      return res.json({
        success: true,
        data,
      });
    } catch (error) {
      console.error('[getTechnicianHistory error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar historial del especialista' });
    }
  }

  static async syncLdapUsers(req: AuthenticatedRequest, res: Response) {
    try {
      const { exec } = require('child_process');
      const util = require('util');
      const execPromise = util.promisify(exec);
      const scriptPath = require('path').join(__dirname, '../../scripts/sync-ldap-users.js');

      const { stdout } = await execPromise(`node "${scriptPath}"`);
      return res.json({
        success: true,
        message: 'Sincronización con Directorio Activo completada con éxito',
        data: { output: stdout },
      });
    } catch (error: any) {
      console.error('[syncLdapUsers error]:', error);
      return res.status(500).json({ success: false, message: 'Error al sincronizar con Directorio Activo' });
    }
  }
}



