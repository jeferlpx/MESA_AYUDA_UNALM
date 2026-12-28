import React from 'react';
import { TicketStatus } from '../types';
import { CheckCircle2, Clock, AlertTriangle, Inbox, Wrench, ShieldCheck } from 'lucide-react';

interface TicketTimelineProps {
  status: TicketStatus;
  fechaApertura: string;
  fechaPrimeraRespuesta?: string;
  fechaResolucion?: string;
  fechaCierre?: string;
}

export const TicketTimeline: React.FC<TicketTimelineProps> = ({
  status,
  fechaApertura,
  fechaPrimeraRespuesta,
  fechaResolucion,
  fechaCierre,
}) => {
  // Mapear los estados del sistema a las 3 fases clave
  const getPhaseLevel = (st: TicketStatus): number => {
    switch (st) {
      case 'REPORTADO':
      case 'OBSERVADO':
        return 1;
      case 'ASIGNADO':
      case 'EN_EJECUCION':
      case 'EVALUACION_INSPECCION':
      case 'ESPERA_MATERIALES':
      case 'ESPERA_MATERIALES_SOLICITANTE':
        return 2;
      case 'RESUELTO':
      case 'FUSIONADO':
        return 3;
      default:
        return 1;
    }
  };

  const currentLevel = getPhaseLevel(status);
  const isObservado = status === 'OBSERVADO';

  const formatFecha = (dStr?: string) => {
    if (!dStr) return null;
    try {
      const d = new Date(dStr);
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
      title: '1. Reportado (Mesa de Ayuda)',
      subtitle: isObservado
        ? 'Observado / En Aclaración'
        : currentLevel === 1
        ? 'En Triaje & Recepción'
        : 'Reporte Recibido Conforme',
      date: formatFecha(fechaApertura),
      // Psicología del color: Ámbar / Naranja (Alerta inicial, recepción, atención de triaje)
      colorScheme: {
        activeRing: 'ring-4 ring-amber-200 dark:ring-amber-900/60 shadow-lg shadow-amber-500/20',
        activeCircle: 'bg-amber-500 border-amber-500 text-white',
        completedCircle: 'bg-amber-500 border-amber-500 text-white shadow-xs',
        pendingCircle: 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-400',
        activeText: 'text-amber-900 dark:text-amber-300 font-black',
        completedText: 'text-slate-800 dark:text-slate-200 font-bold',
        pendingText: 'text-slate-400 dark:text-slate-500 font-medium',
        badgeActive: 'bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700',
        badgeCompleted: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 border-amber-200 dark:border-amber-800',
      },
    },
    {
      level: 2,
      key: 'ASIGNADO',
      title: '2. Asignado a Técnico',
      subtitle: currentLevel === 2
        ? 'En Atención Técnica Activa'
        : currentLevel > 2
        ? 'Atención Técnica Realizada'
        : 'Pendiente de Asignación',
      date: formatFecha(fechaPrimeraRespuesta),
      // Psicología del color: Azul Tecnológico / Confianza (Diagnóstico, enfoque técnico, trabajo en curso)
      colorScheme: {
        activeRing: 'ring-4 ring-blue-200 dark:ring-blue-900/60 shadow-lg shadow-blue-500/20',
        activeCircle: 'bg-blue-600 border-blue-600 text-white',
        completedCircle: 'bg-blue-600 border-blue-600 text-white shadow-xs',
        pendingCircle: 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-400',
        activeText: 'text-blue-900 dark:text-blue-300 font-black',
        completedText: 'text-slate-800 dark:text-slate-200 font-bold',
        pendingText: 'text-slate-400 dark:text-slate-500 font-medium',
        badgeActive: 'bg-blue-100 dark:bg-blue-950/80 text-blue-900 dark:text-blue-300 border-blue-300 dark:border-blue-700',
        badgeCompleted: 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-400 border-blue-200 dark:border-blue-800',
      },
    },
    {
      level: 3,
      key: 'RESUELTO',
      title: '3. Solución Técnica Aplicada',
      subtitle: currentLevel >= 3
        ? 'Solución Concluida & Conforme'
        : 'Pendiente de Solución',
      date: formatFecha(fechaResolucion || fechaCierre),
      // Psicología del color: Verde Esmeralda (Éxito, conformidad, satisfacción y solución completa)
      colorScheme: {
        activeRing: 'ring-4 ring-emerald-200 dark:ring-emerald-900/60 shadow-lg shadow-emerald-500/20',
        activeCircle: 'bg-emerald-600 border-emerald-600 text-white',
        completedCircle: 'bg-emerald-600 border-emerald-600 text-white shadow-xs',
        pendingCircle: 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-400',
        activeText: 'text-emerald-900 dark:text-emerald-300 font-black',
        completedText: 'text-emerald-900 dark:text-emerald-300 font-black',
        pendingText: 'text-slate-400 dark:text-slate-500 font-medium',
        badgeActive: 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
        badgeCompleted: 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
      },
    },
  ];

  return (
    <div className="w-full py-4 select-none">
      {/* Contenedor relativo para la barra de progreso de conexión */}
      <div className="relative">
        {/* Línea de fondo entre el paso 1 y 2 (16% a 50%) */}
        <div className="absolute top-5 left-[16%] right-[50%] h-1 bg-slate-200 dark:bg-slate-700 -translate-y-1/2 z-0" />
        {currentLevel >= 2 && (
          <div className="absolute top-5 left-[16%] right-[50%] h-1.5 bg-gradient-to-r from-amber-500 to-blue-600 -translate-y-1/2 z-0 rounded-full shadow-xs animate-in fade-in" />
        )}

        {/* Línea de fondo entre el paso 2 y 3 (50% a 84%) */}
        <div className="absolute top-5 left-[50%] right-[16%] h-1 bg-slate-200 dark:bg-slate-700 -translate-y-1/2 z-0" />
        {currentLevel >= 3 && (
          <div className="absolute top-5 left-[50%] right-[16%] h-1.5 bg-gradient-to-r from-blue-600 to-emerald-600 -translate-y-1/2 z-0 rounded-full shadow-xs animate-in fade-in" />
        )}

        {/* Los 3 Nodos de Fases */}
        <div className="grid grid-cols-3 relative z-10 gap-2 sm:gap-4">
          {steps.map((step) => {
            const isCompleted = step.level < currentLevel || (step.level === 3 && currentLevel === 3);
            const isCurrent = step.level === currentLevel && !(step.level === 3 && currentLevel === 3);
            const isDone = isCompleted || (step.level === 3 && currentLevel === 3);
            const isPending = step.level > currentLevel;

            return (
              <div
                key={step.key}
                className="flex flex-col items-center text-center group"
              >
                {/* Círculo de la fase con psicología de color */}
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
                    isDone
                      ? `${step.colorScheme.completedCircle} ${step.level === 3 ? step.colorScheme.activeRing : ''}`
                      : isCurrent
                      ? `${step.colorScheme.activeCircle} ${step.colorScheme.activeRing} animate-pulse`
                      : step.colorScheme.pendingCircle
                  }`}
                  title={`${step.title}: ${step.subtitle}`}
                >
                  {isDone ? (
                    step.level === 3 ? (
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
                    ) : (
                      <Clock className="w-5 h-5 text-white" />
                    )
                  ) : (
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                  )}
                </div>

                {/* Título de la Fase */}
                <span
                  className={`text-xs font-black mt-2 leading-tight ${
                    isDone || isCurrent
                      ? step.colorScheme.activeText
                      : step.colorScheme.pendingText
                  }`}
                >
                  {step.title}
                </span>

                {/* Subtítulo / Píldora con el significado psicológico */}
                <span
                  className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                    isDone
                      ? step.colorScheme.badgeCompleted
                      : isCurrent
                      ? step.colorScheme.badgeActive
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {step.subtitle}
                </span>

                {/* Fecha y Hora de la Fase */}
                {step.date ? (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-1 font-semibold">
                    {step.date}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 dark:text-slate-600 italic mt-1">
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
