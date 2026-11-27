import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserModel } from '../models/user.model';
import { env } from '../config/env';
import { validateUnalmEmail, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { UserTokenPayload } from '../types';
import { validatePeruvianPhone } from '../utils/phoneValidator';
import { LdapService } from '../services/ldap.service';
import { dbPool } from '../config/db';
import { EmailService } from '../services/email.service';

export class AuthController {
  static async login(req: Request, res: Response) {
    try {
      const emailOrIdentifier = (req.body.email || req.body.username || req.body.identifier || '').trim();
      const { password } = req.body;

      if (!emailOrIdentifier || !password) {
        return res.status(400).json({
          success: false,
          message: 'Debe proporcionar su correo institucional (@lamolina.edu.pe) y contraseña',
        });
      }

      if (emailOrIdentifier.includes('@') && !validateUnalmEmail(emailOrIdentifier)) {
        return res.status(400).json({
          success: false,
          message: 'El correo electrónico debe ser un dominio válido de la UNALM (@lamolina.edu.pe)',
        });
      }

      const user = await UserModel.findByEmail(emailOrIdentifier);
      if (!user || !user.password_hash) {
        return res.status(401).json({
          success: false,
          message: 'Credenciales inválidas. Verifique su correo institucional o contraseña.',
        });
      }

      if (user.estado === 'BLOQUEADO' || user.estado === 'INACTIVO') {
        return res.status(403).json({
          success: false,
          message: 'Su cuenta se encuentra deshabilitada o bloqueada. Comuníquese con OTIC.',
        });
      }

      const isPasswordValid = await bcrypt.compare(String(password), user.password_hash);

      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: 'Credenciales inválidas. Verifique su correo institucional o contraseña.',
        });
      }

      // Actualizar timestamp de último acceso
      await UserModel.updateLastLogin(user.id);

      const payload: UserTokenPayload = {
        id: user.id,
        email: user.email,
        nombres: user.nombres,
        apellidos: user.apellidos,
        rol: user.rol_codigo,
        rol_id: user.rol_id,
        roles: user.roles || [user.rol_codigo],
        roles_ids: user.roles_ids || [user.rol_id],
        facultad_dependencia: user.facultad_dependencia,
        cargo: user.cargo,
      };

      const token = jwt.sign(payload, env.JWT_SECRET, {
        expiresIn: (env.JWT_EXPIRES_IN || '8h') as any,
      });

      return res.json({
        success: true,
        message: 'Autenticación exitosa en OTIC UNALM',
        data: {
          token,
          user: {
            id: user.id,
            nombres: user.nombres,
            apellidos: user.apellidos,
            email: user.email,
            rol: user.rol_codigo,
            rolNombre: user.rol_nombre,
            roles: user.roles || [user.rol_codigo],
            rolesIds: user.roles_ids || [user.rol_id],
            facultadDependencia: user.facultad_dependencia,
            cargo: user.cargo,
            telefono: user.telefono,
            anexo: user.anexo,
            fotoPerfil: user.foto_perfil,
            temaPreferido: user.tema_preferido === 'dark' ? 'dark' : 'light',
            debeCambiarPassword: Boolean(user.debe_cambiar_password),
            correoPendiente: Boolean(user.correo_pendiente),
          },
        },
      });
    } catch (error: any) {
      console.error('[AuthController.login error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Error al procesar el inicio de sesión',
      });
    }
  }

  /**
   * Autenticación con Directorio Activo (LDAP) de la UNALM
   */
  static async ldapLogin(req: Request, res: Response) {
    try {
      const username = (req.body.username || req.body.email || req.body.identifier || '').trim();
      const { password } = req.body;

      if (!username || !password) {
        return res.status(400).json({
          success: false,
          message: 'Debe ingresar su usuario de red institucional o correo (@lamolina.edu.pe) y contraseña',
        });
      }

      // =========================================================================
      // PRIORIDAD 1: Autenticación con Directorio Activo (LDAP UNALM)
      // =========================================================================
      let ldapSuccess = false;
      let ldapAuthResult: any = null;

      try {
        ldapAuthResult = await LdapService.authenticate(username, password);
        if (ldapAuthResult && ldapAuthResult.success && ldapAuthResult.user) {
          ldapSuccess = true;
        }
      } catch (ldapErr: any) {
        console.warn('[LDAP Auth Warning - Fallback a Local]:', ldapErr.message || ldapErr);
      }

      if (ldapSuccess && ldapAuthResult?.user) {
        const ldapUser = ldapAuthResult.user;

        // Búsqueda inteligente anti-duplicados por email, username y nombres/apellidos
        let user = await UserModel.findByLdapMatch(ldapUser, username);

        // Hashing de la nueva contraseña con la que se autenticó en Active Directory
        const newPasswordHash = await bcrypt.hash(password, 10);
        const officialEmail = (ldapUser.email || `${ldapUser.username}@lamolina.edu.pe`).toLowerCase().trim();

        if (!user) {
          // Auto-aprovisionar usuario con rol Solicitante (id: 4) guardando su contraseña de AD
          const newUserId = await UserModel.createUser({
            nombres: ldapUser.nombres,
            apellidos: ldapUser.apellidos,
            email: officialEmail,
            passwordHash: newPasswordHash,
            rolId: 4, // Rol SOLICITANTE
            facultadDependencia: ldapUser.facultadDependencia || 'Comunidad Universitaria UNALM',
            cargo: ldapUser.cargo || 'Usuario Institucional',
            telefono: ldapUser.telefono,
            anexo: ldapUser.anexo,
          });

          user = await UserModel.findById(newUserId);
          if (user) {
            await dbPool.query(
              `UPDATE usuarios SET debe_cambiar_password = 0, correo_pendiente = 0, estado = 'ACTIVO' WHERE id = ?`,
              [user.id]
            );
          }
        } else {
          if (user.estado === 'BLOQUEADO') {
            return res.status(403).json({
              success: false,
              message: 'Su cuenta se encuentra bloqueada en la Mesa de Ayuda. Por favor comuníquese con OTIC.',
            });
          }

          // Si el usuario tenía un correo provisional o previo, limpiar posible duplicado huérfano sin tickets
          if (user.email.toLowerCase().trim() !== officialEmail) {
            await dbPool.query(
              `DELETE FROM usuarios 
               WHERE email = ? AND id != ? 
                 AND id NOT IN (SELECT DISTINCT solicitante_id FROM tickets) 
                 AND id NOT IN (SELECT DISTINCT tecnico_id FROM tickets WHERE tecnico_id IS NOT NULL)`,
              [officialEmail, user.id]
            );
          }

          // Perfeccionar sincronización: Prevalece el usuario de AD, se sincroniza la contraseña cambiada,
          // se sobreescribe el correo oficial y SE PRESERVAN TODOS SUS ROLES, TICKETS Y TRAZABILIDAD
          const chosenDependencia =
            ldapUser.facultadDependencia && ldapUser.facultadDependencia !== 'Comunidad Universitaria UNALM'
              ? ldapUser.facultadDependencia
              : (user.facultad_dependencia || ldapUser.facultadDependencia || 'Comunidad Universitaria UNALM');

          await dbPool.query(
            `UPDATE usuarios 
             SET email = ?,
                 password_hash = ?,
                 nombres = ?,
                 apellidos = ?,
                 facultad_dependencia = ?,
                 cargo = ?, 
                 telefono = COALESCE(?, telefono),
                 anexo = COALESCE(?, anexo),
                 debe_cambiar_password = 0,
                 correo_pendiente = 0,
                 estado = 'ACTIVO'
             WHERE id = ?`,
            [
              officialEmail,
              newPasswordHash,
              ldapUser.nombres,
              ldapUser.apellidos,
              chosenDependencia,
              ldapUser.cargo || user.cargo,
              ldapUser.telefono,
              ldapUser.anexo,
              user.id,
            ]
          );

          const updatedUser = await UserModel.findById(user.id);
          if (updatedUser) user = updatedUser;
          await UserModel.updateLastLogin(user.id);
        }

        if (!user) {
          return res.status(500).json({
            success: false,
            message: 'Error al cargar o registrar el perfil de usuario desde Directorio Activo.',
          });
        }

        const payload: UserTokenPayload = {
          id: user.id,
          email: user.email,
          nombres: user.nombres,
          apellidos: user.apellidos,
          rol: user.rol_codigo,
          rol_id: user.rol_id,
          roles: user.roles || [user.rol_codigo],
          roles_ids: user.roles_ids || [user.rol_id],
          facultad_dependencia: user.facultad_dependencia,
          cargo: user.cargo,
        };

        const token = jwt.sign(payload, env.JWT_SECRET, {
          expiresIn: (env.JWT_EXPIRES_IN || '8h') as any,
        });

        return res.json({
          success: true,
          message: 'Autenticación exitosa con Directorio Activo UNALM',
          data: {
            token,
            authType: 'LDAP',
            user: {
              id: user.id,
              nombres: user.nombres,
              apellidos: user.apellidos,
              email: user.email,
              rol: user.rol_codigo,
              rolNombre: user.rol_nombre,
              roles: user.roles || [user.rol_codigo],
              rolesIds: user.roles_ids || [user.rol_id],
              facultadDependencia: user.facultad_dependencia,
              cargo: user.cargo,
              telefono: user.telefono,
              anexo: user.anexo,
              fotoPerfil: user.foto_perfil,
              temaPreferido: user.tema_preferido === 'dark' ? 'dark' : 'light',
              debeCambiarPassword: false,
              correoPendiente: false,
            },
          },
        });
      }

      // =========================================================================
      // PRIORIDAD 2: Base de Datos Local (+1400 usuarios institucionales, pass 123456 / contingencia)
      // Se evalúa cuando el usuario no está en AD, las credenciales AD no coinciden o LDAP está fuera de línea
      // =========================================================================
      const localCandidate = await UserModel.findByEmail(username);
      if (localCandidate && localCandidate.password_hash) {
        const isLocalPasswordValid = await bcrypt.compare(String(password), localCandidate.password_hash);

        if (isLocalPasswordValid) {
          if (localCandidate.estado === 'BLOQUEADO' || localCandidate.estado === 'INACTIVO') {
            return res.status(403).json({
              success: false,
              message: 'Su cuenta se encuentra deshabilitada o bloqueada en la Mesa de Ayuda.',
            });
          }

          await UserModel.updateLastLogin(localCandidate.id);
          const payload: UserTokenPayload = {
            id: localCandidate.id,
            email: localCandidate.email,
            nombres: localCandidate.nombres,
            apellidos: localCandidate.apellidos,
            rol: localCandidate.rol_codigo,
            rol_id: localCandidate.rol_id,
            roles: localCandidate.roles || [localCandidate.rol_codigo],
            roles_ids: localCandidate.roles_ids || [localCandidate.rol_id],
            facultad_dependencia: localCandidate.facultad_dependencia,
            cargo: localCandidate.cargo,
          };

          const token = jwt.sign(payload, env.JWT_SECRET, {
            expiresIn: (env.JWT_EXPIRES_IN || '8h') as any,
          });

          return res.json({
            success: true,
            message: 'Autenticación exitosa (Cuenta Local)',
            data: {
              token,
              authType: 'LOCAL',
              user: {
                id: localCandidate.id,
                nombres: localCandidate.nombres,
                apellidos: localCandidate.apellidos,
                email: localCandidate.email,
                rol: localCandidate.rol_codigo,
                rolNombre: localCandidate.rol_nombre,
                roles: localCandidate.roles || [localCandidate.rol_codigo],
                rolesIds: localCandidate.roles_ids || [localCandidate.rol_id],
                facultadDependencia: localCandidate.facultad_dependencia,
                cargo: localCandidate.cargo,
                telefono: localCandidate.telefono,
                anexo: localCandidate.anexo,
                fotoPerfil: localCandidate.foto_perfil,
                temaPreferido: localCandidate.tema_preferido === 'dark' ? 'dark' : 'light',
                debeCambiarPassword: Boolean(localCandidate.debe_cambiar_password),
                correoPendiente: Boolean(localCandidate.correo_pendiente),
              },
            },
          });
        }
      }

      // Si no autenticó en Directorio Activo ni en la base de datos local
      return res.status(401).json({
        success: false,
        message: 'Credenciales inválidas. Verifique su usuario institucional o contraseña.',
      });
    } catch (error: any) {
      console.error('[AuthController.ldapLogin error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Error al procesar el inicio de sesión con Directorio Activo',
      });
    }
  }

  /**
   * Obtiene el estado de conexión del servicio de Directorio Activo (LDAP)
   */
  static async ldapStatus(_req: Request, res: Response) {
    try {
      const status = LdapService.getStatus();
      return res.json({
        success: true,
        data: status,
      });
    } catch (error: any) {
      console.error('[AuthController.ldapStatus error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Error al obtener estado de LDAP',
      });
    }
  }

  static async me(req: AuthenticatedRequest, res: Response) {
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
          rol: user.rol_codigo,
          rolNombre: user.rol_nombre,
          facultadDependencia: user.facultad_dependencia,
          cargo: user.cargo,
          telefono: user.telefono,
          anexo: user.anexo,
          fotoPerfil: user.foto_perfil,
          temaPreferido: user.tema_preferido === 'dark' ? 'dark' : 'light',
          estado: user.estado,
          debeCambiarPassword: Boolean(user.debe_cambiar_password),
          correoPendiente: Boolean(user.correo_pendiente),
        },
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al consultar perfil de usuario' });
    }
  }

  static async completeFirstLogin(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'No autenticado' });
      }

      const { newPassword, newEmail, facultadDependencia, telefono, anexo } = req.body;

      const currentUser = await UserModel.findById(req.user.id);
      if (!currentUser) {
        return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
      }

      let passwordHash: string | undefined = undefined;
      if (currentUser.debe_cambiar_password || newPassword) {
        if (!newPassword || newPassword.trim().length < 6) {
          return res.status(400).json({
            success: false,
            message: 'La nueva contraseña debe tener un mínimo de 6 caracteres',
          });
        }
        if (newPassword.trim() === '123456') {
          return res.status(400).json({
            success: false,
            message: 'Por seguridad, no puede volver a utilizar la contraseña temporal 123456',
          });
        }
        passwordHash = await bcrypt.hash(newPassword.trim(), 10);
      }

      let cleanEmail: string | undefined = undefined;
      if (newEmail && newEmail.trim() !== '') {
        const trimmedEmail = newEmail.toLowerCase().trim();
        if (!validateUnalmEmail(trimmedEmail)) {
          return res.status(400).json({
            success: false,
            message: 'El nuevo correo institucional debe pertenecer al dominio @lamolina.edu.pe',
          });
        }

        const existing = await UserModel.findByEmail(trimmedEmail);
        if (existing && existing.id !== currentUser.id) {
          return res.status(400).json({
            success: false,
            message: 'El correo institucional ya se encuentra registrado por otro usuario',
          });
        }
        cleanEmail = trimmedEmail;
      } else if (currentUser.correo_pendiente) {
        return res.status(400).json({
          success: false,
          message: 'Debe ingresar su correo institucional @lamolina.edu.pe para completar la activación de su cuenta',
        });
      }

      let cleanDependencia: string | undefined = undefined;
      if (facultadDependencia && facultadDependencia.trim() !== '' && facultadDependencia.trim() !== '#N/D') {
        cleanDependencia = facultadDependencia.trim();
      } else if (!currentUser.facultad_dependencia || currentUser.facultad_dependencia.trim() === '#N/D') {
        return res.status(400).json({
          success: false,
          message: 'Debe seleccionar su centro de labores, facultad o dependencia UNALM',
        });
      }

      let cleanTelefono: string | undefined = undefined;
      if (telefono && String(telefono).trim() !== '') {
        const phoneVal = validatePeruvianPhone(String(telefono), false);
        if (!phoneVal.isValid) {
          return res.status(400).json({
            success: false,
            message: `Número de celular no válido: ${phoneVal.error}`,
          });
        }
        cleanTelefono = phoneVal.cleanNumber;
      }

      await UserModel.completeFirstLogin(currentUser.id, {
        passwordHash,
        newEmail: cleanEmail,
        facultadDependencia: cleanDependencia,
        telefono: cleanTelefono,
        anexo: anexo !== undefined ? String(anexo).trim() : undefined,
      });

      const updatedUser = await UserModel.findById(currentUser.id);
      if (!updatedUser) {
        return res.status(500).json({ success: false, message: 'Error al recargar perfil actualizado' });
      }

      const payload: UserTokenPayload = {
        id: updatedUser.id,
        email: updatedUser.email,
        nombres: updatedUser.nombres,
        apellidos: updatedUser.apellidos,
        rol: updatedUser.rol_codigo,
        rol_id: updatedUser.rol_id,
        roles: updatedUser.roles || [updatedUser.rol_codigo],
        roles_ids: updatedUser.roles_ids || [updatedUser.rol_id],
        facultad_dependencia: updatedUser.facultad_dependencia,
        cargo: updatedUser.cargo,
      };

      const token = jwt.sign(payload, env.JWT_SECRET, {
        expiresIn: (env.JWT_EXPIRES_IN || '8h') as any,
      });

      return res.json({
        success: true,
        message: 'Datos de cuenta y perfil actualizados exitosamente',
        data: {
          token,
          user: {
            id: updatedUser.id,
            nombres: updatedUser.nombres,
            apellidos: updatedUser.apellidos,
            email: updatedUser.email,
            rol: updatedUser.rol_codigo,
            rolNombre: updatedUser.rol_nombre,
            facultadDependencia: updatedUser.facultad_dependencia,
            cargo: updatedUser.cargo,
            telefono: updatedUser.telefono,
            anexo: updatedUser.anexo,
            fotoPerfil: updatedUser.foto_perfil,
            temaPreferido: updatedUser.tema_preferido === 'dark' ? 'dark' : 'light',
            debeCambiarPassword: Boolean(updatedUser.debe_cambiar_password),
            correoPendiente: Boolean(updatedUser.correo_pendiente),
          },
        },
      });
    } catch (error: any) {
      console.error('[AuthController.completeFirstLogin error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Error al procesar la actualización de contraseña',
      });
    }
  }


  static async register(req: Request, res: Response) {
    try {
      let { nombres, apellidos, nombreCompleto, nombreApellido, email, password, facultadDependencia, telefono, anexo } = req.body;

      // Unificación inteligente de nombres y apellidos
      const fullInput = (nombreCompleto || nombreApellido || nombres || '').trim();
      if (fullInput && (!apellidos || apellidos.trim() === '')) {
        const parts = fullInput.split(/\s+/);
        if (parts.length === 1) {
          nombres = parts[0];
          apellidos = '-';
        } else if (parts.length === 2) {
          nombres = parts[0];
          apellidos = parts[1];
        } else if (parts.length === 3) {
          nombres = parts[0];
          apellidos = `${parts[1]} ${parts[2]}`;
        } else {
          nombres = parts.slice(0, 2).join(' ');
          apellidos = parts.slice(2).join(' ');
        }
      }

      if (!nombres || !email || !password || !facultadDependencia || !telefono || !anexo) {
        return res.status(400).json({
          success: false,
          message: 'Todos los campos obligatorios (*) deben ser completados: Nombres y Apellidos, Correo, Contraseña, Dependencia/Ubicación, Celular y Anexo',
        });
      }

      if (!apellidos) {
        apellidos = '-';
      }

      if (!validateUnalmEmail(email)) {
        return res.status(400).json({
          success: false,
          message: 'Debe ingresar un correo institucional UNALM válido (@lamolina.edu.pe)',
        });
      }

      // Validación estricta de celular peruano (MTC Nivel 1)
      const phoneVal = validatePeruvianPhone(telefono, true);
      if (!phoneVal.isValid) {
        return res.status(400).json({
          success: false,
          message: `Número de celular no válido: ${phoneVal.error}`,
        });
      }

      const existingUser = await UserModel.findByEmail(email);
      if (existingUser) {
        return res.status(400).json({
          success: false,
          message: 'El correo electrónico ya se encuentra registrado en la Mesa de Ayuda',
        });
      }

      const passwordHash = await bcrypt.hash(password, 10);

      // Rol por defecto para autoregistro: SOLICITANTE (rol_id = 4)
      const userId = await UserModel.createUser({
        nombres: nombres.trim(),
        apellidos: apellidos.trim(),
        email: email.trim().toLowerCase(),
        passwordHash,
        rolId: 4, // SOLICITANTE
        facultadDependencia: facultadDependencia.trim(),
        telefono: telefono ? telefono.trim() : undefined,
        anexo: anexo ? anexo.trim() : undefined,
      });

      return res.status(201).json({
        success: true,
        message: 'Cuenta creada exitosamente. Ya puede iniciar sesión con sus credenciales UNALM.',
        data: { userId },
      });
    } catch (error: any) {
      console.error('[AuthController.register error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Error al procesar el registro de usuario',
      });
    }
  }

  static async solicitarCuenta(req: Request, res: Response) {
    try {
      const {
        nombreCompleto,
        dni,
        condicion,
        email,
        facultadDependencia,
        celular,
        anexo,
      } = req.body;

      if (!nombreCompleto || !nombreCompleto.trim()) {
        return res.status(400).json({ success: false, message: 'El nombre y apellidos completos es obligatorio' });
      }

      if (!dni || !/^\d{8}$/.test(dni.trim())) {
        return res.status(400).json({ success: false, message: 'El DNI debe tener exactamente 8 dígitos numéricos' });
      }

      if (!condicion || !condicion.trim()) {
        return res.status(400).json({ success: false, message: 'La condición de contrato o vinculación es obligatoria' });
      }

      if (!email || !email.trim() || !email.includes('@')) {
        return res.status(400).json({ success: false, message: 'Debe ingresar un correo válido de contacto o institucional' });
      }

      if (!facultadDependencia || !facultadDependencia.trim()) {
        return res.status(400).json({ success: false, message: 'La facultad, dependencia o unidad orgánica es obligatoria' });
      }

      if (!celular || !celular.trim()) {
        return res.status(400).json({ success: false, message: 'El número de celular es obligatorio para el contacto' });
      }

      const cleanCelular = celular.replace(/\D/g, '');
      if (cleanCelular.length < 9) {
        return res.status(400).json({ success: false, message: 'El número de celular debe tener 9 dígitos' });
      }

      // 1. Guardar registro en base de datos para trazabilidad
      try {
        await dbPool.query(
          `INSERT INTO solicitudes_cuenta_ad (nombre_completo, dni, condicion, email, facultad_dependencia, celular, anexo)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            nombreCompleto.trim(),
            dni.trim(),
            condicion.trim(),
            email.trim().toLowerCase(),
            facultadDependencia.trim(),
            celular.trim(),
            anexo && anexo.trim() ? anexo.trim() : null,
          ]
        );
      } catch (dbErr: any) {
        console.warn('[DB Warning al registrar solicitud_cuenta_ad]:', dbErr.message);
      }

      // 2. Enviar correo automático formal a redes@lamolina.edu.pe y al solicitante
      await EmailService.notificarSolicitudCreacionUsuarioAD({
        nombreCompleto: nombreCompleto.trim(),
        dni: dni.trim(),
        condicion: condicion.trim(),
        email: email.trim().toLowerCase(),
        facultadDependencia: facultadDependencia.trim(),
        celular: celular.trim(),
        anexo: anexo && anexo.trim() ? anexo.trim() : undefined,
      });

      return res.status(201).json({
        success: true,
        message: 'Su solicitud ha sido enviada con éxito al Área de Redes y Telecomunicaciones (redes@lamolina.edu.pe). Recibirá sus credenciales de acceso institucional en su correo una vez creada su cuenta.',
      });
    } catch (error: any) {
      console.error('[AuthController.solicitarCuenta error]:', error);
      return res.status(500).json({
        success: false,
        message: 'Error al procesar la solicitud de cuenta',
      });
    }
  }
}
