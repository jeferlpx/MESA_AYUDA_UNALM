import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../../services/api';
import { useToast } from '../Toast';
import { PaginationControls } from '../PaginationControls';
import {
  Shield,
  Users,
  UserPlus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Loader2,
  CheckCircle2,
  Ban,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';

export type EettAccessLevel = 'NONE' | 'GENERATE' | 'VALIDATE';

interface RoleAccessRow {
  codigo: string;
  nombre: string;
  descripcion: string;
  total_usuarios: number;
  nivel: EettAccessLevel;
}

interface UserAssignmentRow {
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
}

interface SearchUserCandidate {
  id: number;
  nombres: string;
  apellidos: string;
  email: string;
  facultad_dependencia: string;
  cargo?: string;
  rol_codigo: string;
  rol_nombre: string;
  nivel_individual?: EettAccessLevel | null;
}

interface EettAccessControlPanelProps {
  moduloActivo?: boolean;
  onToggleModuloActivo?: () => void;
  savingGlobal?: boolean;
  onAccessUpdated?: () => void;
}

const OTIC_ROLES = ['SUPERVISOR', 'MESA_AYUDA', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO'];

/**
 * Panel exclusivo para Administrador General:
 * Permite controlar el acceso al Generador EE.TT. / TDR masivamente por roles
 * e individualmente buscando a cualquier persona del sistema.
 */
export const EettAccessControlPanel: React.FC<EettAccessControlPanelProps> = ({
  moduloActivo: externalModuloActivo,
  onToggleModuloActivo,
  savingGlobal = false,
  onAccessUpdated,
}) => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [savingRoles, setSavingRoles] = useState(false);
  const [moduloActivoLocal, setModuloActivoLocal] = useState(true);
  const [roles, setRoles] = useState<RoleAccessRow[]>([]);
  const [userAssignments, setUserAssignments] = useState<UserAssignmentRow[]>([]);

  // Búsqueda de usuario individual
  const [userQuery, setUserQuery] = useState('');
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchUserCandidate[]>([]);
  const [selectedLevelForAdd, setSelectedLevelForAdd] = useState<EettAccessLevel>('GENERATE');
  const [assignNote, setAssignNote] = useState('');
  const [savingUserId, setSavingUserId] = useState<number | null>(null);

  // Paginación 10x10 para asignaciones individuales
  const [assignmentsPage, setAssignmentsPage] = useState(1);

  const effectiveModuloActivo = externalModuloActivo !== undefined ? externalModuloActivo : moduloActivoLocal;

  const loadSummary = async () => {
    try {
      setLoading(true);
      const res = await api.getEettAccessControl();
      if (res.success && res.data) {
        setModuloActivoLocal(Boolean(res.data.moduloActivo));
        setRoles(res.data.roles || []);
        setUserAssignments(res.data.userAssignments || []);
      }
    } catch (err: any) {
      toast.error(err.message || 'No se pudo cargar el control de acceso EE.TT.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    const q = userQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setSearchingUsers(true);
        const res = await api.searchEettAccessUsers(q);
        if (res.success) {
          setSearchResults(res.data || []);
        }
      } catch {
        setSearchResults([]);
      } finally {
        setSearchingUsers(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [userQuery]);

  const handleToggleGlobalDefault = async () => {
    if (onToggleModuloActivo) {
      onToggleModuloActivo();
      return;
    }
    try {
      const next = !moduloActivoLocal;
      const res = await api.updateEettConfig({ moduloActivo: next });
      if (res.success) {
        setModuloActivoLocal(next);
        toast.success(next ? 'Módulo EE.TT. habilitado globalmente' : 'Módulo EE.TT. apagado para roles no Admin');
        onAccessUpdated?.();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al actualizar estado global');
    }
  };

  const applyRolesMap = async (newMap: Record<string, EettAccessLevel>, successMsg: string) => {
    try {
      setSavingRoles(true);
      const res = await api.updateEettRolesAccess(newMap);
      if (res.success && res.data) {
        setRoles(res.data.roles || []);
        toast.success(successMsg);
        onAccessUpdated?.();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al guardar permisos por rol');
    } finally {
      setSavingRoles(false);
    }
  };

  const handleSingleRoleChange = (codigo: string, nivel: EettAccessLevel) => {
    const map: Record<string, EettAccessLevel> = {};
    roles.forEach((r) => {
      map[r.codigo] = r.codigo === codigo ? nivel : r.nivel;
    });
    applyRolesMap(map, `Permiso de rol "${codigo}" actualizado`);
  };

  const handleBulkPreset = (preset: 'ALL_NONE' | 'OTIC_ONLY' | 'ALL_GENERATE') => {
    const map: Record<string, EettAccessLevel> = {};
    roles.forEach((r) => {
      if (preset === 'ALL_NONE') {
        map[r.codigo] = 'NONE';
      } else if (preset === 'ALL_GENERATE') {
        map[r.codigo] = OTIC_ROLES.includes(r.codigo) && r.nivel === 'VALIDATE' ? 'VALIDATE' : 'GENERATE';
      } else {
        map[r.codigo] = OTIC_ROLES.includes(r.codigo) ? 'VALIDATE' : 'NONE';
      }
    });
    const labels = {
      ALL_NONE: 'Acceso restringido solo a Admin General (todos los roles desactivados)',
      OTIC_ONLY: 'Acceso habilitado masivamente para personal OTIC',
      ALL_GENERATE: 'Acceso de generador EE.TT. habilitado masivamente para todos los roles',
    };
    applyRolesMap(map, labels[preset]);
  };

  const handleAssignUser = async (usuarioId: number, nivel: EettAccessLevel, nombre: string) => {
    try {
      setSavingUserId(usuarioId);
      const res = await api.upsertEettUserAccess({
        usuarioId,
        nivel,
        nota: assignNote.trim() || undefined,
      });
      if (res.success && res.data) {
        setUserAssignments(res.data.userAssignments || []);
        setSearchResults((prev) =>
          prev.map((u) => (u.id === usuarioId ? { ...u, nivel_individual: nivel } : u))
        );
        toast.success(`Acceso EE.TT. (${nivel}) asignado a ${nombre}`);
        onAccessUpdated?.();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al asignar permiso individual');
    } finally {
      setSavingUserId(null);
    }
  };

  const handleRemoveUser = async (usuarioId: number, nombre: string) => {
    try {
      setSavingUserId(usuarioId);
      const res = await api.deleteEettUserAccess(usuarioId);
      if (res.success && res.data) {
        setUserAssignments(res.data.userAssignments || []);
        setSearchResults((prev) =>
          prev.map((u) => (u.id === usuarioId ? { ...u, nivel_individual: null } : u))
        );
        toast.success(`Asignación individual removida para ${nombre}`);
        onAccessUpdated?.();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al eliminar asignación');
    } finally {
      setSavingUserId(null);
    }
  };

  const paginatedAssignments = useMemo(() => {
    const start = (assignmentsPage - 1) * 10;
    return userAssignments.slice(start, start + 10);
  }, [userAssignments, assignmentsPage]);

  if (loading) {
    return (
      <div className="p-8 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 flex items-center justify-center space-x-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
        <span>Cargando matriz de permisos EE.TT. / TDR...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Switch Global + Encabezado */}
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center space-x-2">
              <Shield className="w-4 h-4 text-emerald-600" />
              <span>Control de Acceso EE.TT. / TDR (Exclusivo Admin General)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Habilita el módulo masivamente por roles del sistema o busca personas específicas para asignarles acceso individual. Admin General siempre conserva control total.
            </p>
          </div>

          <button
            type="button"
            disabled={savingGlobal}
            onClick={handleToggleGlobalDefault}
            className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold flex items-center space-x-2 cursor-pointer shrink-0 transition-all ${
              effectiveModuloActivo
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                : 'bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-300'
            }`}
          >
            {effectiveModuloActivo ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
            <span>{effectiveModuloActivo ? 'Módulo Global: ACTIVO' : 'Módulo Global: APAGADO'}</span>
          </button>
        </div>

        {/* Acciones rápidas masivas */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
            Acciones Masivas:
          </span>
          <button
            type="button"
            disabled={savingRoles}
            onClick={() => handleBulkPreset('ALL_GENERATE')}
            className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Habilitar Todos los Roles (Generador)
          </button>
          <button
            type="button"
            disabled={savingRoles}
            onClick={() => handleBulkPreset('OTIC_ONLY')}
            className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Solo Personal OTIC (Validadores)
          </button>
          <button
            type="button"
            disabled={savingRoles}
            onClick={() => handleBulkPreset('ALL_NONE')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Desactivar Todos (Solo Admin)
          </button>
        </div>

        {/* Matriz de Roles del Sistema */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pt-1">
          {roles.map((r) => (
            <div
              key={r.codigo}
              className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                r.nivel === 'VALIDATE'
                  ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800'
                  : r.nivel === 'GENERATE'
                  ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800'
                  : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block truncate" title={r.nombre}>
                    {r.nombre}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 block">
                    {r.codigo} • {r.total_usuarios} usuario{r.total_usuarios === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-[10.5px] font-bold">
                <button
                  type="button"
                  disabled={savingRoles}
                  onClick={() => handleSingleRoleChange(r.codigo, 'NONE')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                    r.nivel === 'NONE'
                      ? 'bg-slate-800 text-white shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Sin Acceso
                </button>
                <button
                  type="button"
                  disabled={savingRoles}
                  onClick={() => handleSingleRoleChange(r.codigo, 'GENERATE')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                    r.nivel === 'GENERATE'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-500 hover:text-emerald-700'
                  }`}
                >
                  Generador
                </button>
                <button
                  type="button"
                  disabled={savingRoles}
                  onClick={() => handleSingleRoleChange(r.codigo, 'VALIDATE')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                    r.nivel === 'VALIDATE'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-500 hover:text-indigo-700'
                  }`}
                >
                  Validador
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Sección 2: Asignación Individual por Persona (Buscador) */}
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center space-x-2">
              <UserPlus className="w-4 h-4 text-teal-600" />
              <span>Asignación Individual por Persona</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Busca a una persona específica para otorgarle acceso individual (aunque su rol esté apagado) o bloquearla puntualmente.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800 self-start sm:self-auto">
            {userAssignments.length} asignación{userAssignments.length === 1 ? '' : 'es'} individual{userAssignments.length === 1 ? '' : 'es'}
          </span>
        </div>

        {/* Buscador y Selector de Nivel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Buscar por nombre, apellido, correo o dependencia (mín. 2 letras)..."
              className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium"
            />
          </div>
          <div className="lg:col-span-3">
            <select
              value={selectedLevelForAdd}
              onChange={(e) => setSelectedLevelForAdd(e.target.value as EettAccessLevel)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold"
            >
              <option value="GENERATE">Nivel: Generador (Borradores)</option>
              <option value="VALIDATE">Nivel: Validador + Firma V°B°</option>
              <option value="NONE">Nivel: Bloquear Acceso</option>
            </select>
          </div>
          <div className="lg:col-span-4">
            <input
              type="text"
              value={assignNote}
              onChange={(e) => setAssignNote(e.target.value)}
              placeholder="Motivo / nota opcional (ej: Piloto Decanato)"
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
            />
          </div>
        </div>

        {/* Resultados de búsqueda */}
        {userQuery.trim().length >= 2 && (
          <div className="border border-teal-200 dark:border-teal-800 rounded-2xl bg-teal-50/30 dark:bg-teal-950/10 overflow-hidden">
            <div className="px-4 py-2 bg-teal-50 dark:bg-teal-950/40 border-b border-teal-200 dark:border-teal-800 flex items-center justify-between text-[11px] font-bold text-teal-900 dark:text-teal-200">
              <span>Resultados de búsqueda para "{userQuery.trim()}"</span>
              {searchingUsers && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            </div>
            {searchResults.length === 0 && !searchingUsers ? (
              <p className="p-4 text-xs text-slate-500 text-center">No se encontraron usuarios activos con ese criterio.</p>
            ) : (
              <div className="divide-y divide-teal-100 dark:divide-teal-900/40 max-h-64 overflow-y-auto">
                {searchResults.map((u) => {
                  const fullName = `${u.nombres} ${u.apellidos}`.trim();
                  return (
                    <div key={u.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white/80 dark:bg-slate-900/70">
                      <div className="min-w-0">
                        <div className="flex items-center space-x-2 flex-wrap">
                          <span className="font-bold text-xs text-slate-900 dark:text-white">{fullName}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                            {u.rol_nombre}
                          </span>
                          {u.nivel_individual && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                              Actual: {u.nivel_individual}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {u.email} • {u.facultad_dependencia}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={savingUserId === u.id}
                        onClick={() => handleAssignUser(u.id, selectedLevelForAdd, fullName)}
                        className="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50 inline-flex items-center space-x-1"
                      >
                        {savingUserId === u.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {selectedLevelForAdd === 'GENERATE'
                            ? 'Asignar Generador'
                            : selectedLevelForAdd === 'VALIDATE'
                            ? 'Asignar Validador'
                            : 'Bloquear'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Lista de Asignaciones Individuales Activas */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {userAssignments.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 space-y-1">
              <Users className="w-7 h-7 mx-auto text-slate-300" />
              <p className="font-semibold text-slate-500">No hay asignaciones individuales registradas aún.</p>
              <p>Todos los usuarios heredan el permiso configurado en su rol superior.</p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedAssignments.map((a) => {
                  const fullName = `${a.nombres} ${a.apellidos}`.trim();
                  return (
                    <div
                      key={a.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs text-slate-900 dark:text-white">{fullName}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                            {a.rol_nombre}
                          </span>
                          <span
                            className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-black ${
                              a.nivel === 'VALIDATE'
                                ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                : a.nivel === 'GENERATE'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-rose-100 text-rose-800 border border-rose-200'
                            }`}
                          >
                            {a.nivel === 'VALIDATE' && <ShieldCheck className="w-3 h-3" />}
                            {a.nivel === 'GENERATE' && <Sparkles className="w-3 h-3" />}
                            {a.nivel === 'NONE' && <Ban className="w-3 h-3" />}
                            <span>
                              {a.nivel === 'VALIDATE'
                                ? 'Validador + V°B°'
                                : a.nivel === 'GENERATE'
                                ? 'Generador EE.TT.'
                                : 'Bloqueado'}
                            </span>
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {a.email} • {a.facultad_dependencia}
                          {a.nota ? ` — "${a.nota}"` : ''}
                        </p>
                      </div>

                      <div className="flex items-center space-x-2 shrink-0">
                        <select
                          value={a.nivel}
                          disabled={savingUserId === a.usuario_id}
                          onChange={(e) =>
                            handleAssignUser(a.usuario_id, e.target.value as EettAccessLevel, fullName)
                          }
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-[11px] font-bold"
                        >
                          <option value="GENERATE">Generador</option>
                          <option value="VALIDATE">Validador + V°B°</option>
                          <option value="NONE">Bloqueado</option>
                        </select>
                        <button
                          type="button"
                          disabled={savingUserId === a.usuario_id}
                          onClick={() => handleRemoveUser(a.usuario_id, fullName)}
                          title="Eliminar asignación individual (vuelve al permiso de su rol)"
                          className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationControls
                currentPage={assignmentsPage}
                totalItems={userAssignments.length}
                itemsPerPage={10}
                onPageChange={setAssignmentsPage}
                itemLabel="asignaciones individuales"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
