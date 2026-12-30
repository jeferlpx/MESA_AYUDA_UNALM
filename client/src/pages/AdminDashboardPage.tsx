import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { api, getAssetUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { DashboardMetrics, AuditLog } from '../types';
import { TechnicianProfileModal } from '../components/TechnicianProfileModal';
import { PaginationControls } from '../components/PaginationControls';
import { SecurityIncidentTraceModal, formatAlertTypeLabel } from '../components/SecurityIncidentTraceModal';
import { AuditLogTraceModal, formatAuditActionLabel } from '../components/AuditLogTraceModal';
import {

  LayoutDashboard,
  Clock,
  CheckCircle2,
  Users,
  Star,
  FileSpreadsheet,
  FileText,
  History,
  TrendingUp,
  Search,
  RefreshCw,
  Printer,
  ShieldCheck,
  ShieldAlert,
  Eye,
  Unlock,
  Globe,
  Monitor,
  Info,
  Zap,
  Activity,
  Layers,
  AlertCircle,
  X,
  Award,
  Building2,
  Calendar,
  Laptop,
  BarChart3,
  PieChart,
} from 'lucide-react';

export const AdminDashboardPage: React.FC = () => {
  const { hasRole } = useAuth();
  const isSuperAdmin = hasRole('ADMIN');
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<'metrics' | 'audit' | 'security' | 'online'>('metrics');
  const [onlineUsers, setOnlineUsers] = useState<any[]>([]);
  const [onlineWindowMinutes, setOnlineWindowMinutes] = useState<number>(10);
  const [loadingOnlineUsers, setLoadingOnlineUsers] = useState(false);
  const [selectedAuditLogId, setSelectedAuditLogId] = useState<number | null>(null);
  const [securityLocks, setSecurityLocks] = useState<any[]>([]);
  const [securityAlerts, setSecurityAlerts] = useState<any[]>([]);
  const [securityPage, setSecurityPage] = useState(1);
  const [securitySearch, setSecuritySearch] = useState('');
  const [securityScopeFilter, setSecurityScopeFilter] = useState<'ALL' | 'BLOCKED' | 'WATCH' | 'EMAIL' | 'IP'>('ALL');
  const [traceQuery, setTraceQuery] = useState<{ clave?: string; email?: string; ip?: string } | null>(null);
  const [activeModuleFilter, setActiveModuleFilter] = useState<'ALL' | 'OTIC' | 'SERVICIOS_GENERALES'>('ALL');

  // Executive Report Modal State
  const [showExecutiveReportModal, setShowExecutiveReportModal] = useState(false);
  const [selectedTechIdForHistory, setSelectedTechIdForHistory] = useState<number | null>(null);

  // Audit filters
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');

  // Paginación 10 en 10
  const [techWorkloadPage, setTechWorkloadPage] = useState(1);
  const [auditLogsPage, setAuditLogsPage] = useState(1);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const itemsPerPage = 10;

  const loadOnlineUsers = async (mins = onlineWindowMinutes) => {
    try {
      setLoadingOnlineUsers(true);
      const res = await api.getOnlineUsers(mins);
      if (res.success && Array.isArray(res.data)) {
        setOnlineUsers(res.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingOnlineUsers(false);
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const queryParams = activeModuleFilter !== 'ALL' ? { modulo: activeModuleFilter } : undefined;
      const [dashRes, logsRes, secRes, onlineRes] = await Promise.all([
        api.getDashboardMetrics(queryParams),
        api.getAuditLogsGlobal({ search: auditSearch, accion: auditActionFilter, limite: '500' }),
        isSuperAdmin ? api.getSecurityAlerts().catch(() => ({ success: false })) : Promise.resolve({ success: false }),
        api.getOnlineUsers(onlineWindowMinutes).catch(() => ({ success: false })),
      ]);

      if (dashRes.success) setMetrics(dashRes.data);
      if (logsRes.success) setAuditLogs(logsRes.data);
      if (secRes && (secRes as any).success && (secRes as any).data) {
        setSecurityLocks((secRes as any).data.activeLocks || []);
        setSecurityAlerts((secRes as any).data.alerts || []);
      }
      if (onlineRes && (onlineRes as any).success && Array.isArray((onlineRes as any).data)) {
        setOnlineUsers((onlineRes as any).data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const auditStats = useMemo(() => {
    const todayStr = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima' });
    const todayCount = auditLogs.filter((l) => {
      try {
        return new Date(l.fecha).toLocaleDateString('es-PE', { timeZone: 'America/Lima' }) === todayStr;
      } catch {
        return false;
      }
    }).length;
    const distinctUsers = new Set(auditLogs.map((l) => l.usuario_id).filter(Boolean)).size;
    const criticalCount = auditLogs.filter((l) =>
      ['REAPERTURA_TICKET', 'CIERRE_EXCEPCIONAL', 'DERIVACION_TICKET', 'ANULACION_TICKET', 'ELIMINACION_TICKET'].includes(
        String(l.accion)
      )
    ).length;
    return { total: auditLogs.length, todayCount, distinctUsers, criticalCount };
  }, [auditLogs]);

  useEffect(() => {
    setTechWorkloadPage(1);
    setAuditLogsPage(1);
    loadData();
  }, [auditActionFilter, activeModuleFilter]);

  useEffect(() => {
    setAuditLogsPage(1);
  }, [auditSearch, auditLogs.length]);

  const techWorkloadList = metrics?.cargaPorTecnico || [];
  const paginatedTechWorkload = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(techWorkloadList.length / itemsPerPage));
    const safePage = Math.min(techWorkloadPage, totalPages);
    const start = (safePage - 1) * itemsPerPage;
    return techWorkloadList.slice(start, start + itemsPerPage);
  }, [techWorkloadList, techWorkloadPage]);

  const paginatedAuditLogs = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(auditLogs.length / itemsPerPage));
    const safePage = Math.min(auditLogsPage, totalPages);
    const start = (safePage - 1) * itemsPerPage;
    return auditLogs.slice(start, start + itemsPerPage);
  }, [auditLogs, auditLogsPage]);

  const filteredSecurityLocks = useMemo(() => {
    const q = securitySearch.trim().toLowerCase();
    return securityLocks.filter((lk) => {
      const isBlocked = Number(lk.remaining_sec) > 0;
      if (securityScopeFilter === 'BLOCKED' && !isBlocked) return false;
      if (securityScopeFilter === 'WATCH' && isBlocked) return false;
      if (securityScopeFilter === 'EMAIL' && lk.tipo !== 'EMAIL') return false;
      if (securityScopeFilter === 'IP' && lk.tipo !== 'IP') return false;
      if (!q) return true;
      const haystack = [
        lk.clave,
        lk.identificador_limpio,
        lk.ultima_ip,
        lk.ultimo_email_intentado,
        lk.usuario_vinculado?.nombreCompleto,
        lk.usuario_vinculado?.email,
        lk.usuario_vinculado?.facultadDependencia,
        lk.subtipo_etiqueta,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [securityLocks, securitySearch, securityScopeFilter]);

  const filteredSecurityAlerts = useMemo(() => {
    const q = securitySearch.trim().toLowerCase();
    if (!q) return securityAlerts;
    return securityAlerts.filter((al) => {
      const haystack = [
        al.tipo_alerta,
        al.email_intentado,
        al.ip_origen,
        al.detalles,
        al.usuario_vinculado?.nombreCompleto,
        al.usuario_vinculado?.facultadDependencia,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [securityAlerts, securitySearch]);

  const paginatedSecurityAlerts = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredSecurityAlerts.length / itemsPerPage));
    const safePage = Math.min(securityPage, totalPages);
    const start = (safePage - 1) * itemsPerPage;
    return filteredSecurityAlerts.slice(start, start + itemsPerPage);
  }, [filteredSecurityAlerts, securityPage]);

  const securityStats = useMemo(() => {
    const activeBlockedCount = securityLocks.filter((lk) => Number(lk.remaining_sec) > 0).length;
    const watchingCount = securityLocks.filter((lk) => Number(lk.remaining_sec) <= 0 && Number(lk.intentos_fallidos) > 0).length;
    const dniOrUnknownCount = securityLocks.filter((lk) => lk.subtipo_identificador === 'DNI_POSIBLE').length;
    const externalNetworkCount = securityLocks.filter((lk) => lk.red_info?.scope === 'RED_EXTERNA').length;
    return { activeBlockedCount, watchingCount, dniOrUnknownCount, externalNetworkCount };
  }, [securityLocks]);

  const handleUnlockSecurityKey = async (clave: string) => {
    try {
      const res = await api.unlockSecurityKey(clave);
      if (res.success) {
        await loadData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleExportExcel = () => {
    if (!metrics) return;

    const moduleTitle =
      activeModuleFilter === 'SERVICIOS_GENERALES'
        ? 'SERVICIOS GENERALES E INFRAESTRUCTURA (ROF 2023)'
        : activeModuleFilter === 'OTIC'
        ? 'OFICINA DE TECNOLOGIAS DE LA INFORMACION Y COMUNICACIONES (OTIC)'
        : 'CONSOLIDADO INSTITUCIONAL UNALM (OTIC & SERVICIOS GENERALES)';

    // Generar CSV estructurado para Excel con BOM UTF-8 y múltiples secciones ejecutivas
    let csvContent = '\uFEFF';
    csvContent += '=========================================================================\n';
    csvContent += 'UNIVERSIDAD NACIONAL AGRARIA LA MOLINA\n';
    csvContent += `INFORME EJECUTIVO DE GESTION Y ATENCION DE MESA DE AYUDA: ${moduleTitle}\n`;
    csvContent += `Fecha de Generacion: ${new Date().toLocaleString('es-PE')}\n`;
    csvContent += '=========================================================================\n\n';

    csvContent += '1. RESUMEN EJECUTIVO DE INDICADORES CLAVE (KPIs)\n';
    csvContent += 'Indicador,Valor,Descripcion\n';
    csvContent += `Total de Requerimientos Registrados,${metrics.totalTickets},Volumen historico total\n`;
    csvContent += `Tickets en Cola (REPORTADO),${metrics.reportados},Pendientes de atencion\n`;
    csvContent += `Tickets en Atencion (ASIGNADO),${metrics.asignados},En proceso por especialistas\n`;
    csvContent += `Tickets Solucionados (RESUELTO),${metrics.resueltos},Solucionados satisfactoriamente\n`;
    csvContent += `Tiempo Promedio de Solucion,${metrics.tiempoPromedioResolucionHoras} horas,Promedio de tiempo hasta la resolucion\n`;
    csvContent += `Efectividad de Atención Operativa,${metrics.cumplimientoSlaPorcentaje}%,Porcentaje de atención técnica resuelta\n`;
    csvContent += `Indice de Calidad y Satisfaccion (CSAT),${metrics.satisfaccionPromedio} / 5.0,Promedio de calificacion de usuarios\n\n`;

    csvContent += '2. CARGA DE TRABAJO, RENDIMIENTO Y CSAT POR TECNICO ESPECIALISTA\n';
    csvContent += 'Especialista,Tickets Asignados,Tickets Resueltos,Tasa Resolucion (%),Tiempo Medio (Horas),Calificacion CSAT (1-5★)\n';
    metrics.cargaPorTecnico.forEach((t) => {
      const tasa = t.asignados > 0 ? ((t.resueltos / t.asignados) * 100).toFixed(1) : '100.0';
      csvContent += `"${t.tecnicoNombre}",${t.asignados},${t.resueltos},${tasa}%,${t.tiempoPromedioHoras}h,${t.calificacionPromedio || '5.0'}\n`;
    });
    csvContent += '\n';

    csvContent += '3. DEMANDA Y VOLUMEN POR SERVICIO\n';
    csvContent += 'Servicio / Especialidad,Total Requerimientos,Porcentaje del Total\n';
    metrics.volumenPorCategoria.forEach((c) => {
      const pct = metrics.totalTickets > 0 ? ((c.total / metrics.totalTickets) * 100).toFixed(1) : '0.0';
      csvContent += `"${c.categoriaNombre}",${c.total},${pct}%\n`;
    });
    csvContent += '\n';

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Reporte_Ejecutivo_UNALM_${activeModuleFilter}_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  const handleOpenExecutiveReport = () => {
    setShowExecutiveReportModal(true);
  };

  const handlePrintDocument = () => {
    window.print();
  };

  return (
    <div className="space-y-6 w-full max-w-[1720px] min-w-0 overflow-hidden mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 sm:p-7 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-xs relative overflow-hidden print:hidden animate-soft-fade-up">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500" />
        <div className="flex items-start space-x-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shrink-0 mt-0.5">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2 text-unalm-600 dark:text-emerald-400 font-bold text-xs uppercase tracking-wider mb-0.5">
              <span>Monitoreo en Tiempo Real • Gestión Operativa UNALM</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Dashboard Directivo &amp; Trazabilidad
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Métricas de solución, rendimiento de especialistas, registro de auditoría, seguridad y usuarios en línea.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={loadData}
            className="p-2.5 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-300 transition-colors"
            title="Refrescar métricas en tiempo real"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            onClick={handleExportExcel}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold shadow-md transition-all flex items-center space-x-2"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar Excel</span>
          </button>

          <button
            onClick={handleOpenExecutiveReport}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-extrabold shadow-md transition-all flex items-center space-x-2"
          >
            <Printer className="w-4 h-4" />
            <span>Generar Reporte Ejecutivo PDF</span>
          </button>
        </div>
      </div>

      {/* Module Scope Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-1.5 rounded-2xl overflow-x-auto print:hidden">
        <button
          type="button"
          onClick={() => setActiveModuleFilter('ALL')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeModuleFilter === 'ALL'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Globe className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
          <span>Consolidado UNALM Integral</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveModuleFilter('OTIC')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeModuleFilter === 'OTIC'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Laptop className="w-3.5 h-3.5" />
          <span>Tecnologías de Información (OTIC)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveModuleFilter('SERVICIOS_GENERALES')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeModuleFilter === 'SERVICIOS_GENERALES'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Servicios Generales &amp; Infraestructura</span>
        </button>
      </div>

      {/* Subtabs for Metrics vs Audit Logs vs Security vs Online */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-3 print:hidden">
        <button
          onClick={() => setActiveSubTab('metrics')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold transition-all duration-200 flex items-center space-x-2 cursor-pointer active:scale-[0.98] ${
            activeSubTab === 'metrics'
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20 -translate-y-0.5'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:shadow-xs border border-slate-200 dark:border-slate-800'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>Métricas y Rendimiento</span>
        </button>

        <button
          onClick={() => setActiveSubTab('audit')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold transition-all duration-200 flex items-center space-x-2 cursor-pointer active:scale-[0.98] ${
            activeSubTab === 'audit'
              ? 'bg-gradient-to-r from-sky-600 to-indigo-600 text-white shadow-md shadow-sky-600/20 -translate-y-0.5'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:shadow-xs border border-slate-200 dark:border-slate-800'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Historial de Auditoría &amp; Trazabilidad ({auditLogs.length})</span>
        </button>

        {isSuperAdmin && (
          <button
            onClick={() => setActiveSubTab('security')}
            className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold transition-all duration-200 flex items-center space-x-2 cursor-pointer active:scale-[0.98] ${
              activeSubTab === 'security'
                ? 'bg-gradient-to-r from-rose-600 to-orange-600 text-white shadow-md shadow-rose-600/20 -translate-y-0.5'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:shadow-xs border border-slate-200 dark:border-slate-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Seguridad &amp; Accesos Anómalos ({securityAlerts.length})</span>
          </button>
        )}

        <button
          onClick={() => {
            setActiveSubTab('online');
            loadOnlineUsers(onlineWindowMinutes);
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold transition-all duration-200 flex items-center space-x-2 cursor-pointer active:scale-[0.98] ${
            activeSubTab === 'online'
              ? 'bg-gradient-to-r from-emerald-500 to-green-600 text-white shadow-md shadow-emerald-500/20 -translate-y-0.5'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:shadow-xs border border-slate-200 dark:border-slate-800'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              activeSubTab === 'online' ? 'bg-emerald-100 animate-pulse' : 'bg-emerald-500 animate-pulse'
            }`}
          />
          <span>Usuarios en Línea ({onlineUsers.length})</span>
        </button>
      </div>

      {activeSubTab === 'metrics' && (() => {
        const total = metrics?.totalTickets || 0;
        const resueltos = metrics?.resueltos || 0;
        const asignados = metrics?.asignados || 0;
        const reportados = metrics?.reportados || 0;
        const observados = metrics?.observados || 0;
        const resolutionRate = total > 0 ? Math.round((resueltos / total) * 100) : 0;
        const totalEncuestas = metrics?.totalEncuestas || 0;
        const surveyResponseRate = resueltos > 0 ? Math.min(100, Math.round((totalEncuestas / resueltos) * 100)) : 0;

        const trendList = metrics?.tendenciaMensual || [];
        const maxTrendVal = Math.max(1, ...trendList.map((d) => Math.max(d.creados, d.resueltos)));
        const topDeps = metrics?.topDependencias || [];
        const maxDepVal = Math.max(1, ...topDeps.map((d) => d.total));
        const csatDist = metrics?.distribucionCsat || [5, 4, 3, 2, 1].map((estrellas) => ({ estrellas, total: 0 }));
        const maxCsatTotal = Math.max(1, totalEncuestas, ...csatDist.map((c) => c.total));

        const visibleCats = showAllCategories
          ? (metrics?.volumenPorCategoria || [])
          : (metrics?.volumenPorCategoria || []).slice(0, 7);

        // Donut segments (circumference for r=42 is ~263.89)
        const circ = 2 * Math.PI * 42;
        const statusSlices = [
          { key: 'Resueltos', val: resueltos, color: '#10b981', dot: 'bg-emerald-500' },
          { key: 'Asignados', val: asignados, color: '#0284c7', dot: 'bg-sky-600' },
          { key: 'Reportados', val: reportados, color: '#f59e0b', dot: 'bg-amber-500' },
          { key: 'Observados', val: observados, color: '#f43f5e', dot: 'bg-rose-500' },
        ];
        let runningOffset = 0;

        const urgencyStyles: Record<string, { bar: string; bg: string; text: string; border: string }> = {
          CRITICA: { bar: 'bg-rose-600', bg: 'bg-rose-50 dark:bg-rose-950/35', text: 'text-rose-800 dark:text-rose-300', border: 'border-rose-200 dark:border-rose-800/70' },
          ALTA: { bar: 'bg-amber-500', bg: 'bg-amber-50 dark:bg-amber-950/35', text: 'text-amber-800 dark:text-amber-300', border: 'border-amber-200 dark:border-amber-800/70' },
          MEDIA: { bar: 'bg-sky-500', bg: 'bg-sky-50 dark:bg-sky-950/35', text: 'text-sky-800 dark:text-sky-300', border: 'border-sky-200 dark:border-sky-800/70' },
          BAJA: { bar: 'bg-emerald-500', bg: 'bg-emerald-50 dark:bg-emerald-950/35', text: 'text-emerald-800 dark:text-emerald-300', border: 'border-emerald-200 dark:border-emerald-800/70' },
        };

        return (
        <div className="space-y-5 print:hidden animate-soft-fade-up">
          {/* Top KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Tickets */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-cyan-300 dark:hover:border-cyan-800 transition-colors relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-cyan-600" />
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Total Requerimientos
                </span>
                <div className="w-9 h-9 rounded-xl bg-cyan-600 text-white flex items-center justify-center shrink-0">
                  <LayoutDashboard className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-black text-slate-900 dark:text-white mt-2 tabular-nums">
                {total}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400 mt-2 font-semibold tabular-nums">
                <span className="text-amber-700 dark:text-amber-400">{reportados} Reportados</span>
                <span>•</span>
                <span className="text-sky-700 dark:text-sky-400">{asignados} Asignados</span>
                <span>•</span>
                <span className="text-emerald-700 dark:text-emerald-400">{resueltos} Resueltos</span>
              </div>
            </div>

            {/* Tasa de Resolución */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-800 transition-colors relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-emerald-600" />
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Tasa de Resolución
                </span>
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <p className="text-3xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {resolutionRate}%
                </p>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                  ({resueltos}/{total})
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-2.5">
                <div className="h-full bg-emerald-500 rounded-full transition-all duration-500" style={{ width: `${resolutionRate}%` }} />
              </div>
            </div>

            {/* Tiempo Promedio */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-amber-300 dark:hover:border-amber-800 transition-colors relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-amber-500" />
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Tiempo Promedio Solución
                </span>
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-black text-slate-900 dark:text-white mt-2 tabular-nums">
                {metrics?.tiempoPromedioResolucionHoras || 0}{' '}
                <span className="text-base font-semibold text-slate-600 dark:text-slate-400">horas</span>
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-2 font-medium">
                Desde asignación hasta cierre técnico
              </p>
            </div>

            {/* Satisfacción Promedio CSAT */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-violet-300 dark:hover:border-violet-800 transition-colors relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-violet-600" />
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Satisfacción CSAT
                </span>
                <div className="w-9 h-9 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
                  <Star className="w-4 h-4 fill-white" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <p className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">
                  {metrics?.satisfaccionPromedio || 0}
                </p>
                <span className="text-xs text-violet-700 dark:text-violet-400 font-bold">/ 5.0</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-2 font-medium tabular-nums">
                {totalEncuestas} encuesta{totalEncuestas === 1 ? '' : 's'} ({surveyResponseRate}% de resueltos)
              </p>
            </div>
          </div>

          {/* Analytics Row: Tendencia Mensual + Donut de Estado */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Tendencia Mensual Creados vs Resueltos */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    <span>Evolución Mensual: Creados vs. Resueltos</span>
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    Pasa el cursor sobre cualquier mes para ver el detalle exacto.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-cyan-600" /> Creados
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Resueltos
                  </span>
                </div>
              </div>

              {trendList.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 italic py-10 text-center">
                  Sin datos históricos suficientes aún.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 pt-2 items-end min-h-[190px]">
                  {trendList.map((m, idx) => {
                    const hCreados = Math.max(8, Math.round((m.creados / maxTrendVal) * 130));
                    const hResueltos = Math.max(m.resueltos > 0 ? 8 : 2, Math.round((m.resueltos / maxTrendVal) * 130));
                    const pct = m.creados > 0 ? Math.round((m.resueltos / m.creados) * 100) : 0;
                    const isHovered = hoveredTrendIdx === idx;
                    return (
                      <div
                        key={m.periodo}
                        onMouseEnter={() => setHoveredTrendIdx(idx)}
                        onMouseLeave={() => setHoveredTrendIdx(null)}
                        className={`relative flex flex-col items-center p-2 rounded-xl border transition-colors cursor-default ${
                          isHovered
                            ? 'bg-slate-50 dark:bg-slate-800/80 border-cyan-300 dark:border-cyan-700'
                            : 'border-transparent hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        {isHovered && (
                          <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-950 text-white text-[10px] font-bold shadow-lg border border-slate-700">
                            {m.creados} creados • {m.resueltos} resueltos ({pct}%)
                          </div>
                        )}
                        <div className="flex items-end gap-1.5 h-[138px]">
                          <div className="flex flex-col items-center gap-1">
                            <span className="text-[10px] font-bold text-cyan-700 dark:text-cyan-400 tabular-nums">{m.creados}</span>
                            <div
                              className="w-5 sm:w-6 rounded-t-md bg-cyan-600 transition-all duration-300"
                              style={{ height: `${hCreados}px` }}
                            />
                          </div>
                          <div className="flex flex-col items-center gap-1">
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">{m.resueltos}</span>
                            <div
                              className="w-5 sm:w-6 rounded-t-md bg-emerald-500 transition-all duration-300"
                              style={{ height: `${hResueltos}px` }}
                            />
                          </div>
                        </div>
                        <span className="text-[10.5px] font-bold text-slate-700 dark:text-slate-300 mt-2">
                          {m.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Donut de Distribución por Estado */}
            <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <PieChart className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Estado Actual de Tickets</span>
              </h3>

              <div className="flex items-center justify-center py-1">
                <div className="relative w-36 h-36">
                  <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                    <circle
                      cx="50" cy="50" r="42"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="12"
                      className="text-slate-100 dark:text-slate-800"
                    />
                    {total > 0 && statusSlices.map((s) => {
                      if (s.val <= 0) return null;
                      const dash = (s.val / total) * circ;
                      const el = (
                        <circle
                          key={s.key}
                          cx="50" cy="50" r="42"
                          fill="none"
                          stroke={s.color}
                          strokeWidth="12"
                          strokeDasharray={`${dash} ${circ - dash}`}
                          strokeDashoffset={-runningOffset}
                          className="transition-all duration-500"
                        />
                      );
                      runningOffset += dash;
                      return el;
                    })}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{total}</span>
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Tickets</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {statusSlices.map((s) => {
                  const pct = total > 0 ? Math.round((s.val / total) * 100) : 0;
                  return (
                    <div key={s.key} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${s.dot}`} />
                        {s.key}
                      </span>
                      <span className="text-[11px] font-black text-slate-900 dark:text-white tabular-nums">
                        {s.val} <span className="text-slate-500 dark:text-slate-400 font-semibold">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Technician Workload Table & Secondary Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Carga por Técnico */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center space-x-2">
                  <Users className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
                  <span>Carga de Trabajo y Rendimiento por Técnico</span>
                </h3>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                  {metrics?.cargaPorTecnico.length || 0} Especialistas
                </span>
              </div>

              {/* Vista en Tabla para Desktop */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 font-extrabold uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-700">
                      <th className="py-3 px-3">Técnico Especialista</th>
                      <th className="py-3 px-3 text-center">En Proceso</th>
                      <th className="py-3 px-3 text-center">Resueltos</th>
                      <th className="py-3 px-3 text-center">Efectividad</th>
                      <th className="py-3 px-3 text-center">T. Medio</th>
                      <th className="py-3 px-3 text-center">CSAT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedTechWorkload.map((tec) => {
                      const handled = tec.asignados + tec.resueltos;
                      const eff = handled > 0 ? Math.round((tec.resueltos / handled) * 100) : 0;
                      return (
                        <tr key={tec.tecnicoId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                          <td
                            className="py-3 px-3 font-bold text-slate-900 dark:text-white flex items-center space-x-2.5 cursor-pointer group"
                            onClick={() => setSelectedTechIdForHistory(tec.tecnicoId)}
                            title="Clic para ver récord de atenciones y reseñas"
                          >
                            {tec.fotoPerfil ? (
                              <img
                                src={getAssetUrl(tec.fotoPerfil)}
                                alt={tec.tecnicoNombre}
                                className="w-7 h-7 rounded-full object-cover border border-cyan-300 dark:border-cyan-700 shrink-0"
                              />
                            ) : (
                              <span className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-extrabold flex items-center justify-center text-[10px] shrink-0">
                                {tec.tecnicoNombre.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <span className="group-hover:text-cyan-700 dark:group-hover:text-cyan-400 transition-colors">{tec.tecnicoNombre}</span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-bold border border-sky-200 dark:border-sky-800 tabular-nums">
                              {tec.asignados}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800 tabular-nums">
                              {tec.resueltos}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center justify-center gap-1.5">
                              <div className="w-14 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${eff}%` }} />
                              </div>
                              <span className="text-[10.5px] font-bold text-slate-700 dark:text-slate-300 tabular-nums w-8 text-right">{eff}%</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                            {tec.tiempoPromedioHoras > 0 ? `${tec.tiempoPromedioHoras}h` : '—'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            {tec.calificacionPromedio > 0 ? (
                              <span className="inline-flex items-center text-amber-700 dark:text-amber-300 font-bold space-x-1 tabular-nums">
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                <span>{tec.calificacionPromedio}</span>
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400 italic text-[11px]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Vista en Tarjetas para Móviles */}
              <div className="block sm:hidden space-y-2.5">
                {paginatedTechWorkload.map((tec) => (
                  <div
                    key={tec.tecnicoId}
                    className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2.5 cursor-pointer"
                    onClick={() => setSelectedTechIdForHistory(tec.tecnicoId)}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2.5">
                        {tec.fotoPerfil ? (
                          <img
                            src={getAssetUrl(tec.fotoPerfil)}
                            alt={tec.tecnicoNombre}
                            className="w-8 h-8 rounded-full object-cover border border-cyan-300 dark:border-cyan-700"
                          />
                        ) : (
                          <span className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-extrabold flex items-center justify-center text-xs">
                            {tec.tecnicoNombre.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 dark:text-white text-xs">{tec.tecnicoNombre}</span>
                      </div>
                      {tec.calificacionPromedio > 0 ? (
                        <span className="inline-flex items-center text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded-full font-bold text-xs space-x-1">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                          <span>{tec.calificacionPromedio}</span>
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400 text-[10px]">Sin CSAT</span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/80 dark:border-slate-700 text-center">
                      <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">En Proceso</span>
                        <span className="text-xs font-black text-sky-700 dark:text-sky-400 tabular-nums">{tec.asignados}</span>
                      </div>
                      <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Resueltos</span>
                        <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{tec.resueltos}</span>
                      </div>
                      <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">T. Medio</span>
                        <span className="text-xs font-black text-slate-800 dark:text-slate-200 tabular-nums">{tec.tiempoPromedioHoras > 0 ? `${tec.tiempoPromedioHoras}h` : '—'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <PaginationControls
                currentPage={techWorkloadPage}
                totalItems={techWorkloadList.length}
                itemsPerPage={itemsPerPage}
                onPageChange={setTechWorkloadPage}
                itemLabel="especialistas"
              />
            </div>

            {/* Columna derecha: Volumen por Servicio + Urgencia + Distribución CSAT */}
            <div className="space-y-5">
              {/* Categorías */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3.5">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    <span>Volumen por Servicio</span>
                  </h3>
                  {(metrics?.volumenPorCategoria.length || 0) > 7 && (
                    <button
                      type="button"
                      onClick={() => setShowAllCategories((v) => !v)}
                      className="text-[11px] font-bold text-cyan-700 dark:text-cyan-400 hover:underline cursor-pointer"
                    >
                      {showAllCategories ? 'Ver menos' : `Ver todos (${metrics?.volumenPorCategoria.length})`}
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {visibleCats.map((cat) => {
                    const pct = total > 0 ? Math.round((cat.total / total) * 100) : 0;
                    return (
                      <div key={cat.categoriaId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate" title={cat.categoriaNombre}>
                            {cat.categoriaNombre}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white shrink-0 tabular-nums">
                            {cat.total} <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">({pct}%)</span>
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-cyan-600 dark:bg-cyan-500 h-full rounded-full transition-all duration-500"
                            style={{ width: `${total > 0 ? (cat.total / total) * 100 : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Urgencias */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
                <h3 className="text-sm font-black text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <span>Volumen por Urgencia</span>
                </h3>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {(metrics?.volumenPorUrgencia || []).map((urg) => {
                    const st = urgencyStyles[String(urg.urgencia).toUpperCase()] || urgencyStyles.BAJA;
                    const pct = total > 0 ? Math.round((urg.total / total) * 100) : 0;
                    return (
                      <div
                        key={urg.urgencia}
                        className={`p-3 rounded-xl border ${st.bg} ${st.border} space-y-1.5`}
                      >
                        <div className="flex items-center justify-between">
                          <span className={`text-[10.5px] font-black uppercase ${st.text}`}>{urg.urgencia}</span>
                          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 tabular-nums">{pct}%</span>
                        </div>
                        <span className="text-xl font-black text-slate-900 dark:text-white block tabular-nums">{urg.total}</span>
                        <div className="w-full h-1.5 bg-white/70 dark:bg-slate-900/50 rounded-full overflow-hidden">
                          <div className={`h-full ${st.bar} rounded-full`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Distribución CSAT */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
                <h3 className="text-sm font-black text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
                  <span>Distribución de Calificaciones</span>
                </h3>

                <div className="space-y-2">
                  {csatDist.map((row) => {
                    const pct = totalEncuestas > 0 ? Math.round((row.total / totalEncuestas) * 100) : 0;
                    return (
                      <div key={row.estrellas} className="flex items-center gap-2 text-xs">
                        <span className="w-9 font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-0.5 tabular-nums">
                          {row.estrellas} <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        </span>
                        <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-400 rounded-full transition-all duration-500"
                            style={{ width: `${(row.total / maxCsatTotal) * 100}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-bold text-slate-700 dark:text-slate-300 tabular-nums text-[11px]">
                          {row.total} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Top Dependencias / Facultades Solicitantes */}
          {topDeps.length > 0 && (
            <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <h3 className="text-sm font-black text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2.5 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Top Dependencias &amp; Facultades con Mayor Demanda</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {topDeps.map((dep, i) => {
                  const pct = total > 0 ? Math.round((dep.total / total) * 100) : 0;
                  return (
                    <div
                      key={dep.dependencia}
                      className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-md bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            {i + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug" title={dep.dependencia}>
                            {dep.dependencia}
                          </span>
                        </div>
                        <span className="text-sm font-black text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                          {dep.total}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                          style={{ width: `${(dep.total / maxDepVal) * 100}%` }}
                        />
                      </div>
                      <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 block tabular-nums">
                        {pct}% del total de requerimientos
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        );
      })()}

      {/* Historial de Auditoría & Trazabilidad */}
      {activeSubTab === 'audit' && (
        <div className="space-y-5 print:hidden">
          {/* KPIs de Auditoría */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Total Eventos Cargados</div>
              <div className="text-2xl font-black text-slate-900 mt-1">{auditStats.total}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Trazabilidad inmutable del sistema</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-emerald-200/80 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Acciones Hoy</div>
              <div className="text-2xl font-black text-emerald-700 mt-1">{auditStats.todayCount}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Operaciones registradas hoy</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-sky-200/80 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Usuarios Distintos</div>
              <div className="text-2xl font-black text-sky-700 mt-1">{auditStats.distinctUsers}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Actores con movimientos recientes</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-amber-200/80 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Cambios Críticos</div>
              <div className="text-2xl font-black text-amber-700 mt-1">{auditStats.criticalCount}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Derivaciones, reaperturas o cierres</div>
            </div>
          </div>

          <div className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                  <History className="w-5 h-5 text-unalm-600" />
                  <span>Logs de Auditoría y Trazabilidad del Sistema</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registro inmutable con análisis automático por evento: quién modificó, qué cambió, red de origen y secuencia del ticket.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadData()}
                    placeholder="Buscar código, usuario, IP o cambio..."
                    className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-unalm-500/30"
                  />
                </div>

                <select
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white text-slate-700 font-semibold"
                >
                  <option value="">Todas las acciones</option>
                  <option value="CREACION_TICKET">Creación de Ticket</option>
                  <option value="ASIGNACION_TECNICO">Asignación de Técnico</option>
                  <option value="DERIVACION_TICKET">Derivación / Reasignación</option>
                  <option value="CAMBIO_ESTADO">Cambio de Estado</option>
                  <option value="REAPERTURA_TICKET">Reapertura de Ticket</option>
                  <option value="CIERRE_EXCEPCIONAL">Cierre Excepcional</option>
                  <option value="ENCUESTA_SATISFACCION">Encuesta CSAT</option>
                </select>

                <button
                  type="button"
                  onClick={loadData}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            {/* Vista en Tabla para Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[960px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-3 px-3">FECHA & HORA</th>
                    <th className="py-3 px-3">TICKET</th>
                    <th className="py-3 px-3">RESPONSABLE</th>
                    <th className="py-3 px-3">ACCIÓN</th>
                    <th className="py-3 px-3">CAMBIO (ANTERIOR → NUEVO)</th>
                    <th className="py-3 px-3">RED / IP</th>
                    <th className="py-3 px-3 text-right">ANÁLISIS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No hay registros de auditoría que coincidan con la búsqueda.
                      </td>
                    </tr>
                  ) : (
                    paginatedAuditLogs.map((log: any) => {
                      const badge = formatAuditActionLabel(log.accion);
                      const isCampus = log.red_info?.scope === 'RED_INTERNA_UNALM';
                      const isExternal = log.red_info?.scope === 'RED_EXTERNA';
                      return (
                        <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap font-mono text-[11px]">
                            {new Date(log.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-unalm-700 whitespace-nowrap">
                            {log.ticket_codigo || (log.ticket_id ? `ID #${log.ticket_id}` : 'Sistema')}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-800">{log.usuario_nombre || 'Sistema'}</div>
                            {log.usuario_rol && (
                              <div className="text-[10px] text-slate-400">{log.usuario_rol}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] border ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 max-w-xs">
                            {log.campo_modificado && (
                              <span className="text-[10px] font-mono text-slate-400 block">{log.campo_modificado}</span>
                            )}
                            <div className="truncate text-[11px]">
                              {log.valor_anterior ? (
                                <>
                                  <span className="text-slate-400 line-through">{log.valor_anterior}</span>
                                  <span className="mx-1 text-slate-400">→</span>
                                </>
                              ) : null}
                              <span className="text-slate-800 font-semibold">{log.valor_nuevo || '—'}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {log.red_info?.ip && log.red_info.ip !== '-' ? (
                              <div className="space-y-0.5">
                                <span className="font-mono text-[11px] text-slate-700 block">{log.red_info.ip}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    isCampus
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : isExternal
                                        ? 'bg-rose-50 text-rose-700'
                                        : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {log.red_info.label}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[11px]">Interno</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedAuditLogId(log.id)}
                              className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold inline-flex items-center space-x-1 cursor-pointer transition-colors"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Analizar</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Vista en Tarjetas para Móviles */}
            <div className="block md:hidden space-y-2.5">
              {auditLogs.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  No hay registros de auditoría que coincidan con la búsqueda.
                </div>
              ) : (
                paginatedAuditLogs.map((log: any) => {
                  const badge = formatAuditActionLabel(log.accion);
                  return (
                    <div key={log.id} className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-unalm-700 text-xs">
                          {log.ticket_codigo || (log.ticket_id ? `ID #${log.ticket_id}` : 'Sistema')}
                        </span>
                        <span className="text-slate-400 font-mono text-[10px]">
                          {new Date(log.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 truncate">
                          {log.usuario_nombre || 'Sistema'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] border shrink-0 ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>

                      {(log.campo_modificado || log.valor_nuevo) && (
                        <div className="bg-white p-2 rounded-xl border border-slate-100 text-[11px] space-y-1">
                          {log.campo_modificado && (
                            <div className="text-slate-500">
                              <span className="text-slate-400 font-medium">Campo: </span>
                              <span className="font-mono text-slate-700">{log.campo_modificado}</span>
                            </div>
                          )}
                          {log.valor_anterior && (
                            <div className="text-slate-400 truncate">
                              <span className="font-medium">Ant: </span>{log.valor_anterior}
                            </div>
                          )}
                          {log.valor_nuevo && (
                            <div className="text-slate-800 font-medium truncate">
                              <span className="text-slate-400 font-medium">Nuevo: </span>{log.valor_nuevo}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setSelectedAuditLogId(log.id)}
                          className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-[10px] font-bold inline-flex items-center space-x-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Analizar / Trazar</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <PaginationControls
              currentPage={auditLogsPage}
              totalItems={auditLogs.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setAuditLogsPage}
              itemLabel="eventos de auditoría"
            />
          </div>

          <AuditLogTraceModal
            isOpen={Boolean(selectedAuditLogId)}
            onClose={() => setSelectedAuditLogId(null)}
            logId={selectedAuditLogId}
          />
        </div>
      )}

      {/* Usuarios Conectados en Línea */}
      {activeSubTab === 'online' && (
        <div className="space-y-5 print:hidden">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Conectados en Línea</div>
              <div className="text-2xl font-black text-emerald-700 mt-1">{onlineUsers.length}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Activos en los últimos {onlineWindowMinutes} min</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Red Campus UNALM</div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {onlineUsers.filter((u) => u.redInfo?.scope === 'RED_INTERNA_UNALM').length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Sesiones desde red interna</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-sky-200 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Red Externa / Remoto</div>
              <div className="text-2xl font-black text-sky-700 mt-1">
                {onlineUsers.filter((u) => u.redInfo?.scope === 'RED_EXTERNA').length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Sesiones fuera del campus</div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Usuarios Conectados en Línea</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Personal y solicitantes con sesión iniciada y actividad reciente en el sistema.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={onlineWindowMinutes}
                  onChange={(e) => {
                    const mins = Number(e.target.value);
                    setOnlineWindowMinutes(mins);
                    loadOnlineUsers(mins);
                  }}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700"
                >
                  <option value={5}>Activos últimos 5 min</option>
                  <option value={10}>Activos últimos 10 min</option>
                  <option value={30}>Activos últimos 30 min</option>
                  <option value={60}>Activos última hora</option>
                </select>
                <button
                  type="button"
                  onClick={() => loadOnlineUsers(onlineWindowMinutes)}
                  disabled={loadingOnlineUsers}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingOnlineUsers ? 'animate-spin' : ''}`} />
                  <span>Actualizar Lista</span>
                </button>
              </div>
            </div>

            {loadingOnlineUsers && onlineUsers.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">Consultando sesiones activas...</p>
            ) : onlineUsers.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No hay otros usuarios con actividad registrada en los últimos {onlineWindowMinutes} minutos.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[820px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                      <th className="py-3 px-3">USUARIO</th>
                      <th className="py-3 px-3">ROL EN SISTEMA</th>
                      <th className="py-3 px-3">DEPENDENCIA</th>
                      <th className="py-3 px-3">IP &amp; RED</th>
                      <th className="py-3 px-3">DISPOSITIVO</th>
                      <th className="py-3 px-3 text-right">ÚLTIMA ACTIVIDAD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {onlineUsers.map((u) => {
                      const isCampus = u.redInfo?.scope === 'RED_INTERNA_UNALM';
                      const secs = Number(u.segundosInactivo || 0);
                      const lastSeenLabel =
                        secs < 45
                          ? 'Ahora mismo'
                          : secs < 120
                            ? 'Hace ~1 min'
                            : `Hace ${Math.round(secs / 60)} min`;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-3">
                            <div className="flex items-center space-x-2.5">
                              {u.fotoPerfil ? (
                                <img
                                  src={getAssetUrl(u.fotoPerfil)}
                                  alt={u.nombreCompleto}
                                  className="w-8 h-8 rounded-full object-cover border border-emerald-300 shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[11px] flex items-center justify-center border border-emerald-200 shrink-0">
                                  {(u.nombres || 'U').slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                  <span className="truncate">{u.nombreCompleto}</span>
                                </div>
                                <div className="font-mono text-[10px] text-slate-500 truncate">{u.email}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[10px]">
                              {u.rolesNombres || u.rolNombre}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 max-w-[200px] truncate" title={u.facultadDependencia}>
                            {u.facultadDependencia}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <Globe className={`w-3.5 h-3.5 ${isCampus ? 'text-emerald-600' : 'text-sky-600'}`} />
                              <span className="font-mono text-[11px] font-semibold text-slate-700">{u.redInfo?.ip || '-'}</span>
                            </div>
                            <span
                              className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                isCampus ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'
                              }`}
                            >
                              {u.redInfo?.label || 'Desconocida'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 text-[11px]">
                            <div className="flex items-center gap-1">
                              <Monitor className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{u.dispositivoResumen}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px]">
                              {lastSeenLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Seguridad Anti-Fuerza Bruta & Alertas de Acceso Anómalo (Solo Admin General) */}
      {activeSubTab === 'security' && isSuperAdmin && (
        <div className="space-y-6 print:hidden">
          {/* Tarjetas KPI de comprensión rápida */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-rose-200/80 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Bloqueos Vigentes Ahora</div>
              <div className="text-2xl font-black text-rose-700 mt-1">{securityStats.activeBlockedCount}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Accesos temporalmente restringidos</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-amber-200/80 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">En Observación (Sin Bloqueo)</div>
              <div className="text-2xl font-black text-amber-700 mt-1">{securityStats.watchingCount}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Con 2 a 4/9 fallos recientes</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-indigo-200/80 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Posible Error DNI / Usuario</div>
              <div className="text-2xl font-black text-indigo-700 mt-1">{securityStats.dniOrUnknownCount}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Ingresaron 8 dígitos en vez de usuario</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Origen Red Externa (Internet)</div>
              <div className="text-2xl font-black text-slate-800 mt-1">{securityStats.externalNetworkCount}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Fuera de subred Campus UNALM</div>
            </div>
          </div>

          {/* Guía rápida de lectura */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex items-start space-x-2">
              <Info className="w-4 h-4 text-unalm-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800">¿Cómo se mide?</strong> El sistema protege por separado{' '}
                <strong className="text-slate-800">por Cuenta/Usuario</strong> (bloquea a los 5, 8 y 12 fallos) y{' '}
                <strong className="text-slate-800">por Dirección IP</strong> (bloquea a los 10, 15 y 25 fallos).{' '}
                <em>&ldquo;En observación&rdquo;</em> significa fallos acumulados que aún no alcanzan el umbral de bloqueo. Usa{' '}
                <strong className="text-unalm-700">Analizar / Trazar</strong> para identificar al usuario y los equipos vinculados.
              </span>
            </div>
          </div>

          {/* Monitor de Cuentas e IPs */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                  <ShieldCheck className="w-5 h-5 text-rose-600" />
                  <span>Cuentas e IPs bajo Seguimiento y Bloqueo Progresivo</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Identidad detectada, red de origen (Campus vs Externa) y rastreo completo por incidente.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={securitySearch}
                    onChange={(e) => {
                      setSecuritySearch(e.target.value);
                      setSecurityPage(1);
                    }}
                    placeholder="Buscar DNI, correo, IP o nombre..."
                    className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-unalm-500/30 w-56"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadData}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            {/* Filtros de categoría */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'ALL', label: `Todos (${securityLocks.length})` },
                { id: 'BLOCKED', label: `Bloqueados (${securityStats.activeBlockedCount})` },
                { id: 'WATCH', label: `En Observación (${securityStats.watchingCount})` },
                { id: 'EMAIL', label: 'Por Cuenta / DNI' },
                { id: 'IP', label: 'Por Dirección IP' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSecurityScopeFilter(tab.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    securityScopeFilter === tab.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredSecurityLocks.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No hay registros de bloqueo ni observación que coincidan con el filtro actual.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[1040px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                      <th className="py-2.5 px-3">IDENTIDAD / OBJETIVO</th>
                      <th className="py-2.5 px-3">CONTROL</th>
                      <th className="py-2.5 px-3">FECHA Y HORA</th>
                      <th className="py-2.5 px-3 text-center">FALLOS / UMBRAL</th>
                      <th className="py-2.5 px-3">ORIGEN DE RED & DISPOSITIVO</th>
                      <th className="py-2.5 px-3">ESTADO ACTUAL</th>
                      <th className="py-2.5 px-3 text-right">ACCIÓN</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSecurityLocks.map((lk) => {
                      const isBlocked = Number(lk.remaining_sec) > 0;
                      const threshold = Number(lk.umbral_bloqueo || (lk.tipo === 'IP' ? 10 : 5));
                      const pct = Math.min(100, Math.round((Number(lk.intentos_fallidos || 0) / threshold) * 100));
                      const isCampus = lk.red_info?.scope === 'RED_INTERNA_UNALM';
                      const isExternal = lk.red_info?.scope === 'RED_EXTERNA';

                      return (
                        <tr key={lk.clave} className="hover:bg-slate-50/90 transition-colors">
                          <td className="py-3 px-3">
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-extrabold text-slate-900 text-xs">
                                  {lk.identificador_limpio || lk.clave}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border ${
                                    lk.subtipo_identificador === 'DNI_POSIBLE'
                                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                      : lk.tipo === 'IP'
                                        ? isExternal
                                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : 'bg-slate-100 text-slate-700 border-slate-200'
                                  }`}
                                >
                                  {lk.subtipo_etiqueta || lk.tipo}
                                </span>
                              </div>
                              {lk.usuario_vinculado ? (
                                <div className="text-[11px] font-semibold text-emerald-800">
                                  {lk.usuario_vinculado.nombreCompleto}
                                  <span className="text-slate-400 font-normal">
                                    {' '}• {lk.usuario_vinculado.facultadDependencia}
                                  </span>
                                </div>
                              ) : lk.tipo === 'IP' && Number(lk.ip_cuentas_relacionadas) > 0 ? (
                                <div className="text-[11px] text-slate-500">
                                  {lk.ip_cuentas_relacionadas} cuenta(s) probadas desde esta IP
                                  {lk.ultimo_email_intentado ? ` (última: ${lk.ultimo_email_intentado})` : ''}
                                </div>
                              ) : (
                                <div className="text-[11px] text-slate-400 italic">
                                  {lk.subtipo_identificador === 'DNI_POSIBLE'
                                    ? 'Usuario ingresó posible DNI en vez de usuario A.D.'
                                    : 'No coincide con cuenta registrada en BD'}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                                lk.tipo === 'IP'
                                  ? 'bg-sky-50 text-sky-800 border-sky-200'
                                  : 'bg-violet-50 text-violet-800 border-violet-200'
                              }`}
                            >
                              {lk.tipo === 'IP' ? 'Dirección IP' : 'Cuenta / Usuario'}
                            </span>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {lk.ultimo_intento ? (
                              <div className="space-y-0.5">
                                <div className="font-bold text-slate-800 text-[11px]">
                                  {new Date(lk.ultimo_intento).toLocaleDateString('es-PE', {
                                    timeZone: 'America/Lima',
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric',
                                  })}
                                </div>
                                <div className="font-mono text-[10px] text-slate-500">
                                  {new Date(lk.ultimo_intento).toLocaleTimeString('es-PE', {
                                    timeZone: 'America/Lima',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}
                                </div>
                                {isBlocked && lk.bloqueado_hasta && (
                                  <div className="text-[9px] font-bold text-rose-700">
                                    Hasta:{' '}
                                    {new Date(lk.bloqueado_hasta).toLocaleTimeString('es-PE', {
                                      timeZone: 'America/Lima',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex flex-col items-center min-w-[74px]">
                              <span className="font-black text-rose-700 text-xs">
                                {lk.intentos_fallidos} <span className="text-slate-400 font-semibold">/ {threshold}</span>
                              </span>
                              <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                                <div
                                  className={`h-full rounded-full ${isBlocked ? 'bg-rose-600' : 'bg-amber-500'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <Globe className={`w-3.5 h-3.5 shrink-0 ${isCampus ? 'text-emerald-600' : isExternal ? 'text-rose-600' : 'text-slate-400'}`} />
                                <span className="font-mono font-semibold text-slate-700">{lk.ultima_ip || '-'}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    isCampus
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : isExternal
                                        ? 'bg-rose-50 text-rose-700'
                                        : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {lk.red_info?.label || '—'}
                                </span>
                              </div>
                              {lk.dispositivo_resumen && lk.dispositivo_resumen !== 'Navegador no registrado' && (
                                <div className="text-[10px] text-slate-500 flex items-center gap-1">
                                  <Monitor className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span>{lk.dispositivo_resumen}</span>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {isBlocked ? (
                              <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200 font-extrabold text-[10px]">
                                Bloqueado (~{Math.ceil(Number(lk.remaining_sec) / 60)} min)
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-extrabold text-[10px]">
                                En observación
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setTraceQuery({ clave: lk.clave })}
                                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold inline-flex items-center space-x-1 cursor-pointer transition-colors"
                                title="Ver análisis detallado, rastreo por IP y línea de tiempo"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Analizar / Trazar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUnlockSecurityKey(lk.clave)}
                                className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold inline-flex items-center space-x-1 cursor-pointer transition-colors"
                                title={isBlocked ? 'Levantar bloqueo temporal ahora' : 'Reiniciar contador de fallos a cero'}
                              >
                                <Unlock className="w-3 h-3" />
                                <span>{isBlocked ? 'Desbloquear' : 'Limpiar'}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Registro Cronológico de Alertas e Intentos Fallidos */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                  <ShieldAlert className="w-5 h-5 text-amber-600" />
                  <span>Bitácora Cronológica de Accesos Anómalos y Fallidos ({filteredSecurityAlerts.length})</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Historial detallado con dispositivo, usuario identificado y acceso directo al rastreo completo.
                </p>
              </div>
            </div>

            {filteredSecurityAlerts.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">Sin alertas registradas para el criterio actual.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse min-w-[920px]">
                    <thead>
                      <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                        <th className="py-2.5 px-3">FECHA Y HORA</th>
                        <th className="py-2.5 px-3">EVENTO</th>
                        <th className="py-2.5 px-3">CUENTA / USUARIO INVOLUCRADO</th>
                        <th className="py-2.5 px-3">IP ORIGEN & DISPOSITIVO</th>
                        <th className="py-2.5 px-3 text-center">INTENTOS</th>
                        <th className="py-2.5 px-3">DETALLE</th>
                        <th className="py-2.5 px-3 text-right">TRAZABILIDAD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedSecurityAlerts.map((al) => {
                        const badge = formatAlertTypeLabel(al.tipo_alerta);
                        const isCampus = al.red_info?.scope === 'RED_INTERNA_UNALM';
                        return (
                          <tr key={al.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {new Date(al.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded border font-bold text-[10px] ${badge.cls}`}>
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-mono font-bold text-slate-800">{al.email_intentado || '-'}</div>
                              {al.usuario_vinculado ? (
                                <div className="text-[10px] font-semibold text-emerald-700">
                                  {al.usuario_vinculado.nombreCompleto}
                                </div>
                              ) : al.subtipo_etiqueta ? (
                                <div className="text-[10px] text-slate-400">{al.subtipo_etiqueta}</div>
                              ) : null}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-slate-700 font-semibold">{al.ip_origen || '-'}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    isCampus ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                                  }`}
                                >
                                  {al.red_info?.label || '—'}
                                </span>
                              </div>
                              {al.dispositivo_resumen && (
                                <div className="text-[10px] text-slate-400 mt-0.5">{al.dispositivo_resumen}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center font-black text-slate-800">{al.intentos}</td>
                            <td className="py-2.5 px-3 text-slate-600 max-w-[240px]">{al.detalles}</td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setTraceQuery({
                                    email: al.email_intentado || undefined,
                                    ip: al.ip_origen || undefined,
                                  })
                                }
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 border border-slate-200 rounded-lg text-[11px] font-bold inline-flex items-center space-x-1 cursor-pointer transition-colors"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Trazar</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <PaginationControls
                  currentPage={securityPage}
                  totalItems={filteredSecurityAlerts.length}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setSecurityPage}
                  itemLabel="alertas de seguridad"
                />
              </>
            )}
          </div>

          <SecurityIncidentTraceModal
            isOpen={Boolean(traceQuery)}
            onClose={() => setTraceQuery(null)}
            query={traceQuery}
            onUnlocked={loadData}
          />
        </div>
      )}

      {/* DEDICATED OFFICIAL EXECUTIVE REPORT MODAL & PRINTABLE VIEW */}
      {showExecutiveReportModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 print:p-0 print:bg-white print:static print:block printable-report-wrapper"
          style={{ margin: 0, top: 0, left: 0, right: 0, bottom: 0, width: '100vw', height: '100vh' }}
        >
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl overflow-hidden print:border-none print:shadow-none print:max-w-none print:w-full printable-report-card">
            {/* Top Toolbar in Modal (hidden when printing) */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between print:hidden">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-unalm-600/30 flex items-center justify-center border border-unalm-500/30">
                  <FileText className="w-4 h-4 text-unalm-300" />
                </div>
                <div>
                  <span className="font-extrabold text-sm block leading-tight">Vista Previa de Informe Ejecutivo Oficial</span>
                  <span className="text-[10px] text-slate-400">Listo para imprimir o guardar directamente como PDF A4</span>
                </div>
              </div>

              <div className="flex items-center space-x-3">
                <button
                  onClick={handlePrintDocument}
                  className="px-4 py-2 bg-unalm-600 hover:bg-unalm-500 text-white rounded-xl text-xs font-extrabold shadow-md transition-all flex items-center space-x-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir / Guardar como PDF</span>
                </button>

                <button
                  onClick={() => setShowExecutiveReportModal(false)}
                  className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
                  title="Cerrar vista previa"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Official Report Document Page Body */}
            <div className="p-8 sm:p-12 space-y-7 bg-white text-slate-900 text-xs leading-relaxed max-h-[85vh] overflow-y-auto print:max-h-none print:p-0 print:overflow-visible print:w-full">
              {/* Header Institution */}
              <div className="border-b-2 border-slate-900 pb-5 flex items-center justify-between gap-6 avoid-page-break">
                <div className="flex items-center space-x-4">
                  <img
                    src="./escudo-color.png"
                    alt="UNALM"
                    className="w-16 h-16 object-contain shrink-0"
                  />
                  <div>
                    <h2 className="text-sm font-black tracking-wide text-slate-900 uppercase">
                      Universidad Nacional Agraria La Molina
                    </h2>
                    <h3 className="text-xs font-bold text-slate-700 uppercase">
                      Oficina de Tecnologías de la Información y Comunicaciones (OTIC)
                    </h3>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      Sistema Integrado de Mesa de Ayuda, Gestión de Incidentes & Requerimientos
                    </p>
                  </div>
                </div>

                <div className="text-right border-l-2 border-slate-200 pl-6 shrink-0">
                  <span className="text-[10px] font-extrabold text-unalm-800 bg-unalm-50 px-2.5 py-1 rounded border border-unalm-300 block uppercase mb-1">
                    Informe Ejecutivo Directivo
                  </span>
                  <p className="text-[11px] text-slate-700 font-mono">
                    <strong>Folio:</strong> INF-OTIC-{new Date().getFullYear()}-{String(new Date().getMonth() + 1).padStart(2, '0')}
                  </p>
                  <p className="text-[11px] text-slate-600 font-mono">
                    <strong>Fecha:</strong> {new Date().toLocaleDateString('es-PE')}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    <strong>Hora:</strong> {new Date().toLocaleTimeString('es-PE')}
                  </p>
                </div>
              </div>

              {/* Title & Scope */}
              <div className="text-center space-y-1 pt-1 avoid-page-break">
                <h1 className="text-lg sm:text-xl font-black text-slate-900 uppercase tracking-tight">
                  Informe de Rendimiento Operativo y Calidad de Servicio
                </h1>
                <p className="text-xs text-slate-600 font-medium">
                  Consolidado oficial de tickets atendidos, productividad del personal técnico y nivel de satisfacción de los usuarios
                </p>
              </div>

              {/* Section 1: KPIs Summary */}
              <div className="space-y-2.5 avoid-page-break">
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-300 pb-1.5 flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 bg-unalm-600 rounded-full inline-block" />
                  <span>1. Resumen General de Indicadores Clave de Gestión (KPIs)</span>
                </h4>

                <div className="grid grid-cols-4 gap-3">
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-300 text-center">
                    <span className="text-[10px] font-bold text-slate-600 uppercase block tracking-wider">Total Requerimientos</span>
                    <span className="text-2xl font-black text-slate-900 mt-1 block">{metrics?.totalTickets || 0}</span>
                    <span className="text-[10px] text-slate-500 font-medium block mt-1">
                      {metrics?.resueltos || 0} resueltos • {(metrics?.reportados || 0) + (metrics?.asignados || 0)} activos
                    </span>
                  </div>
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-300 text-center">
                    <span className="text-[10px] font-bold text-slate-600 uppercase block tracking-wider">Tiempo Promedio</span>
                    <span className="text-2xl font-black text-slate-900 mt-1 block">{metrics?.tiempoPromedioResolucionHoras || 0}h</span>
                    <span className="text-[10px] text-slate-500 font-medium block mt-1">
                      Promedio de resolución
                    </span>
                  </div>
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-300 text-center">
                    <span className="text-[10px] font-bold text-slate-600 uppercase block tracking-wider">Efectividad Operativa</span>
                    <span className="text-2xl font-black text-emerald-700 mt-1 block">{metrics?.cumplimientoSlaPorcentaje || 100}%</span>
                    <span className="text-[10px] text-emerald-700 font-bold block mt-1">
                      Atención conforme
                    </span>
                  </div>
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-300 text-center">
                    <span className="text-[10px] font-bold text-slate-600 uppercase block tracking-wider">Satisfacción CSAT</span>
                    <span className="text-2xl font-black text-amber-600 mt-1 block">⭐ {metrics?.satisfaccionPromedio || 5.0}</span>
                    <span className="text-[10px] text-amber-700 font-bold block mt-1">
                      Escala de 1 a 5 estrellas
                    </span>
                  </div>
                </div>
              </div>

              {/* Section 2: Technician Performance Table */}
              <div className="space-y-2.5 avoid-page-break">
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-300 pb-1.5 flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 bg-unalm-600 rounded-full inline-block" />
                  <span>2. Productividad, Rendimiento y Calidad por Especialista Técnico</span>
                </h4>

                <table className="w-full text-left text-xs border border-slate-300 border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-900 font-black border-b border-slate-300 text-[11px]">
                      <th className="py-2.5 px-3 border-r border-slate-300">TÉCNICO ESPECIALISTA</th>
                      <th className="py-2.5 px-3 text-center border-r border-slate-300">ASIGNADOS</th>
                      <th className="py-2.5 px-3 text-center border-r border-slate-300">RESUELTOS</th>
                      <th className="py-2.5 px-3 text-center border-r border-slate-300">EFICACIA (%)</th>
                      <th className="py-2.5 px-3 text-center border-r border-slate-300">TIEMPO MEDIO</th>
                      <th className="py-2.5 px-3 text-center">CSAT (1-5★)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {metrics?.cargaPorTecnico.map((tec) => {
                      const eficacia = tec.asignados > 0 ? ((tec.resueltos / tec.asignados) * 100).toFixed(0) : '100';
                      return (
                        <tr key={tec.tecnicoId} className="even:bg-slate-50">
                          <td className="py-2 px-3 font-bold text-slate-900 border-r border-slate-200">
                            {tec.tecnicoNombre}
                          </td>
                          <td className="py-2 px-3 text-center border-r border-slate-200 font-semibold">{tec.asignados}</td>
                          <td className="py-2 px-3 text-center font-bold text-emerald-800 border-r border-slate-200">{tec.resueltos}</td>
                          <td className="py-2 px-3 text-center font-bold border-r border-slate-200">{eficacia}%</td>
                          <td className="py-2 px-3 text-center border-r border-slate-200">{tec.tiempoPromedioHoras > 0 ? `${tec.tiempoPromedioHoras}h` : '-'}</td>
                          <td className="py-2 px-3 text-center font-bold text-amber-700">
                            {tec.calificacionPromedio > 0 ? `⭐ ${tec.calificacionPromedio}` : '5.0'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Section 3: Distribution by Category & Urgency */}
              <div className="grid grid-cols-2 gap-6 avoid-page-break">
                <div className="space-y-2">
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-300 pb-1 flex items-center space-x-1.5">
                    <span className="w-2.5 h-2.5 bg-unalm-600 rounded-full inline-block" />
                    <span>3. Demanda por Servicio OTIC</span>
                  </h4>
                  <table className="w-full text-left text-xs border border-slate-300 border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-300 text-[11px]">
                        <th className="py-2 px-3 border-r border-slate-300">SERVICIO TÉCNICO</th>
                        <th className="py-2 px-3 text-right">TOTAL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {metrics?.volumenPorCategoria.map((cat) => (
                        <tr key={cat.categoriaId} className="even:bg-slate-50">
                          <td className="py-1.5 px-3 font-medium border-r border-slate-200">{cat.categoriaNombre}</td>
                          <td className="py-1.5 px-3 text-right font-bold text-slate-900">{cat.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-300 pb-1 flex items-center space-x-1.5">
                    <span className="w-2.5 h-2.5 bg-unalm-600 rounded-full inline-block" />
                    <span>4. Demanda por Nivel de Urgencia</span>
                  </h4>
                  <table className="w-full text-left text-xs border border-slate-300 border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-300 text-[11px]">
                        <th className="py-2 px-3 border-r border-slate-300">NIVEL DE URGENCIA</th>
                        <th className="py-2 px-3 text-right">TOTAL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {metrics?.volumenPorUrgencia.map((urg) => (
                        <tr key={urg.urgencia} className="even:bg-slate-50">
                          <td className="py-1.5 px-3 font-medium border-r border-slate-200">{urg.urgencia}</td>
                          <td className="py-1.5 px-3 text-right font-bold text-slate-900">{urg.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Signatures & Certification block */}
              <div className="pt-12 mt-6 border-t-2 border-slate-300 grid grid-cols-2 gap-12 text-center text-xs avoid-page-break">
                <div className="space-y-1.5">
                  <div className="w-48 border-b-2 border-slate-900 mx-auto mb-2" />
                  <p className="font-extrabold text-slate-900 tracking-wide uppercase">Jefatura / Mesa de Ayuda</p>
                  <p className="text-[11px] text-slate-600">Oficina de Tecnologías de la Información y Comunicaciones</p>
                  <p className="text-[10px] text-slate-400 font-semibold">UNALM</p>
                </div>

                <div className="space-y-1.5">
                  <div className="w-48 border-b-2 border-slate-900 mx-auto mb-2" />
                  <p className="font-extrabold text-slate-900 tracking-wide uppercase">Dirección General de Administración</p>
                  <p className="text-[11px] text-slate-600">Supervisión y Control Directivo</p>
                  <p className="text-[10px] text-slate-400 font-semibold">UNALM</p>
                </div>
              </div>

              {/* Document footer notice */}
              <div className="pt-4 border-t border-slate-200 text-center text-[10px] text-slate-400 font-mono avoid-page-break">
                Documento generado automáticamente por el Sistema de Mesa de Ayuda OTIC - UNALM • Gestión del Servicio Institucional
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Technician History Modal */}
      <TechnicianProfileModal
        isOpen={!!selectedTechIdForHistory}
        onClose={() => setSelectedTechIdForHistory(null)}
        technicianId={selectedTechIdForHistory}
      />
    </div>
  );
};

