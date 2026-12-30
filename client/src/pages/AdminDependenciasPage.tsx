import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { DependenciaUNALM } from '../types';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { PaginationControls } from '../components/PaginationControls';
import {
  Building2,
  Plus,
  Search,
  Edit2,
  Trash2,
  ToggleLeft,
  ToggleRight,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Layers,
  Users,
  AlertTriangle,
  Filter,
} from 'lucide-react';

export const AdminDependenciasPage: React.FC = () => {
  const { hasRole } = useAuth();
  const isReadOnly = hasRole('ESTADISTICA') && !hasRole('ADMIN');
  const toast = useToast();
  const [dependencias, setDependencias] = useState<DependenciaUNALM[]>([]);
  const [categorias, setCategorias] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVO' | 'INACTIVO'>('ALL');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 10;

  // Create / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DependenciaUNALM | null>(null);
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState('');
  const [isNewCategoria, setIsNewCategoria] = useState(false);
  const [sigla, setSigla] = useState('');
  const [orden, setOrden] = useState('');
  const [activo, setActivo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<DependenciaUNALM | null>(null);
  const [deleting, setDeleting] = useState(false);

  const notifyDropdownsChanged = () => {
    window.dispatchEvent(new CustomEvent('unalm_dependencias_updated'));
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await api.getAdminDependencias();
      if (res.success) {
        setDependencias(res.data || []);
        setCategorias(res.categorias || []);
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al cargar facultades y dependencias');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredDependencias = useMemo(() => {
    const q = search.toLowerCase().trim();
    return dependencias.filter((d) => {
      if (categoryFilter !== 'ALL' && d.categoria !== categoryFilter) return false;
      if (statusFilter === 'ACTIVO' && !d.activo) return false;
      if (statusFilter === 'INACTIVO' && d.activo) return false;
      if (!q) return true;
      return (
        d.nombre.toLowerCase().includes(q) ||
        d.categoria.toLowerCase().includes(q) ||
        (d.sigla && d.sigla.toLowerCase().includes(q))
      );
    });
  }, [dependencias, search, categoryFilter, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, statusFilter, dependencias.length]);

  const paginatedDependencias = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredDependencias.length / itemsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * itemsPerPage;
    return filteredDependencias.slice(start, start + itemsPerPage);
  }, [filteredDependencias, currentPage]);

  const stats = useMemo(() => {
    const total = dependencias.length;
    const activas = dependencias.filter((d) => d.activo).length;
    const inactivas = total - activas;
    const totalCategorias = categorias.length;
    return { total, activas, inactivas, totalCategorias };
  }, [dependencias, categorias]);

  const handleOpenCreate = () => {
    setEditingItem(null);
    setNombre('');
    const defaultCat = categoryFilter !== 'ALL' ? categoryFilter : categorias[0] || '';
    setCategoria(defaultCat);
    setIsNewCategoria(categorias.length === 0);
    setSigla('');
    setOrden(String(dependencias.length + 1));
    setActivo(true);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: DependenciaUNALM) => {
    setEditingItem(item);
    setNombre(item.nombre);
    setCategoria(item.categoria);
    setIsNewCategoria(!categorias.includes(item.categoria));
    setSigla(item.sigla || '');
    setOrden(String(item.orden ?? 0));
    setActivo(item.activo);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!nombre.trim() || !categoria.trim()) {
      setFormError('El nombre de la dependencia y su categoría (órgano padre) son obligatorios.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        nombre: nombre.trim(),
        categoria: categoria.trim(),
        sigla: sigla.trim() || null,
        orden: orden !== '' ? parseInt(orden, 10) : undefined,
        activo,
      };

      if (editingItem) {
        const res = await api.updateDependencia(editingItem.id, payload);
        if (res.success) {
          toast.success('Dependencia actualizada correctamente');
          setIsModalOpen(false);
          notifyDropdownsChanged();
          await loadData();
        }
      } else {
        const res = await api.createDependencia(payload);
        if (res.success) {
          toast.success('Nueva facultad / dependencia agregada al listado');
          setIsModalOpen(false);
          notifyDropdownsChanged();
          await loadData();
        }
      }
    } catch (err: any) {
      setFormError(err.message || 'Ocurrió un error al guardar la dependencia');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: DependenciaUNALM) => {
    try {
      const res = await api.updateDependencia(item.id, { activo: !item.activo });
      if (res.success) {
        toast.success(
          !item.activo
            ? `"${item.nombre}" habilitada en el listado`
            : `"${item.nombre}" ocultada del listado de registro`
        );
        notifyDropdownsChanged();
        await loadData();
      }
    } catch (err: any) {
      toast.error(err.message || 'No se pudo cambiar el estado');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await api.deleteDependencia(deleteTarget.id);
      if (res.success) {
        toast.success(res.message || 'Dependencia eliminada del catálogo');
        setDeleteTarget(null);
        notifyDropdownsChanged();
        await loadData();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al eliminar la dependencia');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 w-full max-w-[1600px] mx-auto px-3 sm:px-6 py-4 sm:py-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-amber-600 dark:text-amber-400 font-bold text-xs uppercase tracking-wider mb-1">
            <Building2 className="w-4 h-4" />
            <span>Administración General • Estructura Orgánica UNALM</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            Facultades, Dependencias y Unidades Orgánicas
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Gestione el listado oficial disponible en el formulario de registro de cuentas, perfiles de usuarios y selección de dependencias.
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            type="button"
            onClick={loadData}
            className="p-2.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xs transition-all cursor-pointer active:scale-95"
            title="Refrescar listado"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-600' : ''}`} />
          </button>

          {!isReadOnly && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="px-4 py-2.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white text-xs sm:text-sm font-extrabold rounded-xl shadow-md shadow-amber-600/20 flex items-center space-x-2 transition-all cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Dependencia / Unidad</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Total Registradas</span>
          <div className="flex items-center justify-between mt-1">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.total}</span>
            <Building2 className="w-5 h-5 text-amber-500" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Activas (Visibles)</span>
          <div className="flex items-center justify-between mt-1">
            <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{stats.activas}</span>
            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Inactivas (Ocultas)</span>
          <div className="flex items-center justify-between mt-1">
            <span className="text-2xl font-black text-slate-500 dark:text-slate-400">{stats.inactivas}</span>
            <XCircle className="w-5 h-5 text-slate-400" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Órganos Padre / Cat.</span>
          <div className="flex items-center justify-between mt-1">
            <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400">{stats.totalCategorias}</span>
            <Layers className="w-5 h-5 text-indigo-500" />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="relative md:col-span-5">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, categoría o sigla (ej: DSEE, CENTRO DE IDIOMAS)..."
            className="w-full pl-10 pr-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="md:col-span-5 flex items-center space-x-2">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="ALL">Todas las Categorías / Órganos Padre ({categorias.length})</option>
            {categorias.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="ALL">Todos los Estados</option>
            <option value="ACTIVO">Solo Activas</option>
            <option value="INACTIVO">Solo Inactivas</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700 select-none">
                <th className="py-3.5 px-3 w-[7%] text-center">ORDEN</th>
                <th className="py-3.5 px-3 w-[35%]">FACULTAD, DEPENDENCIA O UNIDAD ORGÁNICA</th>
                <th className="py-3.5 px-3 w-[22%]">CATEGORÍA / ÓRGANO PADRE</th>
                <th className="py-3.5 px-3 w-[9%]">SIGLA</th>
                <th className="py-3.5 px-3 w-[8%] text-center">USUARIOS</th>
                <th className="py-3.5 px-3 w-[8%] text-center">ESTADO</th>
                <th className="py-3.5 px-3 w-[11%] text-right">ACCIONES</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Cargando estructura orgánica UNALM...
                  </td>
                </tr>
              ) : filteredDependencias.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 space-y-2">
                    <Building2 className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
                    <p className="font-bold text-slate-600 dark:text-slate-300">
                      No se encontraron dependencias con los filtros actuales.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedDependencias.map((dep) => (
                  <tr
                    key={dep.id}
                    className={`transition-colors ${
                      dep.activo
                        ? 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        : 'bg-slate-50/70 dark:bg-slate-950/60 opacity-70'
                    }`}
                  >
                    <td className="py-3 px-4 text-center font-mono font-bold text-slate-500">
                      #{dep.orden}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-900 dark:text-slate-100 block leading-snug">
                        {dep.nombre}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {dep.categoria}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {dep.sigla ? (
                        <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-bold">
                          {dep.sigla}
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                        title="Usuarios asignados a esta dependencia"
                      >
                        <Users className="w-3 h-3" />
                        <span>{dep.total_usuarios ?? 0}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {isReadOnly ? (
                        <span
                          className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                            dep.activo
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          <span>{dep.activo ? 'Activa' : 'Inactiva'}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(dep)}
                          className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition-all cursor-pointer ${
                            dep.activo
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-slate-200'
                          }`}
                          title={dep.activo ? 'Clic para ocultar del registro' : 'Clic para activar en el registro'}
                        >
                          {dep.activo ? (
                            <ToggleRight className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <ToggleLeft className="w-3.5 h-3.5 text-slate-400" />
                          )}
                          <span>{dep.activo ? 'Activa' : 'Inactiva'}</span>
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      {!isReadOnly ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(dep)}
                            className="p-2 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 rounded-xl border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer"
                            title="Editar facultad o dependencia"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(dep)}
                            className="p-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 rounded-xl border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                            title="Eliminar dependencia"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <span className="text-[10px] font-bold text-slate-400 italic">Solo lectura</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationControls
          currentPage={currentPage}
          totalItems={filteredDependencias.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          itemLabel="unidades orgánicas"
        />
      </div>

      {/* Modal: Crear / Editar Dependencia */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          editingItem
            ? 'Editar Facultad, Dependencia o Unidad Orgánica'
            : 'Nueva Facultad, Dependencia o Unidad Orgánica'
        }
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nombre Completo de la Facultad, Dependencia o Unidad Orgánica *
            </label>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: DSEE - CENTRO DE IDIOMAS"
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-amber-500 focus:outline-none font-semibold"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Sugerencia: use el formato institucional en mayúsculas (ej: <code>ÓRGANO PADRE - UNIDAD</code>).
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700">
                Categoría / Órgano Padre (Agrupación) *
              </label>
              {categorias.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsNewCategoria(!isNewCategoria);
                    if (isNewCategoria && categorias.length > 0) {
                      setCategoria(categorias[0]);
                    } else {
                      setCategoria('');
                    }
                  }}
                  className="text-[11px] font-bold text-amber-700 hover:text-amber-800 underline cursor-pointer"
                >
                  {isNewCategoria ? 'Elegir categoría existente' : '+ Crear nueva categoría'}
                </button>
              )}
            </div>

            {isNewCategoria ? (
              <input
                type="text"
                required
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                placeholder="Ej: DSEE, RECTORADO, FACULTAD DE AGRONOMIA..."
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-amber-500 focus:outline-none font-semibold"
              />
            ) : (
              <select
                required
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-amber-500 focus:outline-none font-semibold bg-white"
              >
                <option value="">-- Seleccione un órgano padre --</option>
                {categorias.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Sigla (Opcional)
              </label>
              <input
                type="text"
                value={sigla}
                onChange={(e) => setSigla(e.target.value)}
                placeholder="Ej: CI, OTIC, DGA"
                maxLength={50}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-900 font-mono focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Orden de Aparición
              </label>
              <input
                type="number"
                value={orden}
                onChange={(e) => setOrden(e.target.value)}
                min={0}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-900 font-mono focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center space-x-2.5 p-3 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={activo}
              onChange={(e) => setActivo(e.target.checked)}
              className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500"
            />
            <div>
              <span className="text-xs font-bold text-slate-800 block">
                Dependencia Activa (Visible en Registro y Formularios)
              </span>
              <span className="text-[11px] text-slate-500">
                Si se desactiva, no aparecerá en las listas desplegables para nuevos registros.
              </span>
            </div>
          </label>

          {editingItem && editingItem.nombre !== nombre.trim() && (editingItem.total_usuarios ?? 0) > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs leading-relaxed">
              <strong>Sincronización automática:</strong> Hay{' '}
              <strong>{editingItem.total_usuarios} usuario(s)</strong> registrados con el nombre anterior. Al guardar,
              su perfil se actualizará automáticamente al nuevo nombre.
            </div>
          )}

          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-xl text-xs font-extrabold shadow-sm transition-colors cursor-pointer"
            >
              {submitting ? 'Guardando...' : editingItem ? 'Guardar Cambios' : 'Registrar Dependencia'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirmar Eliminación */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Eliminar Dependencia / Unidad Orgánica"
        maxWidth="md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start space-x-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-900 space-y-1">
                <p className="font-bold">¿Está seguro de eliminar permanentemente esta entrada del catálogo?</p>
                <p className="font-mono font-extrabold text-rose-950 bg-white/80 px-2.5 py-1.5 rounded-lg border border-rose-200">
                  {deleteTarget.nombre}
                </p>
                {(deleteTarget.total_usuarios ?? 0) > 0 && (
                  <p className="text-rose-800 pt-1">
                    Nota: Existen <strong>{deleteTarget.total_usuarios} usuario(s)</strong> asociados actualmente. Si
                    prefiere conservar la referencia sin mostrarla en nuevos registros, puede desactivarla en lugar de eliminarla.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white rounded-xl text-xs font-extrabold cursor-pointer"
              >
                {deleting ? 'Eliminando...' : 'Sí, Eliminar'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
