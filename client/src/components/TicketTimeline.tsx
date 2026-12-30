import React from 'react';
import { TicketStatus } from '../types';
import { CheckCircle2, Clock, AlertTriangle, Inbox, Wrench, ShieldCheck, Eye, ArrowRightLeft } from 'lucide-react';

export interface TimelineHandoff {
  id: number | string;
  detalles: string;
  usuario_nombre?: string;
  creado_en: string;
}

interface TicketTimelineProps {
  status: TicketStatus;
  fechaApertura: string;
  fechaPrimeraRespuesta?: string;
  fechaRevisionTecnico?: string | null;
  fechaResolucion?: string;
  fechaCierre?: string;
  handoffs?: TimelineHandoff[];
}

export const TicketTimeline: React.FC<TicketTimelineProps> = ({
  status,
  fechaApertura,
  fechaPrimeraRespuesta,
  fechaRevisionTecnico,
  fechaResolucion,
  fechaCierre,
  handoffs = [],
}) => {
  const isResolved = status === 'RESUELTO' || status === 'FUSIONADO';
  const hasAssigned = [
    'ASIGNADO',
    'EN_EJECUCION',
    'EVALUACION_INSPECCION',
    'ESPERA_MATERIALES',
    'ESPERA_MATERIALES_SOLICITANTE',
    'RESUELTO',
    'FUSIONADO',
  ].includes(status);
  const hasReviewed = Boolean(fechaRevisionTecnico) || isResolved;

  // Mapear los estados del sistema a 4 fases claras (incluye Revisión Técnica)
  const currentLevel = isResolved ? 4 : hasReviewed && hasAssigned ? 3 : hasAssigned ? 2 : 1;
  const isObservado = status === 'OBSERVADO';

  const formatFecha = (dStr?: string | null) => {
    if (!dStr) return null;
    try {
      const d = new Date(dStr);
      if (Number.isNaN(d.getTime())) return null;
      return d.toLocaleDateString('es-PE', {
        timeZone: 'America/Lima',
        day: 'numeric',
        month: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return null;
    }
  };

  const steps = [
    {
      level: 1,
      key: 'REPORTADO',
      title: '1. Reportado',
      subtitle: isObservado
        ? 'Observado / Aclaración'
        : currentLevel === 1
        ? 'Mesa de Ayuda'
        : 'Recibido Conforme',
      date: formatFecha(fechaApertura),
      colorScheme: {
        activeRing: 'ring-4 ring-amber-200 dark:ring-amber-900/60 shadow-lg shadow-amber-500/20',
        activeCircle: 'bg-amber-500 border-amber-500 text-white',
        completedCircle: 'bg-amber-500 border-amber-500 text-white shadow-xs',
        pendingCircle: 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400',
        activeText: 'text-amber-900 dark:text-amber-300 font-black',
        completedText: 'text-slate-900 dark:text-slate-200 font-bold',
        pendingText: 'text-slate-500 dark:text-slate-400 font-semibold',
        badgeActive: 'bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700',
        badgeCompleted: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 border-amber-200 dark:border-amber-800',
      },
    },
    {
      level: 2,
      key: 'ASIGNADO',
      title: '2. Asignado',
      subtitle: currentLevel === 2
        ? 'Notificado al Técnico'
        : currentLevel > 2
        ? 'Especialista Asignado'
        : 'Por Asignar',
      date: formatFecha(fechaPrimeraRespuesta),
      colorScheme: {
        activeRing: 'ring-4 ring-blue-200 dark:ring-blue-900/60 shadow-lg shadow-blue-500/20',
        activeCircle: 'bg-blue-600 border-blue-600 text-white',
        completedCircle: 'bg-blue-600 border-blue-600 text-white shadow-xs',
        pendingCircle: 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400',
        activeText: 'text-blue-900 dark:text-blue-300 font-black',
        completedText: 'text-slate-900 dark:text-slate-200 font-bold',
        pendingText: 'text-slate-500 dark:text-slate-400 font-semibold',
        badgeActive: 'bg-blue-100 dark:bg-blue-950/80 text-blue-900 dark:text-blue-300 border-blue-300 dark:border-blue-700',
        badgeCompleted: 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-400 border-blue-200 dark:border-blue-800',
      },
    },
    {
      level: 3,
      key: 'REVISION_TECNICO',
      title: '3. Revisado por Técnico',
      subtitle: isResolved
        ? 'Revisado & Atendido'
        : hasReviewed && hasAssigned
        ? 'Revisando Requerimiento'
        : hasAssigned
        ? 'Pendiente de Lectura'
        : 'En Espera',
      date: formatFecha(fechaRevisionTecnico || (isResolved ? fechaResolucion || fechaCierre : null)),
      colorScheme: {
        activeRing: 'ring-4 ring-indigo-200 dark:ring-indigo-900/60 shadow-lg shadow-indigo-500/20',
        activeCircle: 'bg-indigo-600 border-indigo-600 text-white',
        completedCircle: 'bg-indigo-600 border-indigo-600 text-white shadow-xs',
        pendingCircle: 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400',
        activeText: 'text-indigo-900 dark:text-indigo-300 font-black',
        completedText: 'text-slate-900 dark:text-slate-200 font-bold',
        pendingText: 'text-slate-500 dark:text-slate-400 font-semibold',
        badgeActive: 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-900 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700',
        badgeCompleted: 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
      },
    },
    {
      level: 4,
      key: 'RESUELTO',
      title: '4. Solución Aplicada',
      subtitle: isResolved ? 'Solución Concluida' : 'Pendiente de Solución',
      date: formatFecha(fechaResolucion || fechaCierre),
      colorScheme: {
        activeRing: 'ring-4 ring-emerald-200 dark:ring-emerald-900/60 shadow-lg shadow-emerald-500/20',
        activeCircle: 'bg-emerald-600 border-emerald-600 text-white',
        completedCircle: 'bg-emerald-600 border-emerald-600 text-white shadow-xs',
        pendingCircle: 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400',
        activeText: 'text-emerald-900 dark:text-emerald-300 font-black',
        completedText: 'text-emerald-900 dark:text-emerald-300 font-black',
        pendingText: 'text-slate-500 dark:text-slate-400 font-semibold',
        badgeActive: 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
        badgeCompleted: 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
      },
    },
  ];

  return (
    <div className="w-full py-3 space-y-4 select-none">
      {/* Etapas previas de intervención / pases con bitácora */}
      {handoffs.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-indigo-50/90 via-purple-50/60 to-sky-50/60 dark:from-indigo-950/40 dark:via-purple-950/25 dark:to-slate-900 border border-indigo-200/80 dark:border-indigo-800/70 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-black uppercase tracking-wider text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Intervenciones Previas &amp; Pases entre Especialistas ({handoffs.length})</span>
            </span>
          </div>
          <div className="space-y-2">
            {handoffs.map((h, idx) => (
              <div
                key={h.id}
                className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 p-2.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-indigo-100 dark:border-indigo-900/60 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-900/70 text-indigo-800 dark:text-indigo-200 text-[9.5px] font-black uppercase">
                      Etapa {idx + 1}
                    </span>
                    <span className="font-bold text-slate-800 dark:text-slate-100 text-[11px] leading-snug">
                      {h.detalles}
                    </span>
                  </div>
                </div>
                <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                  {formatFecha(h.creado_en) || ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="relative">
        {/* Línea conectora global */}
        <div className="hidden sm:block absolute top-5 left-[12.5%] right-[12.5%] h-1 bg-slate-200 dark:bg-slate-700 -translate-y-1/2 z-0 rounded-full" />
        {currentLevel >= 2 && (
          <div className="hidden sm:block absolute top-5 left-[12.5%] w-[25%] h-1.5 bg-gradient-to-r from-amber-500 to-blue-600 -translate-y-1/2 z-0 rounded-full" />
        )}
        {currentLevel >= 3 && (
          <div className="hidden sm:block absolute top-5 left-[37.5%] w-[25%] h-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 -translate-y-1/2 z-0 rounded-full" />
        )}
        {currentLevel >= 4 && (
          <div className="hidden sm:block absolute top-5 left-[62.5%] w-[25%] h-1.5 bg-gradient-to-r from-indigo-600 to-emerald-600 -translate-y-1/2 z-0 rounded-full" />
        )}

        {/* Los 4 Nodos de Fases */}
        <div className="grid grid-cols-2 sm:grid-cols-4 relative z-10 gap-x-2 gap-y-5 sm:gap-3">
          {steps.map((step) => {
            const isCompleted = step.level < currentLevel || (step.level === 4 && currentLevel === 4);
            const isCurrent = step.level === currentLevel && !(step.level === 4 && currentLevel === 4);
            const isDone = isCompleted || (step.level === 4 && currentLevel === 4);

            return (
              <div key={step.key} className="flex flex-col items-center text-center group">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
                    isDone
                      ? `${step.colorScheme.completedCircle} ${step.level === 4 ? step.colorScheme.activeRing : ''}`
                      : isCurrent
                      ? `${step.colorScheme.activeCircle} ${step.colorScheme.activeRing}`
                      : step.colorScheme.pendingCircle
                  }`}
                  title={`${step.title}: ${step.subtitle}`}
                >
                  {isDone ? (
                    step.level === 4 ? (
                      <ShieldCheck className="w-5 h-5 text-white" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 text-white" />
                    )
                  ) : isCurrent ? (
                    step.level === 1 ? (
                      isObservado ? (
                        <AlertTriangle className="w-5 h-5 text-white" />
                      ) : (
                        <Inbox className="w-5 h-5 text-white" />
                      )
                    ) : step.level === 2 ? (
                      <Wrench className="w-5 h-5 text-white" />
                    ) : step.level === 3 ? (
                      <Eye className="w-5 h-5 text-white" />
                    ) : (
                      <Clock className="w-5 h-5 text-white" />
                    )
                  ) : (
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                  )}
                </div>

                <span
                  className={`text-[11px] sm:text-xs font-black mt-2 leading-tight ${
                    isDone || isCurrent ? step.colorScheme.activeText : step.colorScheme.pendingText
                  }`}
                >
                  {step.title}
                </span>

                <span
                  className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[9.5px] sm:text-[10px] font-bold border transition-colors ${
                    isDone
                      ? step.colorScheme.badgeCompleted
                      : isCurrent
                      ? step.colorScheme.badgeActive
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {step.subtitle}
                </span>

                {step.date ? (
                  <span className="text-[10px] text-slate-600 dark:text-slate-400 font-mono mt-1 font-semibold tabular-nums">
                    {step.date}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500 dark:text-slate-500 italic mt-1">
                    Pendiente
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
