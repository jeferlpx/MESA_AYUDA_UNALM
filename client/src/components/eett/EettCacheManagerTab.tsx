import React, { useState } from 'react';
import { api } from '../../services/api';
import { useToast } from '../Toast';
import { Modal } from '../Modal';
import {
  Database,
  RefreshCw,
  Plus,
  Edit2,
  Trash2,
  Save,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

export interface EettSpecRow {
  categoria: string;
  parametro: string;
  requerimiento_minimo: string;
  observacion_tecnica?: string;
}

interface EettCacheManagerTabProps {
  items: any[];
  loading: boolean;
  isAdmin: boolean;
  cacheTtlMeses: number;
  onRefreshList: () => Promise<void>;
  onLoadToGenerator: (item: any) => void;
}

const EMPTY_CACHE_FORM = {
  id: null as number | null,
  nombre_equipo: '',
  categoria_peru_compras: 'Contrato Menor UNALM (Catálogo Interno OTIC)',
  codigo_referencia: 'CATALOGO-INTERNO-OTIC',
  modalidad_compra: 'CONTRATO_MENOR' as 'CONTRATO_MENOR' | 'PERU_COMPRAS' | 'AMBAS',
  unidad_medida: 'Unidad',
  precio_referencial_info: '',
  resumen_objeto: '',
  finalidad_publica_sugerida: '',
  garantia_condiciones: 'Mínimo doce (12) meses de garantía comercial contra defectos de fabricación.',
  entregables_y_pruebas: 'Guía de remisión, accesorios originales y certificado de garantía.',
  plazo_entrega_sugerido: 'Hasta diez (10) días calendarios desde la notificación de la orden de compra.',
  observaciones_normativa: 'Producto curado en Base de Conocimiento Interna OTIC UNALM.',
  ttl_meses: 6,
  especificaciones: [
    { categoria: 'General', parametro: 'Condición', requerimiento_minimo: 'Producto nuevo y original de primer uso', observacion_tecnica: 'Almacén Central UNALM' },
  ] as EettSpecRow[],
};

export const EettCacheManagerTab: React.FC<EettCacheManagerTabProps> = ({
  items,
  loading,
  isAdmin,
  cacheTtlMeses,
  onRefreshList,
  onLoadToGenerator,
}) => {
  const toast = useToast();
  const [refreshingId, setRefreshingId] = useState<number | null>(null);
  const [runningBatch, setRunningBatch] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_CACHE_FORM, ttl_meses: cacheTtlMeses });

  const filteredItems = items.filter((it) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      String(it.nombre_equipo || '').toLowerCase().includes(q) ||
      String(it.categoria_peru_compras || '').toLowerCase().includes(q) ||
      String(it.clave_busqueda || '').toLowerCase().includes(q)
    );
  });

  const handleOpenCreate = () => {
    setForm({ ...EMPTY_CACHE_FORM, ttl_meses: cacheTtlMeses });
    setModalOpen(true);
  };

  const handleOpenEdit = (item: any) => {
    setForm({
      id: item.id,
      nombre_equipo: item.nombre_equipo || '',
      categoria_peru_compras: item.categoria_peru_compras || '',
      codigo_referencia: item.codigo_referencia || '',
      modalidad_compra: item.modalidad_compra || 'AMBAS',
      unidad_medida: item.unidad_medida || 'Unidad',
      precio_referencial_info: item.precio_referencial_info || '',
      resumen_objeto: item.resumen_objeto || '',
      finalidad_publica_sugerida: item.finalidad_publica_sugerida || '',
      garantia_condiciones: item.garantia_condiciones || '',
      entregables_y_pruebas: item.entregables_y_pruebas || '',
      plazo_entrega_sugerido: item.plazo_entrega_sugerido || '',
      observaciones_normativa: item.observaciones_normativa || '',
      ttl_meses: cacheTtlMeses,
      especificaciones: Array.isArray(item.especificaciones) ? [...item.especificaciones] : [],
    });
    setModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.nombre_equipo.trim().length < 3) {
      toast.error('Ingrese el nombre del equipo o bien (mínimo 3 caracteres).');
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        nombre_equipo: form.nombre_equipo.trim(),
        categoria_peru_compras: form.categoria_peru_compras.trim(),
        codigo_referencia: form.codigo_referencia.trim(),
        modalidad_compra: form.modalidad_compra,
        unidad_medida: form.unidad_medida.trim() || 'Unidad',
        precio_referencial_info: form.precio_referencial_info.trim(),
        resumen_objeto: form.resumen_objeto.trim(),
        finalidad_publica_sugerida: form.finalidad_publica_sugerida.trim(),
        garantia_condiciones: form.garantia_condiciones.trim(),
        entregables_y_pruebas: form.entregables_y_pruebas.trim(),
        plazo_entrega_sugerido: form.plazo_entrega_sugerido.trim(),
        observaciones_normativa: form.observaciones_normativa.trim(),
        ttl_meses: Number(form.ttl_meses) || cacheTtlMeses,
        especificaciones: form.especificaciones.filter((s) => s.parametro.trim() || s.requerimiento_minimo.trim()),
      };

      const res = form.id
        ? await api.updateEettCacheItem(form.id, payload)
        : await api.createEettCacheItem(payload);

      if (res.success) {
        toast.success(res.message || 'Producto guardado en el Catálogo Local');
        setModalOpen(false);
        await onRefreshList();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error guardando producto');
    } finally {
      setSavingForm(false);
    }
  };

  const handleRefreshItem = async (id: number) => {
    setRefreshingId(id);
    try {
      const res = await api.refreshEettCacheItem(id);
      if (res.success) {
        toast.success(res.message);
        await onRefreshList();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error renovando producto');
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRunAutoBatch = async () => {
    setRunningBatch(true);
    try {
      const res = await api.runEettAutoRefreshNow();
      if (res.success) {
        toast.success(res.message || 'Renovación nocturna ejecutada');
        await onRefreshList();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error ejecutando lote de renovación');
    } finally {
      setRunningBatch(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('¿Eliminar este producto del Catálogo / Caché local?')) return;
    try {
      const res = await api.deleteEettCacheItem(id);
      if (res.success) {
        toast.success(res.message);
        await onRefreshList();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error eliminando registro');
    }
  };

  const handlePurgeExpired = async () => {
    try {
      const res = await api.purgeExpiredEettCache();
      if (res.success) {
        toast.success(res.message);
        await onRefreshList();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error depurando caché');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
            <Database className="w-4 h-4 text-unalm-600" />
            <span>Mantenimiento Personalizable de Catálogo y Caché Local ({items.length} productos)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Personalice productos de Perú Compras o registre bienes propios de Compra Menor. Los registros editados manualmente se protegen contra sobrescritura automática.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filtrar producto..."
            className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
          />
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="px-3.5 py-2 bg-unalm-600 hover:bg-unalm-700 text-white rounded-xl text-xs font-extrabold flex items-center space-x-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nuevo Producto Manual</span>
              </button>
              <button
                type="button"
                disabled={runningBatch}
                onClick={handleRunAutoBatch}
                className="px-3 py-2 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl text-xs font-bold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                title="Renovar con IA los productos próximos a expirar ahora"
              >
                <Play className={`w-3.5 h-3.5 ${runningBatch ? 'animate-pulse' : ''}`} />
                <span>{runningBatch ? 'Renovando...' : 'Renovar Próximos a Vencer'}</span>
              </button>
              <button
                type="button"
                onClick={handlePurgeExpired}
                className="px-3 py-2 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-bold cursor-pointer"
              >
                Limpiar Expirados
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onRefreshList}
            className="p-2 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
            title="Recargar tabla"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700">
              <th className="py-3 px-4">EQUIPO / PLANTILLA CURADA</th>
              <th className="py-3 px-4">ORIGEN & MODALIDAD</th>
              <th className="py-3 px-4 text-center">USOS</th>
              <th className="py-3 px-4">VIGENCIA / EXPIRA</th>
              <th className="py-3 px-4 text-right">MANTENIMIENTO</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-400">
                  No hay productos registrados para el filtro actual. Genere uno con IA o cree un producto manual.
                </td>
              </tr>
            ) : (
              filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-3 px-4">
                    <div className="flex items-center space-x-1.5">
                      <p className="font-bold text-slate-900 dark:text-white">{item.nombre_equipo}</p>
                      {item.editado_manualmente && (
                        <span className="px-1.5 py-0.5 bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 rounded text-[9px] font-black inline-flex items-center space-x-0.5">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          <span>CURADO</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {item.categoria_peru_compras} • {item.especificaciones?.length || 0} specs • Und: {item.unidad_medida || 'Unidad'}
                    </p>
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-[10px]">
                      {item.modalidad_compra === 'CONTRATO_MENOR'
                        ? 'Compra Menor'
                        : item.modalidad_compra === 'PERU_COMPRAS'
                          ? 'Perú Compras'
                          : 'Ambas'}
                    </span>
                    <span className="block text-[10px] text-slate-400 mt-1">
                      {item.origen_fuente === 'MANUAL_INTERNO'
                        ? 'Manual Interno OTIC'
                        : item.origen_fuente === 'MIXTO'
                          ? 'IA + Curado Manual'
                          : `IA (${item.modelo_ia_usado})`}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center font-extrabold">{item.veces_consultado}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        item.esta_vigente
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      }`}
                    >
                      {item.esta_vigente ? 'Vigente' : 'Expirado'} ({new Date(item.expira_en).toLocaleDateString('es-PE')})
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onLoadToGenerator(item)}
                      className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg font-bold text-[11px] border border-slate-300 dark:border-slate-700 cursor-pointer"
                    >
                      Cargar
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 rounded-lg font-bold text-[11px] border border-indigo-200 dark:border-indigo-800 inline-flex items-center space-x-1 cursor-pointer"
                          title="Personalizar parámetros guardados"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          disabled={refreshingId === item.id}
                          onClick={() => handleRefreshItem(item.id)}
                          className="px-2.5 py-1 bg-unalm-50 dark:bg-emerald-950/50 text-unalm-700 dark:text-emerald-300 rounded-lg font-bold text-[11px] border border-unalm-200 dark:border-emerald-800 inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                          title="Reconsultar Gemini IA y extender vigencia"
                        >
                          <Sparkles className={`w-3 h-3 ${refreshingId === item.id ? 'animate-spin' : ''}`} />
                          <span>IA</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                          title="Eliminar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Crear / Personalizar Producto en Catálogo Local */}
      <Modal
        isOpen={modalOpen}
        onClose={() => !savingForm && setModalOpen(false)}
        title={form.id ? `Personalizar Producto: ${form.nombre_equipo}` : 'Registrar Nuevo Producto en Catálogo Local (Compra Menor / Interno)'}
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveModal} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Denominación del Bien / Producto (*)
              </label>
              <input
                type="text"
                required
                value={form.nombre_equipo}
                onChange={(e) => setForm({ ...form, nombre_equipo: e.target.value })}
                placeholder="Ej. Cable Patch Cord Cat6A 3m Certificado / Guantes de Nitrilo"
                className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Modalidad de Compra
              </label>
              <select
                value={form.modalidad_compra}
                onChange={(e) => setForm({ ...form, modalidad_compra: e.target.value as any })}
                className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 font-semibold"
              >
                <option value="CONTRATO_MENOR">Contrato Menor (Sin Perú Compras)</option>
                <option value="PERU_COMPRAS">Catálogo PERÚ COMPRAS</option>
                <option value="AMBAS">Ambas / Referencia Mixta</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Categoría / Referencia
              </label>
              <input
                type="text"
                value={form.categoria_peru_compras}
                onChange={(e) => setForm({ ...form, categoria_peru_compras: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Unidad de Medida
              </label>
              <input
                type="text"
                value={form.unidad_medida}
                onChange={(e) => setForm({ ...form, unidad_medida: e.target.value })}
                placeholder="Unidad / Caja / Kit"
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Extender Vigencia (Meses)
              </label>
              <select
                value={form.ttl_meses}
                onChange={(e) => setForm({ ...form, ttl_meses: Number(e.target.value) })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              >
                <option value={3}>3 meses</option>
                <option value={6}>6 meses</option>
                <option value={12}>12 meses (1 año)</option>
                <option value={24}>24 meses (2 años)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Denominación / Objeto de Contratación
            </label>
            <textarea
              rows={2}
              value={form.resumen_objeto}
              onChange={(e) => setForm({ ...form, resumen_objeto: e.target.value })}
              className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Especificaciones Técnicas Personalizadas ({form.especificaciones.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    especificaciones: [
                      ...form.especificaciones,
                      { categoria: 'General', parametro: '', requerimiento_minimo: '', observacion_tecnica: '' },
                    ],
                  })
                }
                className="text-xs font-bold text-unalm-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                + Agregar fila
              </button>
            </div>
            <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {form.especificaciones.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 p-2 text-xs items-center">
                  <input
                    type="text"
                    placeholder="Categoría"
                    value={row.categoria}
                    onChange={(e) => {
                      const next = [...form.especificaciones];
                      next[idx] = { ...next[idx], categoria: e.target.value };
                      setForm({ ...form, especificaciones: next });
                    }}
                    className="sm:col-span-3 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-bold"
                  />
                  <input
                    type="text"
                    placeholder="Parámetro"
                    value={row.parametro}
                    onChange={(e) => {
                      const next = [...form.especificaciones];
                      next[idx] = { ...next[idx], parametro: e.target.value };
                      setForm({ ...form, especificaciones: next });
                    }}
                    className="sm:col-span-3 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-semibold"
                  />
                  <input
                    type="text"
                    placeholder="Requerimiento mínimo"
                    value={row.requerimiento_minimo}
                    onChange={(e) => {
                      const next = [...form.especificaciones];
                      next[idx] = { ...next[idx], requerimiento_minimo: e.target.value };
                      setForm({ ...form, especificaciones: next });
                    }}
                    className="sm:col-span-5 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, especificaciones: form.especificaciones.filter((_, i) => i !== idx) })
                    }
                    className="sm:col-span-1 text-rose-500 flex justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Garantía y Soporte
              </label>
              <textarea
                rows={2}
                value={form.garantia_condiciones}
                onChange={(e) => setForm({ ...form, garantia_condiciones: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Plazo de Entrega y Entregables
              </label>
              <textarea
                rows={2}
                value={form.plazo_entrega_sugerido}
                onChange={(e) => setForm({ ...form, plazo_entrega_sugerido: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingForm}
              className="px-5 py-2 bg-unalm-600 hover:bg-unalm-700 text-white rounded-xl text-xs font-extrabold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingForm ? 'Guardando...' : 'Guardar en Catálogo Local'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
