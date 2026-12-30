import mysql from 'mysql2/promise';
import { env } from './env';
import { INITIAL_UNALM_DEPENDENCIAS } from '../data/unalmDependencias';
import { parseInventoryCodes } from '../utils/inventoryCodes';

export const dbPool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASS,
  database: env.DB_NAME,
  waitForConnections: true,
  connectionLimit: env.DB_CONNECTION_LIMIT,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  timezone: '-05:00', // GMT-5 Perú / UNALM
  charset: 'utf8mb4',
});

// Garantizar que TODA conexión del pool use la misma zona horaria (-05:00) en la sesión MySQL
// Evita desfases de +5 horas cuando el servidor MySQL/Docker tiene SYSTEM=UTC
const rawPool = (dbPool as unknown as { pool?: { on?: (event: string, cb: (conn: any) => void) => void } }).pool;
if (rawPool?.on) {
  rawPool.on('connection', (conn) => {
    conn.query("SET time_zone = '-05:00'", (err: Error | null) => {
      if (err) {
        console.warn('[MySQL Session TZ Warning] No se pudo fijar time_zone=-05:00 en la sesión:', err.message);
      }
    });
  });
}

export async function runDatabaseMigrations(): Promise<void> {
  const connection = await dbPool.getConnection();
  try {
    await connection.query("SET NAMES 'utf8mb4'");
    await connection.query("SET time_zone = '-05:00'");

    // Garantizar índice UNIQUE en tickets.codigo_correlativo si una BD restaurada/test no lo tuviera
    try {
      const [idxRows] = await connection.query<any[]>(
        "SHOW INDEX FROM tickets WHERE Column_name = 'codigo_correlativo' AND Non_unique = 0"
      );
      if (Array.isArray(idxRows) && idxRows.length === 0) {
        await connection.query('ALTER TABLE tickets ADD UNIQUE INDEX uq_tickets_codigo_correlativo (codigo_correlativo)');
      }
    } catch (idxErr) {
      console.warn('[Database Migration Index Warning]:', idxErr);
    }
    // 1. Asegurar rol MESA_AYUDA en tabla roles
    await connection.query(`
      INSERT INTO roles (id, codigo, nombre, descripcion)
      VALUES (5, 'MESA_AYUDA', 'Mesa de Ayuda OTIC', 'Asignación de tickets, complejidad, derivación y gestión de colas')
      ON DUPLICATE KEY UPDATE 
        codigo = VALUES(codigo),
        nombre = VALUES(nombre),
        descripcion = VALUES(descripcion)
    `);

    // 2. Asegurar tabla configuracion_sistema
    await connection.query(`
      CREATE TABLE IF NOT EXISTS configuracion_sistema (
        id INT AUTO_INCREMENT PRIMARY KEY,
        clave VARCHAR(100) NOT NULL UNIQUE,
        valor VARCHAR(255) NOT NULL,
        descripcion VARCHAR(255) NULL,
        actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Insertar configuración por defecto: asignación automática desactivada (false)
    await connection.query(`
      INSERT IGNORE INTO configuracion_sistema (clave, valor, descripcion)
      VALUES ('asignacion_automatica_inmediata', 'false', 'Derivación automática a técnico por defecto al crear ticket')
    `);

    // Configuración por defecto del módulo EE.TT. (Fase 1: solo Admin General; Solicitante y Validador OTIC desactivados hasta liberación)
    await connection.query(`
      INSERT IGNORE INTO configuracion_sistema (clave, valor, descripcion) VALUES
      ('eett_modulo_activo', 'true', 'Activa o desactiva globalmente el módulo Generador Inteligente de EE.TT.'),
      ('eett_permiso_solicitante', 'false', 'Permite al rol SOLICITANTE generar borradores de EE.TT. y enviarlos a revisión OTIC'),
      ('eett_permiso_validador_otic', 'false', 'Permite a técnicos/validadores OTIC revisar, editar, observar y validar EE.TT. (VALIDADO_OTIC)'),
      ('eett_cache_ttl_meses', '6', 'Vigencia en meses del caché local de especificaciones técnicas antes de renovación IA (ej. 6 o 12)'),
      ('eett_gemini_modelo', 'auto', 'Modelo Gemini preferido (auto = cascada inteligente con fallback)'),
      ('eett_cron_auto_refresh', 'true', 'Habilita o deshabilita la tarea programada nocturna de renovación de caché IA'),
      ('eett_cron_hora', '02:00', 'Hora de ejecución de la tarea nocturna automática (HH:mm)'),
      ('eett_cron_ultima_ejecucion', '', 'Fecha/hora ISO de última ejecución de la tarea de renovación'),
      ('eett_cron_ultimo_resumen', '', 'Resumen del resultado de la última renovación automática/manual'),
      ('eett_jefatura_firmante', 'Ing. Jorge Luis Escobar Espinoza', 'Nombre de la Jefatura firmante por defecto en el Anexo N° 02'),
      ('eett_jefatura_cargo', 'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)', 'Cargo de la Jefatura firmante por defecto'),
      ('eett_unidad_operativa_defecto', '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)', 'Unidad Operativa por defecto para Anexo N° 02'),
      ('eett_poi_pei_defecto', 'AOI00009600027', 'Código Actividad POI / Acción Estratégica PEI por defecto')
    `);

    // 2.1 Tablas para Generador Inteligente de Especificaciones Técnicas (EE.TT.) y Base de Conocimiento UNALM
    await connection.query(`
      CREATE TABLE IF NOT EXISTS eett_plantillas (
        id INT AUTO_INCREMENT PRIMARY KEY,
        codigo VARCHAR(60) NOT NULL UNIQUE,
        nombre VARCHAR(200) NOT NULL,
        tipo_contratacion ENUM('CONTRATO_MENOR', 'PERU_COMPRAS', 'MIXTO') NOT NULL DEFAULT 'CONTRATO_MENOR',
        categoria VARCHAR(150) NOT NULL DEFAULT 'General TI',
        descripcion TEXT NULL,
        unidad_operativa VARCHAR(255) NULL,
        codigo_poi_pei VARCHAR(120) NULL,
        denominacion_base VARCHAR(255) NULL,
        finalidad_publica_base TEXT NULL,
        objetivo_contratacion_base TEXT NULL,
        especificaciones_base_json LONGTEXT NULL,
        unidad_medida VARCHAR(80) NOT NULL DEFAULT 'Unidad',
        lugar_entrega VARCHAR(255) NULL,
        horario_entrega VARCHAR(255) NULL,
        plazo_entrega VARCHAR(255) NULL,
        requisitos_proveedor TEXT NULL,
        tiempo_experiencia VARCHAR(150) NULL DEFAULT 'NO APLICA',
        requiere_personal_especializado VARCHAR(150) NULL DEFAULT 'NO APLICA',
        forma_pago TEXT NULL,
        total_pagos VARCHAR(100) NULL DEFAULT 'Pago ÚNICO',
        condiciones_complementarias_json LONGTEXT NULL,
        jefatura_firmante VARCHAR(200) NULL,
        jefatura_cargo VARCHAR(220) NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        orden INT NOT NULL DEFAULT 1,
        creado_por_id INT NULL,
        creado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
        actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_eett_tpl_tipo (tipo_contratacion),
        INDEX idx_eett_tpl_activo (activo)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS eett_catalogo_cache (
        id INT AUTO_INCREMENT PRIMARY KEY,
        clave_busqueda VARCHAR(180) NOT NULL UNIQUE,
        nombre_equipo VARCHAR(255) NOT NULL,
        categoria_peru_compras VARCHAR(255) NULL,
        codigo_referencia VARCHAR(180) NULL,
        resumen_objeto TEXT NULL,
        finalidad_publica_sugerida TEXT NULL,
        especificaciones_json LONGTEXT NOT NULL,
        garantia_condiciones TEXT NULL,
        entregables_y_pruebas TEXT NULL,
        plazo_entrega_sugerido TEXT NULL,
        observaciones_normativa TEXT NULL,
        modelo_ia_usado VARCHAR(80) NULL,
        origen_fuente ENUM('IA_GEMINI', 'MANUAL_INTERNO', 'MIXTO') NOT NULL DEFAULT 'IA_GEMINI',
        modalidad_compra ENUM('PERU_COMPRAS', 'CONTRATO_MENOR', 'AMBAS') NOT NULL DEFAULT 'AMBAS',
        unidad_medida VARCHAR(80) NOT NULL DEFAULT 'Unidad',
        precio_referencial_info VARCHAR(150) NULL,
        editado_manualmente TINYINT(1) NOT NULL DEFAULT 0,
        veces_consultado INT NOT NULL DEFAULT 1,
        creado_por_id INT NULL,
        actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        expira_en DATETIME NOT NULL,
        INDEX idx_eett_cache_expira (expira_en),
        INDEX idx_eett_cache_nombre (nombre_equipo)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS eett_solicitudes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        codigo_correlativo VARCHAR(40) NOT NULL UNIQUE,
        solicitante_id INT NOT NULL,
        dependencia_solicitante VARCHAR(200) NULL,
        modalidad_compra ENUM('CONTRATO_MENOR', 'PERU_COMPRAS', 'MIXTO') NOT NULL DEFAULT 'CONTRATO_MENOR',
        plantilla_id INT NULL,
        unidad_operativa VARCHAR(255) NULL,
        codigo_poi_pei VARCHAR(120) NULL,
        cache_id INT NULL,
        nombre_equipo VARCHAR(200) NOT NULL,
        cantidad INT NOT NULL DEFAULT 1,
        unidad_medida VARCHAR(80) NOT NULL DEFAULT 'Unidad',
        categoria_peru_compras VARCHAR(180) NULL,
        objeto_contratacion TEXT NOT NULL,
        finalidad_publica TEXT NULL,
        objetivo_contratacion TEXT NULL,
        especificaciones_json LONGTEXT NOT NULL,
        garantia_condiciones TEXT NULL,
        entregables_y_pruebas TEXT NULL,
        plazo_entrega VARCHAR(255) NULL,
        lugar_entrega VARCHAR(255) NULL,
        horario_entrega VARCHAR(255) NULL,
        requisitos_proveedor TEXT NULL,
        tiempo_minimo_experiencia VARCHAR(150) NULL,
        requiere_personal_especializado VARCHAR(150) NULL,
        forma_pago_conformidad TEXT NULL,
        total_pagos VARCHAR(100) NULL DEFAULT 'Pago ÚNICO',
        observaciones_contratacion TEXT NULL,
        condiciones_anexo_json LONGTEXT NULL,
        codigo_verificacion_qr VARCHAR(64) NULL,
        estado ENUM('BORRADOR', 'EN_REVISION_OTIC', 'OBSERVADO', 'VALIDADO_OTIC', 'RECHAZADO') NOT NULL DEFAULT 'BORRADOR',
        validador_otic_id INT NULL,
        observacion_validador TEXT NULL,
        fecha_validacion DATETIME NULL,
        firma_digital_estado ENUM('PENDIENTE', 'FIRMADO_SOLICITANTE', 'VB_TECNICO_FIRMADO', 'FIRMADO_COMPLETO') NOT NULL DEFAULT 'PENDIENTE',
        firma_digital_ruta VARCHAR(255) NULL,
        firma_digital_sha256 VARCHAR(64) NULL,
        firma_digital_metadata_json LONGTEXT NULL,
        firma_digital_fecha DATETIME NULL,
        firmado_por_id INT NULL,
        creado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
        actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_eett_sol_estado (estado),
        INDEX idx_eett_sol_user (solicitante_id),
        INDEX idx_eett_sol_qr (codigo_verificacion_qr)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 2.1.1 Tablas de control granular de acceso EE.TT. / TDR (masivo por rol + individual por persona)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS eett_permisos_roles (
        rol_codigo VARCHAR(60) PRIMARY KEY,
        nivel ENUM('NONE', 'GENERATE', 'VALIDATE') NOT NULL DEFAULT 'NONE',
        actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS eett_permisos_usuarios (
        id INT AUTO_INCREMENT PRIMARY KEY,
        usuario_id INT NOT NULL UNIQUE,
        nivel ENUM('NONE', 'GENERATE', 'VALIDATE') NOT NULL DEFAULT 'GENERATE',
        asignado_por_id INT NULL,
        nota VARCHAR(255) NULL,
        actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_eett_pu_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
        INDEX idx_eett_pu_nivel (nivel)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      INSERT IGNORE INTO eett_permisos_roles (rol_codigo, nivel)
      SELECT codigo, 'NONE' FROM roles WHERE codigo != 'ADMIN'
    `);

    // 2.1.2 Tablas de seguridad: protección anti-fuerza bruta y alertas de acceso anómalo
    await connection.query(`
      CREATE TABLE IF NOT EXISTS login_intentos_seguridad (
        clave VARCHAR(160) PRIMARY KEY,
        tipo ENUM('EMAIL', 'IP') NOT NULL,
        intentos_fallidos INT NOT NULL DEFAULT 0,
        bloqueado_hasta DATETIME NULL,
        ultimo_intento DATETIME DEFAULT CURRENT_TIMESTAMP,
        ultima_ip VARCHAR(64) NULL,
        ultimo_user_agent VARCHAR(255) NULL,
        ultimo_email_intentado VARCHAR(150) NULL,
        ultimo_motivo VARCHAR(255) NULL,
        INDEX idx_login_sec_bloqueo (bloqueado_hasta)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const securityAlterColumns = [
      `ALTER TABLE login_intentos_seguridad ADD COLUMN ultimo_user_agent VARCHAR(255) NULL AFTER ultima_ip`,
      `ALTER TABLE login_intentos_seguridad ADD COLUMN ultimo_email_intentado VARCHAR(150) NULL AFTER ultimo_user_agent`,
      `ALTER TABLE login_intentos_seguridad ADD COLUMN ultimo_motivo VARCHAR(255) NULL AFTER ultimo_email_intentado`,
      `ALTER TABLE usuarios ADD COLUMN ultima_actividad_en DATETIME NULL`,
      `ALTER TABLE usuarios ADD COLUMN ultima_ip VARCHAR(64) NULL`,
      `ALTER TABLE usuarios ADD COLUMN ultimo_user_agent VARCHAR(255) NULL`,
      `ALTER TABLE usuarios ADD COLUMN sesion_activa TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE tickets ADD COLUMN fecha_asignacion DATETIME NULL AFTER fecha_apertura`,
      `ALTER TABLE tickets ADD COLUMN fecha_revision_tecnico DATETIME NULL AFTER fecha_asignacion`,
    ];
    for (const ddl of securityAlterColumns) {
      try {
        await connection.query(ddl);
      } catch (err: any) {
        if (!String(err?.message || '').includes('Duplicate column name')) {
          throw err;
        }
      }
    }

    // Backfill idempotente de fecha_asignacion usando la primera asignación registrada en auditoría
    await connection.query(`
      UPDATE tickets t
      INNER JOIN (
        SELECT ticket_id, MIN(fecha) AS primera_asignacion
        FROM logs_auditoria
        WHERE accion = 'ASIGNACION_TECNICO' AND ticket_id IS NOT NULL
        GROUP BY ticket_id
      ) la ON la.ticket_id = t.id
      SET t.fecha_asignacion = la.primera_asignacion
      WHERE t.fecha_asignacion IS NULL
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS security_alertas_acceso (
        id INT AUTO_INCREMENT PRIMARY KEY,
        tipo_alerta VARCHAR(60) NOT NULL,
        email_intentado VARCHAR(150) NULL,
        ip_origen VARCHAR(64) NULL,
        user_agent VARCHAR(255) NULL,
        intentos INT NOT NULL DEFAULT 1,
        detalles TEXT NULL,
        fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sec_alert_fecha (fecha),
        INDEX idx_sec_alert_ip (ip_origen)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 2.2 Migraciones incrementales idempotentes para instalaciones previas de EE.TT.
    const eettAlterColumns = [
      `ALTER TABLE eett_catalogo_cache ADD COLUMN origen_fuente ENUM('IA_GEMINI', 'MANUAL_INTERNO', 'MIXTO') NOT NULL DEFAULT 'IA_GEMINI' AFTER modelo_ia_usado`,
      `ALTER TABLE eett_catalogo_cache ADD COLUMN modalidad_compra ENUM('PERU_COMPRAS', 'CONTRATO_MENOR', 'AMBAS') NOT NULL DEFAULT 'AMBAS' AFTER origen_fuente`,
      `ALTER TABLE eett_catalogo_cache ADD COLUMN unidad_medida VARCHAR(80) NOT NULL DEFAULT 'Unidad' AFTER modalidad_compra`,
      `ALTER TABLE eett_catalogo_cache ADD COLUMN precio_referencial_info VARCHAR(150) NULL AFTER unidad_medida`,
      `ALTER TABLE eett_catalogo_cache ADD COLUMN editado_manualmente TINYINT(1) NOT NULL DEFAULT 0 AFTER precio_referencial_info`,
      `ALTER TABLE eett_solicitudes ADD COLUMN modalidad_compra ENUM('CONTRATO_MENOR', 'PERU_COMPRAS', 'MIXTO') NOT NULL DEFAULT 'CONTRATO_MENOR' AFTER dependencia_solicitante`,
      `ALTER TABLE eett_solicitudes ADD COLUMN plantilla_id INT NULL AFTER modalidad_compra`,
      `ALTER TABLE eett_solicitudes ADD COLUMN unidad_operativa VARCHAR(255) NULL AFTER plantilla_id`,
      `ALTER TABLE eett_solicitudes ADD COLUMN codigo_poi_pei VARCHAR(120) NULL AFTER unidad_operativa`,
      `ALTER TABLE eett_solicitudes ADD COLUMN unidad_medida VARCHAR(80) NOT NULL DEFAULT 'Unidad' AFTER cantidad`,
      `ALTER TABLE eett_solicitudes ADD COLUMN objetivo_contratacion TEXT NULL AFTER finalidad_publica`,
      `ALTER TABLE eett_solicitudes ADD COLUMN horario_entrega VARCHAR(255) NULL AFTER lugar_entrega`,
      `ALTER TABLE eett_solicitudes ADD COLUMN requisitos_proveedor TEXT NULL AFTER horario_entrega`,
      `ALTER TABLE eett_solicitudes ADD COLUMN tiempo_minimo_experiencia VARCHAR(150) NULL AFTER requisitos_proveedor`,
      `ALTER TABLE eett_solicitudes ADD COLUMN requiere_personal_especializado VARCHAR(150) NULL AFTER tiempo_minimo_experiencia`,
      `ALTER TABLE eett_solicitudes ADD COLUMN total_pagos VARCHAR(100) NULL DEFAULT 'Pago ÚNICO' AFTER forma_pago_conformidad`,
      `ALTER TABLE eett_solicitudes ADD COLUMN condiciones_anexo_json LONGTEXT NULL AFTER observaciones_contratacion`,
      `ALTER TABLE eett_solicitudes ADD COLUMN codigo_verificacion_qr VARCHAR(64) NULL AFTER condiciones_anexo_json`,
      `ALTER TABLE eett_solicitudes ADD COLUMN firma_digital_estado ENUM('PENDIENTE', 'FIRMADO_SOLICITANTE', 'VB_TECNICO_FIRMADO', 'FIRMADO_COMPLETO') NOT NULL DEFAULT 'PENDIENTE' AFTER fecha_validacion`,
      `ALTER TABLE eett_solicitudes ADD COLUMN firma_digital_ruta VARCHAR(255) NULL AFTER firma_digital_estado`,
      `ALTER TABLE eett_solicitudes ADD COLUMN firma_digital_sha256 VARCHAR(64) NULL AFTER firma_digital_ruta`,
      `ALTER TABLE eett_solicitudes ADD COLUMN firma_digital_metadata_json LONGTEXT NULL AFTER firma_digital_sha256`,
      `ALTER TABLE eett_solicitudes ADD COLUMN firma_digital_fecha DATETIME NULL AFTER firma_digital_metadata_json`,
      `ALTER TABLE eett_solicitudes ADD COLUMN firmado_por_id INT NULL AFTER firma_digital_fecha`,
      `ALTER TABLE eett_solicitudes MODIFY COLUMN plazo_entrega TEXT NULL`,
      `ALTER TABLE eett_solicitudes MODIFY COLUMN lugar_entrega VARCHAR(255) NULL`,
      `ALTER TABLE eett_catalogo_cache MODIFY COLUMN plazo_entrega_sugerido TEXT NULL`,
      `ALTER TABLE eett_catalogo_cache MODIFY COLUMN nombre_equipo VARCHAR(255) NOT NULL`,
      `ALTER TABLE eett_catalogo_cache MODIFY COLUMN categoria_peru_compras VARCHAR(255) NULL`,
      `ALTER TABLE eett_catalogo_cache MODIFY COLUMN codigo_referencia VARCHAR(180) NULL`,
      `ALTER TABLE eett_solicitudes MODIFY COLUMN nombre_equipo VARCHAR(255) NOT NULL`,
      `ALTER TABLE eett_solicitudes MODIFY COLUMN categoria_peru_compras VARCHAR(255) NULL`,
      `ALTER TABLE tickets ADD COLUMN sla_pausado TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE tickets ADD COLUMN sla_pausado_desde DATETIME NULL`,
      `ALTER TABLE tickets ADD COLUMN sla_minutos_pausados INT NOT NULL DEFAULT 0`,
      `ALTER TABLE usuarios ADD COLUMN ad_username VARCHAR(120) NULL`,
      `ALTER TABLE usuarios ADD COLUMN editado_manual_admin TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE usuarios ADD COLUMN fecha_registro_ad DATETIME NULL`,
      `ALTER TABLE usuarios MODIFY COLUMN facultad_dependencia VARCHAR(255) NOT NULL`,
    ];
    for (const alterSql of eettAlterColumns) {
      try {
        await connection.query(alterSql);
      } catch (e: any) {
        if (!e.message?.includes('Duplicate column')) {
          // Ignorar si ya existe
        }
      }
    }

    // 2.3 Sembrar Plantillas Parametrizables / Base de Conocimiento Interna UNALM (si la tabla está vacía)
    const [tplCountRows] = await connection.query<any[]>(`SELECT COUNT(id) AS total FROM eett_plantillas`);
    if (!tplCountRows[0] || tplCountRows[0].total === 0) {
      const defaultLugar = 'Los bienes deben ser verificados en el Almacén Central de la UNALM (Av. la Universidad S/N Lima-Lima-La Molina) Referencia (frente al Huerto).';
      const defaultHorario = 'El horario del Almacén Central de la UNALM, de Lunes a Viernes de 8:00 a.m. a 12:00 m y de 1:00 p.m. a 3:00 p.m.';
      const defaultPlazo = 'El plazo de entrega es hasta diez (10) días calendarios, contabilizados desde el día siguiente de la notificación de la orden de compra.';
      const defaultReq = 'Contar con Registro Nacional de Proveedores vigente.\nContar con RUC activo y habido.\nNo estar impedido para contratar con el Estado.\nPertenecer al rubro objeto de la contratación.';
      const defaultPago = 'El pago único después de cumplir con la entrega del bien, verificación y puesta en marcha del equipo (en caso de ser necesario), capacitación y conformidad respectiva del usuario.';
      const defaultCond = {
        otras_penalidades: 'NO APLICA',
        embalaje: 'Embalaje original de fábrica, sellado, sin golpes ni humedad.',
        transporte: 'El proveedor será el único responsable del transporte de los bienes, debiendo garantizar que los mismos sean entregados en el Almacén Central en condiciones óptimas, sin daños y en estado nuevo.',
        acondicionamiento: 'NO APLICA',
        capacitacion: 'NO APLICA',
        visitas_muestras: 'NO APLICA',
        mantenimiento_preventivo: 'NO APLICA',
        soporte_tecnico: 'Soporte técnico ante fallas de fábrica según garantía comercial vigente.',
        garantia: 'Garantía comercial mínima contra defectos de fabricación.',
        seguros: 'No corresponde',
      };

      const seedTemplates = [
        [
          'ANEXO02-MENOR-TI',
          'Anexo N° 02 Oficial — Contrato Menor de Bienes TI / Insumos',
          'CONTRATO_MENOR',
          'Compras Menores (Sin Perú Compras)',
          'Plantilla base oficial UNALM bajo Ley N° 32069 y D.S. N° 009-2025-EF para bienes menores o fuera de Catálogo Electrónico.',
          '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
          'AOI00009600027',
          'Adquisición de bienes e insumos tecnológicos para la Oficina de Tecnología de Información y Comunicaciones (OTIC)',
          'La presente contratación tiene por finalidad contar con equipamiento e insumos operativos que garanticen la continuidad de los servicios institucionales de la UNALM.',
          'Adquirir bienes que cumplan con estándares de calidad, seguridad y garantía comercial para el personal y unidades académicas/administrativas.',
          JSON.stringify([
            { categoria: 'Identificación', parametro: 'Condición del Bien', requerimiento_minimo: 'Producto nuevo, original, de primer uso y libre de defectos', observacion_tecnica: 'Verificación en Almacén Central' },
            { categoria: 'Compatibilidad', parametro: 'Alimentación / Estándar', requerimiento_minimo: '220V / 60Hz (cuando aplique equipo eléctrico) con certificación vigente', observacion_tecnica: 'Apto para Perú' },
          ]),
          'Unidad',
          defaultLugar,
          defaultHorario,
          defaultPlazo,
          defaultReq,
          'NO APLICA',
          'NO APLICA',
          defaultPago,
          'Pago ÚNICO',
          JSON.stringify({ ...defaultCond, garantia: 'Mínimo 12 meses de garantía comercial contra defectos de fábrica con reposición inmediata.' }),
          'Ing. Jorge Luis Escobar Espinoza',
          'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
          1,
        ],
        [
          'ANEXO02-PC-COMPUTO',
          'Catálogo PERÚ COMPRAS — Computadoras / Laptops / Monitores',
          'PERU_COMPRAS',
          'Acuerdo Marco PERÚ COMPRAS',
          'Base técnica estandarizada OTIC para adquisición de equipos de cómputo corporativos mediante Catálogo Electrónico o referencia de Fichas-Producto.',
          '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
          'AOI00009600027',
          'Adquisición de equipamiento de cómputo institucional para dependencias de la UNALM',
          'Dotar de estaciones de trabajo y portátiles de alto rendimiento que aseguren el desempeño académico, investigativo y administrativo.',
          'Adquirir equipos de cómputo con soporte empresarial, pluralidad de marcas y compatibilidad eléctrica nacional.',
          JSON.stringify([
            { categoria: 'Procesamiento', parametro: 'Arquitectura / Núcleos', requerimiento_minimo: 'Mínimo 8 núcleos físicos / 12 hilos o superior de generación empresarial vigente', observacion_tecnica: 'Indicar ficha homologada Perú Compras' },
            { categoria: 'Memoria y Disco', parametro: 'RAM y Almacenamiento', requerimiento_minimo: 'Mínimo 16 GB DDR4/DDR5 expandible y SSD NVMe M.2 de 512 GB o superior', observacion_tecnica: 'Rendimiento PCIe' },
            { categoria: 'Energía y Normativa', parametro: 'Compatibilidad Eléctrica', requerimiento_minimo: 'Fuente 100-240V / 50-60Hz con cable NEMA 5-15P compatible con Perú', observacion_tecnica: 'Certificación Energy Star / EPEAT' },
          ]),
          'Unidad',
          defaultLugar,
          defaultHorario,
          'Hasta quince (15) días calendarios, contabilizados desde el día siguiente de la notificación de la orden de compra.',
          defaultReq,
          'NO APLICA',
          'NO APLICA',
          defaultPago,
          'Pago ÚNICO',
          JSON.stringify({
            ...defaultCond,
            soporte_tecnico: 'Atención on-site en campus UNALM La Molina (8x5 NBD) con reposición DOA dentro de los primeros 15 días.',
            garantia: 'Mínimo treinta y seis (36) meses de garantía comercial del fabricante on-site.',
          }),
          'Ing. Jorge Luis Escobar Espinoza',
          'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
          2,
        ],
        [
          'KB-OTIC-REDES',
          'Infraestructura de Redes y Conectividad (Switches / APs / UPS)',
          'MIXTO',
          'Redes y Telecomunicaciones OTIC',
          'Base de conocimiento técnica de la Unidad de Redes para equipamiento activo, inalámbrico, cableado estructurado y respaldo eléctrico.',
          '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
          'AOI00009600027',
          'Adquisición de equipamiento de redes y conectividad para infraestructura de la UNALM',
          'Garantizar conectividad segura, alta disponibilidad y continuidad de la red troncal universitaria.',
          'Renovar y ampliar la capacidad de conmutación, cobertura inalámbrica o protección eléctrica en campus.',
          JSON.stringify([
            { categoria: 'Operación de Red', parametro: 'Capacidad y Gestión', requerimiento_minimo: 'Administrable Capa 2/3, VLAN 802.1Q, SNMPv3, SSH y compatibilidad IPv4/IPv6', observacion_tecnica: 'Integración con núcleo OTIC' },
            { categoria: 'Alimentación', parametro: 'Voltaje / Respaldo', requerimiento_minimo: '220V / 60Hz con puesta a tierra y protección contra sobretensiones', observacion_tecnica: 'Pruebas en sitio' },
          ]),
          'Unidad',
          defaultLugar,
          defaultHorario,
          defaultPlazo,
          defaultReq,
          'NO APLICA',
          'Opcional según complejidad (coordinación con Unidad de Redes OTIC)',
          defaultPago,
          'Pago ÚNICO',
          JSON.stringify({
            ...defaultCond,
            acondicionamiento: 'Montaje y pruebas básicas de enlace en coordinación con Unidad de Redes OTIC (de corresponder).',
            soporte_tecnico: 'Soporte del fabricante y actualización de firmware sin costo adicional durante la garantía.',
            garantia: 'Mínimo treinta y seis (36) meses de garantía comercial y soporte técnico.',
          }),
          'Ing. Jorge Luis Escobar Espinoza',
          'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
          3,
        ],
        [
          'KB-OTIC-PERIFERICOS',
          'Soporte Técnico — Periféricos, Accesorios y Repuestos (Compra Menor)',
          'CONTRATO_MENOR',
          'Soporte Técnico y Periféricos',
          'Para mouse, teclados, lectores, cámaras web, memorias, discos externos, adaptadores, cables y repuestos menores no sujetos a Perú Compras.',
          '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
          'AOI00009600027',
          'Adquisición de periféricos y accesorios informáticos para Soporte Técnico OTIC',
          'Atender oportunamente requerimientos de reposición y mantenimiento preventivo/correctivo en oficinas y laboratorios de la UNALM.',
          'Contar con stock de periféricos compatibles y certificados con garantía comercial local.',
          JSON.stringify([
            { categoria: 'Compatibilidad', parametro: 'Interfaz Estándar', requerimiento_minimo: 'Plug & Play compatible con Windows 10/11, Linux y puertos USB estándar', observacion_tecnica: 'Sin software propietario bloqueante' },
            { categoria: 'Calidad', parametro: 'Estado y Garantía', requerimiento_minimo: 'Producto original de primer uso en empaque sellado de fábrica', observacion_tecnica: 'Revisión física en Almacén Central' },
          ]),
          'Unidad',
          defaultLugar,
          defaultHorario,
          defaultPlazo,
          defaultReq,
          'NO APLICA',
          'NO APLICA',
          defaultPago,
          'Pago ÚNICO',
          JSON.stringify({ ...defaultCond, garantia: 'Mínimo doce (12) meses de garantía comercial con reemplazo por falla de fábrica.' }),
          'Ing. Jorge Luis Escobar Espinoza',
          'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
          4,
        ],
        [
          'KB-OTIC-SOFTWARE',
          'Licencias de Software, Certificados Digitales y Suscripciones',
          'CONTRATO_MENOR',
          'Software y Seguridad Informática',
          'Plantilla orientada a adquisición de licenciamiento institucional, antivirus corporativo, certificados SSL o software académico especializado.',
          '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
          'AOI00009600027',
          'Adquisición de licencias de software y suscripción tecnológica para la UNALM',
          'Asegurar legalidad de licenciamiento, seguridad informática y continuidad operativa de plataformas universitarias.',
          'Obtener activación oficial emitida directamente a nombre de la Universidad Nacional Agraria La Molina.',
          JSON.stringify([
            { categoria: 'Licenciamiento', parametro: 'Titularidad y Vigencia', requerimiento_minimo: 'Licencia oficial registrada a nombre de UNALM, activación electrónica verificable', observacion_tecnica: 'Carta de canal autorizado del fabricante' },
            { categoria: 'Soporte', parametro: 'Actualizaciones', requerimiento_minimo: 'Incluye parches de seguridad y actualizaciones de versión durante toda la vigencia', observacion_tecnica: 'Consola / Portal oficial' },
          ]),
          'Licencia',
          'Entrega electrónica oficial al correo de OTIC y documento en Mesa de Partes / Almacén Central UNALM.',
          defaultHorario,
          'Hasta cinco (05) días calendarios desde el día siguiente de notificada la orden de compra.',
          defaultReq,
          'NO APLICA',
          'NO APLICA',
          defaultPago,
          'Pago ÚNICO',
          JSON.stringify({
            ...defaultCond,
            transporte: 'Envío de credenciales / certificados electrónicos de licenciamiento a nombre de la UNALM.',
            garantia: 'Garantía de validez y soporte del fabricante durante todo el periodo de suscripción.',
          }),
          'Ing. Jorge Luis Escobar Espinoza',
          'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
          5,
        ],
    ];

      for (const tpl of seedTemplates) {
        await connection.query(
          `INSERT IGNORE INTO eett_plantillas (
            codigo, nombre, tipo_contratacion, categoria, descripcion, unidad_operativa, codigo_poi_pei,
            denominacion_base, finalidad_publica_base, objetivo_contratacion_base, especificaciones_base_json,
            unidad_medida, lugar_entrega, horario_entrega, plazo_entrega, requisitos_proveedor,
            tiempo_experiencia, requiere_personal_especializado, forma_pago, total_pagos,
            condiciones_complementarias_json, jefatura_firmante, jefatura_cargo, orden
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          tpl
        );
      }
    }

    // 3. Asegurar columna complejidad en tickets si no existe
    try {
      await connection.query(`
        ALTER TABLE tickets 
        ADD COLUMN complejidad ENUM('BAJA', 'MEDIA', 'ALTA', 'COMPLEJA') DEFAULT 'BAJA' AFTER urgencia
      `);
    } catch (e: any) {
      // Ignorar error si ya existe la columna
      if (!e.message?.includes('Duplicate column')) {
        // Continuar
      }
    }

    // 4. Asegurar que tickets.estado acepte los estados ITIL, Servicios Generales y FUSIONADO
    try {
      await connection.query(`
        ALTER TABLE tickets 
        MODIFY COLUMN estado ENUM(
          'REPORTADO',
          'EVALUACION_INSPECCION',
          'ESPERA_MATERIALES',
          'ESPERA_MATERIALES_SOLICITANTE',
          'ASIGNADO',
          'EN_EJECUCION',
          'RESUELTO',
          'NUEVO',
          'EN_PROCESO',
          'PENDIENTE_USUARIO',
          'CERRADO',
          'REABIERTO',
          'OBSERVADO',
          'FUSIONADO'
        ) NOT NULL DEFAULT 'REPORTADO'
      `);
    } catch (e) {}

    // Migrar estados antiguos si existen
    await connection.query(`UPDATE tickets SET estado = 'REPORTADO' WHERE estado = 'NUEVO'`);
    await connection.query(`UPDATE tickets SET estado = 'RESUELTO' WHERE estado = 'CERRADO'`);

    // 4.1 Asegurar columnas especializadas para Servicios Generales y Fusión/Anidación de Tickets
    const sgTicketColumns = [
      { name: 'contacto_local', type: 'VARCHAR(150) NULL' },
      { name: 'horario_acceso', type: 'VARCHAR(150) NULL' },
      { name: 'subtipo_intervencion', type: 'VARCHAR(60) NULL' },
      { name: 'datos_vehiculares', type: 'VARCHAR(150) NULL' },
      { name: 'materiales_usados', type: 'TEXT NULL' },
      { name: 'materiales_sobrantes', type: 'TEXT NULL' },
      { name: 'referencia_ubicacion', type: 'VARCHAR(255) NULL' },
      { name: 'es_equipo', type: 'TINYINT(1) NOT NULL DEFAULT 0' },
      { name: 'numero_inventario', type: 'VARCHAR(100) NULL' },
      { name: 'es_emergencia', type: 'TINYINT(1) NOT NULL DEFAULT 0' },
      { name: 'justificacion_emergencia', type: 'TEXT NULL' },
      { name: 'creado_por_id', type: 'INT NULL' },
      { name: 'ticket_principal_id', type: 'INT NULL' },
      { name: 'motivo_fusion', type: 'TEXT NULL' },
      { name: 'fusionado_en', type: 'DATETIME NULL' },
      { name: 'fusionado_por_id', type: 'INT NULL' },
    ];

    for (const col of sgTicketColumns) {
      try {
        await connection.query(`ALTER TABLE tickets ADD COLUMN ${col.name} ${col.type}`);
      } catch (e: any) {
        if (!e.message?.includes('Duplicate column')) {
          // Continuar
        }
      }
    }

    try {
      await connection.query(`ALTER TABLE tickets ADD INDEX idx_tickets_numero_inventario (numero_inventario)`);
    } catch (e: any) {}

    try {
      await connection.query(`ALTER TABLE tickets ADD INDEX idx_tickets_es_emergencia (es_emergencia)`);
    } catch (e: any) {}

    try {
      await connection.query(`ALTER TABLE tickets ADD INDEX idx_tickets_principal (ticket_principal_id)`);
    } catch (e: any) {}

    // 5. Asegurar que tickets.urgencia soporte CRITICA
    try {
      await connection.query(`
        ALTER TABLE tickets 
        MODIFY COLUMN urgencia ENUM('BAJA', 'MEDIA', 'ALTA', 'CRITICA') NOT NULL DEFAULT 'MEDIA'
      `);
    } catch (e) {}

    // 5.1 Tabla para Solicitudes de Alta de Cuenta en Directorio Activo (Redes)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS solicitudes_cuenta_ad (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nombre_completo VARCHAR(255) NOT NULL,
        dni VARCHAR(20) NOT NULL,
        condicion VARCHAR(100) NOT NULL,
        email VARCHAR(150) NOT NULL,
        facultad_dependencia VARCHAR(255) NOT NULL,
        celular VARCHAR(30) NOT NULL,
        anexo VARCHAR(20) NULL,
        estado ENUM('PENDIENTE', 'CREADO', 'RECHAZADO') NOT NULL DEFAULT 'PENDIENTE',
        observacion TEXT NULL,
        procesado_en DATETIME NULL,
        procesado_por VARCHAR(150) NULL,
        creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Columnas adicionales para solicitudes_cuenta_ad si ya existía
    const adCols = [
      { name: 'observacion', type: 'TEXT NULL' },
      { name: 'procesado_en', type: 'DATETIME NULL' },
      { name: 'procesado_por', type: 'VARCHAR(150) NULL' }
    ];
    for (const c of adCols) {
      try {
        await connection.query(`ALTER TABLE solicitudes_cuenta_ad ADD COLUMN ${c.name} ${c.type}`);
      } catch (e: any) {}
    }

    // 5.2 Tabla para Múltiples Roles por Usuario (RBAC Multirole)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS usuario_roles (
        id INT AUTO_INCREMENT PRIMARY KEY,
        usuario_id INT NOT NULL,
        rol_id INT NOT NULL,
        creado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_usuario_rol (usuario_id, rol_id),
        CONSTRAINT fk_ur_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
        CONSTRAINT fk_ur_rol FOREIGN KEY (rol_id) REFERENCES roles (id) ON DELETE CASCADE,
        INDEX idx_ur_usuario (usuario_id),
        INDEX idx_ur_rol (rol_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Sincronizar roles existentes de cada usuario en usuario_roles
    try {
      await connection.query(`
        INSERT IGNORE INTO usuario_roles (usuario_id, rol_id)
        SELECT id, rol_id FROM usuarios WHERE rol_id IS NOT NULL
      `);
    } catch (e) {}

    // 6. Asegurar tabla encuestas_satisfaccion
    await connection.query(`
      CREATE TABLE IF NOT EXISTS encuestas_satisfaccion (
        id INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id INT NOT NULL UNIQUE,
        tecnico_id INT NULL,
        solicitante_id INT NULL,
        puntuacion TINYINT NOT NULL CHECK (puntuacion BETWEEN 1 AND 5),
        comentario TEXT NULL,
        fecha_encuesta DATETIME DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_encuestas_ticket FOREIGN KEY (ticket_id) REFERENCES tickets (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Asegurar columnas opcionales en encuestas_satisfaccion si faltan
    try {
      await connection.query(`ALTER TABLE encuestas_satisfaccion ADD COLUMN tecnico_id INT NULL AFTER ticket_id`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE encuestas_satisfaccion ADD COLUMN solicitante_id INT NULL AFTER tecnico_id`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN anexo VARCHAR(50) NULL AFTER telefono`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN foto_perfil VARCHAR(255) NULL AFTER anexo`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN cargo VARCHAR(150) NULL AFTER facultad_dependencia`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN especialidad VARCHAR(150) NULL AFTER cargo`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN debe_cambiar_password TINYINT(1) NOT NULL DEFAULT 0 AFTER especialidad`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN correo_pendiente TINYINT(1) NOT NULL DEFAULT 0 AFTER debe_cambiar_password`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN ubicacion_referencia VARCHAR(255) NULL AFTER facultad_dependencia`);
    } catch (e) {}
    try {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN tema_preferido ENUM('light', 'dark') NOT NULL DEFAULT 'light' AFTER foto_perfil`);
    } catch (e) {}

    // 8. Asegurar columna orden en categorias_servicio
    try {
      await connection.query(`ALTER TABLE categorias_servicio ADD COLUMN orden INT NOT NULL DEFAULT 0 AFTER icono`);
    } catch (e) {}

    // 9. Asegurar roles de Servicios Generales y Unidad de Modernización y Estadística
    await connection.query(`
      INSERT INTO roles (id, codigo, nombre, descripcion) VALUES
      (5, 'MESA_AYUDA', 'Mesa de Ayuda OTIC', 'Triage, derivación y gestión de colas de tickets OTIC'),
      (6, 'MESA_AYUDA_SG', 'Mesa de Ayuda Servicios Generales', 'Triage, derivación y gestión de colas de tickets de Servicios Generales e Infraestructura'),
      (7, 'TECNICO_SG', 'Especialista Servicios Generales', 'Atención y resolución técnica en rubros de mantenimiento e infraestructura'),
      (8, 'SUPERVISOR_SG', 'Supervisor Servicios Generales', 'Jefatura y supervisión de la Unidad de Servicios Generales y Mantenimiento'),
      (11, 'ESTADISTICA', 'Unidad de Modernización y Estadística', 'Acceso exclusivo de solo lectura a Dashboard, métricas, reportes e historial')
      ON DUPLICATE KEY UPDATE 
        codigo = VALUES(codigo),
        nombre = VALUES(nombre),
        descripcion = VALUES(descripcion)
    `);

    // 10. Asegurar columna modulo en categorias_servicio
    try {
      await connection.query(`
        ALTER TABLE categorias_servicio 
        ADD COLUMN modulo ENUM('OTIC', 'SERVICIOS_GENERALES') NOT NULL DEFAULT 'OTIC' AFTER orden
      `);
      await connection.query(`CREATE INDEX idx_categorias_modulo ON categorias_servicio (modulo)`);
    } catch (e: any) {
      if (!e.message?.includes('Duplicate column')) {
        // Continuar
      }
    }

    // 11. Asegurar columna modulo en tickets
    try {
      await connection.query(`
        ALTER TABLE tickets 
        ADD COLUMN modulo ENUM('OTIC', 'SERVICIOS_GENERALES') NOT NULL DEFAULT 'OTIC' AFTER codigo_correlativo
      `);
      await connection.query(`CREATE INDEX idx_tickets_modulo ON tickets (modulo)`);
    } catch (e: any) {
      if (!e.message?.includes('Duplicate column')) {
        // Continuar
      }
    }

    // Sincronizar modulo en tickets existentes según la categoría
    try {
      await connection.query(`
        UPDATE tickets t
        INNER JOIN categorias_servicio c ON t.categoria_id = c.id
        SET t.modulo = c.modulo
      `);
    } catch (e) {}

    // 12. Seed Catálogo de Servicios Generales e Infraestructura (ROF UNALM 2023)
    const sgCategories = [
      {
        nombre: 'Obras Civiles, Albañilería y Cerrajería',
        codigo: 'SG_INFRA',
        descripcion: 'Reparación de cerraduras, puertas, ventanas, muros, resanes, techos, baldosas y obras civiles menores en pabellones y aulas.',
        icono: 'Building2',
        orden: 1,
        sla_resp: 3,
        sla_resol: 24,
      },
      {
        nombre: 'Mantenimiento Eléctrico e Iluminación',
        codigo: 'SG_ELEC',
        descripcion: 'Incidencias con fluido eléctrico, cortocircuitos, cambio de luminarias en aulas/campus, tableros eléctricos y tomacorrientes.',
        icono: 'Zap',
        orden: 2,
        sla_resp: 2,
        sla_resol: 12,
      },
      {
        nombre: 'Mantenimiento Sanitario y Gasfitería',
        codigo: 'SG_SAN',
        descripcion: 'Fugas de agua, desatoro de desagües, reparación de fluxómetros, grifería, inodoros, bombas de presión y tuberías en servicios higiénicos.',
        icono: 'Wrench',
        orden: 3,
        sla_resp: 2,
        sla_resol: 12,
      },
      {
        nombre: 'Climatización, Ventilación y Refrigeración',
        codigo: 'SG_CLIMA',
        descripcion: 'Mantenimiento de sistemas de aire acondicionado, extractores de aire en laboratorios y cámaras de conservación.',
        icono: 'Cpu',
        orden: 4,
        sla_resp: 4,
        sla_resol: 24,
      },
      {
        nombre: 'Mantenimiento de Áreas Verdes y Forestación',
        codigo: 'SG_JARDIN',
        descripcion: 'Poda de árboles de riesgo, riego de jardines, limpieza de bermas y conservación de áreas forestales del campus universitario.',
        icono: 'Flower2',
        orden: 5,
        sla_resp: 6,
        sla_resol: 48,
      },
      {
        nombre: 'Limpieza, Saneamiento y Residuos',
        codigo: 'SG_LIMPIEZA',
        descripcion: 'Servicio de fumigación, desinfección ambiental, acopio y retiro de residuos sólidos especiales en facultades u oficinas.',
        icono: 'Trash2',
        orden: 6,
        sla_resp: 4,
        sla_resol: 24,
      },
      {
        nombre: 'Transporte, Mudanza Interna y Apoyo Logístico',
        codigo: 'SG_TRANS',
        descripcion: 'Traslado de carpetas, escritorios, mobiliario para eventos institucionales, exámenes de admisión o ceremonias protocolares.',
        icono: 'Truck',
        orden: 7,
        sla_resp: 6,
        sla_resol: 24,
      },
    ];

    for (const cat of sgCategories) {
      await connection.query(`
        INSERT INTO categorias_servicio (nombre, codigo, descripcion, icono, orden, modulo, sla_horas_respuesta, sla_horas_resolucion, activo)
        VALUES (?, ?, ?, ?, ?, 'SERVICIOS_GENERALES', ?, ?, TRUE)
        ON DUPLICATE KEY UPDATE
          nombre = VALUES(nombre),
          descripcion = VALUES(descripcion),
          icono = VALUES(icono),
          orden = VALUES(orden),
          modulo = 'SERVICIOS_GENERALES'
      `, [cat.nombre, cat.codigo, cat.descripcion, cat.icono, cat.orden, cat.sla_resp, cat.sla_resol]);
    }

    // 13. Usuarios Indispensables para Marcha Blanca (OTIC, Serv. Generales y Solicitantes)
    const pwdHash = '$2a$10$lAduImN7Z3O4/SKm.sPn3.JdbxuXo0kobu7fjBHgR8.Yl3gpwbbpK';
    const indispensableUsers = [
      {
        nombres: 'Administrador',
        apellidos: 'General OTIC',
        email: 'admin.otic@lamolina.edu.pe',
        rolId: 1, // ADMIN
        facultad: 'Oficina de Tecnologías de la Información (OTIC)',
        telefono: '01-614-7800 Ext 101'
      },
      {
        nombres: 'Mesa de Ayuda',
        apellidos: 'OTIC (Soporte)',
        email: 'soporte@lamolina.edu.pe',
        rolId: 5, // MESA_AYUDA
        facultad: 'Mesa de Ayuda OTIC',
        telefono: '01-614-7800 Ext 105'
      },
      {
        nombres: 'Mesa de Ayuda',
        apellidos: 'Servicios Generales',
        email: 'mesa.sg@lamolina.edu.pe',
        rolId: 6, // MESA_AYUDA_SG
        facultad: 'Unidad de Servicios Generales y Mantenimiento',
        telefono: '01-614-7800 Ext 106'
      },
      {
        nombres: 'Jorge',
        apellidos: 'Benavides (Docente)',
        email: 'jbenavides@lamolina.edu.pe',
        rolId: 4, // SOLICITANTE
        facultad: 'Facultad de Agronomía',
        telefono: '998877665'
      },
      {
        nombres: 'María',
        apellidos: 'Flores (Estudiante)',
        email: '20220145@lamolina.edu.pe',
        rolId: 4, // SOLICITANTE
        facultad: 'Facultad de Ciencias',
        telefono: '912345678'
      }
    ];

    for (const u of indispensableUsers) {
      const [existing] = await connection.query<any[]>(
        'SELECT id FROM usuarios WHERE email = ?',
        [u.email]
      );
      if (existing.length > 0) {
        await connection.query(
          `UPDATE usuarios 
           SET nombres = ?, apellidos = ?, password_hash = ?, rol_id = ?, facultad_dependencia = ?, telefono = ?, estado = 'ACTIVO'
           WHERE id = ?`,
          [u.nombres, u.apellidos, pwdHash, u.rolId, u.facultad, u.telefono, existing[0].id]
        );
      } else {
        await connection.query(
          `INSERT INTO usuarios (nombres, apellidos, email, password_hash, rol_id, facultad_dependencia, telefono, estado)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVO')`,
          [u.nombres, u.apellidos, u.email, pwdHash, u.rolId, u.facultad, u.telefono]
        );
      }
    }

    // 14. Crear Tablas de Inspecciones Preventivas de Infraestructura (SIGI UNALM)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS inspecciones_infraestructura (
        id INT AUTO_INCREMENT PRIMARY KEY,
        codigo VARCHAR(50) NOT NULL UNIQUE,
        fecha_registro DATETIME NOT NULL,
        edificio VARCHAR(150) NOT NULL,
        area VARCHAR(150) NOT NULL,
        inspector_nombre VARCHAR(150) NOT NULL,
        responsable_area VARCHAR(150) NULL,
        soporte_tecnico VARCHAR(150) NULL,
        observaciones_generales TEXT NULL,
        total_evaluados INT DEFAULT 0,
        total_criticos INT DEFAULT 0,
        tickets_generados INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_insp_fecha (fecha_registro),
        INDEX idx_insp_edificio (edificio),
        INDEX idx_insp_area (area)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS hallazgos_inspeccion (
        id INT AUTO_INCREMENT PRIMARY KEY,
        inspeccion_id INT NOT NULL,
        categoria_codigo VARCHAR(10) NOT NULL,
        categoria_nombre VARCHAR(100) NOT NULL,
        item_codigo VARCHAR(20) NOT NULL,
        item_nombre VARCHAR(150) NOT NULL,
        estado_calificacion ENUM('CRITICO', 'MANTENIMIENTO', 'BUENO', 'EXCELENTE', 'NO_APLICA') NOT NULL DEFAULT 'BUENO',
        calificacion_num INT DEFAULT 3,
        observacion TEXT NULL,
        accion_sugerida VARCHAR(255) NULL,
        prioridad ENUM('BAJA', 'MEDIA', 'ALTA', 'CRITICA') NOT NULL DEFAULT 'MEDIA',
        categoria_sg_sugerida VARCHAR(50) NULL,
        ticket_id INT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_hallazgo_inspeccion FOREIGN KEY (inspeccion_id) REFERENCES inspecciones_infraestructura (id) ON DELETE CASCADE,
        INDEX idx_hallazgo_estado (estado_calificacion),
        INDEX idx_hallazgo_ticket (ticket_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Añadir columnas de vinculación a tickets si no existen
    try {
      await connection.query("ALTER TABLE tickets ADD COLUMN inspeccion_id INT NULL");
    } catch (e: any) {
      // Ignorar si ya existe
    }
    try {
      await connection.query("ALTER TABLE tickets ADD COLUMN hallazgo_id INT NULL");
    } catch (e: any) {
      // Ignorar si ya existe
    }
    try {
      await connection.query("ALTER TABLE tickets MODIFY COLUMN canal_origen ENUM('PORTAL_WEB','CORREO','TELEFONO','PRESENCIAL','INSPECCION_SIGI') NOT NULL DEFAULT 'PORTAL_WEB'");
    } catch (e: any) {
      // Ignorar si ya existe
    }
    try {
      await connection.query("ALTER TABLE tickets MODIFY COLUMN tipo ENUM('INCIDENTE','SOLICITUD_SERVICIO','MANTENIMIENTO_PREVENTIVO','MANTENIMIENTO_CORRECTIVO') NOT NULL DEFAULT 'INCIDENTE'");
    } catch (e: any) {
      // Ignorar si ya existe
    }

    // 15. Tablas de Inspecciones Preventivas preparadas para Marcha Blanca (sin registros iniciales)

    // 16. TABLAS PARA MÓDULO DE INVENTARIO DE MATERIALES (SERVICIOS GENERALES)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS materiales_inventario_sg (
        id INT AUTO_INCREMENT PRIMARY KEY,
        codigo VARCHAR(50) NOT NULL UNIQUE,
        nombre VARCHAR(255) NOT NULL,
        categoria_taller VARCHAR(100) NOT NULL,
        unidad_medida VARCHAR(50) NOT NULL DEFAULT 'Unidad (und)',
        stock_actual DECIMAL(10,2) NOT NULL DEFAULT 0,
        stock_minimo DECIMAL(10,2) NOT NULL DEFAULT 5,
        ubicacion_almacen VARCHAR(150) NULL,
        precio_unitario_estimado DECIMAL(10,2) NULL DEFAULT 0,
        creado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
        actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS materiales_movimientos_sg (
        id INT AUTO_INCREMENT PRIMARY KEY,
        material_id INT NOT NULL,
        tipo_movimiento ENUM('ENTRADA_COMPRA', 'ENTRADA_DEVOLUCION', 'SALIDA_OT', 'SALIDA_AJUSTE') NOT NULL,
        cantidad DECIMAL(10,2) NOT NULL,
        stock_anterior DECIMAL(10,2) NOT NULL,
        stock_nuevo DECIMAL(10,2) NOT NULL,
        ticket_id INT NULL,
        orden_trabajo_codigo VARCHAR(60) NULL,
        usuario_id INT NOT NULL,
        usuario_nombre VARCHAR(150) NULL,
        motivo VARCHAR(255) NULL,
        observaciones TEXT NULL,
        fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_mov_material FOREIGN KEY (material_id) REFERENCES materiales_inventario_sg (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Nota: La tabla materiales_inventario_sg inicia vacía para ser poblada con inventario real de Servicios Generales.

    // Asegurar soporte multi-equipo en tickets (ampliar numero_inventario a TEXT y crear ticket_equipos)
    try {
      const [colRows] = await connection.query<any[]>(
        `SHOW COLUMNS FROM tickets WHERE Field = 'numero_inventario'`
      );
      const curType = String(colRows[0]?.Type || '').toLowerCase();
      if (curType && !curType.includes('text')) {
        try {
          await connection.query(`ALTER TABLE tickets DROP INDEX idx_tickets_numero_inventario`);
        } catch {
          // Índice no existe o ya fue eliminado
        }
        await connection.query(`ALTER TABLE tickets MODIFY COLUMN numero_inventario TEXT NULL`);
      }
    } catch (invColErr) {
      console.warn('[Database Migration numero_inventario Warning]:', invColErr);
    }

    await connection.query(`
      CREATE TABLE IF NOT EXISTS ticket_equipos (
        id INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id INT NOT NULL,
        numero_inventario VARCHAR(120) NOT NULL,
        creado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_ticket_equipo (ticket_id, numero_inventario),
        INDEX idx_te_numero_inventario (numero_inventario),
        CONSTRAINT fk_te_ticket FOREIGN KEY (ticket_id) REFERENCES tickets (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    try {
      const [existingInvTickets] = await connection.query<any[]>(
        `SELECT id, numero_inventario FROM tickets WHERE numero_inventario IS NOT NULL AND TRIM(numero_inventario) != ''`
      );
      for (const row of existingInvTickets) {
        const codes = parseInventoryCodes(row.numero_inventario);
        for (const code of codes) {
          await connection.query(
            `INSERT IGNORE INTO ticket_equipos (ticket_id, numero_inventario) VALUES (?, ?)`,
            [row.id, code]
          );
        }
      }
    } catch (backfillErr) {
      console.warn('[Database Migration ticket_equipos backfill Warning]:', backfillErr);
    }

    // Asegurar tabla ticket_tecnicos para asignación múltiple en tickets complejos de OTIC
    await connection.query(`
      CREATE TABLE IF NOT EXISTS ticket_tecnicos (
        id INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id INT NOT NULL,
        tecnico_id INT NOT NULL,
        rol_asignacion ENUM('PRINCIPAL', 'APOYO') NOT NULL DEFAULT 'APOYO',
        creado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_ticket_tecnico (ticket_id, tecnico_id),
        CONSTRAINT fk_ticket_tecnicos_ticket FOREIGN KEY (ticket_id) REFERENCES tickets (id) ON DELETE CASCADE,
        CONSTRAINT fk_ticket_tecnicos_tecnico FOREIGN KEY (tecnico_id) REFERENCES usuarios (id) ON DELETE CASCADE,
        INDEX idx_tt_ticket (ticket_id),
        INDEX idx_tt_tecnico (tecnico_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Sincronizar asignaciones existentes hacia ticket_tecnicos si existen tickets con tecnico_id
    await connection.query(`
      INSERT IGNORE INTO ticket_tecnicos (ticket_id, tecnico_id, rol_asignacion)
      SELECT id, tecnico_id, 'PRINCIPAL' 
      FROM tickets 
      WHERE tecnico_id IS NOT NULL;
    `);

    // Asegurar tabla dependencias_unalm (Facultades, Dependencias y Unidades Orgánicas UNALM)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS dependencias_unalm (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nombre VARCHAR(255) NOT NULL UNIQUE,
        categoria VARCHAR(150) NOT NULL,
        sigla VARCHAR(50) NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        orden INT NOT NULL DEFAULT 0,
        creado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
        actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_dep_categoria (categoria),
        INDEX idx_dep_activo (activo)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [depCount] = await connection.query<any[]>(`SELECT COUNT(id) as total FROM dependencias_unalm`);
    if (!depCount[0] || depCount[0].total === 0) {
      for (let i = 0; i < INITIAL_UNALM_DEPENDENCIAS.length; i++) {
        const dep = INITIAL_UNALM_DEPENDENCIAS[i];
        await connection.query(
          `INSERT IGNORE INTO dependencias_unalm (nombre, categoria, sigla, activo, orden) VALUES (?, ?, ?, 1, ?)`,
          [dep.nombre, dep.categoria, dep.sigla || null, i + 1]
        );
      }
    } else {
      // Asegurar que DSEE - CENTRO DE IDIOMAS exista si la tabla ya había sido creada previamente
      await connection.query(
        `INSERT IGNORE INTO dependencias_unalm (nombre, categoria, sigla, activo, orden) VALUES (?, ?, NULL, 1, 71)`,
        ['DSEE - CENTRO DE IDIOMAS', 'DSEE']
      );
    }

    // Auto-sanitización de tildes y caracteres mal codificados (reversión de doble codificación UTF-8 / Mojibake)
    try {
      const [textCols] = await connection.query<any[]>(`
        SELECT TABLE_NAME, COLUMN_NAME 
        FROM information_schema.COLUMNS 
        WHERE TABLE_SCHEMA = ? 
          AND DATA_TYPE IN ('varchar', 'text', 'mediumtext', 'longtext', 'tinytext')
      `, [env.DB_NAME]);

      if (Array.isArray(textCols)) {
        for (const { TABLE_NAME, COLUMN_NAME } of textCols) {
          try {
            await connection.query(`
              UPDATE \`${TABLE_NAME}\`
              SET \`${COLUMN_NAME}\` = CONVERT(CAST(CONVERT(\`${COLUMN_NAME}\` USING latin1) AS BINARY) USING utf8mb4)
              WHERE BINARY \`${COLUMN_NAME}\` LIKE '%Ã%'
            `);
          } catch {
            // Ignorar columnas individuales si tienen restricciones de integridad
          }
        }
      }
    } catch (sanitizeErr) {
      console.warn('[Database Migration UTF-8 Normalization Warning]:', sanitizeErr);
    }

    console.log('[Database Migrations OK] Esquema sincronizado con Módulos OTIC, Servicios Generales e Inspecciones Preventivas SIGI.');

  } catch (error) {
    console.error('[Database Migration Warning]:', error);
  } finally {
    connection.release();
  }
}

export async function checkDatabaseConnection(): Promise<boolean> {
  try {
    const connection = await dbPool.getConnection();
    console.log(`[MySQL Connection OK] Conectado exitosamente a DB '${env.DB_NAME}' en ${env.DB_HOST}:${env.DB_PORT}`);
    connection.release();

    await runDatabaseMigrations();
    return true;
  } catch (error) {
    console.error(`[MySQL Connection ERROR] No se pudo conectar a ${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}:`, error);
    return false;
  }
}

