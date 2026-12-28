import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  History,
  User,
  Globe,
  Clock,
  CheckCircle2,
  Loader2,
  ArrowRight,
  AlertTriangle,
  FileText,
  Activity,
} from 'lucide-react';
import { api } from '../services/api';

interface AuditLogTraceModalProps {
  isOpen: boolean;
  onClose: () => void;
  logId: number | null;
}

export function formatAuditActionLabel(accion?: string): { label: string; cls: string } {
  const key = String(accion || '').toUpperCase();
  const map: Record<string, { label: string; cls: string }> = {
    CREACION_TICKET: { label: 'Creación de Ticket', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
    ASIGNACION_TECNICO: { label: 'Asignación de Técnico', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    DERIVACION_TICKET: { label: 'Derivación / Reasignación', cls: 'bg-violet-50 text-violet-800 border-violet-200' },
    CAMBIO_ESTADO: { label: 'Cambio de Estado', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    REAPERTURA_TICKET: { label: 'Reapertura de Ticket', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
    CIERRE_EXCEPCIONAL: { label: 'Cierre Excepcional', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
    ANULACION_TICKET: { label: 'Anulación', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
    ENCUESTA_SATISFACCION: { label: 'Encuesta CSAT', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
  };
  return map[key] || { label: accion || 'Evento', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
}

export const AuditLogTraceModal: React.FC<AuditLogTraceModalProps> = ({
  isOpen,
  onClose,
  logId,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (!isOpen || !logId) {
      setData(null);
      setError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await api.getAuditLogTrace(logId);
        if (!cancelled) {
          if (res.success) setData(res.data);
          else setError(res.message || 'No se pudo cargar el análisis');
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message || 'Error al analizar evento de auditoría');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, logId]);

  if (!isOpen || typeof document === 'undefined') return null;

  const badge = formatAuditActionLabel(data?.log?.accion);

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold truncate">
                  Análisis de Auditoría {data?.log?.ticket_codigo ? `• ${data.log.ticket_codigo}` : `#${logId}`}
                </h3>
                {data && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${badge.cls}`}>
                    {badge.label}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {data?.log?.fecha
                  ? new Date(data.log.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })
                  : 'Cargando detalles del evento...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs flex-1">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-slate-500 space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-unalm-600" />
              <p className="font-semibold">Analizando contexto, responsable e historial del ticket...</p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">{error}</div>
          ) : data ? (
            <>
              {/* Resumen automático */}
              <div
                className={`p-4 rounded-2xl border space-y-2 ${
                  data.analysis?.esCritica ? 'bg-amber-50/80 border-amber-200' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center space-x-2">
                  {data.analysis?.esCritica ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <h4 className="font-extrabold text-slate-900 text-sm">Interpretación Automática del Evento</h4>
                </div>
                <p className="text-slate-700 leading-relaxed font-medium">{data.analysis?.resumen}</p>
                {Array.isArray(data.analysis?.observaciones) && data.analysis.observaciones.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 pt-1">
                    {data.analysis.observaciones.map((obs: string, idx: number) => (
                      <li key={idx}>{obs}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Comparación Antes / Después */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <h4 className="font-extrabold text-slate-900 flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span>Cambio Registrado {data.log.campo_modificado ? `(${data.log.campo_modificado})` : ''}</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Valor Anterior</span>
                    <div className="text-slate-700 font-medium break-words whitespace-pre-wrap">
                      {data.log.valor_anterior || '— (sin valor previo)'}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 hidden md:block" />
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                    <span className="text-[10px] font-bold text-emerald-700 uppercase block mb-1">Valor Nuevo</span>
                    <div className="text-slate-900 font-bold break-words whitespace-pre-wrap">
                      {data.log.valor_nuevo || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Responsable + Origen */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h4 className="font-extrabold text-slate-900 flex items-center space-x-2 border-b border-slate-100 pb-2">
                    <User className="w-4 h-4 text-unalm-600" />
                    <span>Usuario Responsable</span>
                  </h4>
                  <div className="font-extrabold text-sm text-slate-900">
                    {data.log.usuario_nombre || 'Sistema Automático'}
                  </div>
                  <div className="text-[11px] text-slate-600 space-y-1">
                    {data.log.usuario_email && <div><strong>Correo:</strong> <span className="font-mono">{data.log.usuario_email}</span></div>}
                    {data.log.usuario_rol && <div><strong>Rol:</strong> {data.log.usuario_rol}</div>}
                    {data.log.usuario_dependencia && <div><strong>Dependencia:</strong> {data.log.usuario_dependencia}</div>}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h4 className="font-extrabold text-slate-900 flex items-center space-x-2 border-b border-slate-100 pb-2">
                    <Globe className="w-4 h-4 text-indigo-600" />
                    <span>Red de Origen & Ticket</span>
                  </h4>
                  <div className="text-[11px] text-slate-600 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span>Dirección IP:</span>
                      <span className="font-mono font-bold text-slate-900">{data.log.red_info?.ip || '-'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Clasificación de Red:</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          data.log.red_info?.scope === 'RED_INTERNA_UNALM'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : data.log.red_info?.scope === 'RED_EXTERNA'
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {data.log.red_info?.label || 'No registrada'}
                      </span>
                    </div>
                    {data.log.ticket_codigo && (
                      <div className="pt-1 border-t border-slate-100">
                        <span className="font-bold text-unalm-700">{data.log.ticket_codigo}</span>{' '}
                        <span className="text-slate-500">({data.log.ticket_estado})</span>
                        <div className="text-slate-700 truncate">{data.log.ticket_titulo}</div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Historial del Ticket y Acciones recientes del Actor */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h4 className="font-extrabold text-slate-900 flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-slate-600" />
                    <span>Secuencia en el Mismo Ticket ({data.ticketTimeline?.length || 0})</span>
                  </h4>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {(data.ticketTimeline || []).length === 0 ? (
                      <p className="text-slate-400 text-[11px] py-2">Sin otros eventos vinculados a este ticket.</p>
                    ) : (
                      data.ticketTimeline.map((item: any) => (
                        <div
                          key={item.id}
                          className={`p-2 rounded-xl border text-[11px] ${
                            item.id === data.log.id
                              ? 'bg-emerald-50 border-emerald-300'
                              : 'bg-slate-50 border-slate-200/80'
                          }`}
                        >
                          <div className="flex justify-between gap-2">
                            <span className="font-bold text-slate-800">{formatAuditActionLabel(item.accion).label}</span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {new Date(item.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                            </span>
                          </div>
                          <div className="text-slate-600 truncate">
                            {item.usuario_nombre || 'Sistema'} {item.valor_nuevo ? `→ ${item.valor_nuevo}` : ''}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h4 className="font-extrabold text-slate-900 flex items-center space-x-2">
                    <Activity className="w-4 h-4 text-sky-600" />
                    <span>Otras Acciones del Responsable ({data.actorRecentActions?.length || 0})</span>
                  </h4>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {(data.actorRecentActions || []).length === 0 ? (
                      <p className="text-slate-400 text-[11px] py-2">Sin otras acciones recientes registradas.</p>
                    ) : (
                      data.actorRecentActions.map((item: any) => (
                        <div key={item.id} className="p-2 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px]">
                          <div className="flex justify-between gap-2">
                            <span className="font-bold text-slate-800">
                              {formatAuditActionLabel(item.accion).label}{' '}
                              {item.ticket_codigo ? `• ${item.ticket_codigo}` : ''}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {new Date(item.fecha).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}
                            </span>
                          </div>
                          {item.valor_nuevo && <div className="text-slate-500 truncate">{item.valor_nuevo}</div>}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500">Auditoría inmutable OTIC • UNALM</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
