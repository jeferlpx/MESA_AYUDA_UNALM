import crypto from 'crypto';
import { dbPool } from '../config/db';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { EettSpecRow, GeneratedEettPayload } from '../services/gemini.service';

export type EettStatus = 'BORRADOR' | 'EN_REVISION_OTIC' | 'OBSERVADO' | 'VALIDADO_OTIC' | 'RECHAZADO';
export type EettModalidadCompra = 'CONTRATO_MENOR' | 'PERU_COMPRAS' | 'MIXTO';
export type EettFirmaEstado = 'PENDIENTE' | 'FIRMADO_SOLICITANTE' | 'VB_TECNICO_FIRMADO' | 'FIRMADO_COMPLETO';
export type EettAccessLevel = 'NONE' | 'GENERATE' | 'VALIDATE';

export interface EettCondicionesAnexo {
  otras_penalidades?: string;
  embalaje?: string;
  transporte?: string;
  acondicionamiento?: string;
  capacitacion?: string;
  visitas_muestras?: string;
  mantenimiento_preventivo?: string;
  soporte_tecnico?: string;
  garantia?: string;
  seguros?: string;
  jefatura_firmante?: string;
  jefatura_cargo?: string;
  vb_tecnico_nombre?: string;
  vb_tecnico_cargo?: string;
}

export interface EettPlantillaRecord {
  id: number;
  codigo: string;
  nombre: string;
  tipo_contratacion: EettModalidadCompra;
  categoria: string;
  descripcion: string;
  unidad_operativa: string;
  codigo_poi_pei: string;
  denominacion_base: string;
  finalidad_publica_base: string;
  objetivo_contratacion_base: string;
  especificaciones_base: EettSpecRow[];
  unidad_medida: string;
  lugar_entrega: string;
  horario_entrega: string;
  plazo_entrega: string;
  requisitos_proveedor: string;
  tiempo_experiencia: string;
  requiere_personal_especializado: string;
  forma_pago: string;
  total_pagos: string;
  condiciones_complementarias: EettCondicionesAnexo;
  jefatura_firmante: string;
  jefatura_cargo: string;
  activo: boolean;
  orden: number;
  creado_por_id?: number | null;
  creado_en: string;
  actualizado_en: string;
}

export interface EettCacheRecord {
  id: number;
  clave_busqueda: string;
  nombre_equipo: string;
  categoria_peru_compras: string;
  codigo_referencia: string;
  resumen_objeto: string;
  finalidad_publica_sugerida: string;
  especificaciones: EettSpecRow[];
  garantia_condiciones: string;
  entregables_y_pruebas: string;
  plazo_entrega_sugerido: string;
  observaciones_normativa: string;
  modelo_ia_usado: string;
  origen_fuente: 'IA_GEMINI' | 'MANUAL_INTERNO' | 'MIXTO';
  modalidad_compra: 'PERU_COMPRAS' | 'CONTRATO_MENOR' | 'AMBAS';
  unidad_medida: string;
  precio_referencial_info?: string | null;
  editado_manualmente: boolean;
  veces_consultado: number;
  creado_por_id?: number;
  actualizado_en: string;
  expira_en: string;
  esta_vigente: boolean;
}

export interface EettSolicitudRecord {
  id: number;
  codigo_correlativo: string;
  solicitante_id: number;
  solicitante_nombre?: string;
  solicitante_email?: string;
  dependencia_solicitante: string;
  modalidad_compra: EettModalidadCompra;
  plantilla_id?: number | null;
  unidad_operativa: string;
  codigo_poi_pei: string;
  cache_id?: number | null;
  nombre_equipo: string;
  cantidad: number;
  unidad_medida: string;
  categoria_peru_compras: string;
  objeto_contratacion: string;
  finalidad_publica: string;
  objetivo_contratacion: string;
  especificaciones: EettSpecRow[];
  garantia_condiciones: string;
  entregables_y_pruebas: string;
  plazo_entrega: string;
  lugar_entrega: string;
  horario_entrega: string;
  requisitos_proveedor: string;
  tiempo_minimo_experiencia: string;
  requiere_personal_especializado: string;
  forma_pago_conformidad: string;
  total_pagos: string;
  observaciones_contratacion: string;
  condiciones_anexo: EettCondicionesAnexo;
  codigo_verificacion_qr: string;
  estado: EettStatus;
  validador_otic_id?: number | null;
  validador_nombre?: string | null;
  observacion_validador?: string | null;
  fecha_validacion?: string | null;
  firma_digital_estado: EettFirmaEstado;
  firma_digital_ruta?: string | null;
  firma_digital_sha256?: string | null;
  firma_digital_metadata?: Record<string, any> | null;
  firma_digital_fecha?: string | null;
  firmado_por_id?: number | null;
  firmado_por_nombre?: string | null;
  creado_en: string;
  actualizado_en: string;
}

function safeParseJson<T>(raw: any, fallback: T): T {
  if (raw !== null && raw !== undefined && typeof raw === 'object') return raw as T;
  try {
    const parsed = JSON.parse(String(raw || ''));
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function mapCacheRow(r: any): EettCacheRecord {
  return {
    ...r,
    especificaciones: Array.isArray(safeParseJson(r.especificaciones_json, []))
      ? safeParseJson<EettSpecRow[]>(r.especificaciones_json, [])
      : [],
    origen_fuente: r.origen_fuente || 'IA_GEMINI',
    modalidad_compra: r.modalidad_compra || 'AMBAS',
    unidad_medida: r.unidad_medida || 'Unidad',
    editado_manualmente: Boolean(r.editado_manualmente),
    esta_vigente: Boolean(r.esta_vigente),
  } as EettCacheRecord;
}

function mapPlantillaRow(r: any): EettPlantillaRecord {
  return {
    ...r,
    especificaciones_base: Array.isArray(safeParseJson(r.especificaciones_base_json, []))
      ? safeParseJson<EettSpecRow[]>(r.especificaciones_base_json, [])
      : [],
    condiciones_complementarias: safeParseJson<EettCondicionesAnexo>(r.condiciones_complementarias_json, {}),
    activo: Boolean(r.activo),
  } as EettPlantillaRecord;
}

function mapSolicitudRow(r: any): EettSolicitudRecord {
  return {
    ...r,
    modalidad_compra: r.modalidad_compra || 'CONTRATO_MENOR',
    unidad_medida: r.unidad_medida || 'Unidad',
    unidad_operativa: r.unidad_operativa || '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
    codigo_poi_pei: r.codigo_poi_pei || 'AOI00009600027',
    total_pagos: r.total_pagos || 'Pago ÚNICO',
    especificaciones: Array.isArray(safeParseJson(r.especificaciones_json, []))
      ? safeParseJson<EettSpecRow[]>(r.especificaciones_json, [])
      : [],
    condiciones_anexo: safeParseJson<EettCondicionesAnexo>(r.condiciones_anexo_json, {}),
    firma_digital_estado: r.firma_digital_estado || 'PENDIENTE',
    firma_digital_metadata: r.firma_digital_metadata_json
      ? safeParseJson<Record<string, any> | null>(r.firma_digital_metadata_json, null)
      : null,
  } as EettSolicitudRecord;
}

export class EettModel {
  static normalizeKey(query: string): string {
    return query
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 175);
  }

  // ===========================================================================
  // PLANTILLAS PARAMETRIZABLES Y BASE DE CONOCIMIENTO INTERNA
  // ===========================================================================
  static async listPlantillas(onlyActive = false): Promise<EettPlantillaRecord[]> {
    const where = onlyActive ? 'WHERE activo = 1' : '';
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT * FROM eett_plantillas ${where} ORDER BY orden ASC, id ASC`
    );
    return rows.map(mapPlantillaRow);
  }

  static async findPlantillaById(id: number): Promise<EettPlantillaRecord | null> {
    const [rows] = await dbPool.query<RowDataPacket[]>(`SELECT * FROM eett_plantillas WHERE id = ? LIMIT 1`, [id]);
    if (rows.length === 0) return null;
    return mapPlantillaRow(rows[0]);
  }

  static async createPlantilla(data: Partial<EettPlantillaRecord> & { creadoPorId?: number }): Promise<EettPlantillaRecord> {
    const code = (data.codigo || `TPL-${Date.now().toString(36).toUpperCase()}`).trim().slice(0, 58);
    const [res] = await dbPool.query<ResultSetHeader>(
      `INSERT INTO eett_plantillas (
        codigo, nombre, tipo_contratacion, categoria, descripcion, unidad_operativa, codigo_poi_pei,
        denominacion_base, finalidad_publica_base, objetivo_contratacion_base, especificaciones_base_json,
        unidad_medida, lugar_entrega, horario_entrega, plazo_entrega, requisitos_proveedor,
        tiempo_experiencia, requiere_personal_especializado, forma_pago, total_pagos,
        condiciones_complementarias_json, jefatura_firmante, jefatura_cargo, activo, orden, creado_por_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code,
        data.nombre || 'Plantilla Personalizada OTIC',
        data.tipo_contratacion || 'CONTRATO_MENOR',
        data.categoria || 'General TI',
        data.descripcion || '',
        data.unidad_operativa || '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
        data.codigo_poi_pei || 'AOI00009600027',
        data.denominacion_base || '',
        data.finalidad_publica_base || '',
        data.objetivo_contratacion_base || '',
        JSON.stringify(data.especificaciones_base || []),
        data.unidad_medida || 'Unidad',
        data.lugar_entrega || 'Los bienes deben ser verificados en el Almacén Central de la UNALM (Av. la Universidad S/N Lima-Lima-La Molina).',
        data.horario_entrega || 'Lunes a Viernes de 8:00 a.m. a 12:00 m y de 1:00 p.m. a 3:00 p.m.',
        data.plazo_entrega || 'Hasta diez (10) días calendarios contabilizados desde el día siguiente de la notificación de la orden de compra.',
        data.requisitos_proveedor || 'Contar con Registro Nacional de Proveedores vigente.\nContar con RUC activo y habido.\nNo estar impedido para contratar con el Estado.',
        data.tiempo_experiencia || 'NO APLICA',
        data.requiere_personal_especializado || 'NO APLICA',
        data.forma_pago || 'Pago único después de cumplir con la entrega y conformidad del usuario.',
        data.total_pagos || 'Pago ÚNICO',
        JSON.stringify(data.condiciones_complementarias || {}),
        data.jefatura_firmante || 'Ing. Jorge Luis Escobar Espinoza',
        data.jefatura_cargo || 'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
        data.activo === false ? 0 : 1,
        Number(data.orden) || 10,
        data.creadoPorId || null,
      ]
    );
    const created = await this.findPlantillaById(res.insertId);
    if (!created) throw new Error('Error creando plantilla');
    return created;
  }

  static async updatePlantilla(id: number, data: Partial<EettPlantillaRecord>): Promise<EettPlantillaRecord | null> {
    const sets: string[] = [];
    const params: any[] = [];
    const assign = (col: string, val: any) => {
      if (val !== undefined) {
        sets.push(`${col} = ?`);
        params.push(val);
      }
    };

    assign('codigo', data.codigo);
    assign('nombre', data.nombre);
    assign('tipo_contratacion', data.tipo_contratacion);
    assign('categoria', data.categoria);
    assign('descripcion', data.descripcion);
    assign('unidad_operativa', data.unidad_operativa);
    assign('codigo_poi_pei', data.codigo_poi_pei);
    assign('denominacion_base', data.denominacion_base);
    assign('finalidad_publica_base', data.finalidad_publica_base);
    assign('objetivo_contratacion_base', data.objetivo_contratacion_base);
    if (data.especificaciones_base !== undefined) assign('especificaciones_base_json', JSON.stringify(data.especificaciones_base));
    assign('unidad_medida', data.unidad_medida);
    assign('lugar_entrega', data.lugar_entrega);
    assign('horario_entrega', data.horario_entrega);
    assign('plazo_entrega', data.plazo_entrega);
    assign('requisitos_proveedor', data.requisitos_proveedor);
    assign('tiempo_experiencia', data.tiempo_experiencia);
    assign('requiere_personal_especializado', data.requiere_personal_especializado);
    assign('forma_pago', data.forma_pago);
    assign('total_pagos', data.total_pagos);
    if (data.condiciones_complementarias !== undefined) assign('condiciones_complementarias_json', JSON.stringify(data.condiciones_complementarias));
    assign('jefatura_firmante', data.jefatura_firmante);
    assign('jefatura_cargo', data.jefatura_cargo);
    if (data.activo !== undefined) assign('activo', data.activo ? 1 : 0);
    if (data.orden !== undefined) assign('orden', Number(data.orden) || 1);

    if (sets.length > 0) {
      params.push(id);
      await dbPool.query(`UPDATE eett_plantillas SET ${sets.join(', ')} WHERE id = ?`, params);
    }
    return this.findPlantillaById(id);
  }

  static async deletePlantilla(id: number): Promise<void> {
    await dbPool.query(`DELETE FROM eett_plantillas WHERE id = ?`, [id]);
  }

  // ===========================================================================
  // CACHÉ Y CATÁLOGO CURADO LOCAL (CRUD COMPLETO + RENOVACIÓN)
  // ===========================================================================
  static async findCacheByKey(key: string, includeExpired = false): Promise<EettCacheRecord | null> {
    const sql = includeExpired
      ? `SELECT *, (expira_en > NOW()) AS esta_vigente FROM eett_catalogo_cache WHERE clave_busqueda = ? LIMIT 1`
      : `SELECT *, (expira_en > NOW()) AS esta_vigente FROM eett_catalogo_cache WHERE clave_busqueda = ? AND expira_en > NOW() LIMIT 1`;

    const [rows] = await dbPool.query<RowDataPacket[]>(sql, [key]);
    if (rows.length === 0) return null;
    return mapCacheRow(rows[0]);
  }

  static async findCacheById(id: number): Promise<EettCacheRecord | null> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT *, (expira_en > NOW()) AS esta_vigente FROM eett_catalogo_cache WHERE id = ? LIMIT 1`,
      [id]
    );
    if (rows.length === 0) return null;
    return mapCacheRow(rows[0]);
  }

  static async incrementCacheHit(id: number): Promise<void> {
    await dbPool.query(`UPDATE eett_catalogo_cache SET veces_consultado = veces_consultado + 1 WHERE id = ?`, [id]);
  }

  static async upsertCache(
    key: string,
    payload: GeneratedEettPayload,
    ttlMonths: number,
    userId?: number,
    options?: {
      origenFuente?: 'IA_GEMINI' | 'MANUAL_INTERNO' | 'MIXTO';
      modalidadCompra?: 'PERU_COMPRAS' | 'CONTRATO_MENOR' | 'AMBAS';
      unidadMedida?: string;
      precioReferencialInfo?: string;
      editadoManualmente?: boolean;
    }
  ): Promise<EettCacheRecord> {
    const safeTtl = Math.max(1, Math.min(Number(ttlMonths) || 6, 36));
    const specsJson = JSON.stringify(payload.especificaciones || []);
    const origen = options?.origenFuente || 'IA_GEMINI';
    const modalidad =
      options?.modalidadCompra ||
      (payload.modalidad_sugerida === 'PERU_COMPRAS'
        ? 'PERU_COMPRAS'
        : payload.modalidad_sugerida === 'CONTRATO_MENOR'
          ? 'CONTRATO_MENOR'
          : 'AMBAS');
    const unidad = options?.unidadMedida || payload.unidad_medida_sugerida || 'Unidad';
    const editado = options?.editadoManualmente ? 1 : 0;

    await dbPool.query(
      `INSERT INTO eett_catalogo_cache (
        clave_busqueda, nombre_equipo, categoria_peru_compras, codigo_referencia,
        resumen_objeto, finalidad_publica_sugerida, especificaciones_json,
        garantia_condiciones, entregables_y_pruebas, plazo_entrega_sugerido,
        observaciones_normativa, modelo_ia_usado, origen_fuente, modalidad_compra,
        unidad_medida, precio_referencial_info, editado_manualmente, veces_consultado, creado_por_id, expira_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, DATE_ADD(NOW(), INTERVAL ? MONTH))
      ON DUPLICATE KEY UPDATE
        nombre_equipo = VALUES(nombre_equipo),
        categoria_peru_compras = VALUES(categoria_peru_compras),
        codigo_referencia = VALUES(codigo_referencia),
        resumen_objeto = VALUES(resumen_objeto),
        finalidad_publica_sugerida = VALUES(finalidad_publica_sugerida),
        especificaciones_json = VALUES(especificaciones_json),
        garantia_condiciones = VALUES(garantia_condiciones),
        entregables_y_pruebas = VALUES(entregables_y_pruebas),
        plazo_entrega_sugerido = VALUES(plazo_entrega_sugerido),
        observaciones_normativa = VALUES(observaciones_normativa),
        modelo_ia_usado = VALUES(modelo_ia_usado),
        origen_fuente = VALUES(origen_fuente),
        modalidad_compra = VALUES(modalidad_compra),
        unidad_medida = VALUES(unidad_medida),
        precio_referencial_info = VALUES(precio_referencial_info),
        editado_manualmente = VALUES(editado_manualmente),
        actualizado_en = NOW(),
        expira_en = DATE_ADD(NOW(), INTERVAL ? MONTH)`,
      [
        key.slice(0, 175),
        String(payload.nombre_equipo || '').slice(0, 250),
        String(payload.categoria_peru_compras || '').slice(0, 250),
        String(payload.codigo_referencia || '').slice(0, 175),
        payload.resumen_objeto,
        payload.finalidad_publica_sugerida,
        specsJson,
        payload.garantia_condiciones,
        payload.entregables_y_pruebas,
        payload.plazo_entrega_sugerido,
        payload.observaciones_normativa,
        String(payload.modelo_ia_usado || '').slice(0, 75),
        origen,
        modalidad,
        String(unidad || 'Unidad').slice(0, 75),
        options?.precioReferencialInfo ? String(options.precioReferencialInfo).slice(0, 145) : null,
        editado,
        userId || null,
        safeTtl,
        safeTtl,
      ]
    );

    const saved = await this.findCacheByKey(key, true);
    if (!saved) {
      throw new Error('Error guardando producto en caché EE.TT.');
    }
    return saved;
  }

  static async updateCacheById(
    id: number,
    data: {
      nombre_equipo?: string;
      categoria_peru_compras?: string;
      codigo_referencia?: string;
      resumen_objeto?: string;
      finalidad_publica_sugerida?: string;
      especificaciones?: EettSpecRow[];
      garantia_condiciones?: string;
      entregables_y_pruebas?: string;
      plazo_entrega_sugerido?: string;
      observaciones_normativa?: string;
      modalidad_compra?: 'PERU_COMPRAS' | 'CONTRATO_MENOR' | 'AMBAS';
      unidad_medida?: string;
      precio_referencial_info?: string;
      origen_fuente?: 'IA_GEMINI' | 'MANUAL_INTERNO' | 'MIXTO';
      ttl_meses?: number;
      editado_manualmente?: boolean;
    }
  ): Promise<EettCacheRecord | null> {
    const sets: string[] = [];
    const params: any[] = [];
    const pushIf = (col: string, val: any) => {
      if (val !== undefined) {
        sets.push(`${col} = ?`);
        params.push(val);
      }
    };

    pushIf('nombre_equipo', data.nombre_equipo);
    pushIf('categoria_peru_compras', data.categoria_peru_compras);
    pushIf('codigo_referencia', data.codigo_referencia);
    pushIf('resumen_objeto', data.resumen_objeto);
    pushIf('finalidad_publica_sugerida', data.finalidad_publica_sugerida);
    if (data.especificaciones !== undefined) pushIf('especificaciones_json', JSON.stringify(data.especificaciones));
    pushIf('garantia_condiciones', data.garantia_condiciones);
    pushIf('entregables_y_pruebas', data.entregables_y_pruebas);
    pushIf('plazo_entrega_sugerido', data.plazo_entrega_sugerido);
    pushIf('observaciones_normativa', data.observaciones_normativa);
    pushIf('modalidad_compra', data.modalidad_compra);
    pushIf('unidad_medida', data.unidad_medida);
    pushIf('precio_referencial_info', data.precio_referencial_info);
    pushIf('origen_fuente', data.origen_fuente);
    if (data.editado_manualmente !== undefined) pushIf('editado_manualmente', data.editado_manualmente ? 1 : 0);

    if (data.ttl_meses && Number(data.ttl_meses) > 0) {
      const safeTtl = Math.max(1, Math.min(Number(data.ttl_meses), 36));
      sets.push(`expira_en = DATE_ADD(NOW(), INTERVAL ? MONTH)`);
      params.push(safeTtl);
    }

    if (sets.length > 0) {
      params.push(id);
      await dbPool.query(`UPDATE eett_catalogo_cache SET ${sets.join(', ')} WHERE id = ?`, params);
    }
    return this.findCacheById(id);
  }

  static async listCache(): Promise<EettCacheRecord[]> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT *, (expira_en > NOW()) AS esta_vigente
       FROM eett_catalogo_cache
       ORDER BY actualizado_en DESC`
    );
    return rows.map(mapCacheRow);
  }

  /**
   * Productos generados por IA frecuentes próximos a expirar (o expirados) que no han sido editados manualmente.
   */
  static async listAutoRefreshCandidates(daysBeforeExpiry = 15, limit = 5): Promise<EettCacheRecord[]> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT *, (expira_en > NOW()) AS esta_vigente
       FROM eett_catalogo_cache
       WHERE origen_fuente = 'IA_GEMINI'
         AND editado_manualmente = 0
         AND expira_en <= DATE_ADD(NOW(), INTERVAL ? DAY)
       ORDER BY veces_consultado DESC, expira_en ASC
       LIMIT ?`,
      [daysBeforeExpiry, limit]
    );
    return rows.map(mapCacheRow);
  }

  static async deleteCacheById(id: number): Promise<void> {
    await dbPool.query(`DELETE FROM eett_catalogo_cache WHERE id = ?`, [id]);
  }

  static async purgeExpiredCache(): Promise<number> {
    const [res] = await dbPool.query<ResultSetHeader>(
      `DELETE FROM eett_catalogo_cache WHERE expira_en <= NOW()`
    );
    return res.affectedRows || 0;
  }

  // ===========================================================================
  // SOLICITUDES EE.TT. / ANEXO N° 02 + FIRMA DIGITAL + VERIFICACIÓN QR
  // ===========================================================================
  static async generateCorrelativeCode(): Promise<string> {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
    }).format(new Date());
    const year = parseInt(formatted, 10) || new Date().getFullYear();
    const prefix = `EETT-${year}-`;
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT codigo_correlativo FROM eett_solicitudes WHERE codigo_correlativo LIKE ? ORDER BY id DESC LIMIT 1`,
      [`${prefix}%`]
    );

    let nextSeq = 1;
    if (rows.length > 0 && rows[0].codigo_correlativo) {
      const parts = String(rows[0].codigo_correlativo).split('-');
      const lastNum = parseInt(parts[parts.length - 1], 10);
      if (!isNaN(lastNum)) nextSeq = lastNum + 1;
    }
    return `${prefix}${String(nextSeq).padStart(5, '0')}`;
  }

  static async createSolicitud(data: {
    solicitanteId: number;
    dependenciaSolicitante: string;
    modalidadCompra?: EettModalidadCompra;
    plantillaId?: number | null;
    unidadOperativa?: string;
    codigoPoiPei?: string;
    cacheId?: number | null;
    nombreEquipo: string;
    cantidad: number;
    unidadMedida?: string;
    categoriaPeruCompras?: string;
    objetoContratacion: string;
    finalidadPublica?: string;
    objetivoContratacion?: string;
    especificaciones: EettSpecRow[];
    garantiaCondiciones?: string;
    entregablesYPruebas?: string;
    plazoEntrega?: string;
    lugarEntrega?: string;
    horarioEntrega?: string;
    requisitosProveedor?: string;
    tiempoMinimoExperiencia?: string;
    requierePersonalEspecializado?: string;
    formaPagoConformidad?: string;
    totalPagos?: string;
    observacionesContratacion?: string;
    condicionesAnexo?: EettCondicionesAnexo;
    estado?: EettStatus;
  }): Promise<{ id: number; codigo_correlativo: string; codigo_verificacion_qr: string }> {
    const code = await this.generateCorrelativeCode();
    const qrToken = crypto
      .createHash('sha256')
      .update(`${code}|${Date.now()}|${Math.random()}`)
      .digest('hex')
      .slice(0, 24)
      .toUpperCase();

    const [res] = await dbPool.query<ResultSetHeader>(
      `INSERT INTO eett_solicitudes (
        codigo_correlativo, solicitante_id, dependencia_solicitante, modalidad_compra,
        plantilla_id, unidad_operativa, codigo_poi_pei, cache_id,
        nombre_equipo, cantidad, unidad_medida, categoria_peru_compras,
        objeto_contratacion, finalidad_publica, objetivo_contratacion, especificaciones_json,
        garantia_condiciones, entregables_y_pruebas, plazo_entrega, lugar_entrega,
        horario_entrega, requisitos_proveedor, tiempo_minimo_experiencia, requiere_personal_especializado,
        forma_pago_conformidad, total_pagos, observaciones_contratacion, condiciones_anexo_json,
        codigo_verificacion_qr, estado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code,
        data.solicitanteId,
        data.dependenciaSolicitante || 'UNALM',
        data.modalidadCompra || 'CONTRATO_MENOR',
        data.plantillaId || null,
        data.unidadOperativa || '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
        data.codigoPoiPei || 'AOI00009600027',
        data.cacheId || null,
        data.nombreEquipo,
        Math.max(1, Number(data.cantidad) || 1),
        data.unidadMedida || 'Unidad',
        data.categoriaPeruCompras || 'Contrato Menor UNALM',
        data.objetoContratacion,
        data.finalidadPublica || '',
        data.objetivoContratacion || '',
        JSON.stringify(data.especificaciones || []),
        data.garantiaCondiciones || '',
        data.entregablesYPruebas || '',
        data.plazoEntrega || 'El plazo de entrega es hasta diez (10) días calendarios, contabilizados desde el día siguiente de la notificación de la orden de compra.',
        data.lugarEntrega || 'Los bienes deben ser verificados en el Almacén Central de la UNALM (Av. la Universidad S/N Lima-Lima-La Molina) Referencia (frente al Huerto).',
        data.horarioEntrega || 'El horario del Almacén Central de la UNALM, de Lunes a Viernes de 8:00 a.m. a 12:00 m y de 1:00 p.m. a 3:00 p.m.',
        data.requisitosProveedor || 'Contar con Registro Nacional de Proveedores vigente.\nContar con RUC activo y habido.\nNo estar impedido para contratar con el Estado.\nPertenecer al rubro objeto de la contratación.',
        data.tiempoMinimoExperiencia || 'NO APLICA',
        data.requierePersonalEspecializado || 'NO APLICA',
        data.formaPagoConformidad || 'El pago único después de cumplir con la entrega del bien, verificación y puesta en marcha del equipo (en caso de ser necesario), capacitación y conformidad respectiva del usuario.',
        data.totalPagos || 'Pago ÚNICO',
        data.observacionesContratacion || '',
        JSON.stringify(data.condicionesAnexo || {}),
        qrToken,
        data.estado || 'BORRADOR',
      ]
    );
    return { id: res.insertId, codigo_correlativo: code, codigo_verificacion_qr: qrToken };
  }

  static async listSolicitudes(filters?: {
    solicitanteId?: number;
    estado?: string;
    search?: string;
  }): Promise<EettSolicitudRecord[]> {
    let sql = `
      SELECT s.*,
             CONCAT(sol.nombres, ' ', sol.apellidos) AS solicitante_nombre,
             sol.email AS solicitante_email,
             CONCAT(val.nombres, ' ', val.apellidos) AS validador_nombre,
             CONCAT(fir.nombres, ' ', fir.apellidos) AS firmado_por_nombre
      FROM eett_solicitudes s
      INNER JOIN usuarios sol ON s.solicitante_id = sol.id
      LEFT JOIN usuarios val ON s.validador_otic_id = val.id
      LEFT JOIN usuarios fir ON s.firmado_por_id = fir.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters?.solicitanteId) {
      sql += ` AND s.solicitante_id = ?`;
      params.push(filters.solicitanteId);
    }

    if (filters?.estado && filters.estado !== 'ALL') {
      sql += ` AND s.estado = ?`;
      params.push(filters.estado);
    }

    if (filters?.search && filters.search.trim()) {
      const q = `%${filters.search.trim()}%`;
      sql += ` AND (s.codigo_correlativo LIKE ? OR s.nombre_equipo LIKE ? OR s.dependencia_solicitante LIKE ? OR CONCAT(sol.nombres, ' ', sol.apellidos) LIKE ?)`;
      params.push(q, q, q, q);
    }

    sql += ` ORDER BY s.id DESC`;
    const [rows] = await dbPool.query<RowDataPacket[]>(sql, params);
    return rows.map(mapSolicitudRow);
  }

  static async findSolicitudById(id: number): Promise<EettSolicitudRecord | null> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT s.*,
              CONCAT(sol.nombres, ' ', sol.apellidos) AS solicitante_nombre,
              sol.email AS solicitante_email,
              CONCAT(val.nombres, ' ', val.apellidos) AS validador_nombre,
              CONCAT(fir.nombres, ' ', fir.apellidos) AS firmado_por_nombre
       FROM eett_solicitudes s
       INNER JOIN usuarios sol ON s.solicitante_id = sol.id
       LEFT JOIN usuarios val ON s.validador_otic_id = val.id
       LEFT JOIN usuarios fir ON s.firmado_por_id = fir.id
       WHERE s.id = ? LIMIT 1`,
      [id]
    );
    if (rows.length === 0) return null;
    return mapSolicitudRow(rows[0]);
  }

  static async findSolicitudByQrOrCode(code: string): Promise<EettSolicitudRecord | null> {
    const clean = code.trim();
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT s.*,
              CONCAT(sol.nombres, ' ', sol.apellidos) AS solicitante_nombre,
              sol.email AS solicitante_email,
              CONCAT(val.nombres, ' ', val.apellidos) AS validador_nombre,
              CONCAT(fir.nombres, ' ', fir.apellidos) AS firmado_por_nombre
       FROM eett_solicitudes s
       INNER JOIN usuarios sol ON s.solicitante_id = sol.id
       LEFT JOIN usuarios val ON s.validador_otic_id = val.id
       LEFT JOIN usuarios fir ON s.firmado_por_id = fir.id
       WHERE s.codigo_correlativo = ? OR s.codigo_verificacion_qr = ?
       LIMIT 1`,
      [clean, clean]
    );
    if (rows.length === 0) return null;
    return mapSolicitudRow(rows[0]);
  }

  static async updateSolicitud(
    id: number,
    data: {
      dependenciaSolicitante?: string;
      modalidadCompra?: EettModalidadCompra;
      unidadOperativa?: string;
      codigoPoiPei?: string;
      nombreEquipo?: string;
      cantidad?: number;
      unidadMedida?: string;
      categoriaPeruCompras?: string;
      objetoContratacion?: string;
      finalidadPublica?: string;
      objetivoContratacion?: string;
      especificaciones?: EettSpecRow[];
      garantiaCondiciones?: string;
      entregablesYPruebas?: string;
      plazoEntrega?: string;
      lugarEntrega?: string;
      horarioEntrega?: string;
      requisitosProveedor?: string;
      tiempoMinimoExperiencia?: string;
      requierePersonalEspecializado?: string;
      formaPagoConformidad?: string;
      totalPagos?: string;
      observacionesContratacion?: string;
      condicionesAnexo?: EettCondicionesAnexo;
      estado?: EettStatus;
      validadorOticId?: number | null;
      observacionValidador?: string | null;
      fechaValidacion?: Date | null;
      firmaDigitalEstado?: EettFirmaEstado;
      firmaDigitalRuta?: string | null;
      firmaDigitalSha256?: string | null;
      firmaDigitalMetadata?: Record<string, any> | null;
      firmaDigitalFecha?: Date | null;
      firmadoPorId?: number | null;
    }
  ): Promise<void> {
    const updates: string[] = [];
    const params: any[] = [];
    const setIf = (col: string, val: any) => {
      if (val !== undefined) {
        updates.push(`${col} = ?`);
        params.push(val);
      }
    };

    setIf('dependencia_solicitante', data.dependenciaSolicitante);
    setIf('modalidad_compra', data.modalidadCompra);
    setIf('unidad_operativa', data.unidadOperativa);
    setIf('codigo_poi_pei', data.codigoPoiPei);
    setIf('nombre_equipo', data.nombreEquipo);
    if (data.cantidad !== undefined) setIf('cantidad', Math.max(1, Number(data.cantidad) || 1));
    setIf('unidad_medida', data.unidadMedida);
    setIf('categoria_peru_compras', data.categoriaPeruCompras);
    setIf('objeto_contratacion', data.objetoContratacion);
    setIf('finalidad_publica', data.finalidadPublica);
    setIf('objetivo_contratacion', data.objetivoContratacion);
    if (data.especificaciones !== undefined) setIf('especificaciones_json', JSON.stringify(data.especificaciones));
    setIf('garantia_condiciones', data.garantiaCondiciones);
    setIf('entregables_y_pruebas', data.entregablesYPruebas);
    setIf('plazo_entrega', data.plazoEntrega);
    setIf('lugar_entrega', data.lugarEntrega);
    setIf('horario_entrega', data.horarioEntrega);
    setIf('requisitos_proveedor', data.requisitosProveedor);
    setIf('tiempo_minimo_experiencia', data.tiempoMinimoExperiencia);
    setIf('requiere_personal_especializado', data.requierePersonalEspecializado);
    setIf('forma_pago_conformidad', data.formaPagoConformidad);
    setIf('total_pagos', data.totalPagos);
    setIf('observaciones_contratacion', data.observacionesContratacion);
    if (data.condicionesAnexo !== undefined) setIf('condiciones_anexo_json', JSON.stringify(data.condicionesAnexo));
    setIf('estado', data.estado);
    setIf('validador_otic_id', data.validadorOticId);
    setIf('observacion_validador', data.observacionValidador);
    setIf('fecha_validacion', data.fechaValidacion);
    setIf('firma_digital_estado', data.firmaDigitalEstado);
    setIf('firma_digital_ruta', data.firmaDigitalRuta);
    setIf('firma_digital_sha256', data.firmaDigitalSha256);
    if (data.firmaDigitalMetadata !== undefined) {
      setIf('firma_digital_metadata_json', data.firmaDigitalMetadata ? JSON.stringify(data.firmaDigitalMetadata) : null);
    }
    setIf('firma_digital_fecha', data.firmaDigitalFecha);
    setIf('firmado_por_id', data.firmadoPorId);

    if (updates.length === 0) return;
    params.push(id);
    await dbPool.query(`UPDATE eett_solicitudes SET ${updates.join(', ')} WHERE id = ?`, params);
  }

  static async deleteSolicitudById(id: number): Promise<void> {
    await dbPool.query(`DELETE FROM eett_solicitudes WHERE id = ?`, [id]);
  }

  // ============================================================================
  // CONTROL GRANULAR DE ACCESO (MASIVO POR ROLES + INDIVIDUAL POR USUARIO)
  // ============================================================================

  static async getRoleAccessMap(): Promise<Record<string, EettAccessLevel>> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT rol_codigo, nivel FROM eett_permisos_roles`
    );
    const map: Record<string, EettAccessLevel> = {};
    for (const r of rows) {
      map[String(r.rol_codigo)] = (r.nivel as EettAccessLevel) || 'NONE';
    }
    return map;
  }

  static async saveRoleAccessMap(roleMap: Record<string, EettAccessLevel>): Promise<void> {
    const allowed: EettAccessLevel[] = ['NONE', 'GENERATE', 'VALIDATE'];
    for (const [rolCodigo, nivel] of Object.entries(roleMap)) {
      if (!rolCodigo || rolCodigo === 'ADMIN') continue;
      const safeLevel: EettAccessLevel = allowed.includes(nivel) ? nivel : 'NONE';
      await dbPool.query(
        `INSERT INTO eett_permisos_roles (rol_codigo, nivel)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
        [rolCodigo, safeLevel]
      );
    }
  }

  static async getUserAccessOverride(usuarioId: number): Promise<EettAccessLevel | null> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT nivel FROM eett_permisos_usuarios WHERE usuario_id = ? LIMIT 1`,
      [usuarioId]
    );
    if (rows.length === 0) return null;
    return (rows[0].nivel as EettAccessLevel) || null;
  }

  static async listAccessControlSummary(): Promise<{
    roles: { codigo: string; nombre: string; descripcion: string; total_usuarios: number; nivel: EettAccessLevel }[];
    userAssignments: {
      id: number;
      usuario_id: number;
      nombres: string;
      apellidos: string;
      email: string;
      facultad_dependencia: string;
      rol_codigo: string;
      rol_nombre: string;
      nivel: EettAccessLevel;
      nota: string | null;
      asignado_por_nombre: string | null;
      actualizado_en: string;
    }[];
  }> {
    const [roleRows] = await dbPool.query<RowDataPacket[]>(
      `SELECT r.codigo, r.nombre, r.descripcion,
              COALESCE(epr.nivel, 'NONE') AS nivel,
              (
                SELECT COUNT(DISTINCT u.id)
                FROM usuarios u
                LEFT JOIN usuario_roles ur ON ur.usuario_id = u.id
                WHERE u.estado = 'ACTIVO' AND (u.rol_id = r.id OR ur.rol_id = r.id)
              ) AS total_usuarios
       FROM roles r
       LEFT JOIN eett_permisos_roles epr ON epr.rol_codigo = r.codigo
       WHERE r.codigo != 'ADMIN'
       ORDER BY r.id ASC`
    );

    const [userRows] = await dbPool.query<RowDataPacket[]>(
      `SELECT epu.id, epu.usuario_id, epu.nivel, epu.nota, epu.actualizado_en,
              u.nombres, u.apellidos, u.email, u.facultad_dependencia,
              r.codigo AS rol_codigo, r.nombre AS rol_nombre,
              CONCAT(adm.nombres, ' ', adm.apellidos) AS asignado_por_nombre
       FROM eett_permisos_usuarios epu
       INNER JOIN usuarios u ON epu.usuario_id = u.id
       LEFT JOIN roles r ON u.rol_id = r.id
       LEFT JOIN usuarios adm ON epu.asignado_por_id = adm.id
       ORDER BY epu.actualizado_en DESC`
    );

    return {
      roles: roleRows.map((r) => ({
        codigo: String(r.codigo),
        nombre: String(r.nombre),
        descripcion: String(r.descripcion || ''),
        total_usuarios: Number(r.total_usuarios) || 0,
        nivel: (r.nivel as EettAccessLevel) || 'NONE',
      })),
      userAssignments: userRows as any[],
    };
  }

  static async searchUsersForAccess(query: string): Promise<any[]> {
    const q = String(query || '').trim();
    const like = `%${q}%`;
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT u.id, u.nombres, u.apellidos, u.email, u.facultad_dependencia, u.cargo,
              r.codigo AS rol_codigo, r.nombre AS rol_nombre,
              epu.nivel AS nivel_individual
       FROM usuarios u
       LEFT JOIN roles r ON u.rol_id = r.id
       LEFT JOIN eett_permisos_usuarios epu ON epu.usuario_id = u.id
       WHERE u.estado = 'ACTIVO'
         AND r.codigo != 'ADMIN'
         ${q ? `AND (u.nombres LIKE ? OR u.apellidos LIKE ? OR CONCAT(u.nombres, ' ', u.apellidos) LIKE ? OR u.email LIKE ? OR u.facultad_dependencia LIKE ?)` : ''}
       ORDER BY u.nombres ASC, u.apellidos ASC
       LIMIT 25`,
      q ? [like, like, like, like, like] : []
    );
    return rows;
  }

  static async upsertUserAccessOverride(
    usuarioId: number,
    nivel: EettAccessLevel,
    asignadoPorId: number,
    nota?: string
  ): Promise<void> {
    await dbPool.query(
      `INSERT INTO eett_permisos_usuarios (usuario_id, nivel, asignado_por_id, nota)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         nivel = VALUES(nivel),
         asignado_por_id = VALUES(asignado_por_id),
         nota = VALUES(nota)`,
      [usuarioId, nivel, asignadoPorId, nota?.trim() || null]
    );
  }

  static async removeUserAccessOverride(usuarioId: number): Promise<void> {
    await dbPool.query(`DELETE FROM eett_permisos_usuarios WHERE usuario_id = ?`, [usuarioId]);
  }
}
