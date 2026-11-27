import { dbPool } from '../config/db';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { DependenciaUNALM } from '../types';

export class DependenciaModel {
  static async findAllActive(): Promise<DependenciaUNALM[]> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT id, nombre, categoria, sigla, activo, orden
       FROM dependencias_unalm
       WHERE activo = 1
       ORDER BY orden ASC, id ASC`
    );
    return rows.map((r) => ({
      ...r,
      activo: Boolean(r.activo),
    })) as DependenciaUNALM[];
  }

  static async findAll(): Promise<DependenciaUNALM[]> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT d.*,
              (SELECT COUNT(u.id) FROM usuarios u WHERE u.facultad_dependencia = d.nombre) as total_usuarios
       FROM dependencias_unalm d
       ORDER BY d.orden ASC, d.id ASC`
    );
    return rows.map((r) => ({
      ...r,
      activo: Boolean(r.activo),
      total_usuarios: Number(r.total_usuarios || 0),
    })) as DependenciaUNALM[];
  }

  static async findById(id: number): Promise<DependenciaUNALM | null> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT d.*,
              (SELECT COUNT(u.id) FROM usuarios u WHERE u.facultad_dependencia = d.nombre) as total_usuarios
       FROM dependencias_unalm d
       WHERE d.id = ?`,
      [id]
    );
    if (rows.length === 0) return null;
    return {
      ...rows[0],
      activo: Boolean(rows[0].activo),
      total_usuarios: Number(rows[0].total_usuarios || 0),
    } as DependenciaUNALM;
  }

  static async getCategorias(): Promise<string[]> {
    const [rows] = await dbPool.query<RowDataPacket[]>(
      `SELECT DISTINCT categoria FROM dependencias_unalm ORDER BY categoria ASC`
    );
    return rows.map((r) => r.categoria as string);
  }

  static async create(data: {
    nombre: string;
    categoria: string;
    sigla?: string | null;
    activo?: boolean;
    orden?: number;
  }): Promise<number> {
    let ordenVal = data.orden;
    if (ordenVal === undefined || ordenVal === null || Number.isNaN(Number(ordenVal))) {
      const [maxRows] = await dbPool.query<RowDataPacket[]>(
        `SELECT COALESCE(MAX(orden), 0) + 1 as next_orden FROM dependencias_unalm`
      );
      ordenVal = Number(maxRows[0]?.next_orden || 1);
    }

    const [result] = await dbPool.query<ResultSetHeader>(
      `INSERT INTO dependencias_unalm (nombre, categoria, sigla, activo, orden)
       VALUES (?, ?, ?, ?, ?)`,
      [
        data.nombre.trim(),
        data.categoria.trim(),
        data.sigla && data.sigla.trim() ? data.sigla.trim() : null,
        data.activo === undefined ? 1 : data.activo ? 1 : 0,
        ordenVal,
      ]
    );
    return result.insertId;
  }

  static async update(
    id: number,
    data: Partial<{
      nombre: string;
      categoria: string;
      sigla: string | null;
      activo: boolean;
      orden: number;
    }>
  ): Promise<void> {
    const connection = await dbPool.getConnection();
    try {
      await connection.beginTransaction();

      const [existingRows] = await connection.query<RowDataPacket[]>(
        `SELECT nombre FROM dependencias_unalm WHERE id = ? FOR UPDATE`,
        [id]
      );
      if (existingRows.length === 0) {
        throw new Error('Dependencia o unidad orgánica no encontrada');
      }
      const oldNombre = existingRows[0].nombre as string;

      const updates: string[] = [];
      const params: any[] = [];

      if (data.nombre !== undefined) {
        updates.push('nombre = ?');
        params.push(data.nombre.trim());
      }
      if (data.categoria !== undefined) {
        updates.push('categoria = ?');
        params.push(data.categoria.trim());
      }
      if (data.sigla !== undefined) {
        updates.push('sigla = ?');
        params.push(data.sigla && data.sigla.trim() ? data.sigla.trim() : null);
      }
      if (data.activo !== undefined) {
        updates.push('activo = ?');
        params.push(data.activo ? 1 : 0);
      }
      if (data.orden !== undefined && !Number.isNaN(Number(data.orden))) {
        updates.push('orden = ?');
        params.push(Number(data.orden));
      }

      if (updates.length > 0) {
        params.push(id);
        await connection.query(
          `UPDATE dependencias_unalm SET ${updates.join(', ')} WHERE id = ?`,
          params
        );
      }

      // Si cambió el nombre oficial, sincronizar usuarios y solicitudes AD que apuntaban al nombre anterior
      const newNombre = data.nombre !== undefined ? data.nombre.trim() : oldNombre;
      if (newNombre !== oldNombre) {
        await connection.query(
          `UPDATE usuarios SET facultad_dependencia = ? WHERE facultad_dependencia = ?`,
          [newNombre, oldNombre]
        );
        try {
          await connection.query(
            `UPDATE solicitudes_cuenta_ad SET facultad_dependencia = ? WHERE facultad_dependencia = ?`,
            [newNombre, oldNombre]
          );
        } catch {
          // Ignorar si la tabla aún no existe en algún entorno
        }
      }

      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  }

  static async delete(id: number): Promise<void> {
    await dbPool.query(`DELETE FROM dependencias_unalm WHERE id = ?`, [id]);
  }
}
