import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  FolderKanban,
  HelpCircle,
  Layers,
  Users,
  PlusCircle,
  Activity,
  Headphones,
  CheckCircle2,
  FileText,
  BookmarkCheck,
  ClipboardList,
  ClipboardCheck,
  Package,
  Star,
  Laptop,
  UserPlus,
  Building2,
  ChevronLeft,
  ChevronRight,
  PanelLeftClose,
  PanelLeft,
  Sparkles,
  HardDrive,
} from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  onCloseMobile?: () => void;
  isMobileDrawer?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  onCloseMobile,
  isMobileDrawer = false,
  isCollapsed = false,
  onToggleCollapse,
}) => {
  const { user, hasRole } = useAuth();
  const [pendingSurveysCount, setPendingSurveysCount] = useState<number>(0);
  const [canAccessEett, setCanAccessEett] = useState<boolean>(false);

  const handleTabClick = (tab: string) => {
    onTabChange(tab);
    if (onCloseMobile) onCloseMobile();
  };

  useEffect(() => {
    let isMounted = true;
    const checkPendingSurveys = async () => {
      try {
        const res = await api.getTickets();
        if (res.success && Array.isArray(res.data) && isMounted) {
          const pending = res.data.filter(
            (t: any) =>
              t.solicitante_id === user?.id &&
              t.estado === 'RESUELTO' &&
              (!t.encuesta_puntuacion || t.encuesta_puntuacion === 0)
          );
          setPendingSurveysCount(pending.length);
        }
      } catch {
        // Silently catch
      }
    };

    if (user?.id) {
      checkPendingSurveys();
      api.getEettConfig()
        .then((res) => {
          if (isMounted && res.success && res.data) {
            setCanAccessEett(Boolean(res.data.canAccess));
          }
        })
        .catch(() => {});
      const timer = setInterval(checkPendingSurveys, 15000);
      return () => {
        isMounted = false;
        clearInterval(timer);
      };
    }
  }, [user?.id, activeTab]);

  const isSpecialist = hasRole(
    'ADMIN',
    'SUPERVISOR',
    'SUPERVISOR_SG',
    'TECNICO',
    'ESPECIALISTA_REDES',
    'ESPECIALISTA_DESARROLLO',
    'TECNICO_SG',
    'MESA_AYUDA',
    'MESA_AYUDA_SG'
  );
  const isAdmin = hasRole('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG');
  const isSuperAdmin = hasRole('ADMIN');
  const isEstadisticaOnly =
    hasRole('ESTADISTICA') &&
    !hasRole('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA', 'MESA_AYUDA_SG', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG');
  const isMesaAyuda = hasRole('MESA_AYUDA');
  const isMesaAyudaSG = hasRole('MESA_AYUDA_SG');
  const isSGUser = hasRole('MESA_AYUDA_SG', 'TECNICO_SG', 'SUPERVISOR_SG');
  const canAccessSGManagement = hasRole('ADMIN', 'MESA_AYUDA_SG');

  // Helper for rendering nav item with optional tooltip in collapsed mode
  const renderNavItem = (
    tabKey: string,
    label: string,
    IconComponent: React.ComponentType<{ className?: string }>,
    iconColorClass: string,
    gradientActive: string,
    badgeCount?: number
  ) => {
    const isActive = activeTab === tabKey;

    return (
      <div key={tabKey} className="relative group">
        <button
          onClick={() => handleTabClick(tabKey)}
          className={`w-full flex items-center ${
            isCollapsed && !isMobileDrawer ? 'justify-center px-2 py-2.5' : 'justify-between px-2.5 py-2'
          } rounded-2xl text-xs sm:text-[13px] font-semibold transition-all duration-150 cursor-pointer active:scale-[0.98] ${
            isActive
              ? `${gradientActive} text-white shadow-md font-bold ring-1 ring-white/25`
              : tabKey === 'pending-surveys' && badgeCount && badgeCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 shadow-sm shadow-amber-400/20 animate-pulse hover:animate-none'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
          }`}
          title={
            tabKey === 'pending-surveys' && badgeCount && badgeCount > 0
              ? `Tienes ${badgeCount} calificación(es) pendiente(s) por completar`
              : isCollapsed && !isMobileDrawer
                ? label
                : undefined
          }
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <div
              className={`relative shrink-0 flex items-center justify-center w-8 h-8 rounded-xl transition-all duration-150 ${
                isActive
                  ? 'bg-white/20 text-white shadow-inner'
                  : 'bg-slate-100 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 group-hover:scale-105 group-hover:shadow-2xs'
              }`}
            >
              <IconComponent
                className={`w-[17px] h-[17px] transition-transform duration-150 ${
                  isActive ? 'text-white' : iconColorClass
                }`}
              />
              {isCollapsed && !isMobileDrawer && badgeCount !== undefined && badgeCount > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-500 rounded-full animate-ping" />
              )}
            </div>
            {(!isCollapsed || isMobileDrawer) && (
              <span className="truncate text-left leading-tight">{label}</span>
            )}
          </div>

          {(!isCollapsed || isMobileDrawer) && badgeCount !== undefined && badgeCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-slate-950 animate-pulse shadow-xs shrink-0 ml-2">
              {badgeCount}
            </span>
          )}
        </button>

        {/* Floating Tooltip in Collapsed Mode on Desktop */}
        {isCollapsed && !isMobileDrawer && (
          <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center z-50 pointer-events-none animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-xl whitespace-nowrap border border-slate-700/80 flex items-center space-x-1.5">
              <span>{label}</span>
              {badgeCount !== undefined && badgeCount > 0 && (
                <span className="bg-amber-500 text-slate-950 px-1.5 py-0.2 rounded-full text-[10px] font-black">
                  {badgeCount}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      className={`${
        isMobileDrawer
          ? 'w-full min-h-full'
          : isCollapsed
          ? 'w-20 min-h-[calc(100vh-4rem)]'
          : 'w-64 min-h-[calc(100vh-4rem)]'
      } bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-slate-700 dark:text-slate-300 p-3 sm:p-4 flex flex-col justify-between border-r border-slate-200/90 dark:border-slate-800/80 shrink-0 select-none print:hidden transition-all duration-300 ease-in-out`}
    >
      <div className="space-y-4">
        {/* Module Header & Retractable Toggle */}
        <div className="px-2 py-1.5 text-[11px] font-bold text-slate-400 dark:text-slate-400 uppercase tracking-wider flex items-center justify-between border-b border-slate-100 dark:border-slate-800/60 pb-2.5">
          {(!isCollapsed || isMobileDrawer) ? (
            <div className="flex items-center space-x-2">
              <span>Módulos del Sistema</span>
              {isSGUser && (
                <span className="text-[9px] bg-amber-500/20 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full font-mono font-extrabold border border-amber-500/30">
                  SERV. GEN.
                </span>
              )}
            </div>
          ) : (
            <span className="text-[9px] font-extrabold text-center w-full">MENÚ</span>
          )}

          {/* Toggle Retractil Button on Desktop */}
          {!isMobileDrawer && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title={isCollapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4 text-unalm-600 dark:text-emerald-400" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Navigation Items List */}
        <nav className="space-y-1.5">
          {/* 1. Dashboard Directivo OTIC (Admin General / Supervisor / Estadística) */}
          {(isAdmin || isEstadisticaOnly) &&
            renderNavItem(
              'admin-dashboard',
              'Dashboard OTIC (General)',
              Activity,
              'text-emerald-500 dark:text-emerald-400',
              'bg-gradient-to-r from-unalm-600 to-unalm-700 shadow-emerald-700/20 dark:shadow-emerald-950/40'
            )}

          {/* 1.1 Dashboard Especializado Servicios Generales */}
          {canAccessSGManagement &&
            renderNavItem(
              'sg-dashboard',
              'Dashboard Serv. Generales',
              Activity,
              'text-amber-500 dark:text-amber-400',
              'bg-gradient-to-r from-amber-600 to-amber-700 shadow-amber-700/20 dark:shadow-amber-950/40'
            )}

          {/* 2. Cola de Tickets de Mesa de Ayuda (Solo lectura para Estadística) */}
          {(isSpecialist || isEstadisticaOnly) &&
            renderNavItem(
              'specialist',
              isEstadisticaOnly
                ? 'Cola de Tickets (Lectura)'
                : isMesaAyudaSG
                ? 'Mesa de Ayuda SG'
                : isMesaAyuda
                ? 'Mesa de Ayuda OTIC'
                : isSGUser
                ? 'Cola Serv. Generales'
                : 'Cola de Tickets OTIC',
              isMesaAyudaSG || isMesaAyuda ? Headphones : FolderKanban,
              'text-unalm-600 dark:text-emerald-300',
              'bg-gradient-to-r from-unalm-600 to-unalm-700 shadow-emerald-700/20 dark:shadow-emerald-950/40'
            )}

          {/* 3. Mis Atendidos (Historial) */}
          {(isSpecialist || isEstadisticaOnly) &&
            renderNavItem(
              'tech-attended',
              isEstadisticaOnly ? 'Historial de Atendidos' : 'Mis Atendidos (Historial)',
              CheckCircle2,
              'text-emerald-600 dark:text-emerald-400',
              'bg-gradient-to-r from-unalm-600 to-unalm-700 shadow-emerald-700/20 dark:shadow-emerald-950/40'
            )}

          {/* 4. Catálogo de Servicios (Nuevo Requerimiento) */}
          {!isEstadisticaOnly &&
            renderNavItem(
              'catalog',
              'Catálogo de Servicios',
              PlusCircle,
              'text-unalm-600 dark:text-unalm-400',
              'bg-gradient-to-r from-unalm-600 to-unalm-700 shadow-emerald-700/20 dark:shadow-emerald-950/40'
            )}

          {/* 5. Mis Requerimientos Registrados */}
          {!isEstadisticaOnly &&
            renderNavItem(
              'my-tickets',
              'Mis Solicitudes Registradas',
              FileText,
              'text-amber-500 dark:text-amber-400',
              'bg-gradient-to-r from-unalm-600 to-unalm-700 shadow-emerald-700/20 dark:shadow-emerald-950/40'
            )}

          {/* 5.1 Calificaciones Pendientes */}
          {!isEstadisticaOnly &&
            renderNavItem(
              'pending-surveys',
              'Calificaciones Pendientes',
              Star,
              'text-amber-500 dark:text-amber-400',
              'bg-gradient-to-r from-amber-600 to-amber-700 shadow-amber-700/20 dark:shadow-amber-950/40',
              pendingSurveysCount
            )}

          {/* 6. Matriz de Control OCI (SG) */}
          {canAccessSGManagement &&
            renderNavItem(
              'sg-work-orders',
              'Matriz y Control OCI (SG)',
              ClipboardCheck,
              'text-amber-600 dark:text-amber-400',
              'bg-gradient-to-r from-amber-600 to-amber-700 shadow-amber-700/20 dark:shadow-amber-950/40'
            )}

          {/* 7. Inventario de Materiales (SG) */}
          {(canAccessSGManagement || isEstadisticaOnly) &&
            renderNavItem(
              'sg-inventory',
              'Inventario de Materiales (SG)',
              Package,
              'text-amber-600 dark:text-amber-400',
              'bg-gradient-to-r from-amber-600 to-amber-700 shadow-amber-700/20 dark:shadow-amber-950/40'
            )}

          {/* 8. Inspecciones SIGI */}
          {(isSGUser || isAdmin || isEstadisticaOnly) &&
            renderNavItem(
              'infrastructure-inspections',
              'Inspecciones SIGI',
              ClipboardList,
              'text-amber-500 dark:text-amber-400',
              'bg-gradient-to-r from-amber-600 to-amber-700 shadow-amber-700/20 dark:shadow-amber-950/40'
            )}

          {/* 9. Gestión de Usuarios (CRUD - Admin) */}
          {isAdmin &&
            renderNavItem(
              'admin-users',
              'Usuarios y Especialistas',
              Users,
              'text-purple-600 dark:text-purple-400',
              'bg-gradient-to-r from-purple-600 to-purple-700 shadow-purple-700/20 dark:shadow-purple-950/40'
            )}

          {/* 10. Catálogo de Servicios (Admin / Estadística lectura) */}
          {(isAdmin || isEstadisticaOnly) &&
            renderNavItem(
              'admin-catalog',
              isEstadisticaOnly ? 'Catálogo de Servicios' : 'Catálogo de Servicios (Admin)',
              Layers,
              'text-indigo-600 dark:text-indigo-400',
              'bg-gradient-to-r from-indigo-600 to-indigo-700 shadow-indigo-700/20 dark:shadow-indigo-950/40'
            )}

          {/* 11. Bienes Patrimoniales (Admin, Supervisores y Estadística) */}
          {(isAdmin || isEstadisticaOnly) &&
            renderNavItem(
              'admin-equipment',
              'Bienes Institucionales',
              Laptop,
              'text-blue-600 dark:text-blue-400',
              'bg-gradient-to-r from-blue-600 to-blue-700 shadow-blue-700/20 dark:shadow-blue-950/40'
            )}

          {/* 12. Solicitudes de Cuenta en Directorio Activo */}
          {(isAdmin || isEstadisticaOnly) &&
            renderNavItem(
              'admin-ad-requests',
              'Solicitudes Directorio Activo',
              UserPlus,
              'text-teal-600 dark:text-teal-400',
              'bg-gradient-to-r from-teal-600 to-teal-700 shadow-teal-700/20 dark:shadow-teal-950/40'
            )}

          {/* 13. Facultades, Dependencias y Unidades Orgánicas (Admin y Estadística lectura) */}
          {(isSuperAdmin || isEstadisticaOnly) &&
            renderNavItem(
              'admin-dependencias',
              'Facultades y Dependencias',
              Building2,
              'text-amber-600 dark:text-amber-400',
              'bg-gradient-to-r from-amber-600 to-orange-600 shadow-amber-700/20 dark:shadow-amber-950/40'
            )}

          {/* 14. Generador Inteligente de Especificaciones Técnicas (EE.TT. - Fase 1: Solo Admin General, luego configurable en BD) */}
          {(isSuperAdmin || canAccessEett) &&
            renderNavItem(
              'eett-generator',
              'Generador EE.TT. (IA)',
              Sparkles,
              'text-emerald-600 dark:text-emerald-400',
              'bg-gradient-to-r from-emerald-600 to-teal-700 shadow-emerald-700/20 dark:shadow-emerald-950/40'
            )}

          {/* 15. Explorador FileServer & Almacenamiento (Solo Administrador General) */}
          {isSuperAdmin &&
            renderNavItem(
              'admin-fileserver',
              'FileServer & Archivos',
              HardDrive,
              'text-sky-600 dark:text-sky-400',
              'bg-gradient-to-r from-sky-600 to-blue-700 shadow-sky-700/20 dark:shadow-sky-950/40'
            )}
        </nav>
      </div>

      {/* Footer info in sidebar */}
      {(!isCollapsed || isMobileDrawer) ? (
        <div className="p-3 bg-slate-50 dark:bg-slate-950/70 rounded-2xl border border-slate-200 dark:border-slate-800/90 text-xs text-slate-500 dark:text-slate-400 space-y-1 shadow-2xs">
          <div className="flex items-center space-x-2 text-unalm-700 dark:text-unalm-400 font-bold text-[11px]">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shadow-xs shadow-emerald-500/50" />
            <span>{isSGUser ? 'Servicios Generales UNALM' : 'Mesa de Ayuda UNALM'}</span>
          </div>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium tracking-wide">OTIC • Gestión de Servicios</p>
        </div>
      ) : (
        <div className="flex justify-center py-2" title="Mesa de Ayuda UNALM">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shadow-xs shadow-emerald-500/50" />
        </div>
      )}
    </aside>
  );
};
