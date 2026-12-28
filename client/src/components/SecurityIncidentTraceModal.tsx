import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ShieldAlert,
  ShieldCheck,
  User,
  Globe,
  Monitor,
  Clock,
  Unlock,
  AlertTriangle,
  Activity,
  FileText,
  CheckCircle2,
  Loader2,
  Network,
  Fingerprint,
} from 'lucide-react';
import { api } from '../services/api';

interface SecurityIncidentTraceModalProps {
  isOpen: boolean;
  onClose: () => void;
  query: { clave?: string; email?: string; ip?: string } | null;
  onUnlocked: () => void;
}

const RISK_BADGES: Record<string, { label: string; cls: string }> = {
  CRITICO: { label: 'Riesgo Crítico', cls: 'bg-rose-600 text-white border-rose-700' },
  ALTO: { label: 'Riesgo Alto', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
  MEDIO: { label: 'Observación Media', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  BAJO: { label: 'Riesgo Bajo', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
};

export function formatAlertTypeLabel(tipo?: string): { label: string; cls: string } {
  if (!tipo) return { label: 'Evento', cls: 'bg-slate-100 text-slate-700 border-slate-300' };
  if (tipo === 'INTENTO_FALLIDO_OBSERVACION') {
    return { label: 'Intento Fallido', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (tipo === 'INTENTO_CUENTA_BLOQUEADA') {
    return { label: 'Intento con Bloqueo Activo', cls: 'bg-orange-100 text-orange-800 border-orange-300' };
  }
  if (tipo === 'FUERZA_BRUTA_IP') {
    return { label: 'Bloqueo IP (Fuerza Bruta)', cls: 'bg-rose-100 text-rose-900 border-rose-300' };
  }
  if (tipo.startsWith('BLOQUEO_PROGRESIVO_')) {
    const mins = tipo.replace('BLOQUEO_PROGRESIVO_', '').replace('M', ' min');
    return { label: `Bloqueo Cuenta (${mins})`, cls: 'bg-rose-100 text-rose-800 border-rose-300' };
  }
  return { label: tipo, cls: 'bg-slate-100 text-slate-700 border-slate-300' };
}

export const SecurityIncidentTraceModal: React.FC<SecurityIncidentTraceModalProps> = ({
  isOpen,
  onClose,
  query,
  onUnlocked,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trace, setTrace] = useState<any>(null);
  const [unlockingKey, setUnlockingKey] = useState<string | null>(null);

  const loadTrace = async () => {
    if (!query) return;
    try {
      setLoading(true);
      setError(null);
      const res = await api.getSecurityIncidentTrace(query);
      if (res.success) {
        setTrace(res.data);
      } else {
        setError(res.message || 'No se pudo obtener la trazabilidad del incidente');
      }
    } catch (err: any) {
      setError(err?.message || 'Error al analizar el incidente de seguridad');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && query) {
      loadTrace();
    } else if (!isOpen) {
      setTrace(null);
      setError(null);
    }
  }, [isOpen, query?.clave, query?.email, query?.ip]);

  const handleUnlock = async (clave: string) => {
    try {
      setUnlockingKey(clave);
      const res = await api.unlockSecurityKey(clave);
      if (res.success) {
        await loadTrace();
        onUnlocked();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setUnlockingKey(null);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const riskBadge = RISK_BADGES[trace?.diagnosis?.nivelRiesgo || 'BAJO'] || RISK_BADGES.BAJO;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-rose-500/20 border border-rose-400/30 text-rose-300 shrink-0">
              <Fingerprint className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold tracking-tight truncate">
                  Análisis y Trazabilidad de Seguridad:{' '}
                  <span className="font-mono text-emerald-300">
                    {trace?.identificadorPrincipal?.cleanValue ||
                      query?.email ||
                      query?.ip ||
                      query?.clave ||
                      '...'}
                  </span>
                </h3>
                {trace && (
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${riskBadge.cls}`}>
                    {riskBadge.label}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {trace?.identificadorPrincipal?.etiqueta || 'Analizando origen, usuario involucrado e historial...'}
                {trace?.redInfo?.ip && trace.redInfo.ip !== '-' ? ` • IP: ${trace.redInfo.ip} (${trace.redInfo.label})` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            title="Cerrar análisis"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contenido scrollable */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs flex-1">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-slate-500 space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-unalm-600" />
              <p className="font-semibold">Rastreando cuentas, IPs y actividad del involucrado...</p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
              {error}
            </div>
          ) : trace ? (
            <>
              {/* Diagnóstico Claro en Lenguaje Humano */}
              <div
                className={`p-4 rounded-2xl border space-y-2.5 ${
                  trace.diagnosis?.nivelRiesgo === 'CRITICO' || trace.diagnosis?.nivelRiesgo === 'ALTO'
                    ? 'bg-rose-50/80 border-rose-200'
                    : trace.diagnosis?.nivelRiesgo === 'MEDIO'
                      ? 'bg-amber-50/80 border-amber-200'
                      : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center space-x-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <h4 className="font-extrabold text-slate-900 text-sm">Diagnóstico e Interpretación del Incidente</h4>
                </div>
                <p className="text-slate-700 leading-relaxed font-medium">
                  {trace.diagnosis?.resumen || 'Sin observaciones adicionales registradas para este identificador.'}
                </p>
                {Array.isArray(trace.diagnosis?.accionesRecomendadas) && trace.diagnosis.accionesRecomendadas.length > 0 && (
                  <div className="pt-1 border-t border-slate-200/80">
                    <span className="text-[11px] font-extrabold text-slate-700 uppercase block mb-1">
                      Acciones recomendadas:
                    </span>
                    <ul className="space-y-1 text-slate-700 list-disc pl-4">
                      {trace.diagnosis.accionesRecomendadas.map((acc: string, idx: number) => (
                        <li key={idx}>{acc}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Involucrado + Estado Técnico de Red y Contadores */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Tarjeta Usuario / Involucrado */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h4 className="font-extrabold text-slate-900 flex items-center space-x-2">
                      <User className="w-4 h-4 text-unalm-600" />
                      <span>Usuario / Persona Vinculada</span>
                    </h4>
                    {trace.matchedUser ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        {trace.matchedUser.source === 'SOLICITUD_AD' ? 'Encontrado en Solicitud AD' : 'Usuario Registrado'}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                        Sin coincidencia directa
                      </span>
                    )}
                  </div>

                  {trace.matchedUser ? (
                    <div className="space-y-1.5 text-slate-700">
                      <div className="font-extrabold text-sm text-slate-900">
                        {trace.matchedUser.nombreCompleto}
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                        <div>
                          <span className="text-slate-400 block">Correo:</span>
                          <span className="font-mono font-semibold text-slate-800 break-all">{trace.matchedUser.email}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Usuario A.D. / DNI:</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {trace.matchedUser.adUsername || trace.matchedUser.dni || '—'}
                          </span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-400 block">Dependencia / Facultad:</span>
                          <span className="font-semibold text-slate-800">{trace.matchedUser.facultadDependencia}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Rol / Cargo:</span>
                          <span className="font-semibold text-slate-800">
                            {trace.matchedUser.rolNombre || trace.matchedUser.cargo || '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Estado Cuenta:</span>
                          <span className="font-bold text-slate-800">{trace.matchedUser.estado || '—'}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-slate-600 space-y-1.5 py-2">
                      <p className="font-semibold text-slate-800">
                        El identificador ingresado (<span className="font-mono">{trace.query?.email || trace.identificadorPrincipal?.cleanValue}</span>) no coincide con ninguna cuenta en la BD.
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Revisa la sección de <strong>Correlación desde la misma IP</strong> abajo para ver si desde esa misma PC alguien inició sesión o probó otro usuario institucional.
                      </p>
                    </div>
                  )}
                </div>

                {/* Tarjeta Origen de Red, Equipo y Bloqueos Activos */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h4 className="font-extrabold text-slate-900 flex items-center space-x-2">
                      <Globe className="w-4 h-4 text-indigo-600" />
                      <span>Origen de Red, Dispositivo & Bloqueos</span>
                    </h4>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        trace.redInfo?.scope === 'RED_INTERNA_UNALM'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : trace.redInfo?.scope === 'RED_EXTERNA'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {trace.redInfo?.label || 'Desconocida'}
                    </span>
                  </div>

                  <div className="space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 flex items-center space-x-1">
                        <Network className="w-3.5 h-3.5" />
                        <span>IP de origen:</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">{trace.redInfo?.ip || '-'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 flex items-center space-x-1">
                        <Monitor className="w-3.5 h-3.5" />
                        <span>Dispositivo / Navegador:</span>
                      </span>
                      <span className="font-semibold text-slate-800">{trace.dispositivoResumen}</span>
                    </div>
                    {trace.ultimoMotivo && (
                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
                        <span className="font-bold text-slate-900">Último motivo detectado: </span>
                        {trace.ultimoMotivo}
                      </div>
                    )}
                  </div>

                  {/* Contadores vinculados (EMAIL + IP) */}
                  {Array.isArray(trace.companionLocks) && trace.companionLocks.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <span className="text-[10px] font-extrabold text-slate-500 uppercase">
                        Reglas activas relacionadas (Cuenta e IP):
                      </span>
                      {trace.companionLocks.map((cl: any) => {
                        const isBlocked = Number(cl.remaining_sec) > 0;
                        return (
                          <div
                            key={cl.clave}
                            className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800 truncate">
                                {cl.tipo === 'IP' ? `IP ${cl.identificador_limpio}` : `Cuenta "${cl.identificador_limpio}"`}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {cl.intentos_fallidos} / {cl.umbral_bloqueo} fallos •{' '}
                                {isBlocked
                                  ? `Bloqueado (~${Math.ceil(Number(cl.remaining_sec) / 60)} min)`
                                  : cl.intentos_fallidos > 0
                                    ? 'En observación'
                                    : 'Limpio'}
                              </div>
                            </div>
                            {(isBlocked || Number(cl.intentos_fallidos) > 0) && (
                              <button
                                type="button"
                                disabled={unlockingKey === cl.clave}
                                onClick={() => handleUnlock(cl.clave)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                <Unlock className="w-3 h-3" />
                                <span>{isBlocked ? 'Desbloquear' : 'Limpiar'}</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Correlación Cruzada (Otras cuentas desde esta IP + Actividad del sistema desde esta IP) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                  <h4 className="font-extrabold text-slate-900 flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Cuentas probadas desde esta IP ({trace.redInfo?.ip || '-'})</span>
                  </h4>
                  {(!trace.correlatedAccountsFromIp || trace.correlatedAccountsFromIp.length === 0) ? (
                    <p className="text-slate-400 text-[11px] py-2">Sin otras cuentas registradas desde esta IP.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {trace.correlatedAccountsFromIp.map((c: any) => (
                        <div
                          key={c.account}
                          className="p-2 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900 truncate">
                              {c.account}{' '}
                              <span className="font-sans text-[10px] font-semibold text-slate-500">
                                ({c.subtipo_etiqueta})
                              </span>
                            </div>
                            {c.usuario_vinculado ? (
                              <div className="text-[10px] text-emerald-700 font-semibold truncate">
                                → {c.usuario_vinculado.nombreCompleto} ({c.usuario_vinculado.facultadDependencia})
                              </div>
                            ) : (
                              <div className="text-[10px] text-slate-400">No registrado en usuarios</div>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">
                              {c.intentos} fallos
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                  <h4 className="font-extrabold text-slate-900 flex items-center space-x-2">
                    <Activity className="w-4 h-4 text-emerald-600" />
                    <span>Rastreo en Auditoría / Tickets Relacionados</span>
                  </h4>
                  {trace.auditActivityFromIp?.length > 0 ? (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">
                        Actividad legítima detectada desde la IP {trace.redInfo?.ip}:
                      </span>
                      {trace.auditActivityFromIp.map((log: any) => (
                        <div key={log.id} className="p-2 rounded-xl bg-emerald-50/60 border border-emerald-200 text-[11px]">
                          <div className="font-bold text-slate-900">
                            {log.nombres ? `${log.nombres} ${log.apellidos} (${log.email})` : 'Sistema'}
                          </div>
                          <div className="text-slate-600 flex items-center justify-between mt-0.5">
                            <span>{log.accion}</span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {new Date(log.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : trace.recentUserTickets?.length > 0 || trace.recentUserAuditLogs?.length > 0 ? (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">
                        Últimos tickets / acciones del usuario vinculado:
                      </span>
                      {trace.recentUserTickets.map((t: any) => (
                        <div key={t.id} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] flex justify-between">
                          <span className="font-bold text-unalm-700">{t.codigo_correlativo}</span>
                          <span className="truncate mx-2 text-slate-700">{t.titulo}</span>
                          <span className="font-semibold text-slate-500 shrink-0">{t.estado}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-400 text-[11px] py-2">
                      No hay registros previos en auditoría asociados directamente a esta IP o cuenta.
                    </p>
                  )}

                  {trace.correlatedIpsForAccount?.length > 1 && (
                    <div className="pt-2 border-t border-slate-100">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        IPs distintas que intentaron esta cuenta ({trace.correlatedIpsForAccount.length}):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {trace.correlatedIpsForAccount.map((item: any) => (
                          <span
                            key={item.ip}
                            className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 font-mono text-[10px] text-slate-700"
                          >
                            {item.ip} ({item.eventos})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Línea de Tiempo de Eventos */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <h4 className="font-extrabold text-slate-900 flex items-center space-x-2">
                  <Clock className="w-4 h-4 text-slate-600" />
                  <span>Línea de Tiempo de Intentos y Alertas ({trace.timeline?.length || 0})</span>
                </h4>

                {!trace.timeline || trace.timeline.length === 0 ? (
                  <p className="text-slate-400 text-[11px] py-3 text-center">
                    No había alertas históricas detalladas previas para este caso (las nuevas fallas ya quedan registradas minuto a minuto).
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {trace.timeline.map((ev: any) => {
                      const badge = formatAlertTypeLabel(ev.tipo_alerta);
                      return (
                        <div
                          key={ev.id}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${badge.cls}`}>
                                {badge.label}
                              </span>
                              <span className="font-mono font-bold text-slate-800">{ev.email_intentado || '-'}</span>
                              <span className="text-slate-400">desde</span>
                              <span className="font-mono text-slate-700">{ev.ip_origen || '-'}</span>
                              <span className="text-[10px] text-slate-500">({ev.dispositivo_resumen})</span>
                            </div>
                            <p className="text-[11px] text-slate-600">{ev.detalles}</p>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 shrink-0 text-right">
                            {new Date(ev.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Pie */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500 flex items-center space-x-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Trazabilidad automática OTIC • Correlación IP + Cuenta + Auditoría</span>
          </span>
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
