import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { env } from '../config/env';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { getUserRoles, hasAnyRole, parsePositiveInt } from '../middlewares/security.middleware';
import { ConfigModel } from '../models/config.model';
import { EettAccessLevel, EettFirmaEstado, EettModalidadCompra, EettModel, EettStatus } from '../models/eett.model';
import { EettSchedulerService } from '../services/eett-scheduler.service';
import { EettPdfService } from '../services/eett-pdf.service';
import { GeminiService } from '../services/gemini.service';

interface EettPermissionsConfig {
  moduloActivo: boolean;
  permisoSolicitante: boolean;
  permisoValidadorOtic: boolean;
  rolesPermisos: Record<string, EettAccessLevel>;
  cacheTtlMeses: number;
  geminiModelo: string;
  cronAutoRefresh: boolean;
  cronHora: string;
  cronUltimaEjecucion: string;
  cronUltimoResumen: string;
  jefaturaFirmante: string;
  jefaturaCargo: string;
  unidadOperativaDefecto: string;
  poiPeiDefecto: string;
}

const OTIC_STAFF_ROLES = [
  'SUPERVISOR',
  'MESA_AYUDA',
  'TECNICO',
  'ESPECIALISTA_REDES',
  'ESPECIALISTA_DESARROLLO',
];

async function getEettConfig(): Promise<EettPermissionsConfig> {
  const [all, rolesPermisos] = await Promise.all([
    ConfigModel.getAll(),
    EettModel.getRoleAccessMap(),
  ]);
  const legacySol = all.eett_permiso_solicitante === 'true' || all.eett_permiso_solicitante === '1';
  const legacyVal = all.eett_permiso_validador_otic === 'true' || all.eett_permiso_validador_otic === '1';

  const solActive = rolesPermisos.SOLICITANTE
    ? rolesPermisos.SOLICITANTE !== 'NONE'
    : legacySol;
  const valActive = Object.keys(rolesPermisos).length > 0
    ? OTIC_STAFF_ROLES.some((r) => rolesPermisos[r] === 'VALIDATE')
    : legacyVal;

  return {
    moduloActivo: all.eett_modulo_activo !== 'false',
    permisoSolicitante: solActive,
    permisoValidadorOtic: valActive,
    rolesPermisos,
    cacheTtlMeses: Math.max(1, Math.min(parseInt(all.eett_cache_ttl_meses || '6', 10) || 6, 36)),
    geminiModelo: all.eett_gemini_modelo || 'auto',
    cronAutoRefresh: all.eett_cron_auto_refresh === 'true' || all.eett_cron_auto_refresh === '1',
    cronHora: all.eett_cron_hora || '02:00',
    cronUltimaEjecucion: all.eett_cron_ultima_ejecucion || '',
    cronUltimoResumen: all.eett_cron_ultimo_resumen || '',
    jefaturaFirmante: all.eett_jefatura_firmante || 'Ing. Jorge Luis Escobar Espinoza',
    jefaturaCargo: all.eett_jefatura_cargo || 'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
    unidadOperativaDefecto: all.eett_unidad_operativa_defecto || '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
    poiPeiDefecto: all.eett_poi_pei_defecto || 'AOI00009600027',
  };
}

async function evaluateUserCaps(req: AuthenticatedRequest, cfg: EettPermissionsConfig) {
  const user = req.user;
  if (!user) {
    return { isAdmin: false, canGenerate: false, canValidate: false, canAccess: false, accessSource: 'NONE' };
  }

  const isAdmin = hasAnyRole(user, ['ADMIN']);
  if (isAdmin) {
    return { isAdmin: true, canGenerate: true, canValidate: true, canAccess: true, accessSource: 'ADMIN' };
  }

  if (!cfg.moduloActivo) {
    return { isAdmin: false, canGenerate: false, canValidate: false, canAccess: false, accessSource: 'MODULE_OFF' };
  }

  // Prioridad 1: Asignación o bloqueo individual por usuario (eett_permisos_usuarios)
  const individualLevel = await EettModel.getUserAccessOverride(user.id);
  if (individualLevel === 'NONE') {
    return { isAdmin: false, canGenerate: false, canValidate: false, canAccess: false, accessSource: 'INDIVIDUAL_REVOKED' };
  }
  if (individualLevel === 'VALIDATE') {
    return { isAdmin: false, canGenerate: true, canValidate: true, canAccess: true, accessSource: 'INDIVIDUAL' };
  }
  if (individualLevel === 'GENERATE') {
    return { isAdmin: false, canGenerate: true, canValidate: false, canAccess: true, accessSource: 'INDIVIDUAL' };
  }

  // Prioridad 2: Permiso masivo por rol(es) del usuario
  const userRoles = getUserRoles(user);
  const levels = userRoles.map((r) => cfg.rolesPermisos[r] || 'NONE');
  const canValidate = levels.includes('VALIDATE');
  const canGenerate = canValidate || levels.includes('GENERATE');
  return {
    isAdmin: false,
    canGenerate,
    canValidate,
    canAccess: canGenerate || canValidate,
    accessSource: canGenerate || canValidate ? 'ROLE' : 'NONE',
  };
}

function inspectPdfDigitalSignature(buffer: Buffer): {
  hasEmbeddedSignature: boolean;
  detectedSubFilters: string[];
} {
  const content = buffer.toString('latin1');
  const hasTypeSig = /\/Type\s*\/Sig\b/.test(content);
  const hasByteRange = /\/ByteRange\s*\[\s*\d+\s+\d+\s+\d+\s+\d+\s*\]/.test(content);
  const matches = content.match(/\/SubFilter\s*\/([A-Za-z0-9_.]+)/g) || [];
  const detectedSubFilters = matches.map((m) => m.replace(/\/SubFilter\s*\//, '').trim());
  return {
    hasEmbeddedSignature: hasTypeSig && hasByteRange,
    detectedSubFilters,
  };
}

export class EettController {
  /**
   * Verificación pública ligera mediante QR o código correlativo (sin exponer PII ni detalles sensibles).
   */
  static async verifyPublicByQr(req: Request, res: Response) {
    try {
      const code = String(req.params.code || '').trim();
      if (!code || code.length < 6) {
        return res.status(400).json({ success: false, message: 'Código de verificación inválido' });
      }
      const doc = await EettModel.findSolicitudByQrOrCode(code);
      if (!doc) {
        return res.status(404).json({ success: false, message: 'Documento EE.TT. no encontrado en el registro UNALM' });
      }
      const meta = doc.firma_digital_metadata || {};
      const cond = doc.condiciones_anexo || {};
      return res.json({
        success: true,
        data: {
          codigo_correlativo: doc.codigo_correlativo,
          codigo_verificacion_qr: doc.codigo_verificacion_qr,
          nombre_equipo: doc.nombre_equipo,
          cantidad: doc.cantidad,
          unidad_medida: doc.unidad_medida,
          unidad_operativa: doc.unidad_operativa,
          dependencia_solicitante: doc.dependencia_solicitante,
          codigo_poi_pei: doc.codigo_poi_pei,
          modalidad_compra: doc.modalidad_compra,
          categoria_peru_compras: doc.categoria_peru_compras,
          objeto_contratacion: doc.objeto_contratacion,
          specs_count: Array.isArray(doc.especificaciones) ? doc.especificaciones.length : 0,
          solicitante_nombre: doc.solicitante_nombre || 'Área Usuaria UNALM',
          estado: doc.estado,
          validador_nombre: doc.validador_nombre || null,
          fecha_validacion: doc.fecha_validacion,
          jefatura_firmante: cond.jefatura_firmante || 'Ing. Jorge Luis Escobar Espinoza',
          jefatura_cargo: cond.jefatura_cargo || 'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
          firma_digital_estado: doc.firma_digital_estado,
          firma_digital_sha256: doc.firma_digital_sha256,
          firma_digital_fecha: doc.firma_digital_fecha,
          firmado_por_nombre: doc.firmado_por_nombre || meta.firmanteNombre || null,
          has_signed_pdf: Boolean(doc.firma_digital_ruta),
          firma_resumen: doc.firma_digital_sha256
            ? {
                signMode: meta.signMode || (doc.firma_digital_ruta ? 'PDF_SUBIDO' : 'NAVEGADOR'),
                firmanteNombre: meta.firmanteNombre || doc.firmado_por_nombre || null,
                certificadoTitular: meta.certificadoTitular || null,
                certificadoEmisor: meta.certificadoEmisor || null,
                numeroSerieCertificado: meta.numeroSerieCertificado || null,
                validoHasta: meta.validoHasta || null,
                cryptographicallyVerified: Boolean(meta.cryptographicallyVerified),
                hasEmbeddedCryptographicSig: Boolean(meta.hasEmbeddedCryptographicSig),
                observacionFirma: meta.observacionFirma || null,
              }
            : null,
          creado_en: doc.creado_en,
        },
      });
    } catch {
      return res.status(500).json({ success: false, message: 'Error verificando documento EE.TT.' });
    }
  }

  /**
   * Obtiene permisos efectivos y configuración actual del módulo EE.TT.
   */
  static async getConfig(req: AuthenticatedRequest, res: Response) {
    try {
      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);

      return res.json({
        success: true,
        data: {
          ...caps,
          moduloActivo: cfg.moduloActivo,
          permisoSolicitante: cfg.permisoSolicitante,
          permisoValidadorOtic: cfg.permisoValidadorOtic,
          cacheTtlMeses: cfg.cacheTtlMeses,
          cronAutoRefresh: cfg.cronAutoRefresh,
          jefaturaFirmante: cfg.jefaturaFirmante,
          jefaturaCargo: cfg.jefaturaCargo,
          unidadOperativaDefecto: cfg.unidadOperativaDefecto,
          poiPeiDefecto: cfg.poiPeiDefecto,
          ...(caps.isAdmin
            ? {
                geminiModelo: cfg.geminiModelo,
                apiKeyConfigured: GeminiService.isConfigured(),
                cronHora: cfg.cronHora,
                cronUltimaEjecucion: cfg.cronUltimaEjecucion,
                cronUltimoResumen: cfg.cronUltimoResumen,
              }
            : {}),
        },
      });
    } catch (error: any) {
      console.error('[EettController.getConfig error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar configuración EE.TT.' });
    }
  }

  /**
   * Actualiza en tiempo real los permisos, cron nocturno y parámetros institucionales (Exclusivo Admin General).
   */
  static async updateConfig(req: AuthenticatedRequest, res: Response) {
    try {
      const {
        moduloActivo,
        permisoSolicitante,
        permisoValidadorOtic,
        cacheTtlMeses,
        geminiModelo,
        cronAutoRefresh,
        cronHora,
        jefaturaFirmante,
        jefaturaCargo,
        unidadOperativaDefecto,
        poiPeiDefecto,
      } = req.body;

      if (moduloActivo !== undefined) {
        await ConfigModel.set('eett_modulo_activo', Boolean(moduloActivo) ? 'true' : 'false');
      }
      if (permisoSolicitante !== undefined) {
        const enabled = Boolean(permisoSolicitante);
        await ConfigModel.set('eett_permiso_solicitante', enabled ? 'true' : 'false');
        await EettModel.saveRoleAccessMap({ SOLICITANTE: enabled ? 'GENERATE' : 'NONE' });
      }
      if (permisoValidadorOtic !== undefined) {
        const enabled = Boolean(permisoValidadorOtic);
        await ConfigModel.set('eett_permiso_validador_otic', enabled ? 'true' : 'false');
        const map: Record<string, EettAccessLevel> = {};
        for (const r of OTIC_STAFF_ROLES) {
          map[r] = enabled ? 'VALIDATE' : 'NONE';
        }
        await EettModel.saveRoleAccessMap(map);
      }
      if (cacheTtlMeses !== undefined) {
        const ttl = Math.max(1, Math.min(parseInt(String(cacheTtlMeses), 10) || 6, 36));
        await ConfigModel.set('eett_cache_ttl_meses', String(ttl));
      }
      if (geminiModelo !== undefined && String(geminiModelo).trim()) {
        await ConfigModel.set('eett_gemini_modelo', String(geminiModelo).trim());
      }
      if (cronAutoRefresh !== undefined) {
        await ConfigModel.set('eett_cron_auto_refresh', Boolean(cronAutoRefresh) ? 'true' : 'false');
      }
      if (cronHora !== undefined && /^\d{2}:\d{2}$/.test(String(cronHora).trim())) {
        await ConfigModel.set('eett_cron_hora', String(cronHora).trim());
      }
      if (jefaturaFirmante !== undefined) {
        await ConfigModel.set('eett_jefatura_firmante', String(jefaturaFirmante).trim());
      }
      if (jefaturaCargo !== undefined) {
        await ConfigModel.set('eett_jefatura_cargo', String(jefaturaCargo).trim());
      }
      if (unidadOperativaDefecto !== undefined) {
        await ConfigModel.set('eett_unidad_operativa_defecto', String(unidadOperativaDefecto).trim());
      }
      if (poiPeiDefecto !== undefined) {
        await ConfigModel.set('eett_poi_pei_defecto', String(poiPeiDefecto).trim());
      }

      const updated = await getEettConfig();
      return res.json({
        success: true,
        message: 'Configuración, permisos y parámetros del módulo EE.TT. actualizados en tiempo real',
        data: {
          ...updated,
          apiKeyConfigured: GeminiService.isConfigured(),
        },
      });
    } catch (error: any) {
      console.error('[EettController.updateConfig error]:', error);
      return res.status(500).json({ success: false, message: 'Error al guardar configuración EE.TT.' });
    }
  }

  // ============================================================================
  // CONTROL DE ACCESO GRANULAR EE.TT. (EXCLUSIVO ADMINISTRADOR GENERAL)
  // ============================================================================

  static async getAccessControl(_req: AuthenticatedRequest, res: Response) {
    try {
      const [cfg, summary] = await Promise.all([
        getEettConfig(),
        EettModel.listAccessControlSummary(),
      ]);
      return res.json({
        success: true,
        data: {
          moduloActivo: cfg.moduloActivo,
          roles: summary.roles,
          userAssignments: summary.userAssignments,
        },
      });
    } catch (error: any) {
      console.error('[EettController.getAccessControl error]:', error);
      return res.status(500).json({ success: false, message: 'Error al consultar control de acceso EE.TT.' });
    }
  }

  static async updateRolesAccess(req: AuthenticatedRequest, res: Response) {
    try {
      const { rolesPermisos } = req.body || {};
      if (!rolesPermisos || typeof rolesPermisos !== 'object') {
        return res.status(400).json({ success: false, message: 'Debe enviar el mapa rolesPermisos válido' });
      }
      await EettModel.saveRoleAccessMap(rolesPermisos);

      // Mantener sincronizadas las banderas legacy
      const updatedMap = await EettModel.getRoleAccessMap();
      const solActive = (updatedMap.SOLICITANTE || 'NONE') !== 'NONE';
      const valActive = OTIC_STAFF_ROLES.some((r) => updatedMap[r] === 'VALIDATE');
      await ConfigModel.set('eett_permiso_solicitante', solActive ? 'true' : 'false');
      await ConfigModel.set('eett_permiso_validador_otic', valActive ? 'true' : 'false');

      const summary = await EettModel.listAccessControlSummary();
      return res.json({
        success: true,
        message: 'Permisos masivos por rol actualizados correctamente',
        data: summary,
      });
    } catch (error: any) {
      console.error('[EettController.updateRolesAccess error]:', error);
      return res.status(500).json({ success: false, message: 'Error al actualizar permisos masivos por rol' });
    }
  }

  static async searchAccessUsers(req: AuthenticatedRequest, res: Response) {
    try {
      const q = String(req.query.q || '').trim();
      const users = await EettModel.searchUsersForAccess(q);
      return res.json({ success: true, data: users });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al buscar usuarios' });
    }
  }

  static async upsertUserAccess(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });
      const usuarioId = parsePositiveInt(req.body?.usuarioId);
      const nivel = String(req.body?.nivel || 'GENERATE').toUpperCase() as EettAccessLevel;
      const nota = req.body?.nota ? String(req.body.nota) : undefined;

      if (!usuarioId) {
        return res.status(400).json({ success: false, message: 'usuarioId inválido' });
      }
      if (!['NONE', 'GENERATE', 'VALIDATE'].includes(nivel)) {
        return res.status(400).json({ success: false, message: 'Nivel de permiso inválido' });
      }

      await EettModel.upsertUserAccessOverride(usuarioId, nivel, req.user.id, nota);
      const summary = await EettModel.listAccessControlSummary();
      return res.json({
        success: true,
        message: 'Asignación individual EE.TT. guardada correctamente',
        data: summary,
      });
    } catch (error: any) {
      console.error('[EettController.upsertUserAccess error]:', error);
      return res.status(500).json({ success: false, message: 'Error al asignar permiso individual' });
    }
  }

  static async deleteUserAccess(req: AuthenticatedRequest, res: Response) {
    try {
      const usuarioId = parsePositiveInt(req.params.usuarioId);
      if (!usuarioId) {
        return res.status(400).json({ success: false, message: 'usuarioId inválido' });
      }
      await EettModel.removeUserAccessOverride(usuarioId);
      const summary = await EettModel.listAccessControlSummary();
      return res.json({
        success: true,
        message: 'Asignación individual eliminada (el usuario regresa al permiso de su rol)',
        data: summary,
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: 'Error al eliminar asignación individual' });
    }
  }

  /**
   * Diagnóstico en vivo de Gemini API (Exclusivo Admin General).
   */
  static async testGeminiConnection(_req: AuthenticatedRequest, res: Response) {
    try {
      const cfg = await getEettConfig();
      const diagnostic = await GeminiService.testConnectivity(cfg.geminiModelo);
      return res.json({
        success: diagnostic.connected,
        message: diagnostic.message,
        data: diagnostic,
      });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        message: error.message || 'Error ejecutando diagnóstico de Gemini API',
      });
    }
  }

  // ===========================================================================
  // PLANTILLAS PARAMETRIZABLES Y BASE DE CONOCIMIENTO INTERNA
  // ===========================================================================
  static async listPlantillas(req: AuthenticatedRequest, res: Response) {
    try {
      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.canAccess) {
        return res.status(403).json({ success: false, message: 'Módulo EE.TT. no habilitado para su rol.' });
      }
      const includeInactive = caps.isAdmin && req.query.all === '1';
      const items = await EettModel.listPlantillas(!includeInactive);
      return res.json({ success: true, data: items });
    } catch (error: any) {
      console.error('[EettController.listPlantillas error]:', error);
      return res.status(500).json({ success: false, message: 'Error al listar plantillas EE.TT.' });
    }
  }

  static async createPlantilla(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.body?.nombre) {
        return res.status(400).json({ success: false, message: 'El nombre de la plantilla es obligatorio.' });
      }
      const created = await EettModel.createPlantilla({
        ...req.body,
        creadoPorId: req.user?.id,
      });
      return res.status(201).json({
        success: true,
        message: `Plantilla "${created.nombre}" creada en la Base de Conocimiento Interna`,
        data: created,
      });
    } catch (error: any) {
      console.error('[EettController.createPlantilla error]:', error);
      return res.status(500).json({ success: false, message: error.message || 'Error al crear plantilla' });
    }
  }

  static async updatePlantilla(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID de plantilla inválido' });
      const existing = await EettModel.findPlantillaById(id);
      if (!existing) return res.status(404).json({ success: false, message: 'Plantilla no encontrada' });

      const updated = await EettModel.updatePlantilla(id, req.body);
      return res.json({
        success: true,
        message: `Plantilla "${updated?.nombre || existing.nombre}" actualizada`,
        data: updated,
      });
    } catch (error: any) {
      console.error('[EettController.updatePlantilla error]:', error);
      return res.status(500).json({ success: false, message: error.message || 'Error actualizando plantilla' });
    }
  }

  static async deletePlantilla(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID de plantilla inválido' });
      await EettModel.deletePlantilla(id);
      return res.json({ success: true, message: 'Plantilla eliminada de la Base de Conocimiento Interna' });
    } catch {
      return res.status(500).json({ success: false, message: 'Error eliminando plantilla' });
    }
  }

  // ===========================================================================
  // GENERACIÓN IA + CACHÉ INTELIGENTE + CRUD CATÁLOGO LOCAL
  // ===========================================================================
  static async generateDraft(req: AuthenticatedRequest, res: Response) {
    try {
      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.canGenerate && !caps.canValidate) {
        return res.status(403).json({
          success: false,
          message: 'El Generador Inteligente de EE.TT. aún no se encuentra habilitado para su rol.',
        });
      }

      const {
        query,
        cantidad,
        dependencia,
        finalidadPublica,
        forzarRenovacion,
        modalidadCompra,
        plantillaId,
      } = req.body;

      if (!query || String(query).trim().length < 3) {
        return res.status(400).json({
          success: false,
          message: 'Describa el equipo tecnológico o bien a adquirir (mínimo 3 caracteres).',
        });
      }

      const cleanQuery = String(query).trim();
      const normalizedKey = EettModel.normalizeKey(cleanQuery);

      let plantilla = null;
      if (plantillaId) {
        const parsedTplId = parsePositiveInt(String(plantillaId));
        if (parsedTplId) plantilla = await EettModel.findPlantillaById(parsedTplId);
      }

      // 1. Verificar caché local vigente salvo renovación forzada
      const forceFresh = Boolean(forzarRenovacion) && (caps.isAdmin || caps.canValidate);
      if (!forceFresh) {
        const cached = await EettModel.findCacheByKey(normalizedKey, false);
        if (cached) {
          await EettModel.incrementCacheHit(cached.id);
          return res.json({
            success: true,
            message: 'Especificaciones recuperadas desde el catálogo local vigente (caché optimizado)',
            data: {
              fromCache: true,
              cacheId: cached.id,
              origen_fuente: cached.origen_fuente,
              modalidad_sugerida:
                cached.modalidad_compra === 'PERU_COMPRAS'
                  ? 'PERU_COMPRAS'
                  : cached.modalidad_compra === 'CONTRATO_MENOR'
                    ? 'CONTRATO_MENOR'
                    : (modalidadCompra || 'CONTRATO_MENOR'),
              unidad_medida_sugerida: cached.unidad_medida,
              actualizadoEn: cached.actualizado_en,
              expiraEn: cached.expira_en,
              nombre_equipo: cached.nombre_equipo,
              categoria_peru_compras: cached.categoria_peru_compras,
              codigo_referencia: cached.codigo_referencia,
              resumen_objeto: cached.resumen_objeto,
              finalidad_publica_sugerida: cached.finalidad_publica_sugerida,
              objetivo_contratacion_sugerido: plantilla?.objetivo_contratacion_base || cached.resumen_objeto,
              especificaciones: cached.especificaciones,
              garantia_condiciones: cached.garantia_condiciones,
              soporte_tecnico_sugerido:
                plantilla?.condiciones_complementarias?.soporte_tecnico ||
                'Soporte técnico ante fallas dentro del periodo de garantía.',
              mantenimiento_preventivo_sugerido:
                plantilla?.condiciones_complementarias?.mantenimiento_preventivo || 'NO APLICA',
              capacitacion_sugerida: plantilla?.condiciones_complementarias?.capacitacion || 'NO APLICA',
              entregables_y_pruebas: cached.entregables_y_pruebas,
              plazo_entrega_sugerido: cached.plazo_entrega_sugerido,
              observaciones_normativa: cached.observaciones_normativa,
              modelo_ia_usado: cached.modelo_ia_usado,
            },
          });
        }
      }

      // 2. Consultar Gemini IA contextualizado con modalidad + base de conocimiento interna
      const mod = (['CONTRATO_MENOR', 'PERU_COMPRAS', 'MIXTO'].includes(String(modalidadCompra || '').toUpperCase())
        ? String(modalidadCompra).toUpperCase()
        : (plantilla?.tipo_contratacion || 'CONTRATO_MENOR')) as EettModalidadCompra;

      const generated = await GeminiService.generateTechnicalSpecs(cleanQuery, {
        cantidad: cantidad ? parseInt(String(cantidad), 10) : undefined,
        dependencia: dependencia ? String(dependencia) : req.user?.facultad_dependencia,
        finalidadPublica: finalidadPublica ? String(finalidadPublica) : plantilla?.finalidad_publica_base,
        modalidadCompra: mod,
        plantillaNombre: plantilla?.nombre,
        baseConocimientoSpecs: plantilla?.especificaciones_base,
        preferredModel: cfg.geminiModelo,
      });

      const savedCache = await EettModel.upsertCache(normalizedKey, generated, cfg.cacheTtlMeses, req.user?.id, {
        origenFuente: 'IA_GEMINI',
        modalidadCompra: mod === 'PERU_COMPRAS' ? 'PERU_COMPRAS' : mod === 'CONTRATO_MENOR' ? 'CONTRATO_MENOR' : 'AMBAS',
        unidadMedida: generated.unidad_medida_sugerida || plantilla?.unidad_medida || 'Unidad',
        editadoManualmente: false,
      });

      return res.json({
        success: true,
        message: `Especificaciones generadas exitosamente con ${generated.modelo_ia_usado} y almacenadas en caché (${cfg.cacheTtlMeses} meses)`,
        data: {
          fromCache: false,
          cacheId: savedCache.id,
          origen_fuente: savedCache.origen_fuente,
          actualizadoEn: savedCache.actualizado_en,
          expiraEn: savedCache.expira_en,
          ...generated,
        },
      });
    } catch (error: any) {
      console.error('[EettController.generateDraft error]:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Error al generar especificaciones técnicas con IA',
      });
    }
  }

  static async listCache(req: AuthenticatedRequest, res: Response) {
    try {
      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.isAdmin && !caps.canValidate) {
        return res.status(403).json({ success: false, message: 'No tiene permisos para administrar el catálogo y caché EE.TT.' });
      }
      const items = await EettModel.listCache();
      return res.json({ success: true, data: items });
    } catch {
      return res.status(500).json({ success: false, message: 'Error al listar catálogo y caché EE.TT.' });
    }
  }

  /**
   * Crear manualmente un producto curado en el catálogo local (ideal para compras menores sin Perú Compras). Exclusivo Admin.
   */
  static async createManualCacheItem(req: AuthenticatedRequest, res: Response) {
    try {
      const {
        nombre_equipo,
        categoria_peru_compras,
        codigo_referencia,
        resumen_objeto,
        finalidad_publica_sugerida,
        especificaciones,
        garantia_condiciones,
        entregables_y_pruebas,
        plazo_entrega_sugerido,
        observaciones_normativa,
        modalidad_compra,
        unidad_medida,
        precio_referencial_info,
        ttl_meses,
      } = req.body;

      if (!nombre_equipo || String(nombre_equipo).trim().length < 3) {
        return res.status(400).json({ success: false, message: 'El nombre del bien/producto es obligatorio.' });
      }

      const cfg = await getEettConfig();
      const key = EettModel.normalizeKey(String(nombre_equipo));
      const ttl = Math.max(1, Math.min(parseInt(String(ttl_meses || cfg.cacheTtlMeses), 10) || cfg.cacheTtlMeses, 36));
      const cleanSpecs = Array.isArray(especificaciones) ? especificaciones : [];

      const created = await EettModel.upsertCache(
        key,
        {
          nombre_equipo: String(nombre_equipo).trim(),
          categoria_peru_compras: String(categoria_peru_compras || 'Contrato Menor UNALM (Catálogo Interno OTIC)').trim(),
          codigo_referencia: String(codigo_referencia || 'CATALOGO-INTERNO-OTIC').trim(),
          modalidad_sugerida: modalidad_compra === 'PERU_COMPRAS' ? 'PERU_COMPRAS' : 'CONTRATO_MENOR',
          unidad_medida_sugerida: String(unidad_medida || 'Unidad').trim(),
          resumen_objeto: String(resumen_objeto || `Adquisición de ${nombre_equipo}`).trim(),
          finalidad_publica_sugerida: String(finalidad_publica_sugerida || '').trim(),
          objetivo_contratacion_sugerido: String(resumen_objeto || '').trim(),
          especificaciones: cleanSpecs,
          garantia_condiciones: String(garantia_condiciones || 'Mínimo 12 meses de garantía comercial contra defectos de fábrica.').trim(),
          soporte_tecnico_sugerido: 'Soporte técnico ante defectos dentro del periodo de garantía.',
          mantenimiento_preventivo_sugerido: 'NO APLICA',
          capacitacion_sugerida: 'NO APLICA',
          entregables_y_pruebas: String(entregables_y_pruebas || 'Guía de remisión y certificado de garantía comercial.').trim(),
          plazo_entrega_sugerido: String(plazo_entrega_sugerido || 'Hasta diez (10) días calendarios').trim(),
          observaciones_normativa: String(observaciones_normativa || 'Producto curado en Base de Conocimiento Interna OTIC UNALM.').trim(),
          modelo_ia_usado: 'CURADO_MANUAL_OTIC',
        },
        ttl,
        req.user?.id,
        {
          origenFuente: 'MANUAL_INTERNO',
          modalidadCompra: modalidad_compra || 'CONTRATO_MENOR',
          unidadMedida: String(unidad_medida || 'Unidad').trim(),
          precioReferencialInfo: precio_referencial_info ? String(precio_referencial_info).trim() : undefined,
          editadoManualmente: true,
        }
      );

      return res.status(201).json({
        success: true,
        message: `Producto "${created.nombre_equipo}" registrado en el Catálogo Local EE.TT.`,
        data: created,
      });
    } catch (error: any) {
      console.error('[EettController.createManualCacheItem error]:', error);
      return res.status(500).json({ success: false, message: error.message || 'Error creando producto en caché' });
    }
  }

  /**
   * Edita y personaliza la data guardada de un producto en el Mantenimiento de Catálogo y Caché Local (Admin).
   */
  static async updateCacheItem(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID de caché inválido' });

      const existing = await EettModel.findCacheById(id);
      if (!existing) return res.status(404).json({ success: false, message: 'Producto no encontrado en caché' });

      const nextOrigin = existing.origen_fuente === 'IA_GEMINI' ? 'MIXTO' : existing.origen_fuente;
      const updated = await EettModel.updateCacheById(id, {
        ...req.body,
        origen_fuente: req.body.origen_fuente || nextOrigin,
        editado_manualmente: true,
      });

      return res.json({
        success: true,
        message: `Producto "${updated?.nombre_equipo}" actualizado y protegido de sobrescritura automática`,
        data: updated,
      });
    } catch (error: any) {
      console.error('[EettController.updateCacheItem error]:', error);
      return res.status(500).json({ success: false, message: error.message || 'Error actualizando producto en caché' });
    }
  }

  static async refreshCacheItem(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID de caché inválido' });

      const existing = await EettModel.findCacheById(id);
      if (!existing) return res.status(404).json({ success: false, message: 'Producto no encontrado en caché' });

      const cfg = await getEettConfig();
      const mod: EettModalidadCompra =
        existing.modalidad_compra === 'PERU_COMPRAS'
          ? 'PERU_COMPRAS'
          : existing.modalidad_compra === 'CONTRATO_MENOR'
            ? 'CONTRATO_MENOR'
            : 'MIXTO';

      const fresh = await GeminiService.generateTechnicalSpecs(existing.nombre_equipo, {
        modalidadCompra: mod,
        preferredModel: cfg.geminiModelo,
      });
      const updated = await EettModel.upsertCache(existing.clave_busqueda, fresh, cfg.cacheTtlMeses, req.user?.id, {
        origenFuente: 'IA_GEMINI',
        modalidadCompra: existing.modalidad_compra,
        unidadMedida: existing.unidad_medida,
        editadoManualmente: false,
      });

      return res.json({
        success: true,
        message: `Producto "${updated.nombre_equipo}" renovado con ${fresh.modelo_ia_usado} (vigente ${cfg.cacheTtlMeses} meses)`,
        data: updated,
      });
    } catch (error: any) {
      console.error('[EettController.refreshCacheItem error]:', error);
      return res.status(500).json({ success: false, message: error.message || 'Error renovando producto con Gemini IA' });
    }
  }

  static async runAutoRefreshNow(req: AuthenticatedRequest, res: Response) {
    try {
      const batch = await EettSchedulerService.runBatch('MANUAL', req.user?.id);
      return res.json({
        success: true,
        message: batch.summary,
        data: batch,
      });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        message: error.message || 'Error ejecutando renovación automática del caché',
      });
    }
  }

  static async deleteCacheItem(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID inválido' });
      await EettModel.deleteCacheById(id);
      return res.json({ success: true, message: 'Producto eliminado del caché local' });
    } catch {
      return res.status(500).json({ success: false, message: 'Error al eliminar producto del caché' });
    }
  }

  static async purgeExpiredCache(_req: AuthenticatedRequest, res: Response) {
    try {
      const deleted = await EettModel.purgeExpiredCache();
      return res.json({
        success: true,
        message: `Se depuraron ${deleted} registro(s) expirados del caché local`,
        deletedCount: deleted,
      });
    } catch {
      return res.status(500).json({ success: false, message: 'Error depurando registros expirados' });
    }
  }

  // ===========================================================================
  // SOLICITUDES EE.TT. (CRUD TOTAL ADMIN + VALIDACIÓN OTIC + FIRMA DIGITAL)
  // ===========================================================================
  static async createSolicitud(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });
      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.canGenerate && !caps.canValidate) {
        return res.status(403).json({
          success: false,
          message: 'No tiene permisos habilitados para registrar Especificaciones Técnicas.',
        });
      }

      const {
        cacheId,
        modalidadCompra,
        plantillaId,
        unidadOperativa,
        codigoPoiPei,
        nombreEquipo,
        cantidad,
        unidadMedida,
        categoriaPeruCompras,
        objetoContratacion,
        finalidadPublica,
        objetivoContratacion,
        especificaciones,
        garantiaCondiciones,
        entregablesYPruebas,
        plazoEntrega,
        lugarEntrega,
        horarioEntrega,
        requisitosProveedor,
        tiempoMinimoExperiencia,
        requierePersonalEspecializado,
        formaPagoConformidad,
        totalPagos,
        observacionesContratacion,
        condicionesAnexo,
        enviarARevision,
      } = req.body;

      if (!nombreEquipo || !objetoContratacion || !Array.isArray(especificaciones) || especificaciones.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Complete denominación del bien, objeto de contratación y al menos una especificación técnica.',
        });
      }

      const initialStatus: EettStatus = enviarARevision ? 'EN_REVISION_OTIC' : 'BORRADOR';
      const created = await EettModel.createSolicitud({
        solicitanteId: req.user.id,
        dependenciaSolicitante: req.body.dependenciaSolicitante || req.user.facultad_dependencia || 'UNALM',
        modalidadCompra: modalidadCompra || 'CONTRATO_MENOR',
        plantillaId: plantillaId ? Number(plantillaId) : null,
        unidadOperativa: unidadOperativa || cfg.unidadOperativaDefecto,
        codigoPoiPei: codigoPoiPei || cfg.poiPeiDefecto,
        cacheId: cacheId ? Number(cacheId) : null,
        nombreEquipo: String(nombreEquipo).trim(),
        cantidad: Number(cantidad) || 1,
        unidadMedida: unidadMedida ? String(unidadMedida).trim() : 'Unidad',
        categoriaPeruCompras: categoriaPeruCompras ? String(categoriaPeruCompras).trim() : 'Contrato Menor UNALM',
        objetoContratacion: String(objetoContratacion).trim(),
        finalidadPublica: finalidadPublica ? String(finalidadPublica).trim() : '',
        objetivoContratacion: objetivoContratacion ? String(objetivoContratacion).trim() : '',
        especificaciones,
        garantiaCondiciones: garantiaCondiciones ? String(garantiaCondiciones).trim() : '',
        entregablesYPruebas: entregablesYPruebas ? String(entregablesYPruebas).trim() : '',
        plazoEntrega: plazoEntrega ? String(plazoEntrega).trim() : undefined,
        lugarEntrega: lugarEntrega ? String(lugarEntrega).trim() : undefined,
        horarioEntrega: horarioEntrega ? String(horarioEntrega).trim() : undefined,
        requisitosProveedor: requisitosProveedor ? String(requisitosProveedor).trim() : undefined,
        tiempoMinimoExperiencia: tiempoMinimoExperiencia ? String(tiempoMinimoExperiencia).trim() : undefined,
        requierePersonalEspecializado: requierePersonalEspecializado ? String(requierePersonalEspecializado).trim() : undefined,
        formaPagoConformidad: formaPagoConformidad ? String(formaPagoConformidad).trim() : undefined,
        totalPagos: totalPagos ? String(totalPagos).trim() : undefined,
        observacionesContratacion: observacionesContratacion ? String(observacionesContratacion).trim() : '',
        condicionesAnexo: {
          jefatura_firmante: cfg.jefaturaFirmante,
          jefatura_cargo: cfg.jefaturaCargo,
          ...(condicionesAnexo || {}),
        },
        estado: initialStatus,
      });

      return res.status(201).json({
        success: true,
        message: enviarARevision
          ? `Especificación Técnica ${created.codigo_correlativo} enviada a revisión de OTIC`
          : `Borrador ${created.codigo_correlativo} guardado exitosamente`,
        data: {
          ...created,
          estado: initialStatus,
        },
      });
    } catch (error: any) {
      console.error('[EettController.createSolicitud error]:', error);
      return res.status(500).json({ success: false, message: 'Error al registrar especificación técnica' });
    }
  }

  static async listSolicitudes(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });
      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.canAccess) {
        return res.status(403).json({ success: false, message: 'Módulo EE.TT. no habilitado para su rol.' });
      }

      const { estado, search } = req.query;
      const solicitanteFilter = !caps.canValidate ? req.user.id : undefined;

      const items = await EettModel.listSolicitudes({
        solicitanteId: solicitanteFilter,
        estado: estado as string,
        search: search as string,
      });

      return res.json({ success: true, data: items });
    } catch {
      return res.status(500).json({ success: false, message: 'Error al listar solicitudes EE.TT.' });
    }
  }

  static async updateAndValidateSolicitud(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID inválido' });

      const existing = await EettModel.findSolicitudById(id);
      if (!existing) return res.status(404).json({ success: false, message: 'Solicitud EE.TT. no encontrada' });

      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.canAccess) {
        return res.status(403).json({ success: false, message: 'Sin acceso al módulo EE.TT.' });
      }

      const isOwner = existing.solicitante_id === req.user.id;
      if (!caps.canValidate && !isOwner) {
        return res.status(403).json({ success: false, message: 'No tiene permisos para modificar esta EE.TT.' });
      }

      const {
        dependenciaSolicitante,
        modalidadCompra,
        unidadOperativa,
        codigoPoiPei,
        nombreEquipo,
        cantidad,
        unidadMedida,
        categoriaPeruCompras,
        objetoContratacion,
        finalidadPublica,
        objetivoContratacion,
        especificaciones,
        garantiaCondiciones,
        entregablesYPruebas,
        plazoEntrega,
        lugarEntrega,
        horarioEntrega,
        requisitosProveedor,
        tiempoMinimoExperiencia,
        requierePersonalEspecializado,
        formaPagoConformidad,
        totalPagos,
        observacionesContratacion,
        condicionesAnexo,
        estado,
        observacionValidador,
      } = req.body;

      // Validar transiciones permitidas según rol
      let nextEstado: EettStatus | undefined = undefined;
      let validadorOticId: number | null | undefined = undefined;
      let fechaValidacion: Date | null | undefined = undefined;
      let rollbackFirmaReset: Partial<{
        firmaDigitalEstado: EettFirmaEstado;
        firmaDigitalSha256: string | null;
        firmaDigitalFecha: Date | null;
      }> = {};

      if (estado !== undefined && estado !== existing.estado) {
        const target = String(estado) as EettStatus;
        if (['VALIDADO_OTIC', 'OBSERVADO', 'RECHAZADO'].includes(target)) {
          if (!caps.canValidate) {
            return res.status(403).json({
              success: false,
              message: 'Solo un Validador OTIC autorizado o Administrador puede aprobar, observar o rechazar EE.TT.',
            });
          }
          if (
            (target === 'OBSERVADO' || target === 'RECHAZADO') &&
            (!observacionValidador || String(observacionValidador).trim().length < 5)
          ) {
            return res.status(400).json({
              success: false,
              message: 'Debe ingresar una observación técnica detallando el motivo (mínimo 5 caracteres).',
            });
          }
          nextEstado = target;
          validadorOticId = req.user.id;
          if (target === 'VALIDADO_OTIC') {
            fechaValidacion = new Date();
          } else if (existing.estado === 'VALIDADO_OTIC') {
            // Retroceso desde VALIDADO_OTIC hacia OBSERVADO / RECHAZADO
            fechaValidacion = null;
            rollbackFirmaReset = {
              firmaDigitalEstado: 'PENDIENTE',
              firmaDigitalSha256: null,
              firmaDigitalFecha: null,
            };
          }
        } else if (['EN_REVISION_OTIC', 'BORRADOR'].includes(target)) {
          if (existing.estado === 'VALIDADO_OTIC' && !caps.isAdmin && !caps.canValidate) {
            return res.status(403).json({
              success: false,
              message: 'Solo un Validador OTIC autorizado o Administrador puede quitar el estado VALIDADO_OTIC y retroceder la fase.',
            });
          }
          nextEstado = target;
          if (existing.estado === 'VALIDADO_OTIC') {
            validadorOticId = null;
            fechaValidacion = null;
            rollbackFirmaReset = {
              firmaDigitalEstado: 'PENDIENTE',
              firmaDigitalSha256: null,
              firmaDigitalFecha: null,
            };
          }
        }
      }

      if (!caps.isAdmin && !caps.canValidate && existing.estado === 'VALIDADO_OTIC') {
        return res.status(403).json({
          success: false,
          message: 'Esta Especificación Técnica ya cuenta con sello VALIDADO_OTIC y no puede modificarse.',
        });
      }

      await EettModel.updateSolicitud(id, {
        dependenciaSolicitante,
        modalidadCompra,
        unidadOperativa,
        codigoPoiPei,
        nombreEquipo,
        cantidad,
        unidadMedida,
        categoriaPeruCompras,
        objetoContratacion,
        finalidadPublica,
        objetivoContratacion,
        especificaciones,
        garantiaCondiciones,
        entregablesYPruebas,
        plazoEntrega,
        lugarEntrega,
        horarioEntrega,
        requisitosProveedor,
        tiempoMinimoExperiencia,
        requierePersonalEspecializado,
        formaPagoConformidad,
        totalPagos,
        observacionesContratacion,
        condicionesAnexo,
        estado: nextEstado,
        validadorOticId,
        observacionValidador: observacionValidador !== undefined ? String(observacionValidador).trim() : undefined,
        fechaValidacion,
        ...rollbackFirmaReset,
      });

      const updated = await EettModel.findSolicitudById(id);
      return res.json({
        success: true,
        message:
          nextEstado === 'VALIDADO_OTIC'
            ? `EE.TT. ${existing.codigo_correlativo} aprobada con estado oficial VALIDADO_OTIC`
            : `Especificación Técnica ${existing.codigo_correlativo} actualizada correctamente`,
        data: updated,
      });
    } catch (error: any) {
      console.error('[EettController.updateAndValidateSolicitud error]:', error);
      return res.status(500).json({ success: false, message: 'Error al actualizar especificación técnica' });
    }
  }

  /**
   * Acceso CRUD total para Admin General: eliminar definitivamente una solicitud de EE.TT.
   */
  static async deleteSolicitud(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID inválido' });
      const existing = await EettModel.findSolicitudById(id);
      if (!existing) return res.status(404).json({ success: false, message: 'Solicitud EE.TT. no encontrada' });

      if (existing.firma_digital_ruta) {
        const abs = path.join(env.UPLOAD_DIR, path.basename(existing.firma_digital_ruta));
        if (fs.existsSync(abs)) {
          fs.unlink(abs, () => {});
        }
      }

      await EettModel.deleteSolicitudById(id);
      return res.json({
        success: true,
        message: `Registro ${existing.codigo_correlativo} eliminado definitivamente`,
      });
    } catch (error: any) {
      console.error('[EettController.deleteSolicitud error]:', error);
      return res.status(500).json({ success: false, message: 'Error eliminando solicitud EE.TT.' });
    }
  }

  /**
   * Registro de V°B° y custodia de PDF Firmado Digitalmente (ReFirma / Certificado PC / Token USB / Lectora).
   */
  static async uploadSignedPdf(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID inválido' });

      const existing = await EettModel.findSolicitudById(id);
      if (!existing) return res.status(404).json({ success: false, message: 'Solicitud EE.TT. no encontrada' });

      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.isAdmin && !caps.canValidate) {
        return res.status(403).json({
          success: false,
          message: 'Solo Técnicos/Validadores OTIC autorizados o Administrador pueden registrar firma digital de V°B°.',
        });
      }

      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Adjunte el archivo PDF firmado digitalmente (.pdf) desde su equipo o token.',
        });
      }

      const ext = path.extname(req.file.originalname).toLowerCase();
      if (ext !== '.pdf') {
        fs.unlink(req.file.path, () => {});
        return res.status(400).json({
          success: false,
          message: 'Solo se aceptan documentos en formato PDF firmado digitalmente.',
        });
      }

      const buffer = fs.readFileSync(req.file.path);
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      const sigInspect = inspectPdfDigitalSignature(buffer);

      // Limpiar PDF firmado previo si existía
      if (existing.firma_digital_ruta) {
        const oldPath = path.join(env.UPLOAD_DIR, path.basename(existing.firma_digital_ruta));
        if (oldPath !== req.file.path && fs.existsSync(oldPath)) {
          fs.unlink(oldPath, () => {});
        }
      }

      const nextFirmaEstado: EettFirmaEstado =
        req.body.firmaEstado === 'FIRMADO_COMPLETO' ? 'FIRMADO_COMPLETO' : 'VB_TECNICO_FIRMADO';

      const metadata = {
        signMode: 'PDF_SUBIDO',
        archivoOriginal: req.file.originalname,
        tamanoBytes: req.file.size,
        firmanteNombre: String(req.body.firmanteNombre || `${req.user.nombres} ${req.user.apellidos}`).trim(),
        certificadoEmisor: String(req.body.certificadoEmisor || 'Certificado Digital PC / Token USB / DNIe').trim(),
        numeroSerieCertificado: String(req.body.numeroSerieCertificado || '').trim(),
        observacionFirma: String(req.body.observacionFirma || 'V°B° Técnico OTIC mediante documento PDF firmado').trim(),
        hasEmbeddedCryptographicSig: sigInspect.hasEmbeddedSignature,
        cryptographicallyVerified: sigInspect.hasEmbeddedSignature,
        detectedSubFilters: sigInspect.detectedSubFilters,
        subidoPorEmail: req.user.email,
      };

      const shouldApprove = req.body.aprobarValidadoOtic === 'true' || req.body.aprobarValidadoOtic === true;

      await EettModel.updateSolicitud(id, {
        ...(shouldApprove && existing.estado !== 'VALIDADO_OTIC'
          ? { estado: 'VALIDADO_OTIC', validadorOticId: req.user.id, fechaValidacion: new Date() }
          : {}),
        firmaDigitalEstado: nextFirmaEstado,
        firmaDigitalRuta: req.file.filename,
        firmaDigitalSha256: sha256,
        firmaDigitalMetadata: metadata,
        firmaDigitalFecha: new Date(),
        firmadoPorId: req.user.id,
        condicionesAnexo: {
          ...existing.condiciones_anexo,
          vb_tecnico_nombre: metadata.firmanteNombre,
          vb_tecnico_cargo: String(req.body.firmanteCargo || req.user.cargo || 'Especialista Técnico OTIC').trim(),
        },
      });

      const updated = await EettModel.findSolicitudById(id);
      return res.json({
        success: true,
        message: sigInspect.hasEmbeddedSignature
          ? `PDF con firma criptográfica PKCS#7/PAdES detectada registrado (SHA-256: ${sha256.slice(0, 12)}...)`
          : `PDF adjuntado con sello SHA-256 (${sha256.slice(0, 12)}...) en estado ${nextFirmaEstado}`,
        data: updated,
      });
    } catch (error: any) {
      console.error('[EettController.uploadSignedPdf error]:', error);
      return res.status(500).json({ success: false, message: 'Error procesando PDF firmado digitalmente' });
    }
  }

  /**
   * Firma Digital / V°B° directo desde el navegador (Certificado X.509 .pfx/.p12 verificado con Node crypto o V°B° Institucional OTIC).
   */
  static async signFromBrowser(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: 'No autenticado' });
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID inválido' });

      const existing = await EettModel.findSolicitudById(id);
      if (!existing) return res.status(404).json({ success: false, message: 'Solicitud EE.TT. no encontrada' });

      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.isAdmin && !caps.canValidate) {
        return res.status(403).json({
          success: false,
          message: 'Solo Técnicos/Validadores OTIC autorizados o Administrador pueden firmar desde el navegador.',
        });
      }

      const {
        mode,
        certificatePem,
        signatureBase64,
        canonicalPayload,
        firmanteNombre,
        observacionFirma,
        firmaEstado,
        aprobarValidadoOtic,
      } = req.body;

      // Construir huella canónica del Anexo N° 02
      const serverCanonical = JSON.stringify({
        codigo_correlativo: existing.codigo_correlativo,
        nombre_equipo: existing.nombre_equipo,
        cantidad: existing.cantidad,
        unidad_medida: existing.unidad_medida,
        objeto_contratacion: existing.objeto_contratacion,
        especificaciones: existing.especificaciones,
        garantia_condiciones: existing.garantia_condiciones,
      });

      const signPayload = typeof canonicalPayload === 'string' && canonicalPayload.length > 10 ? canonicalPayload : serverCanonical;
      const sha256 = crypto.createHash('sha256').update(signPayload).digest('hex');

      let metadata: Record<string, any> = {};
      let cryptographicallyVerified = false;

      if (mode === 'X509_PFX' || mode === 'LOCAL_AGENT') {
        if (!certificatePem || !signatureBase64 || typeof certificatePem !== 'string') {
          return res.status(400).json({
            success: false,
            message: 'Faltan datos del certificado X.509 o firma criptográfica generada en el navegador.',
          });
        }

        try {
          const x509 = new crypto.X509Certificate(certificatePem);
          const verifier = crypto.createVerify('SHA256');
          verifier.update(signPayload);
          verifier.end();

          const sigBuf = Buffer.from(String(signatureBase64), 'base64');
          const isValid = verifier.verify(x509.publicKey, sigBuf);
          if (!isValid) {
            return res.status(400).json({
              success: false,
              message: 'La firma digital generada no coincide criptográficamente con la clave pública del certificado.',
            });
          }

          cryptographicallyVerified = true;
          const subjectLine = x509.subject.replace(/\n/g, ', ');
          const issuerLine = x509.issuer.replace(/\n/g, ', ');
          const cnMatch = x509.subject.match(/CN=([^\n]+)/);
          const extractedName = cnMatch ? cnMatch[1].trim() : `${req.user.nombres} ${req.user.apellidos}`;

          metadata = {
            signMode: mode === 'LOCAL_AGENT' ? 'AGENTE_LOCAL_CERTIFICADO_PC' : 'NAVEGADOR_X509_PFX',
            firmanteNombre: String(firmanteNombre || extractedName).trim(),
            certificadoTitular: subjectLine,
            certificadoEmisor: issuerLine,
            numeroSerieCertificado: x509.serialNumber,
            validoDesde: x509.validFrom,
            validoHasta: x509.validTo,
            fingerprint256: x509.fingerprint256,
            signatureBase64Preview: String(signatureBase64).slice(0, 64) + '...',
            observacionFirma: String(
              observacionFirma ||
                (mode === 'LOCAL_AGENT'
                  ? 'Firma digital emitida con certificado instalado en PC / Token USB vía Agente UNALM'
                  : 'Firma digital X.509 ejecutada localmente desde el navegador')
            ).trim(),
            cryptographicallyVerified: true,
            firmadoPorEmail: req.user.email,
          };
        } catch (certErr: any) {
          return res.status(400).json({
            success: false,
            message: `Error validando certificado digital X.509: ${certErr?.message || 'Formato inválido'}`,
          });
        }
      } else {
        // Modo V°B° Institucional directo desde navegador (Web session + SHA-256)
        metadata = {
          signMode: 'INSTITUTIONAL_VB_NAVEGADOR',
          firmanteNombre: String(firmanteNombre || `${req.user.nombres} ${req.user.apellidos}`).trim(),
          certificadoEmisor: 'Sello Electrónico Institucional OTIC UNALM (Sesión Verificada)',
          numeroSerieCertificado: existing.codigo_verificacion_qr || existing.codigo_correlativo,
          observacionFirma: String(observacionFirma || 'V°B° Técnico OTIC otorgado directamente desde el portal').trim(),
          cryptographicallyVerified: false,
          firmadoPorEmail: req.user.email,
        };
      }

      const nextFirmaEstado: EettFirmaEstado =
        firmaEstado === 'FIRMADO_COMPLETO' || aprobarValidadoOtic ? 'FIRMADO_COMPLETO' : 'VB_TECNICO_FIRMADO';

      await EettModel.updateSolicitud(id, {
        ...(aprobarValidadoOtic && existing.estado !== 'VALIDADO_OTIC'
          ? { estado: 'VALIDADO_OTIC', validadorOticId: req.user.id, fechaValidacion: new Date() }
          : {}),
        firmaDigitalEstado: nextFirmaEstado,
        firmaDigitalSha256: sha256,
        firmaDigitalMetadata: metadata,
        firmaDigitalFecha: new Date(),
        firmadoPorId: req.user.id,
        condicionesAnexo: {
          ...existing.condiciones_anexo,
          vb_tecnico_nombre: metadata.firmanteNombre,
          vb_tecnico_cargo: String(req.body.firmanteCargo || req.user.cargo || 'Especialista Técnico OTIC').trim(),
        },
      });

      const updated = await EettModel.findSolicitudById(id);
      return res.json({
        success: true,
        message: cryptographicallyVerified
          ? `Firma digital X.509 verificada criptográficamente en el navegador (Serie: ${metadata.numeroSerieCertificado})`
          : `V°B° electrónico registrado correctamente desde el navegador (SHA-256: ${sha256.slice(0, 12)}...)`,
        data: updated,
      });
    } catch (error: any) {
      console.error('[EettController.signFromBrowser error]:', error);
      return res.status(500).json({ success: false, message: 'Error registrando firma digital desde el navegador' });
    }
  }

  /**
   * Descarga segura del PDF firmado digitalmente almacenado.
   */
  static async downloadSignedPdf(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID inválido' });
      const existing = await EettModel.findSolicitudById(id);
      if (!existing || !existing.firma_digital_ruta) {
        return res.status(404).json({ success: false, message: 'Este registro no cuenta con PDF firmado adjunto' });
      }

      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.canAccess) {
        return res.status(403).json({ success: false, message: 'Sin acceso al módulo EE.TT.' });
      }

      const absPath = path.join(env.UPLOAD_DIR, path.basename(existing.firma_digital_ruta));
      if (!fs.existsSync(absPath)) {
        return res.status(404).json({ success: false, message: 'El archivo firmado no existe en disco' });
      }

      return res.download(absPath, `${existing.codigo_correlativo}_FIRMADO.pdf`);
    } catch {
      return res.status(500).json({ success: false, message: 'Error descargando PDF firmado' });
    }
  }

  /**
   * Genera y descarga el documento PDF Oficial Vectorial Anexo N° 02 (con QR real verificable).
   */
  static async downloadOfficialPdf(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return res.status(400).json({ success: false, message: 'ID inválido' });
      const doc = await EettModel.findSolicitudById(id);
      if (!doc) return res.status(404).json({ success: false, message: 'Solicitud EE.TT. no encontrada' });

      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.canAccess) {
        return res.status(403).json({ success: false, message: 'Sin acceso al módulo EE.TT.' });
      }

      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers.host || 'mesadeayuda.lamolina.edu.pe';
      const pdfBuffer = await EettPdfService.generateAnexo02PdfBuffer({
        ...doc,
        publicBaseUrl: `${proto}://${host}`,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="ANEXO_02_${doc.codigo_correlativo}.pdf"`);
      return res.send(pdfBuffer);
    } catch (error: any) {
      console.error('[EettController.downloadOfficialPdf error]:', error);
      return res.status(500).json({ success: false, message: 'Error generando PDF Oficial Anexo N° 02' });
    }
  }

  /**
   * Genera el PDF Oficial Vectorial Anexo N° 02 para vista previa o descarga desde un borrador.
   */
  static async previewOfficialPdf(req: AuthenticatedRequest, res: Response) {
    try {
      const cfg = await getEettConfig();
      const caps = await evaluateUserCaps(req, cfg);
      if (!caps.canAccess) {
        return res.status(403).json({ success: false, message: 'Sin acceso al módulo EE.TT.' });
      }

      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers.host || 'mesadeayuda.lamolina.edu.pe';
      const payload = req.body || {};
      const pdfBuffer = await EettPdfService.generateAnexo02PdfBuffer({
        ...payload,
        publicBaseUrl: `${proto}://${host}`,
      });

      const safeCode = String(payload.codigo_correlativo || 'BORRADOR_ANEXO_02').replace(/[^A-Za-z0-9_-]/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="ANEXO_02_${safeCode}.pdf"`);
      return res.send(pdfBuffer);
    } catch (error: any) {
      console.error('[EettController.previewOfficialPdf error]:', error);
      return res.status(500).json({ success: false, message: 'Error generando vista previa PDF' });
    }
  }

  /**
   * Descarga el Micro-Agente Local Windows (TcpListener 127.0.0.1:48596, sin http.sys ni límites de cmd.exe).
   */
  static downloadWindowsSignerAgent(_req: Request, res: Response) {
    const psBody = `
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Security

function Send-TcpJson {
    param(
        [System.Net.Sockets.NetworkStream]$Stream,
        [int]$StatusCode,
        [string]$StatusText,
        [string]$Origin,
        [hashtable]$BodyObj
    )
    $json = ($BodyObj | ConvertTo-Json -Depth 6 -Compress)
    $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $corsOrigin = if ([string]::IsNullOrWhiteSpace($Origin)) { "*" } else { $Origin }

    $headers = @(
        "HTTP/1.1 $StatusCode $StatusText",
        "Content-Type: application/json; charset=utf-8",
        "Content-Length: $($bodyBytes.Length)",
        "Access-Control-Allow-Origin: $corsOrigin",
        "Access-Control-Allow-Methods: GET, POST, OPTIONS",
        "Access-Control-Allow-Headers: Content-Type, Authorization",
        "Access-Control-Allow-Private-Network: true",
        "Vary: Origin",
        "Connection: close",
        "",
        ""
    ) -join "\`r\`n"

    $hdrBytes = [System.Text.Encoding]::ASCII.GetBytes($headers)
    $Stream.Write($hdrBytes, 0, $hdrBytes.Length)
    if ($bodyBytes.Length -gt 0) {
        $Stream.Write($bodyBytes, 0, $bodyBytes.Length)
    }
    $Stream.Flush()
}

try {
    $tcp = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 48596)
    $tcp.Start()
} catch {
    Write-Host "[ERROR] No se pudo abrir el puerto 127.0.0.1:48596 -> $($_.Exception.Message)" -ForegroundColor Red
    return
}

Write-Host "=================================================================" -ForegroundColor Green
Write-Host " UNALM OTIC - AGENTE LOCAL DE FIRMA DIGITAL EN NAVEGADOR (v2.0)" -ForegroundColor Green
Write-Host " [OK] Escuchando en http://127.0.0.1:48596 (Sin http.sys)" -ForegroundColor Cyan
Write-Host " Minimice esta ventana y regrese al portal web para Detectar/Firmar." -ForegroundColor Yellow
Write-Host "=================================================================" -ForegroundColor Green

while ($true) {
    $client = $tcp.AcceptTcpClient()
    $stream = $null
    try {
        $stream = $client.GetStream()
        $stream.ReadTimeout = 5000
        $buf = New-Object byte[] 65536
        $total = $stream.Read($buf, 0, $buf.Length)
        if ($total -le 0) { $client.Close(); continue }

        $rawReq = [System.Text.Encoding]::UTF8.GetString($buf, 0, $total)
        $splitIdx = $rawReq.IndexOf("\`r\`n\`r\`n")
        if ($splitIdx -lt 0) { $client.Close(); continue }

        $headerPart = $rawReq.Substring(0, $splitIdx)
        $bodyPart = $rawReq.Substring($splitIdx + 4)

        $lines = $headerPart -split "\`r\`n"
        $reqLineParts = ($lines[0] -split " ")
        $method = $reqLineParts[0].ToUpperInvariant()
        $rawPath = ($reqLineParts[1] -split "\\?")[0].ToLowerInvariant()

        $origin = ""
        $contentLength = 0
        foreach ($line in $lines) {
            if ($line -match "^Origin:\\s*(.+)$") { $origin = $matches[1].Trim() }
            if ($line -match "^Content-Length:\\s*(\\d+)$") { $contentLength = [int]$matches[1] }
        }

        while ([System.Text.Encoding]::UTF8.GetByteCount($bodyPart) -lt $contentLength) {
            $more = $stream.Read($buf, 0, $buf.Length)
            if ($more -le 0) { break }
            $bodyPart += [System.Text.Encoding]::UTF8.GetString($buf, 0, $more)
        }

        if ($method -eq "OPTIONS") {
            Send-TcpJson -Stream $stream -StatusCode 200 -StatusText "OK" -Origin $origin -BodyObj @{ ok = $true }
            $client.Close()
            continue
        }

        if ($rawPath -eq "/health") {
            $store = New-Object System.Security.Cryptography.X509Certificates.X509Store("My", "CurrentUser")
            $store.Open("ReadOnly")
            $count = ($store.Certificates | Where-Object { $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date) }).Count
            $store.Close()
            Send-TcpJson -Stream $stream -StatusCode 200 -StatusText "OK" -Origin $origin -BodyObj @{
                ok = $true
                service = "UNALM-Signer-Agent"
                version = "2.0"
                certsCount = $count
            }
            $client.Close()
            continue
        }

        if ($rawPath -eq "/certificates") {
            $store = New-Object System.Security.Cryptography.X509Certificates.X509Store("My", "CurrentUser")
            $store.Open("ReadOnly")
            $now = Get-Date
            $list = @()
            foreach ($c in $store.Certificates) {
                if ($c.HasPrivateKey -and $c.NotAfter -gt $now) {
                    $cn = $c.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
                    $issuerCn = $c.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $true)
                    $list += @{
                        thumbprint = $c.Thumbprint
                        cn = $cn
                        subject = $c.Subject
                        issuer = $issuerCn
                        serialNumber = $c.SerialNumber
                        validTo = $c.NotAfter.ToString("yyyy-MM-dd")
                        friendlyName = $c.FriendlyName
                    }
                }
            }
            $store.Close()
            Send-TcpJson -Stream $stream -StatusCode 200 -StatusText "OK" -Origin $origin -BodyObj @{ ok = $true; certificates = $list }
            $client.Close()
            continue
        }

        if ($rawPath -eq "/sign" -and $method -eq "POST") {
            $reqJson = $bodyPart | ConvertFrom-Json
            $thumb = [string]$reqJson.thumbprint
            $payload = [string]$reqJson.canonicalPayload
            if ([string]::IsNullOrWhiteSpace($thumb) -or [string]::IsNullOrWhiteSpace($payload)) {
                Send-TcpJson -Stream $stream -StatusCode 400 -StatusText "Bad Request" -Origin $origin -BodyObj @{ ok = $false; message = "Falta thumbprint o payload" }
                $client.Close()
                continue
            }

            $store = New-Object System.Security.Cryptography.X509Certificates.X509Store("My", "CurrentUser")
            $store.Open("ReadOnly")
            $found = $store.Certificates.Find([System.Security.Cryptography.X509Certificates.X509FindType]::FindByThumbprint, $thumb, $false)
            if ($found.Count -eq 0) {
                $store.Close()
                Send-TcpJson -Stream $stream -StatusCode 404 -StatusText "Not Found" -Origin $origin -BodyObj @{ ok = $false; message = "Certificado no encontrado" }
                $client.Close()
                continue
            }

            $cert = $found[0]
            $dataBytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
            $sigBytes = $null

            $rsa = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
            if ($rsa -ne $null) {
                $sigBytes = $rsa.SignData($dataBytes, [System.Security.Cryptography.HashAlgorithmName]::SHA256, [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
            } else {
                $ecdsa = [System.Security.Cryptography.X509Certificates.ECDsaCertificateExtensions]::GetECDsaPrivateKey($cert)
                if ($ecdsa -ne $null) {
                    $sigBytes = $ecdsa.SignData($dataBytes, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
                }
            }
            $store.Close()

            if ($sigBytes -eq $null) {
                Send-TcpJson -Stream $stream -StatusCode 400 -StatusText "Bad Request" -Origin $origin -BodyObj @{ ok = $false; message = "Certificado sin clave privada compatible" }
                $client.Close()
                continue
            }

            $rawCertBase64 = [Convert]::ToBase64String($cert.RawData, [System.Base64FormattingOptions]::InsertLineBreaks)
            $nl = [Environment]::NewLine
            $pem = "-----BEGIN CERTIFICATE-----" + $nl + $rawCertBase64.Trim() + $nl + "-----END CERTIFICATE-----"
            $sigBase64 = [Convert]::ToBase64String($sigBytes)

            Send-TcpJson -Stream $stream -StatusCode 200 -StatusText "OK" -Origin $origin -BodyObj @{
                ok = $true
                certificatePem = $pem
                signatureBase64 = $sigBase64
                cn = $cert.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
                serialNumber = $cert.SerialNumber
            }
            $client.Close()
            continue
        }

        Send-TcpJson -Stream $stream -StatusCode 404 -StatusText "Not Found" -Origin $origin -BodyObj @{ ok = $false; message = "Ruta no encontrada" }
        $client.Close()
    } catch {
        try {
            if ($stream) {
                Send-TcpJson -Stream $stream -StatusCode 500 -StatusText "Error" -Origin "" -BodyObj @{ ok = $false; message = $_.Exception.Message }
            }
        } catch {}
        $client.Close()
    }
}
`.trim();

    const batContent = [
      '@echo off',
      'title UNALM OTIC - Agente Local de Firma Digital PC',
      'echo Iniciando Agente Local de Firma Digital UNALM en http://127.0.0.1:48596 ...',
      'powershell -STA -NoProfile -ExecutionPolicy Bypass -Command "$raw = [IO.File]::ReadAllText(\'%~f0\', [Text.Encoding]::UTF8); $tag = [char]35 + \'__PS_START__\'; $idx = $raw.LastIndexOf($tag); if ($idx -ge 0) { $code = $raw.Substring($idx + $tag.Length); & ([scriptblock]::Create($code)) } else { Write-Host \'No se encontro bloque PowerShell\' -ForegroundColor Red }"',
      'pause',
      'exit /b',
      '#__PS_START__',
      psBody,
    ].join('\r\n');

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="UNALM-Agente-Firma-PC.bat"');
    return res.send(batContent);
  }
}
