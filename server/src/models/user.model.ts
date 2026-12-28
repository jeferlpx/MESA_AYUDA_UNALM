import { dbPool } from '../config/db';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { UserDB, RoleCode, ModuleArea } from '../types';

function parseUserRow(row: any): UserDB {
  let roles: RoleCode[] = [];
  let roles_ids: number[] = [];

  if (row.roles_codigos) {
    roles = String(row.roles_codigos)
      .split(',')
      .map((s) => s.trim() as RoleCode)
      .filter(Boolean);
  }
  if (row.roles_ids_str) {
    roles_ids = String(row.roles_ids_str)
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));
  }

  // Asegurar que el rol principal esté presente en las listas
  if (row.rol_codigo && !roles.includes(row.rol_codigo)) {
    roles.unshift(row.rol_codigo);
  }
  if (row.rol_id && !roles_ids.includes(row.rol_id)) {
    roles_ids.unshift(row.rol_id);
  }

  return {
    ...row,
    roles,
    roles_ids,
    puede_derivar_area: Boolean(row.puede_derivar_area),
    promedio_calificacion: row.promedio_calificacion !== undefined && row.promedio_calificacion !== null ? Number(row.promedio_calificacion) : 5.0,
    total_calificaciones: Number(row.total_calificaciones || 0),
    total_resueltos: Number(row.total_resueltos || 0),
  } as UserDB;
}

export class UserModel {
  static async findByEmail(email: string): Promise<UserDB | null> {
    const cleanEmail = email.toLowerCase().trim();
    const candidateEmails = [cleanEmail];
    if (cleanEmail === 'admin' || cleanEmail === 'admin@lamolina.edu.pe' || cleanEmail === 'admin.otic@lamolina.edu.pe') {
      candidateEmails.push('admin', 'admin@lamolina.edu.pe', 'admin.otic@lamolina.edu.pe');
    }
    if (cleanEmail === 'supervisor@lamolina.edu.pe') candidateEmails.push('supervisor.otic@lamolina.edu.pe');
    if (cleanEmail === 'supervisor.otic@lamolina.edu.pe') candidateEmails.push('supervisor@lamolina.edu.pe');
    if (cleanEmail === 'soporte@lamolina.edu.pe') candidateEmails.push('mesa.ayuda@lamolina.edu.pe', 'mesa@lamolina.edu.pe');
    if (cleanEmail === 'mesa.ayuda@lamolina.edu.pe') candidateEmails.push('soporte@lamolina.edu.pe', 'mesa@lamolina.edu.pe');
    if (cleanEmail === 'mesa.sg@lamolina.edu.pe') candidateEmails.push('mesasg@lamolina.edu.pe');
    if (cleanEmail === 'solicitante@lamolina.edu.pe') candidateEmails.push('20220145@lamolina.edu.pe');

    if (!cleanEmail.includes('@')) {
      candidateEmails.push(`${cleanEmail}@lamolina.edu.pe`);
    } else {
      candidateEmails.push(cleanEmail.split('@')[0]);
    }

    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT u.*, r.codigo as rol_codigo, r.nombre as rol_nombre,
              (SELECT GROUP_CONCAT(r2.codigo SEPARATOR ',') 
               FROM usuario_roles ur 
               JOIN roles r2 ON ur.rol_id = r2.id 
               WHERE ur.usuario_id = u.id) as roles_codigos,
              (SELECT GROUP_CONCAT(ur.rol_id SEPARATOR ',') 
               FROM usuario_roles ur 
               WHERE ur.usuario_id = u.id) as roles_ids_str
       FROM usuarios u
       INNER JOIN roles r ON u.rol_id = r.id
       WHERE (u.email IN (?) OR LOWER(COALESCE(u.ad_username, '')) IN (?) OR LOWER(TRIM(CONCAT(u.nombres, ' ', u.apellidos))) = ? OR LOWER(TRIM(u.nombres)) = ?) 
         AND u.estado != 'BLOQUEADO'
       ORDER BY u.id ASC LIMIT 1`,
      [candidateEmails, candidateEmails, cleanEmail, cleanEmail]
    );

    if (rows.length === 0) return null;
    return parseUserRow(rows[0]);
  }

  /**
   * Búsqueda inteligente de usuario para Directorio Activo (AD / LDAP).
   * Evita duplicados buscando primero por emails/identificadores y luego por nombres y apellidos completos.
   */
  static async findByLdapMatch(ldapUser: any, rawUsername?: string): Promise<UserDB | null> {
    const candidateEmails = new Set<string>();

    if (ldapUser.email) {
      const e = ldapUser.email.toLowerCase().trim();
      candidateEmails.add(e);
      if (e.includes('@')) candidateEmails.add(e.split('@')[0]);
      else candidateEmails.add(`${e}@lamolina.edu.pe`);
    }

    if (ldapUser.username || ldapUser.sAMAccountName) {
      const u = (ldapUser.username || ldapUser.sAMAccountName).toLowerCase().trim();
      candidateEmails.add(u);
      candidateEmails.add(`${u}@lamolina.edu.pe`);
    }

    if (ldapUser.userPrincipalName) {
      const upn = ldapUser.userPrincipalName.toLowerCase().trim();
      candidateEmails.add(upn);
      if (upn.includes('@')) candidateEmails.add(upn.split('@')[0]);
    }

    if (rawUsername) {
      const raw = rawUsername.toLowerCase().trim();
      candidateEmails.add(raw);
      if (raw.includes('@')) candidateEmails.add(raw.split('@')[0]);
      else candidateEmails.add(`${raw}@lamolina.edu.pe`);
    }

    const emailList = Array.from(candidateEmails);

    // 1. Coincidencia directa por email o ad_username (permite que Admin corrija email sin perder vínculo AD)
    if (emailList.length > 0) {
      const adSam = (ldapUser.username || ldapUser.sAMAccountName || '').toLowerCase().trim();
      const [rowsEmail] = await dbPool.query<RowDataPacket[]>(
        `SELECT u.*, r.codigo as rol_codigo, r.nombre as rol_nombre,
                (SELECT GROUP_CONCAT(r2.codigo SEPARATOR ',') 
                 FROM usuario_roles ur 
                 JOIN roles r2 ON ur.rol_id = r2.id 
                 WHERE ur.usuario_id = u.id) as roles_codigos,
                (SELECT GROUP_CONCAT(ur.rol_id SEPARATOR ',') 
                 FROM usuario_roles ur 
                 WHERE ur.usuario_id = u.id) as roles_ids_str
         FROM usuarios u
         INNER JOIN roles r ON u.rol_id = r.id
         WHERE (u.email IN (?) OR LOWER(COALESCE(u.ad_username, '')) IN (?)) AND u.estado != 'BLOQUEADO'
         ORDER BY (LOWER(COALESCE(u.ad_username, '')) = ?) DESC, (u.email = ?) DESC, u.id ASC LIMIT 1`,
        [emailList, emailList, adSam, ldapUser.email ? ldapUser.email.toLowerCase().trim() : '']
      );

      if (rowsEmail.length > 0) {
        return parseUserRow(rowsEmail[0]);
      }
    }

    // 2. Coincidencia por Nombres y Apellidos completos para unificar cuentas migradas
    const nom = (ldapUser.nombres || '').trim();
    const ape = (ldapUser.apellidos || '').trim();

    if (nom.length >= 2 && ape.length >= 2 && ape !== '-') {
      const [rowsName] = await dbPool.query<RowDataPacket[]>(
        `SELECT u.*, r.codigo as rol_codigo, r.nombre as rol_nombre,
                (SELECT GROUP_CONCAT(r2.codigo SEPARATOR ',') 
                 FROM usuario_roles ur 
                 JOIN roles r2 ON ur.rol_id = r2.id 
                 WHERE ur.usuario_id = u.id) as roles_codigos,
                (SELECT GROUP_CONCAT(ur.rol_id SEPARATOR ',') 
                 FROM usuario_roles ur 
                 WHERE ur.usuario_id = u.id) as roles_ids_str
         FROM usuarios u
         INNER JOIN roles r ON u.rol_id = r.id
         WHERE (
           LOWER(TRIM(CONCAT(u.nombres, ' ', u.apellidos))) = LOWER(TRIM(CONCAT(?, ' ', ?)))
           OR (LOWER(TRIM(u.nombres)) = LOWER(TRIM(?)) AND LOWER(TRIM(u.apellidos)) = LOWER(TRIM(?)))
         )
         AND u.estado != 'BLOQUEADO'
         ORDER BY u.id ASC LIMIT 1`,
        [nom, ape, nom, ape]
      );

      if (rowsName.length > 0) {
        return parseUserRow(rowsName[0]);
      }
    }

    return null;
  }

  static async findById(id: number): Promise<UserDB | null> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT u.id, u.nombres, u.apellidos, u.email, u.rol_id, u.cargo, u.debe_cambiar_password, u.correo_pendiente,
              u.facultad_dependencia, u.ubicacion_referencia, u.telefono, u.anexo, u.foto_perfil, u.tema_preferido, u.estado, u.puede_derivar_area, u.ultimo_acceso, u.creado_en,
              r.codigo as rol_codigo, r.nombre as rol_nombre,
              (SELECT GROUP_CONCAT(r2.codigo SEPARATOR ',') 
               FROM usuario_roles ur 
               JOIN roles r2 ON ur.rol_id = r2.id 
               WHERE ur.usuario_id = u.id) as roles_codigos,
              (SELECT GROUP_CONCAT(ur.rol_id SEPARATOR ',') 
               FROM usuario_roles ur 
               WHERE ur.usuario_id = u.id) as roles_ids_str,
              COALESCE((SELECT ROUND(AVG(e.puntuacion), 1) FROM encuestas_satisfaccion e JOIN tickets t ON e.ticket_id = t.id WHERE t.tecnico_id = u.id), 5.0) as promedio_calificacion,
              (SELECT COUNT(e.id) FROM encuestas_satisfaccion e JOIN tickets t ON e.ticket_id = t.id WHERE t.tecnico_id = u.id) as total_calificaciones,
              (SELECT COUNT(t.id) FROM tickets t WHERE t.tecnico_id = u.id AND t.estado = 'RESUELTO') as total_resueltos
       FROM usuarios u
       INNER JOIN roles r ON u.rol_id = r.id
       WHERE u.id = ?`,
      [id]
    );

    if (rows.length === 0) return null;
    return parseUserRow(rows[0]);
  }

  static async findAllTechnicians(modulo?: ModuleArea): Promise<UserDB[]> {
    let rolesCondition = `('TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG', 'SUPERVISOR', 'SUPERVISOR_SG', 'ADMIN', 'MESA_AYUDA', 'MESA_AYUDA_SG')`;
    if (modulo === 'SERVICIOS_GENERALES') {
      rolesCondition = `('TECNICO_SG', 'SUPERVISOR_SG', 'MESA_AYUDA_SG')`;
    } else if (modulo === 'OTIC') {
      rolesCondition = `('TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'SUPERVISOR', 'MESA_AYUDA')`;
    }

    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT DISTINCT u.id, u.nombres, u.apellidos, u.email, u.facultad_dependencia, u.cargo, u.telefono, u.anexo, u.foto_perfil, r.codigo as rol_codigo, r.nombre as rol_nombre,
              (SELECT GROUP_CONCAT(r2.codigo SEPARATOR ',') 
               FROM usuario_roles ur 
               JOIN roles r2 ON ur.rol_id = r2.id 
               WHERE ur.usuario_id = u.id) as roles_codigos,
              (SELECT GROUP_CONCAT(ur.rol_id SEPARATOR ',') 
               FROM usuario_roles ur 
               WHERE ur.usuario_id = u.id) as roles_ids_str,
              COALESCE((SELECT ROUND(AVG(e.puntuacion), 1) FROM encuestas_satisfaccion e JOIN tickets t ON e.ticket_id = t.id WHERE t.tecnico_id = u.id), 5.0) as promedio_calificacion,
              (SELECT COUNT(e.id) FROM encuestas_satisfaccion e JOIN tickets t ON e.ticket_id = t.id WHERE t.tecnico_id = u.id) as total_calificaciones,
              (SELECT COUNT(t.id) FROM tickets t WHERE t.tecnico_id = u.id AND t.estado = 'RESUELTO') as total_resueltos
       FROM usuarios u
       INNER JOIN roles r ON u.rol_id = r.id
       WHERE (
         r.codigo IN ${rolesCondition}
         OR EXISTS (
           SELECT 1 FROM usuario_roles ur2 
           JOIN roles r3 ON ur2.rol_id = r3.id 
           WHERE ur2.usuario_id = u.id AND r3.codigo IN ${rolesCondition}
         )
       ) AND u.estado = 'ACTIVO'
       ORDER BY u.nombres ASC`
    );
    return rows.map((r) => parseUserRow(r));
  }

  static async updateLastLogin(userId: number): Promise<void> {
    await dbPool.query(`UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = ?`, [userId]);
  }

  static async updateProfilePhoto(userId: number, fotoPerfil: string | null): Promise<void> {
    await dbPool.query(`UPDATE usuarios SET foto_perfil = ? WHERE id = ?`, [fotoPerfil, userId]);
  }

  static async updateThemePreference(userId: number, theme: 'light' | 'dark'): Promise<void> {
    await dbPool.query(`UPDATE usuarios SET tema_preferido = ? WHERE id = ?`, [theme, userId]);
  }

  static async updateProfile(userId: number, data: { telefono?: string; anexo?: string; facultadDependencia?: string; ubicacionReferencia?: string }): Promise<void> {
    const updates: string[] = [];
    const params: any[] = [];
    if (data.telefono !== undefined) {
      updates.push('telefono = ?');
      params.push(data.telefono);
    }
    if (data.anexo !== undefined) {
      updates.push('anexo = ?');
      params.push(data.anexo);
    }
    if (data.facultadDependencia !== undefined) {
      updates.push('facultad_dependencia = ?');
      params.push(data.facultadDependencia);
    }
    if (data.ubicacionReferencia !== undefined) {
      updates.push('ubicacion_referencia = ?');
      params.push(data.ubicacionReferencia);
    }
    if (updates.length > 0) {
      params.push(userId);
      await dbPool.query(`UPDATE usuarios SET ${updates.join(', ')} WHERE id = ?`, params);
    }
  }

  static async createUser(data: {
    nombres: string;
    apellidos: string;
    email: string;
    passwordHash: string;
    rolId: number;
    rolesIds?: number[];
    facultadDependencia: string;
    cargo?: string;
    telefono?: string;
    anexo?: string;
    fotoPerfil?: string;
    puedeDerivarArea?: boolean;
  }): Promise<number> {
    const [result] = await dbPool.query<ResultSetHeader>(
      `INSERT INTO usuarios (nombres, apellidos, email, password_hash, rol_id, facultad_dependencia, cargo, telefono, anexo, foto_perfil, puede_derivar_area)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.nombres,
        data.apellidos,
        data.email.toLowerCase().trim(),
        data.passwordHash,
        data.rolId,
        data.facultadDependencia,
        data.cargo || null,
        data.telefono || null,
        data.anexo || null,
        data.fotoPerfil || null,
        data.puedeDerivarArea ? 1 : 0,
      ]
    );
    const userId = result.insertId;

    // Sincronizar roles asignados en usuario_roles
    const roleIdsToAssign = new Set<number>();
    if (data.rolId) roleIdsToAssign.add(Number(data.rolId));
    if (Array.isArray(data.rolesIds)) {
      data.rolesIds.forEach((rid) => {
        const parsed = Number(rid);
        if (!isNaN(parsed) && parsed > 0) roleIdsToAssign.add(parsed);
      });
    }

    for (const rid of roleIdsToAssign) {
      await dbPool.query(
        `INSERT IGNORE INTO usuario_roles (usuario_id, rol_id) VALUES (?, ?)`,
        [userId, rid]
      );
    }

    return userId;
  }

  static async findAll(filters?: {
    rolId?: number;
    estado?: string;
    search?: string;
  }): Promise<UserDB[]> {
    let sql = `
      SELECT u.id, u.nombres, u.apellidos, u.email, u.rol_id, u.cargo, u.debe_cambiar_password, u.correo_pendiente,
             u.facultad_dependencia, u.telefono, u.anexo, u.foto_perfil, u.estado, u.puede_derivar_area, u.ultimo_acceso, u.creado_en,
             r.codigo as rol_codigo, r.nombre as rol_nombre,
             (SELECT GROUP_CONCAT(r2.codigo SEPARATOR ',') 
              FROM usuario_roles ur 
              JOIN roles r2 ON ur.rol_id = r2.id 
              WHERE ur.usuario_id = u.id) as roles_codigos,
             (SELECT GROUP_CONCAT(ur.rol_id SEPARATOR ',') 
              FROM usuario_roles ur 
              WHERE ur.usuario_id = u.id) as roles_ids_str,
             COALESCE((SELECT ROUND(AVG(e.puntuacion), 1) FROM encuestas_satisfaccion e JOIN tickets t ON e.ticket_id = t.id WHERE t.tecnico_id = u.id), 5.0) as promedio_calificacion,
             (SELECT COUNT(e.id) FROM encuestas_satisfaccion e JOIN tickets t ON e.ticket_id = t.id WHERE t.tecnico_id = u.id) as total_calificaciones,
             (SELECT COUNT(t.id) FROM tickets t WHERE t.tecnico_id = u.id AND t.estado = 'RESUELTO') as total_resueltos
      FROM usuarios u
      INNER JOIN roles r ON u.rol_id = r.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters?.rolId) {
      sql += ` AND (u.rol_id = ? OR EXISTS (SELECT 1 FROM usuario_roles ur WHERE ur.usuario_id = u.id AND ur.rol_id = ?))`;
      params.push(filters.rolId, filters.rolId);
    }

    if (filters?.estado) {
      sql += ` AND u.estado = ?`;
      params.push(filters.estado);
    }

    if (filters?.search) {
      sql += ` AND (u.nombres LIKE ? OR u.apellidos LIKE ? OR u.email LIKE ? OR u.facultad_dependencia LIKE ? OR u.cargo LIKE ?)`;
      const q = `%${filters.search}%`;
      params.push(q, q, q, q, q);
    }

    sql += ` ORDER BY u.id DESC`;

    const [rows] = await dbPool.query<RowDataPacket[]>(sql, params);
    return rows.map((r) => parseUserRow(r));
  }

  static async findSolicitants(search?: string, limit: number = 40): Promise<UserDB[]> {
    let sql = `
      SELECT u.id, u.nombres, u.apellidos, u.email, u.rol_id, u.cargo,
             u.facultad_dependencia, u.telefono, u.anexo, u.foto_perfil, u.estado,
             r.codigo as rol_codigo, r.nombre as rol_nombre
      FROM usuarios u
      INNER JOIN roles r ON u.rol_id = r.id
      WHERE u.estado = 'ACTIVO'
        AND r.codigo != 'ADMIN'
        AND u.email != 'admin@lamolina.edu.pe'
        AND NOT EXISTS (
          SELECT 1 FROM usuario_roles ur
          JOIN roles r2 ON ur.rol_id = r2.id
          WHERE ur.usuario_id = u.id AND r2.codigo = 'ADMIN'
        )
    `;
    const params: any[] = [];

    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      sql += ` AND (
        u.nombres LIKE ?
        OR u.apellidos LIKE ?
        OR CONCAT(u.nombres, ' ', u.apellidos) LIKE ?
        OR CONCAT(u.apellidos, ' ', u.nombres) LIKE ?
        OR u.email LIKE ?
        OR u.facultad_dependencia LIKE ?
      )`;
      params.push(q, q, q, q, q, q);
    }

    const safeLimit = Math.max(1, Math.min(Number(limit) || 40, 100));
    sql += ` ORDER BY u.nombres ASC, u.apellidos ASC LIMIT ${safeLimit}`;

    const [rows] = await dbPool.query<RowDataPacket[]>(sql, params);
    return rows.map((r) => parseUserRow(r));
  }

  static async updateUser(id: number, data: {
    nombres: string;
    apellidos: string;
    email: string;
    rolId: number;
    rolesIds?: number[];
    facultadDependencia: string;
    cargo?: string;
    telefono?: string;
    anexo?: string;
    fotoPerfil?: string | null;
    estado: 'ACTIVO' | 'INACTIVO' | 'BLOQUEADO';
    puedeDerivarArea?: boolean;
    preserveAdUsername?: string | null;
  }): Promise<void> {
    const isNewEmailValid = data.email && !data.email.toLowerCase().startsWith('sin_correo_') && data.email.toLowerCase().endsWith('@lamolina.edu.pe');
    await dbPool.query(
      `UPDATE usuarios 
       SET nombres = ?, apellidos = ?, email = ?, rol_id = ?, facultad_dependencia = ?, cargo = ?, telefono = ?, anexo = ?, foto_perfil = ?, estado = ?,
           editado_manual_admin = 1,
           ad_username = COALESCE(ad_username, ?)
           ${data.puedeDerivarArea !== undefined ? ', puede_derivar_area = ?' : ''}
           ${isNewEmailValid ? ', correo_pendiente = 0' : ''}
       WHERE id = ?`,
      [
        data.nombres.trim().slice(0, 100),
        data.apellidos.trim().slice(0, 100),
        data.email.toLowerCase().trim().slice(0, 150),
        data.rolId,
        data.facultadDependencia.trim().slice(0, 255),
        data.cargo ? String(data.cargo).trim().slice(0, 150) : null,
        data.telefono ? String(data.telefono).trim().slice(0, 30) : null,
        data.anexo ? String(data.anexo).trim().slice(0, 50) : null,
        data.fotoPerfil !== undefined ? data.fotoPerfil : null,
        data.estado,
        data.preserveAdUsername || null,
        ...(data.puedeDerivarArea !== undefined ? [data.puedeDerivarArea ? 1 : 0] : []),
        id,
      ]
    );

    // Actualizar usuario_roles si se proporcionó rolesIds
    if (Array.isArray(data.rolesIds)) {
      await dbPool.query(`DELETE FROM usuario_roles WHERE usuario_id = ?`, [id]);
      const roleIdsToAssign = new Set<number>();
      if (data.rolId) roleIdsToAssign.add(Number(data.rolId));
      data.rolesIds.forEach((rid) => {
        const parsed = Number(rid);
        if (!isNaN(parsed) && parsed > 0) roleIdsToAssign.add(parsed);
      });

      for (const rid of roleIdsToAssign) {
        await dbPool.query(
          `INSERT IGNORE INTO usuario_roles (usuario_id, rol_id) VALUES (?, ?)`,
          [id, rid]
        );
      }
    } else {
      // Al menos asegurar que su rol_id principal esté en usuario_roles
      await dbPool.query(
        `INSERT IGNORE INTO usuario_roles (usuario_id, rol_id) VALUES (?, ?)`,
        [id, data.rolId]
      );
    }
  }

  static async updatePassword(id: number, passwordHash: string): Promise<void> {
    await dbPool.query(`UPDATE usuarios SET password_hash = ?, debe_cambiar_password = 0 WHERE id = ?`, [passwordHash, id]);
  }

  static async completeFirstLogin(userId: number, data: {
    passwordHash?: string;
    newEmail?: string;
    facultadDependencia?: string;
    telefono?: string;
    anexo?: string;
  }): Promise<void> {
    const updates: string[] = [];
    const params: any[] = [];

    if (data.passwordHash) {
      updates.push('password_hash = ?', 'debe_cambiar_password = 0');
      params.push(data.passwordHash);
    }
    if (data.newEmail && data.newEmail.trim() !== '') {
      updates.push('email = ?', 'correo_pendiente = 0');
      params.push(data.newEmail.toLowerCase().trim());
    }
    if (data.facultadDependencia !== undefined && data.facultadDependencia.trim() !== '') {
      updates.push('facultad_dependencia = ?');
      params.push(data.facultadDependencia.trim());
    }
    if (data.telefono !== undefined) {
      updates.push('telefono = ?');
      params.push(data.telefono.trim() || null);
    }
    if (data.anexo !== undefined) {
      updates.push('anexo = ?');
      params.push(data.anexo.trim() || null);
    }

    if (updates.length > 0) {
      params.push(userId);
      await dbPool.query(`UPDATE usuarios SET ${updates.join(', ')} WHERE id = ?`, params);
    }
  }

  /**
   * Eliminar usuario definitivamente de la base de datos (Hard Delete).
   * Gestiona de manera atómica la integridad referencial para evitar duplicados y errores de clave foránea.
   */
  static async deleteUserPermanently(id: number, currentAdminId?: number): Promise<boolean> {
    const user = await this.findById(id);
    if (!user) {
      throw new Error('El usuario no existe o ya fue eliminado.');
    }

    if (user.id === 1 || user.email === 'admin@lamolina.edu.pe' || user.email === 'admin.otic@lamolina.edu.pe') {
      throw new Error('No está permitido eliminar la cuenta raíz de Administrador General del Sistema.');
    }

    if (currentAdminId && user.id === currentAdminId) {
      throw new Error('No puede eliminar su propia cuenta de usuario en sesión activa.');
    }

    const connection = await dbPool.getConnection();
    try {
      await connection.beginTransaction();

      // 1. Obtener administrador de respaldo para no perder historial de tickets del solicitante
      const [adminRows] = await connection.query<RowDataPacket[]>(
        "SELECT id FROM usuarios WHERE rol_id = 1 AND id != ? ORDER BY id ASC LIMIT 1",
        [id]
      );
      const fallbackAdminId = adminRows && adminRows.length > 0 ? adminRows[0].id : 1;

      // 2. Reasignar tickets donde era solicitante para preservar historial y evitar fallo de FK
      await connection.query(
        "UPDATE tickets SET solicitante_id = ? WHERE solicitante_id = ?",
        [fallbackAdminId, id]
      );

      // 3. Tickets donde era técnico asignado
      await connection.query(
        "UPDATE tickets SET tecnico_id = NULL WHERE tecnico_id = ?",
        [id]
      );

      // 4. Categorías donde era técnico por defecto
      await connection.query(
        "UPDATE categorias_servicio SET tecnico_defecto_id = NULL WHERE tecnico_defecto_id = ?",
        [id]
      );

      // 5. Comentarios y notas de ticket
      await connection.query(
        "UPDATE comentarios_ticket SET usuario_id = ? WHERE usuario_id = ?",
        [fallbackAdminId, id]
      );

      // 6. Archivos adjuntos
      await connection.query(
        "UPDATE adjuntos SET subido_por_id = ? WHERE subido_por_id = ?",
        [fallbackAdminId, id]
      );

      // 7. Desvincular usuario de logs de auditoría previa
      await connection.query(
        "UPDATE logs_auditoria SET usuario_id = NULL WHERE usuario_id = ?",
        [id]
      );

      // 8. Eliminar asignaciones secundarias en ticket_tecnicos
      await connection.query(
        "DELETE FROM ticket_tecnicos WHERE tecnico_id = ?",
        [id]
      );

      // 9. Eliminar roles adicionales en usuario_roles
      await connection.query(
        "DELETE FROM usuario_roles WHERE usuario_id = ?",
        [id]
      );

      // 10. Eliminar solicitudes de cuenta vinculadas en solicitudes_cuenta_ad si existiesen
      await connection.query(
        "DELETE FROM solicitudes_cuenta_ad WHERE email = ?",
        [user.email]
      );

      // 11. ELIMINAR DEFINITIVAMENTE AL USUARIO DE LA TABLA usuarios
      const [res]: any = await connection.query(
        "DELETE FROM usuarios WHERE id = ?",
        [id]
      );

      // 12. Registrar traza de auditoría de la eliminación permanente (tolerante a fallos)
      try {
        await connection.query(
          `INSERT INTO logs_auditoria (ticket_id, usuario_id, accion, campo_modificado, valor_anterior, valor_nuevo, ip_origen, fecha)
           VALUES (NULL, ?, 'ELIMINACION_USUARIO', 'usuarios', ?, NULL, '127.0.0.1', NOW())`,
          [
            currentAdminId || fallbackAdminId,
            `Usuario eliminado definitivamente: ID ${id}, Email: ${user.email}, Nombres: ${user.nombres} ${user.apellidos}`
          ]
        );
      } catch (auditErr) {
        console.warn('[Audit Warning on user delete]:', auditErr);
      }

      await connection.commit();
      return res.affectedRows > 0;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  static async deleteUser(id: number, currentAdminId?: number): Promise<void> {
    await this.deleteUserPermanently(id, currentAdminId);
  }

  static async getTechnicianHistory(technicianId: number) {
    const user = await this.findById(technicianId);
    if (!user) return null;

    const [tickets] = await dbPool.query<RowDataPacket[]>(
      `SELECT t.id, t.codigo_correlativo, t.titulo, t.descripcion, t.estado, t.prioridad, t.urgencia, t.complejidad,
              t.fecha_apertura, t.fecha_resolucion, t.solucion_detalle,
              cat.nombre as categoria_nombre,
              CONCAT(sol.nombres, ' ', sol.apellidos) as solicitante_nombre,
              sol.email as solicitante_email,
              sol.facultad_dependencia as solicitante_dependencia,
              es.puntuacion as encuesta_puntuacion,
              es.comentario as encuesta_comentario,
              es.fecha_encuesta as fecha_encuesta
       FROM tickets t
       INNER JOIN categorias_servicio cat ON t.categoria_id = cat.id
       INNER JOIN usuarios sol ON t.solicitante_id = sol.id
       LEFT JOIN encuestas_satisfaccion es ON t.id = es.ticket_id
       WHERE t.tecnico_id = ?
       ORDER BY t.id DESC`,
      [technicianId]
    );

    return {
      technician: {
        id: user.id,
        nombres: user.nombres,
        apellidos: user.apellidos,
        email: user.email,
        facultadDependencia: user.facultad_dependencia,
        telefono: user.telefono,
        fotoPerfil: user.foto_perfil,
        rol: user.rol_codigo,
        rolNombre: user.rol_nombre,
        promedioCalificacion: user.promedio_calificacion ?? 5.0,
        totalCalificaciones: user.total_calificaciones ?? 0,
        totalResueltos: user.total_resueltos ?? 0,
      },
      history: tickets,
    };
  }
}
