import React, { useState, useEffect } from 'react';
import { api, getAssetUrl } from '../services/api';
import { Modal } from './Modal';
import { StatusBadge, UrgencyBadge, ComplexityBadge } from './Badge';
import { useAuth } from '../context/AuthContext';
import {
  Star,
  UserCheck,
  CheckCircle2,
  Calendar,
  MessageSquare,
  Award,
  Mail,
  Building,
  Phone,
  ShieldCheck,
  Clock,
  Layers,
} from 'lucide-react';

interface TechnicianProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  technicianId: number | null;
}

export const TechnicianProfileModal: React.FC<TechnicianProfileModalProps> = ({
  isOpen,
  onClose,
  technicianId,
}) => {
  const { user } = useAuth();
  const isAdminOrSupervisor = user?.rol === 'ADMIN' || user?.rol === 'SUPERVISOR';
  const isTechnician = Boolean(user?.rol && ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG'].includes(user.rol));

  const [loading, setLoading] = useState<boolean>(true);
  const [data, setData] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'feedbacks' | 'history'>(
    isTechnician ? 'history' : 'feedbacks'
  );

  useEffect(() => {
    if (isOpen && technicianId) {
      if (isTechnician) setActiveTab('history');
      setLoading(true);
      api
        .getTechnicianHistory(technicianId)
        .then((res) => {
          if (res.success) {
            setData(res.data);
          }
        })
        .catch((err) => {
          console.error(err);
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setData(null);
    }
  }, [isOpen, technicianId]);

  if (!isOpen || !technicianId) return null;

  const tech = data?.technician;
  const history: any[] = data?.history || [];
  const feedbacks = history.filter((h) => h.encuesta_puntuacion && h.encuesta_puntuacion > 0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Perfil del Especialista OTIC & Récord de Atención"
      maxWidth="3xl"
    >
      {loading ? (
        <div className="py-12 text-center text-slate-500 dark:text-slate-400 space-y-3">
          <div className="w-8 h-8 border-[3px] border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold">Cargando récord del especialista...</p>
        </div>
      ) : !tech ? (
        <div className="py-8 text-center text-slate-500 dark:text-slate-400 text-xs">
          No se encontró información del especialista.
        </div>
      ) : (
        <div className="space-y-5 animate-soft-fade-up">
          {/* Header Card */}
          <div className="bg-gradient-to-br from-[#003d1f] via-[#065f46] to-slate-900 dark:from-slate-950 dark:via-emerald-950/70 dark:to-slate-900 rounded-3xl p-5 sm:p-6 text-white shadow-lg border border-emerald-400/20 dark:border-slate-800 relative overflow-hidden">
            <div className="absolute -top-14 -right-14 w-56 h-56 rounded-full bg-emerald-400/15 blur-3xl pointer-events-none" />
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 relative z-10">
              {/* Avatar Circle */}
              <div className="relative shrink-0">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-slate-800 border-2 border-amber-300 p-0.5 shadow-xl flex items-center justify-center overflow-hidden">
                  {tech.fotoPerfil ? (
                    <img
                      src={getAssetUrl(tech.fotoPerfil)}
                      alt={tech.nombres}
                      className="w-full h-full object-cover rounded-full"
                    />
                  ) : (
                    <span className="text-2xl sm:text-3xl font-black text-amber-300">
                      {tech.nombres.charAt(0)}
                      {tech.apellidos.charAt(0)}
                    </span>
                  )}
                </div>
                <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-white p-1.5 rounded-full border-2 border-slate-900 shadow-sm" title="Especialista Verificado OTIC">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Info & Badges */}
              <div className="text-center sm:text-left space-y-2 flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-slate-950 uppercase tracking-wider shadow-2xs">
                    {tech.rolNombre || 'Técnico Especialista OTIC'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/15 border border-white/20 text-emerald-50">
                    UNALM
                  </span>
                </div>

                <h3 className="text-xl sm:text-2xl font-black tracking-tight leading-tight">
                  {tech.nombres} {tech.apellidos}
                </h3>

                <p className="text-xs text-emerald-50/85 dark:text-slate-300 flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-emerald-300" />
                    <span>{tech.facultadDependencia || 'OTIC'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-emerald-300" />
                    <span>{tech.email}</span>
                  </span>
                </p>

                {/* Metrics Banner */}
                <div className="pt-1.5 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  {!isTechnician && (
                    <div className="flex items-center gap-2 bg-black/25 backdrop-blur-xs px-3.5 py-1.5 rounded-2xl border border-white/15">
                      <span className="text-lg font-black text-amber-300 tabular-nums">
                        {Number(tech.promedioCalificacion).toFixed(1)}
                      </span>
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-3.5 h-3.5 ${
                              star <= Math.round(tech.promedioCalificacion)
                                ? 'text-amber-300 fill-amber-300'
                                : 'text-white/25'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[11px] text-emerald-100/80 font-semibold tabular-nums">
                        ({tech.totalCalificaciones})
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 bg-black/25 backdrop-blur-xs px-3.5 py-1.5 rounded-2xl border border-white/15 text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                    <span className="font-bold text-white tabular-nums">
                      {tech.totalResueltos} tickets resueltos
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Segmented Navigation Tabs */}
          <div className="flex items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 w-fit">
            {!isTechnician && (
              <button
                type="button"
                onClick={() => setActiveTab('feedbacks')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all duration-150 flex items-center gap-2 cursor-pointer ${
                  activeTab === 'feedbacks'
                    ? 'bg-white dark:bg-unalm-600 text-unalm-700 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-emerald-500/40'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/70'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Reseñas ({feedbacks.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all duration-150 flex items-center gap-2 cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-white dark:bg-unalm-600 text-unalm-700 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-emerald-500/40'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/70'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Historial ({history.length})</span>
            </button>
          </div>

          {/* Tab 1: Reseñas & Comentarios */}
          {activeTab === 'feedbacks' && (
            <div key="feedbacks" className="space-y-3 max-h-96 overflow-y-auto pr-1 animate-tab-panel">
              {feedbacks.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-xs bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
                  <Star className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p>Este especialista aún no cuenta con reseñas registradas.</p>
                </div>
              ) : (
                feedbacks.map((f) => (
                  <div
                    key={f.id}
                    className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs space-y-2 hover:border-amber-300 dark:hover:border-amber-700/70 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= f.encuesta_puntuacion
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-slate-200 dark:text-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-black text-slate-800 dark:text-white tabular-nums">
                          {f.encuesta_puntuacion}.0 / 5.0
                        </span>
                      </div>

                      <span className="text-[11px] text-slate-400 font-medium tabular-nums">
                        {f.fecha_encuesta ? new Date(f.fecha_encuesta).toLocaleDateString('es-PE') : ''}
                      </span>
                    </div>

                    {f.encuesta_comentario ? (
                      <p className="text-xs text-slate-700 dark:text-slate-200 italic bg-amber-50/60 dark:bg-amber-950/30 p-2.5 rounded-xl border border-amber-100 dark:border-amber-800/60">
                        "{f.encuesta_comentario}"
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic">
                        Calificación sin comentario adicional.
                      </p>
                    )}

                    <div className="pt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
                      <span className="font-bold text-slate-800 dark:text-slate-100 truncate max-w-sm">
                        {f.codigo_correlativo}: {f.titulo}
                      </span>
                      <span className="text-slate-400 font-mono text-[10px]">
                        {f.categoria_nombre}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 2: Historial */}
          {activeTab === 'history' && (
            <div key="history" className="space-y-3 max-h-96 overflow-y-auto pr-1 animate-tab-panel">
              {history.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-xs bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
                  <Layers className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p>No se registran atenciones asignadas para este técnico.</p>
                </div>
              ) : (
                history.map((t) => (
                  <div
                    key={t.id}
                    className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-l-4 border-l-emerald-500 rounded-2xl shadow-xs space-y-2 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-unalm-700 dark:text-emerald-300 bg-unalm-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-lg border border-unalm-200 dark:border-emerald-800">
                          {t.codigo_correlativo}
                        </span>
                        <StatusBadge status={t.estado} />
                        <UrgencyBadge urgency={t.urgencia} />
                      </div>

                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {new Date(t.fecha_apertura).toLocaleDateString('es-PE')}
                      </span>
                    </div>

                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{t.titulo}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.categoria_nombre}</p>
                    </div>

                    {isAdminOrSupervisor && (
                      <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-1.5 mt-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                          <span>
                            <strong>Solicitante:</strong> {t.solicitante_nombre} ({t.solicitante_dependencia})
                          </span>
                          <ComplexityBadge complexity={t.complejidad || 'BAJA'} />
                        </div>
                        {t.solucion_detalle && (
                          <p className="text-[11px] text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70">
                            <strong>Solución técnica:</strong> {t.solucion_detalle}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* Footer close */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
