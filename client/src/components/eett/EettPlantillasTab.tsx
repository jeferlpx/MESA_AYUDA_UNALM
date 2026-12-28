import React, { useState } from 'react';
import { api } from '../../services/api';
import { useToast } from '../Toast';
import { Modal } from '../Modal';
import {
  BookOpen,
  Plus,
  Edit2,
  Trash2,
  Save,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react';
import { EettSpecRow } from './EettCacheManagerTab';

interface EettPlantillasTabProps {
  plantillas: any[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onApplyTemplate: (tpl: any) => void;
}

const EMPTY_TEMPLATE = {
  id: null as number | null,
  codigo: '',
  nombre: '',
  tipo_contratacion: 'CONTRATO_MENOR' as 'CONTRATO_MENOR' | 'PERU_COMPRAS' | 'MIXTO',
  categoria: 'Equipamiento TI',
  descripcion: '',
  unidad_operativa: '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
  codigo_poi_pei: 'AOI00009600027',
  denominacion_base: '',
  finalidad_publica_base: '',
  objetivo_contratacion_base: '',
  unidad_medida: 'Unidad',
  lugar_entrega: 'Los bienes deben ser verificados en el Almacén Central de la UNALM (Av. la Universidad S/N Lima-Lima-La Molina) Referencia (frente al Huerto).',
  horario_entrega: 'El horario del Almacén Central de la UNALM, de Lunes a Viernes de 8:00 a.m. a 12:00 m y de 1:00 p.m. a 3:00 p.m.',
  plazo_entrega: 'El plazo de entrega es hasta diez (10) días calendarios, contabilizados desde el día siguiente de la notificación de la orden de compra.',
  requisitos_proveedor: 'Contar con Registro Nacional de Proveedores vigente.\nContar con RUC activo y habido.\nNo estar impedido para contratar con el Estado.\nPertenecer al rubro objeto de la contratación.',
  tiempo_experiencia: 'NO APLICA',
  requiere_personal_especializado: 'NO APLICA',
  forma_pago: 'El pago único después de cumplir con la entrega del bien, verificación y puesta en marcha del equipo (en caso de ser necesario), capacitación y conformidad respectiva del usuario.',
  total_pagos: 'Pago ÚNICO',
  jefatura_firmante: 'Ing. Jorge Luis Escobar Espinoza',
  jefatura_cargo: 'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
  condiciones_complementarias: {
    garantia: 'Mínimo 12 meses de garantía comercial contra defectos de fabricación.',
    soporte_tecnico: 'Soporte técnico ante fallas dentro del periodo de garantía.',
    mantenimiento_preventivo: 'NO APLICA',
    capacitacion: 'NO APLICA',
    transporte: 'El proveedor será el único responsable del transporte de los bienes hasta el Almacén Central en condiciones óptimas.',
  },
  especificaciones_base: [] as EettSpecRow[],
  activo: true,
};

export const EettPlantillasTab: React.FC<EettPlantillasTabProps> = ({
  plantillas,
  isAdmin,
  onRefresh,
  onApplyTemplate,
}) => {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_TEMPLATE);

  const openCreate = () => {
    setForm({ ...EMPTY_TEMPLATE, codigo: `KB-OTIC-${Date.now().toString(36).toUpperCase().slice(-5)}` });
    setModalOpen(true);
  };

  const openEdit = (tpl: any) => {
    setForm({
      id: tpl.id,
      codigo: tpl.codigo || '',
      nombre: tpl.nombre || '',
      tipo_contratacion: tpl.tipo_contratacion || 'CONTRATO_MENOR',
      categoria: tpl.categoria || '',
      descripcion: tpl.descripcion || '',
      unidad_operativa: tpl.unidad_operativa || EMPTY_TEMPLATE.unidad_operativa,
      codigo_poi_pei: tpl.codigo_poi_pei || 'AOI00009600027',
      denominacion_base: tpl.denominacion_base || '',
      finalidad_publica_base: tpl.finalidad_publica_base || '',
      objetivo_contratacion_base: tpl.objetivo_contratacion_base || '',
      unidad_medida: tpl.unidad_medida || 'Unidad',
      lugar_entrega: tpl.lugar_entrega || EMPTY_TEMPLATE.lugar_entrega,
      horario_entrega: tpl.horario_entrega || EMPTY_TEMPLATE.horario_entrega,
      plazo_entrega: tpl.plazo_entrega || EMPTY_TEMPLATE.plazo_entrega,
      requisitos_proveedor: tpl.requisitos_proveedor || EMPTY_TEMPLATE.requisitos_proveedor,
      tiempo_experiencia: tpl.tiempo_experiencia || 'NO APLICA',
      requiere_personal_especializado: tpl.requiere_personal_especializado || 'NO APLICA',
      forma_pago: tpl.forma_pago || EMPTY_TEMPLATE.forma_pago,
      total_pagos: tpl.total_pagos || 'Pago ÚNICO',
      jefatura_firmante: tpl.jefatura_firmante || EMPTY_TEMPLATE.jefatura_firmante,
      jefatura_cargo: tpl.jefatura_cargo || EMPTY_TEMPLATE.jefatura_cargo,
      condiciones_complementarias: {
        ...EMPTY_TEMPLATE.condiciones_complementarias,
        ...(tpl.condiciones_complementarias || {}),
      },
      especificaciones_base: Array.isArray(tpl.especificaciones_base) ? [...tpl.especificaciones_base] : [],
      activo: tpl.activo !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nombre.trim()) {
      toast.error('Ingrese el nombre de la plantilla.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        especificaciones_base: form.especificaciones_base.filter(
          (r) => r.parametro.trim() || r.requerimiento_minimo.trim()
        ),
      };
      const res = form.id
        ? await api.updateEettPlantilla(form.id, payload)
        : await api.createEettPlantilla(payload);
      if (res.success) {
        toast.success(res.message);
        setModalOpen(false);
        await onRefresh();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error guardando plantilla');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tpl: any) => {
    if (!window.confirm(`¿Eliminar permanentemente la plantilla "${tpl.nombre}"?`)) return;
    try {
      const res = await api.deleteEettPlantilla(tpl.id);
      if (res.success) {
        toast.success(res.message);
        await onRefresh();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error eliminando plantilla');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
            <BookOpen className="w-4 h-4 text-unalm-600" />
            <span>Base de Conocimiento Interna & Plantillas Parametrizables (Anexo N° 02 UNALM)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Estándares institucionales aprobados por OTIC (Contratos Menores Ley N° 32069 y Perú Compras). Alimentan directamente al generador IA y precargan los puntos 1 al 8 del documento oficial.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 bg-unalm-600 hover:bg-unalm-700 text-white rounded-xl text-xs font-extrabold flex items-center space-x-1.5 cursor-pointer shrink-0 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva Plantilla Parametrizable</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {plantillas.map((tpl) => (
          <div
            key={tpl.id}
            className={`bg-white dark:bg-slate-900 p-5 rounded-3xl border shadow-xs flex flex-col justify-between space-y-4 ${
              tpl.activo
                ? 'border-slate-200 dark:border-slate-800'
                : 'border-rose-200 dark:border-rose-900/50 opacity-75'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-mono font-bold text-unalm-700 dark:text-emerald-400">
                    {tpl.codigo} • {tpl.categoria}
                  </span>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">{tpl.nombre}</h4>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 border ${
                    tpl.tipo_contratacion === 'PERU_COMPRAS'
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : tpl.tipo_contratacion === 'MIXTO'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {tpl.tipo_contratacion.replace('_', ' ')}
                </span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{tpl.descripcion}</p>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1">
                <p>
                  <strong>POI/PEI:</strong> <span className="font-mono">{tpl.codigo_poi_pei}</span> •{' '}
                  <strong>Plazo:</strong> {tpl.plazo_entrega?.slice(0, 65)}...
                </p>
                <p>
                  <strong>Parámetros Base IA:</strong> {tpl.especificaciones_base?.length || 0} criterios técnicos •{' '}
                  <strong>Garantía:</strong> {tpl.condiciones_complementarias?.garantia?.slice(0, 70) || 'Según ficha'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onApplyTemplate(tpl)}
                className="px-3.5 py-2 bg-unalm-600 hover:bg-unalm-700 text-white rounded-xl text-xs font-extrabold inline-flex items-center space-x-1.5 cursor-pointer"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Usar en Generador</span>
              </button>

              {isAdmin && (
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(tpl)}
                    className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(tpl)}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl cursor-pointer"
                    title="Eliminar plantilla"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Modal CRUD Plantilla Parametrizable */}
      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={form.id ? `Editar Plantilla: ${form.nombre}` : 'Nueva Plantilla Parametrizable / Conocimiento Interno'}
        maxWidth="3xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Código Único</label>
              <input
                type="text"
                required
                value={form.codigo}
                onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono bg-white dark:bg-slate-800"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Nombre de la Plantilla (*)</label>
              <input
                type="text"
                required
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Modalidad</label>
              <select
                value={form.tipo_contratacion}
                onChange={(e) => setForm({ ...form, tipo_contratacion: e.target.value as any })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 font-semibold"
              >
                <option value="CONTRATO_MENOR">Contrato Menor (Anexo N° 02)</option>
                <option value="PERU_COMPRAS">Catálogo PERÚ COMPRAS</option>
                <option value="MIXTO">Mixto / Referencial</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Categoría</label>
              <input
                type="text"
                value={form.categoria}
                onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Actividad POI / PEI</label>
              <input
                type="text"
                value={form.codigo_poi_pei}
                onChange={(e) => setForm({ ...form, codigo_poi_pei: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Unidad Operativa</label>
              <input
                type="text"
                value={form.unidad_operativa}
                onChange={(e) => setForm({ ...form, unidad_operativa: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Jefatura Firmante</label>
              <input
                type="text"
                value={form.jefatura_firmante}
                onChange={(e) => setForm({ ...form, jefatura_firmante: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Finalidad Pública Base</label>
            <textarea
              rows={2}
              value={form.finalidad_publica_base}
              onChange={(e) => setForm({ ...form, finalidad_publica_base: e.target.value })}
              className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Lugar y Horario de Entrega</label>
              <textarea
                rows={2}
                value={form.lugar_entrega}
                onChange={(e) => setForm({ ...form, lugar_entrega: e.target.value })}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Garantía Estándar (Punto 8)</label>
              <textarea
                rows={2}
                value={form.condiciones_complementarias.garantia}
                onChange={(e) =>
                  setForm({
                    ...form,
                    condiciones_complementarias: { ...form.condiciones_complementarias, garantia: e.target.value },
                  })
                }
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Parámetros Técnicos Base (Base de Conocimiento para Gemini IA)
              </span>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    especificaciones_base: [
                      ...form.especificaciones_base,
                      { categoria: 'Estándar OTIC', parametro: '', requerimiento_minimo: '', observacion_tecnica: '' },
                    ],
                  })
                }
                className="text-xs font-bold text-unalm-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                + Añadir parámetro base
              </button>
            </div>
            <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {form.especificaciones_base.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 p-2 text-xs items-center">
                  <input
                    type="text"
                    placeholder="Categoría"
                    value={row.categoria}
                    onChange={(e) => {
                      const next = [...form.especificaciones_base];
                      next[idx] = { ...next[idx], categoria: e.target.value };
                      setForm({ ...form, especificaciones_base: next });
                    }}
                    className="sm:col-span-3 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-bold"
                  />
                  <input
                    type="text"
                    placeholder="Parámetro"
                    value={row.parametro}
                    onChange={(e) => {
                      const next = [...form.especificaciones_base];
                      next[idx] = { ...next[idx], parametro: e.target.value };
                      setForm({ ...form, especificaciones_base: next });
                    }}
                    className="sm:col-span-3 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-semibold"
                  />
                  <input
                    type="text"
                    placeholder="Valor mínimo base"
                    value={row.requerimiento_minimo}
                    onChange={(e) => {
                      const next = [...form.especificaciones_base];
                      next[idx] = { ...next[idx], requerimiento_minimo: e.target.value };
                      setForm({ ...form, especificaciones_base: next });
                    }}
                    className="sm:col-span-5 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        especificaciones_base: form.especificaciones_base.filter((_, i) => i !== idx),
                      })
                    }
                    className="sm:col-span-1 text-rose-500 flex justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <label className="inline-flex items-center space-x-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.activo}
                onChange={(e) => setForm({ ...form, activo: e.target.checked })}
                className="rounded border-slate-300 text-unalm-600"
              />
              <span>Plantilla activa para usuarios</span>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-unalm-600 hover:bg-unalm-700 text-white rounded-xl text-xs font-extrabold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando...' : 'Guardar Plantilla'}</span>
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};
