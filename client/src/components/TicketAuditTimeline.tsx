import React, { useMemo } from 'react';
import {
  FileText,
  Paperclip,
  UserCheck,
  Eye,
  ArrowRightLeft,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  MessageSquare,
  GitMerge,
  Clock,
  ArrowRight,
  Inbox,
  History,
} from 'lucide-react';
import { TicketHistorial } from '../types';

interface TicketAuditTimelineProps {
  historial: TicketHistorial[];
  fallbackSolution?: string;
}

const formatShortDateTime = (dStr: string) => {
  try {
    const d = new Date(dStr);
    if (Number.isNaN(d.getTime())) return dStr;
    const datePart = d.toLocaleDateString('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: 'short',
    });
    const timePart = d.toLocaleTimeString('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart.replace('.', '')} • ${timePart}`;
  } catch {
    return dStr;
  }
};

const formatElapsed = (prevMs: number, currMs: number): string | null => {
  const diffMin = Math.round((currMs - prevMs) / 60000);
  if (diffMin < 1) return null;
  if (diffMin < 60) return `+${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) return mins > 0 ? `+${hours} h ${mins} min` : `+${hours} h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `+${days} d ${remHours} h` : `+${days} d`;
};

const getEventPriority = (ev: TicketHistorial): number => {
  const title = (ev.evento || '').toLowerCase();
  const accion = (ev.accion || '').toUpperCase();
  if (accion === 'CREACION_TICKET' || title.includes('creación')) return 0;
  if (accion === 'ADJUNTAR_ARCHIVO' || title.includes('archivo')) return 1;
  return 2;
};

export const TicketAuditTimeline: React.FC<TicketAuditTimelineProps> = ({
  historial,
  fallbackSolution,
}) => {
  const orderedEvents = useMemo(() => {
    const copy = [...historial];
    copy.sort((a, b) => {
      const ta = new Date(a.creado_en).getTime() || 0;
      const tb = new Date(b.creado_en).getTime() || 0;
      if (Math.abs(ta - tb) <= 2000) {
        const pa = getEventPriority(a);
        const pb = getEventPriority(b);
        if (pa !== pb) return pa - pb;
      }
      if (ta !== tb) return ta - tb;
      return (a.id || 0) - (b.id || 0);
    });
    return copy;
  }, [historial]);

  return (
    <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors duration-200 space-y-4 relative overflow-hidden">
      <div className="absolute top-0 left-0 right-0 h-1 bg-violet-600 dark:bg-violet-500" />

      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
        <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center space-x-2.5">
          <span className="w-7 h-7 rounded-lg bg-violet-600 dark:bg-violet-500/20 text-white dark:text-violet-300 flex items-center justify-center shrink-0">
            <History className="w-4 h-4" />
          </span>
          <span>Trazabilidad &amp; Línea de Vida</span>
        </h3>
        {orderedEvents.length > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10.5px] font-bold tabular-nums">
            {orderedEvents.length} paso{orderedEvents.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {orderedEvents.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 italic py-3 text-center">
          Apertura inicial del requerimiento registrada en el sistema.
        </p>
      ) : (
        <ol className="relative space-y-3 before:absolute before:top-3 before:bottom-3 before:left-[13px] before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
          {orderedEvents.map((ev, index) => {
            const rawTitle = ev.evento || 'Actualización';
            const lowerTitle = rawTitle.toLowerCase();
            const rawDetails = (ev.detalles || ev.valor_nuevo || '').trim();
            const accion = (ev.accion || '').toUpperCase();

            const prevMs = index > 0 ? new Date(orderedEvents[index - 1].creado_en).getTime() : 0;
            const currMs = new Date(ev.creado_en).getTime();
            const elapsed = index > 0 && prevMs && currMs ? formatElapsed(prevMs, currMs) : null;

            const isCreation = accion === 'CREACION_TICKET' || lowerTitle.includes('creación');
            const isAttachment = accion === 'ADJUNTAR_ARCHIVO' || lowerTitle.includes('archivo');
            const isAssign = accion === 'ASIGNACION_TECNICO' || lowerTitle.includes('asignación');
            const isReview = accion === 'REVISION_TECNICO' || lowerTitle.includes('revisión técnica');
            const isReopen = accion === 'REAPERTURA_TICKET' || lowerTitle.includes('reapertura');
            const isResolution =
              lowerTitle.includes('resolución') ||
              rawDetails.startsWith('RESUELTO') ||
              (ev.valor_nuevo || '').includes('RESUELTO');
            const isHandoff =
              accion === 'DERIVACION_TICKET' ||
              lowerTitle.includes('pase') ||
              lowerTitle.includes('derivación') ||
              rawDetails.includes('Bitácora:');
            const isObservation = lowerTitle.includes('observación') || rawDetails.includes('[OBSERVACIÓN');
            const isMerge = lowerTitle.includes('fusión') || lowerTitle.includes('unificación') || lowerTitle.includes('anidado');
            const isComment = lowerTitle.includes('comentario') || lowerTitle.includes('mensaje');

            // Defaults
            let nodeBg = 'bg-slate-600 dark:bg-slate-500';
            let cardClass = 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80';
            let badgeClass = 'bg-slate-200/80 dark:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600';
            let badgeLabel = 'Evento';
            let title = rawTitle;
            let actorLabel = 'Por';
            let Icon = Clock;
            let body: React.ReactNode = rawDetails ? (
              <p className="text-[11.5px] text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                {rawDetails}
              </p>
            ) : null;

            if (isCreation) {
              nodeBg = 'bg-emerald-600';
              cardClass = 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/60';
              badgeClass = 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700';
              badgeLabel = 'Inicio';
              title = 'Requerimiento registrado';
              actorLabel = 'Solicitante';
              Icon = FileText;

              const match = rawDetails.match(/^([A-Z]+-\d{4}-\d+)\s*\((.+)\)$/);
              body = match ? (
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                  <span className="font-mono font-extrabold text-emerald-900 dark:text-emerald-200 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                    {match[1]}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200 font-medium">{match[2]}</span>
                </div>
              ) : body;
            } else if (isAttachment) {
              nodeBg = 'bg-slate-500';
              cardClass = 'bg-slate-50/90 dark:bg-slate-800/45 border-slate-200 dark:border-slate-700/80';
              badgeClass = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600';
              badgeLabel = 'Adjunto';
              title = rawDetails.toLowerCase().startsWith('archivo inicial:')
                ? 'Se adjuntó evidencia inicial'
                : 'Se adjuntó un archivo';
              Icon = Paperclip;

              const fileName = rawDetails.replace(/^archivo inicial:\s*/i, '').trim();
              body = (
                <div
                  className="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                  title={fileName}
                >
                  <Paperclip className="w-3 h-3 text-slate-500 shrink-0" />
                  <span className="truncate">{fileName}</span>
                </div>
              );
            } else if (isAssign) {
              nodeBg = 'bg-blue-600';
              cardClass = 'bg-blue-50/60 dark:bg-blue-950/25 border-blue-200 dark:border-blue-800/60';
              badgeClass = 'bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 border-blue-300 dark:border-blue-700';
              badgeLabel = 'Asignado';
              title = 'Asignado a especialista';
              actorLabel = 'Asignado por';
              Icon = UserCheck;

              const assignMatch = rawDetails.match(/Asignado al Especialista\s+([^|]+?)(?:\s*\|\s*Complejidad:\s*(\S+))?$/i);
              if (assignMatch) {
                const techName = assignMatch[1].trim();
                const comp = assignMatch[2]?.trim();
                body = (
                  <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                    <span className="text-slate-600 dark:text-slate-400">Para:</span>
                    <span className="font-bold text-slate-900 dark:text-white">{techName}</span>
                    {comp && (
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-[10px] font-extrabold text-blue-800 dark:text-blue-300 uppercase">
                        Complejidad {comp}
                      </span>
                    )}
                  </div>
                );
              }
            } else if (isReview) {
              nodeBg = 'bg-cyan-600';
              cardClass = 'bg-cyan-50/60 dark:bg-cyan-950/25 border-cyan-200 dark:border-cyan-800/60';
              badgeClass = 'bg-cyan-100 dark:bg-cyan-900/60 text-cyan-900 dark:text-cyan-200 border-cyan-300 dark:border-cyan-700';
              badgeLabel = 'Revisado';
              title = 'Revisado por el especialista';
              actorLabel = 'Especialista';
              Icon = Eye;
              body = (
                <p className="text-[11.5px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  Abrió el detalle del ticket para evaluar el requerimiento.
                </p>
              );
            } else if (isHandoff) {
              const isReturned = rawDetails.toLowerCase().includes('devuelto a bandeja reportado');
              nodeBg = isReturned ? 'bg-amber-600' : 'bg-indigo-600';
              cardClass = isReturned
                ? 'bg-amber-50/75 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800/70'
                : 'bg-indigo-50/65 dark:bg-indigo-950/25 border-indigo-200 dark:border-indigo-800/70';
              badgeClass = isReturned
                ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                : 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 border-indigo-300 dark:border-indigo-700';
              badgeLabel = isReturned ? 'Vuelve a Reportado' : 'Derivado';
              title = isReturned ? 'Devuelto a Mesa de Ayuda' : 'Derivado a otro especialista';
              actorLabel = 'Registrado por';
              Icon = isReturned ? Inbox : ArrowRightLeft;

              const [mainPart, logPart] = rawDetails.split(/\s*\|\s*Bitácora:\s*/i);
              const routeReturned = mainPart.match(/\(Mesa de Ayuda:\s*([^)]+)\)\s*desde\s*(.+)$/i);
              const routeSpecialist = mainPart.match(/Solución parcial por\s+(.+?)\s*→\s*Derivado a\s+(.+)$/i);
              const routeSimple = mainPart.match(/Derivado al Especialista\s+([^-]+?)(?:\s*-\s*Motivo:\s*(.+))?$/i);

              body = (
                <div className="space-y-2">
                  {routeReturned ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800">
                        {routeReturned[2].trim()}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="px-2 py-0.5 rounded-md bg-amber-100/90 dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 font-bold">
                        Mesa de Ayuda ({routeReturned[1].trim()})
                      </span>
                    </div>
                  ) : routeSpecialist ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800">
                        {routeSpecialist[1].trim()}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span className="px-2 py-0.5 rounded-md bg-indigo-100/90 dark:bg-indigo-900/50 border border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-100 font-bold">
                        {routeSpecialist[2].trim()}
                      </span>
                    </div>
                  ) : routeSimple ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      <span className="text-slate-600 dark:text-slate-400">Hacia:</span>
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 font-bold">
                        {routeSimple[1].trim()}
                      </span>
                    </div>
                  ) : (
                    <p className="text-[11.5px] font-medium text-slate-800 dark:text-slate-200">{mainPart}</p>
                  )}

                  {(logPart || routeSimple?.[2]) && (
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 space-y-0.5">
                      <span className="text-[10px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400 block">
                        Bitácora / Nota de pase
                      </span>
                      <p className="text-[11.5px] text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                        {(logPart || routeSimple?.[2] || '').trim()}
                      </p>
                    </div>
                  )}
                </div>
              );
            } else if (isReopen) {
              nodeBg = 'bg-rose-600';
              cardClass = 'bg-rose-50/75 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70';
              badgeClass = 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-700';
              badgeLabel = 'Reabierto';
              title = 'Requerimiento reaperturado';
              Icon = RotateCcw;
              const motivoText = rawDetails.replace(/^(ASIGNADO\s*-\s*)?Motivo:\s*/i, '').trim();
              body = (
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900/90 border border-rose-200 dark:border-rose-800/60 space-y-0.5">
                  <span className="text-[10px] font-black uppercase tracking-wide text-rose-700 dark:text-rose-400 block">
                    Motivo de reapertura
                  </span>
                  <p className="text-[11.5px] font-medium text-slate-800 dark:text-slate-100 leading-relaxed italic">
                    “{motivoText || 'Reapertura registrada por el usuario.'}”
                  </p>
                </div>
              );
            } else if (isResolution) {
              nodeBg = 'bg-emerald-600';
              cardClass = 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70';
              badgeClass = 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700';
              badgeLabel = 'Resuelto';
              title = 'Solución aplicada y cerrado';
              actorLabel = 'Resuelto por';
              Icon = CheckCircle2;

              let informe = '';
              if (rawDetails) {
                const parts = rawDetails.split(/(?:-|\n)\s*Informe Técnico:\s*/i);
                if (parts.length > 1) informe = parts[1].trim();
              }
              if (!informe && fallbackSolution) informe = fallbackSolution;
              body = (
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900/90 border border-emerald-200 dark:border-emerald-800/60 space-y-0.5">
                  <span className="text-[10px] font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-400 block">
                    Informe técnico
                  </span>
                  <p className="text-[11.5px] font-medium text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                    {informe || 'Atención técnica completada satisfactoriamente.'}
                  </p>
                </div>
              );
            } else if (isObservation) {
              nodeBg = 'bg-amber-500';
              cardClass = 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/70';
              badgeClass = 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700';
              badgeLabel = 'Observado';
              Icon = AlertTriangle;
            } else if (isMerge) {
              nodeBg = 'bg-purple-600';
              cardClass = 'bg-purple-50/65 dark:bg-purple-950/25 border-purple-200 dark:border-purple-800/70';
              badgeClass = 'bg-purple-100 dark:bg-purple-900/60 text-purple-800 dark:text-purple-200 border-purple-300 dark:border-purple-700';
              badgeLabel = 'Unificado';
              Icon = GitMerge;
            } else if (isComment) {
              nodeBg = 'bg-sky-600';
              cardClass = 'bg-sky-50/60 dark:bg-sky-950/25 border-sky-200 dark:border-sky-800/60';
              badgeClass = 'bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200 border-sky-300 dark:border-sky-700';
              badgeLabel = 'Mensaje';
              Icon = MessageSquare;
            }

            return (
              <li key={ev.id} className="relative pl-9">
                <span
                  className={`absolute left-0 top-2.5 w-7 h-7 rounded-full ${nodeBg} text-white border-2 border-white dark:border-slate-900 shadow-xs flex items-center justify-center z-10`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>

                <div className={`p-3 rounded-xl border ${cardClass} space-y-2 transition-colors`}>
                  <div className="flex flex-wrap items-start justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                        #{index + 1}
                      </span>
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                        {title}
                      </span>
                      <span className={`px-1.5 py-0.5 text-[9.5px] font-black uppercase tracking-wide rounded-md border ${badgeClass}`}>
                        {badgeLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {elapsed && (
                        <span className="px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-[9.5px] font-mono font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                          {elapsed}
                        </span>
                      )}
                      <span className="text-[10.5px] font-mono font-semibold text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatShortDateTime(ev.creado_en)}
                      </span>
                    </div>
                  </div>

                  {ev.usuario_nombre && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium">
                      {actorLabel}:{' '}
                      <strong className="text-slate-900 dark:text-slate-200 font-bold">
                        {ev.usuario_nombre}
                      </strong>
                    </p>
                  )}

                  {body}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};
