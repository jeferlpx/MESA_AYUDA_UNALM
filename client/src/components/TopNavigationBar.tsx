import React from 'react';
import { ArrowLeft, Home, ChevronRight, FileText, PlusCircle, Star, Search, Laptop } from 'lucide-react';
import { StatusBadge } from './Badge';

interface TopNavigationBarProps {
  userRole?: string;
  activeTab: string;
  selectedTicketId: number | null;
  selectedTicketCode?: string | null;
  selectedTicketStatus?: string | null;
  onNavigateTab: (tab: string) => void;
  onBack: () => void;
  pendingSurveysCount?: number;
  onOpenEquipmentLookup?: () => void;
}

export const TopNavigationBar: React.FC<TopNavigationBarProps> = ({
  userRole,
  activeTab,
  selectedTicketId,
  selectedTicketCode,
  selectedTicketStatus,
  onNavigateTab,
  onBack,
  pendingSurveysCount = 0,
  onOpenEquipmentLookup,
}) => {
  const isSolicitant = !userRole || userRole === 'SOLICITANTE';
  const isSpecialistOrAdmin = Boolean(
    userRole &&
      [
        'ADMIN',
        'SUPERVISOR',
        'SUPERVISOR_SG',
        'MESA_AYUDA',
        'MESA_AYUDA_SG',
        'TECNICO',
        'ESPECIALISTA_REDES',
        'ESPECIALISTA_DESARROLLO',
        'TECNICO_SG',
      ].includes(userRole)
  );

  const getTabLabel = (tab: string) => {
    switch (tab) {
      case 'catalog':
        return 'Catálogo de Servicios';
      case 'my-tickets':
        return 'Mis Solicitudes';
      case 'pending-surveys':
        return 'Calificaciones Pendientes';
      case 'specialist':
        return 'Bandeja de Atención';
      case 'tech-attended':
        return 'Mis Atendidos';
      case 'admin-dashboard':
        return 'Dashboard OTIC';
      case 'sg-dashboard':
        return 'Dashboard Serv. Generales';
      case 'admin-users':
        return 'Gestión de Usuarios';
      case 'admin-catalog':
        return 'Gestión de Catálogo';
      case 'sg-work-orders':
        return 'Órdenes de Trabajo';
      case 'sg-inventory':
        return 'Inventario de Materiales';
      case 'infrastructure-inspections':
        return 'Inspecciones SIGI';
      case 'admin-ad-requests':
        return 'Solicitudes Directorio Activo';
      case 'admin-dependencias':
        return 'Facultades y Dependencias';
      case 'eett-generator':
        return 'Generador EE.TT. (IA)';
      default:
        return 'Mesa de Ayuda';
    }
  };

  const getBackButtonLabel = () => {
    if (isSolicitant) return 'Volver a Mis Solicitudes';
    if (activeTab === 'tech-attended') return 'Volver a Mis Atendidos';
    if (activeTab === 'sg-work-orders') return 'Volver a Órdenes de Trabajo';
    if (activeTab === 'infrastructure-inspections') return 'Volver a Inspecciones';
    return 'Volver al Listado';
  };

  return (
    <nav
      aria-label="Barra de Navegación Contextual"
      className="relative shrink-0 w-full max-w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 z-20 print:hidden transition-colors duration-200 overflow-hidden"
    >
      <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 w-full min-w-0">
          {/* Left section: Back button & Modern Breadcrumb Trail */}
          <div className="flex items-center space-x-2 sm:space-x-2.5 overflow-x-auto py-0.5 no-scrollbar min-w-0 max-w-full">
            {selectedTicketId ? (
              <button
                type="button"
                onClick={onBack}
                title="Regresar a la vista anterior"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/90 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200/90 dark:border-slate-700 text-xs font-bold transition-all shadow-2xs cursor-pointer shrink-0 active:scale-95 group"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 group-hover:-translate-x-0.5 transition-transform duration-150" />
                <span className="truncate max-w-[190px] sm:max-w-none">{getBackButtonLabel()}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigateTab(isSolicitant ? 'catalog' : 'specialist')}
                className="w-8 h-8 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70 transition-all shrink-0 cursor-pointer active:scale-95 flex items-center justify-center"
                title="Ir al inicio"
              >
                <Home className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Breadcrumb Trail */}
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (selectedTicketId) onBack();
                  else onNavigateTab(isSolicitant ? 'catalog' : 'specialist');
                }}
                className="hidden sm:inline px-2 py-0.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer font-semibold"
              >
                Mesa de Ayuda
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 hidden sm:inline shrink-0" />

              <button
                type="button"
                onClick={() => {
                  if (selectedTicketId) onBack();
                }}
                className={`transition-colors cursor-pointer px-2.5 py-1 rounded-xl text-xs ${
                  selectedTicketId
                    ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold'
                    : 'bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70 font-extrabold inline-flex items-center gap-1.5'
                }`}
              >
                {!selectedTicketId && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
                <span>{getTabLabel(activeTab)}</span>
              </button>

              {selectedTicketId && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-extrabold text-[11.5px] text-emerald-900 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-xl border border-emerald-200 dark:border-emerald-800/80 shadow-2xs">
                      {selectedTicketCode || `Ticket #${selectedTicketId}`}
                    </span>
                    {selectedTicketStatus && (
                      <span className="hidden md:inline-block">
                        <StatusBadge status={selectedTicketStatus as any} />
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right section: Contextual Actions */}
          <div className="flex items-center gap-2 shrink-0 max-w-full overflow-x-auto no-scrollbar">
            {/* Quick Equipment History Lookup habilitado para todos los usuarios */}
            {onOpenEquipmentLookup && (
              <button
                type="button"
                onClick={onOpenEquipmentLookup}
                title="Consultar Historial de Bien Institucional • Consulta rápida de hoja de vida y atenciones técnicas por código patrimonial"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/50 dark:hover:bg-sky-900/60 text-sky-800 dark:text-sky-300 border border-sky-200/90 dark:border-sky-800/70 text-xs font-bold transition-all shadow-2xs cursor-pointer active:scale-95 shrink-0"
              >
                <Laptop className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span className="hidden sm:inline">Consultar Historial de Bien</span>
                <span className="sm:hidden">Historial Bien</span>
              </button>
            )}

            {/* Solicitant Navigation Pills */}
            {isSolicitant && !selectedTicketId && (
              <div className="flex items-center gap-1 bg-slate-100/90 dark:bg-slate-800/90 p-1 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigateTab('catalog')}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0 ${
                    activeTab === 'catalog'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Catálogo</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateTab('my-tickets')}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0 ${
                    activeTab === 'my-tickets'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Mis Solicitudes</span>
                </button>

                {pendingSurveysCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('pending-surveys')}
                    className={`px-2.5 py-1 rounded-xl text-xs font-black transition-all flex items-center gap-1 cursor-pointer active:scale-95 shrink-0 animate-pulse ${
                      activeTab === 'pending-surveys'
                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                        : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                    }`}
                    title="Tienes calificaciones pendientes por completar"
                  >
                    <Star className="w-3 h-3 fill-current" />
                    <span className="font-mono text-[11px]">{pendingSurveysCount}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};
