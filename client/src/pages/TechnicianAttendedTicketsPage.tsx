import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../services/api';
import { Ticket } from '../types';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, PriorityBadge, UrgencyBadge } from '../components/Badge';
import { TableSkeleton } from '../components/Skeleton';
import {
  Search,
  CheckCircle2,
  Star,
  User,
  Eye,
  Calendar,
  Layers,
  Filter,
  FileCheck2,
  Download,
  Printer,
  FileSpreadsheet,
  Building2,
  Loader2,
  RotateCcw,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { PaginationControls } from '../components/PaginationControls';

interface TechnicianAttendedTicketsPageProps {
  onSelectTicketDetail: (ticketId: number, ticketCode?: string, ticketStatus?: string) => void;
}

function getAttendedByLabel(t: Ticket): string {
  const primary = t.tecnico_nombre?.trim() || 'Sin asignar';
  const support = (t.tecnicos_adicionales || [])
    .map((a) => (a.nombre_completo || `${a.nombres || ''} ${a.apellidos || ''}`).trim())
    .filter(Boolean);
  return support.length > 0 ? `${primary} (+ ${support.join(', ')})` : primary;
}

function toLimaYmd(value?: string | Date | null): string {
  if (!value) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(value));
  } catch {
    return '';
  }
}

export const TechnicianAttendedTicketsPage: React.FC<TechnicianAttendedTicketsPageProps> = ({
  onSelectTicketDetail,
}) => {
  const { user, hasRole } = useAuth();
  const isTechRole = hasRole('TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterRating, setFilterRating] = useState<string>('ALL');
  const [filterCategoryId, setFilterCategoryId] = useState<string>('ALL');
  const [filterTechnicianId, setFilterTechnicianId] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [resolutionSort, setResolutionSort] = useState<'desc' | 'asc'>('desc');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 10;

  useEffect(() => {
    if (showReportModal) {
      document.body.classList.add('has-attended-report-open');
    } else {
      document.body.classList.remove('has-attended-report-open');
    }
    return () => {
      document.body.classList.remove('has-attended-report-open');
    };
  }, [showReportModal]);

  const loadAttendedTickets = async () => {
    try {
      setLoading(true);
      const isTechRole = Boolean(user?.rol && ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG'].includes(user.rol));
      const res = await api.getTickets({
        estado: 'RESUELTO',
        ...(isTechRole && user?.id ? { tecnicoId: user.id.toString() } : {}),
      });

      if (res.success) {
        // Para técnicos, filtrar estrictamente los que atendió él
        let list: Ticket[] = res.data || [];
        if (isTechRole && user?.id) {
          list = list.filter((t) => t.tecnico_id === user.id);
        }
        setTickets(list);
      }
    } catch (err) {
      console.error('Error al cargar tickets atendidos:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttendedTickets();
  }, []);

  const categoryOptions = useMemo(() => {
    const map = new Map<number, string>();
    tickets.forEach((t) => {
      if (t.categoria_id && t.categoria_nombre) {
        map.set(t.categoria_id, t.categoria_nombre);
      }
    });
    return Array.from(map.entries())
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [tickets]);

  const technicianOptions = useMemo(() => {
    const map = new Map<number, string>();
    tickets.forEach((t) => {
      if (t.tecnico_id && t.tecnico_nombre) {
        map.set(t.tecnico_id, t.tecnico_nombre);
      }
    });
    return Array.from(map.entries())
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (q) {
        const hay = [
          t.codigo_correlativo,
          t.titulo,
          t.solicitante_nombre,
          t.solicitante_dependencia,
          t.categoria_nombre,
          getAttendedByLabel(t),
          t.solucion_detalle,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (filterCategoryId !== 'ALL' && String(t.categoria_id) !== filterCategoryId) {
        return false;
      }

      if (filterTechnicianId !== 'ALL') {
        const matchesMain = String(t.tecnico_id) === filterTechnicianId;
        const matchesSupport = Boolean(
          t.tecnicos_adicionales?.some((a) => String(a.id) === filterTechnicianId)
        );
        if (!matchesMain && !matchesSupport) return false;
      }

      if (dateFrom || dateTo) {
        const ymd = toLimaYmd(t.fecha_resolucion || t.actualizado_en);
        if (!ymd) return false;
        if (dateFrom && ymd < dateFrom) return false;
        if (dateTo && ymd > dateTo) return false;
      }

      if (filterRating === 'RATED') return (t.encuesta_puntuacion || 0) > 0;
      if (filterRating === 'UNRATED') return !t.encuesta_puntuacion || t.encuesta_puntuacion === 0;
      if (filterRating === '5_STAR') return t.encuesta_puntuacion === 5;

      return true;
    }).sort((a, b) => {
      const timeA = new Date(a.fecha_resolucion || a.actualizado_en || 0).getTime();
      const timeB = new Date(b.fecha_resolucion || b.actualizado_en || 0).getTime();
      return resolutionSort === 'desc' ? timeB - timeA : timeA - timeB;
    });
  }, [tickets, searchQuery, filterCategoryId, filterTechnicianId, dateFrom, dateTo, filterRating, resolutionSort]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterRating, filterCategoryId, filterTechnicianId, dateFrom, dateTo, resolutionSort, tickets.length]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    filterRating !== 'ALL' ||
    filterCategoryId !== 'ALL' ||
    filterTechnicianId !== 'ALL' ||
    dateFrom ||
    dateTo
  );

  const clearFilters = () => {
    setSearchQuery('');
    setFilterRating('ALL');
    setFilterCategoryId('ALL');
    setFilterTechnicianId('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const totalPages = Math.max(1, Math.ceil(filteredTickets.length / itemsPerPage));
  const paginatedTickets = useMemo(() => {
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * itemsPerPage;
    return filteredTickets.slice(start, start + itemsPerPage);
  }, [filteredTickets, currentPage, totalPages]);

  // Calculate KPIs
  const totalAttended = tickets.length;
  const ratedTickets = tickets.filter((t) => (t.encuesta_puntuacion || 0) > 0);
  const avgRating =
    ratedTickets.length > 0
      ? (ratedTickets.reduce((acc, t) => acc + (t.encuesta_puntuacion || 0), 0) / ratedTickets.length).toFixed(1)
      : '5.0';

  // Exportar Excel profesional (.xlsx via backend ExcelJS)
  const handleExportExcel = async () => {
    if (filteredTickets.length === 0) return;
    try {
      setDownloadingExcel(true);
      await api.downloadAttendedReportExcel({
        search: searchQuery.trim() || undefined,
        filterRating,
        categoriaId: filterCategoryId !== 'ALL' ? Number(filterCategoryId) : undefined,
        tecnicoId: filterTechnicianId !== 'ALL' ? Number(filterTechnicianId) : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
    } catch (err: any) {
      console.error('Error al exportar Excel de atendidos:', err);
      alert(err.message || 'No se pudo exportar el Excel profesional.');
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      setDownloadingPdf(true);
      await api.downloadAttendedReportPdf({
        search: searchQuery.trim() || undefined,
        filterRating,
        categoriaId: filterCategoryId !== 'ALL' ? Number(filterCategoryId) : undefined,
        tecnicoId: filterTechnicianId !== 'ALL' ? Number(filterTechnicianId) : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
    } catch (err: any) {
      console.error('Error al descargar PDF de atendidos:', err);
      alert(err.message || 'No se pudo descargar el reporte PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrintReport = () => {
    setShowReportModal(true);
  };

  return (
    <div className="space-y-4 w-full max-w-[1600px] min-w-0 mx-auto px-2 sm:px-4 py-1.5 sm:py-3 animate-soft-fade-up overflow-hidden">
      {/* Header Banner */}
      <div className="relative bg-gradient-to-br from-[#004624] via-[#006837] to-[#0f766e] dark:from-slate-900 dark:via-emerald-950/80 dark:to-slate-900 rounded-3xl p-5 sm:p-7 text-white shadow-lg border border-emerald-400/20 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-5 overflow-hidden">
        <div className="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-emerald-300/15 blur-3xl pointer-events-none" />
        <div className="relative z-10">
          <div className="inline-flex items-center space-x-2 text-emerald-200 dark:text-emerald-400 font-extrabold text-[11px] uppercase tracking-wider mb-1.5 bg-white/10 dark:bg-emerald-950/60 px-2.5 py-1 rounded-full border border-white/15 dark:border-emerald-800/70">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Historial Técnico de Atención Cerrada</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Mis Requerimientos Atendidos
          </h1>
          <p className="mt-1 text-emerald-50/85 dark:text-slate-300 text-xs sm:text-sm max-w-2xl leading-relaxed">
            Consulte el registro histórico de todas las incidencias y solicitudes técnicas resueltas, con sus soluciones aplicadas y exportación profesional.
          </p>
        </div>

        {/* Quick KPI stats in banner */}
        <div className="relative z-10 flex items-center gap-2.5 sm:gap-3 shrink-0">
          <div className="bg-white/12 dark:bg-slate-900/70 border border-white/20 dark:border-slate-700/80 px-4 py-3.5 rounded-2xl text-center min-w-[112px] shadow-sm backdrop-blur-md">
            <span className="text-[10px] font-extrabold text-emerald-100/85 dark:text-slate-400 uppercase tracking-wider block">
              Total Resueltos
            </span>
            <span className="text-2xl font-black text-white mt-0.5 block tabular-nums">{totalAttended}</span>
          </div>

          {/* CSAT Promedio (Oculto para rol técnico) */}
          {!isTechRole && (
            <div className="bg-white/12 dark:bg-slate-900/70 border border-white/20 dark:border-slate-700/80 px-4 py-3.5 rounded-2xl text-center min-w-[112px] shadow-sm backdrop-blur-md">
              <span className="text-[10px] font-extrabold text-emerald-100/85 dark:text-slate-400 uppercase tracking-wider block">
                Promedio CSAT
              </span>
              <div className="flex items-center justify-center space-x-1 mt-0.5 text-amber-300 font-black text-2xl tabular-nums">
                <Star className="w-5 h-5 fill-amber-300" />
                <span>{avgRating}</span>
              </div>
            </div>
          )}

          <div className="bg-white/12 dark:bg-slate-900/70 border border-white/20 dark:border-slate-700/80 px-4 py-3.5 rounded-2xl text-center min-w-[112px] shadow-sm backdrop-blur-md">
            <span className="text-[10px] font-extrabold text-emerald-100/85 dark:text-slate-400 uppercase tracking-wider block">
              Filtrados
            </span>
            <span className="text-2xl font-black text-emerald-300 mt-0.5 block tabular-nums">{filteredTickets.length}</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por código, título, solicitante, servicio o especialista..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-unalm-500 font-medium"
            />
          </div>

          {/* Botones de Reporte PDF y Excel */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={downloadingExcel || filteredTickets.length === 0}
              title="Descargar libro Excel (.xlsx) institucional con formato profesional"
              className="px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-2xl text-xs font-bold transition-all shadow-2xs flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
            >
              {downloadingExcel ? <Loader2 className="w-4 h-4 animate-spin text-emerald-600" /> : <FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
              <span>{downloadingExcel ? 'Generando Excel...' : 'Exportar Excel (.xlsx)'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf || filteredTickets.length === 0}
              title="Descargar Reporte Oficial en PDF"
              className="px-3.5 py-2.5 bg-unalm-600 hover:bg-unalm-700 text-white border border-unalm-700 rounded-2xl text-xs font-bold transition-all shadow-2xs flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
            >
              {downloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{downloadingPdf ? 'Generando PDF...' : 'Descargar PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintReport}
              title="Vista Previa / Imprimir"
              className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-2xl text-xs font-bold transition-all shadow-2xs flex items-center space-x-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <span>Vista Previa</span>
            </button>
          </div>
        </div>

        {/* Filtros avanzados para reportes */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex items-center space-x-1.5 text-slate-500 dark:text-slate-400 font-bold">
            <Filter className="w-3.5 h-3.5" />
            <span>Filtros:</span>
          </div>

          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] font-semibold text-slate-500">Desde:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200"
            />
          </div>

          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] font-semibold text-slate-500">Hasta:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200"
            />
          </div>

          <select
            value={filterCategoryId}
            onChange={(e) => setFilterCategoryId(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 max-w-[220px]"
          >
            <option value="ALL">Todos los Servicios</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.nombre}
              </option>
            ))}
          </select>

          {(!isTechRole || technicianOptions.length > 1) && (
            <select
              value={filterTechnicianId}
              onChange={(e) => setFilterTechnicianId(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 max-w-[220px]"
            >
              <option value="ALL">Todos los Especialistas</option>
              {technicianOptions.map((tec) => (
                <option key={tec.id} value={String(tec.id)}>
                  {tec.nombre}
                </option>
              ))}
            </select>
          )}

          {!isTechRole && (
            <select
              value={filterRating}
              onChange={(e) => setFilterRating(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">Todas las Calificaciones</option>
              <option value="5_STAR">⭐ Solo 5 Estrellas</option>
              <option value="RATED">Con Calificación</option>
              <option value="UNRATED">Sin Calificar Aún</option>
            </select>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Limpiar</span>
            </button>
          )}
        </div>
      </div>

      {/* Attended Tickets Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xs hover:shadow-md transition-shadow duration-200 overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500" />
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/90">
          <div className="flex items-center space-x-2.5">
            <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-2xs">
              <FileCheck2 className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
              Listado de Requerimientos Atendidos y Cerrados
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setResolutionSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              title="Cambiar orden por fecha de resolución"
            >
              {resolutionSort === 'desc' ? <ArrowDown className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <ArrowUp className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
              <span>{resolutionSort === 'desc' ? 'Más recientes' : 'Más antiguos'}</span>
            </button>
            <span className="text-xs font-extrabold px-3 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-full tabular-nums">
              {filteredTickets.length} tickets encontrados
            </span>
          </div>
        </div>

        {/* Desktop Table View — Encapsulada para visualizarse completa en pantalla sin scroll horizontal */}
        <div className="hidden md:block w-full">
          <table className="w-full table-fixed text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-200 font-extrabold uppercase border-b border-slate-200 dark:border-slate-700 text-[10.5px] tracking-wider select-none">
                <th className={`py-3.5 px-3 ${isTechRole ? 'w-[12%]' : 'w-[11%]'}`}>CÓDIGO</th>
                <th className={`py-3.5 px-3 ${isTechRole ? 'w-[25%]' : 'w-[22%]'}`}>ASUNTO & SERVICIO</th>
                <th className={`py-3.5 px-3 ${isTechRole ? 'w-[20%]' : 'w-[18%]'}`}>SOLICITANTE</th>
                <th
                  onClick={() => setResolutionSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                  title={
                    resolutionSort === 'desc'
                      ? 'Ordenado por más reciente — clic para ver más antiguos primero'
                      : 'Ordenado por más antiguo — clic para ver más recientes primero'
                  }
                  className="py-3.5 px-2.5 w-[12%] cursor-pointer hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors"
                >
                  <div className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                    <span>RESOLUCIÓN</span>
                    {resolutionSort === 'desc' ? (
                      <ArrowDown className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ArrowUp className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </div>
                </th>
                <th className={`py-3.5 px-3 ${isTechRole ? 'w-[22%]' : 'w-[20%]'}`}>SOLUCIÓN APLICADA</th>
                {!isTechRole && <th className="py-3.5 px-2 w-[8%] text-center">CSAT</th>}
                <th className="py-3.5 px-3 w-[9%] text-right print:hidden">ACCIÓN</th>
              </tr>
            </thead>
            <tbody
              key={resolutionSort}
              className="divide-y divide-slate-100 dark:divide-slate-800/80 animate-tab-panel"
            >
              {loading ? (
                <TableSkeleton rows={5} columns={isTechRole ? 6 : 7} />
              ) : filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={isTechRole ? 6 : 7} className="py-12 text-center text-slate-400 space-y-2">
                    <CheckCircle2 className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
                    <p className="font-bold text-slate-600 dark:text-slate-400">No se encontraron tickets atendidos con los filtros actuales.</p>
                  </td>
                </tr>
              ) : (
                paginatedTickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTicketDetail(t.id, t.codigo_correlativo, t.estado)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 cursor-pointer transition-colors align-middle"
                  >
                    <td className="py-3 px-3 font-mono font-bold text-unalm-700 dark:text-emerald-400">
                      <div className="flex flex-col space-y-1 min-w-0">
                        <span className="truncate text-[11px] bg-unalm-50/80 dark:bg-emerald-950/40 border border-unalm-200/80 dark:border-emerald-800/60 px-2 py-0.5 rounded-lg w-fit max-w-full">
                          {t.codigo_correlativo}
                        </span>
                        {Boolean(t.es_emergencia) && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-2xs w-fit">
                            🚨 EMERG.
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug" title={t.titulo}>
                        {t.titulo}
                      </p>
                      <span
                        className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block mt-0.5 truncate"
                        title={t.categoria_nombre}
                      >
                        {t.categoria_nombre}
                      </span>
                    </td>

                    <td className="py-3 px-3 min-w-0">
                      <div className="flex items-center space-x-2 min-w-0">
                        <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 font-bold text-[10px] shrink-0 border border-slate-200 dark:border-slate-700">
                          {t.solicitante_nombre?.charAt(0) || 'U'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-800 dark:text-slate-100 truncate" title={t.solicitante_nombre}>
                            {t.solicitante_nombre}
                          </p>
                          <p
                            className="text-[10px] text-slate-400 dark:text-slate-400 truncate"
                            title={t.solicitante_dependencia || ''}
                          >
                            {t.solicitante_dependencia || 'UNALM'}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-2.5 text-slate-600 dark:text-slate-300 font-medium">
                      <div className="flex items-center space-x-1 text-[11px] whitespace-nowrap">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {t.fecha_resolucion
                            ? new Date(t.fecha_resolucion).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })
                            : new Date(t.actualizado_en).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}
                        </span>
                      </div>
                      <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold truncate mt-0.5" title={`Atendido por: ${getAttendedByLabel(t)}`}>
                        Por: {getAttendedByLabel(t)}
                      </p>
                    </td>

                    <td className="py-3 px-3 min-w-0 text-slate-600 dark:text-slate-300">
                      {t.solucion_detalle ? (
                        <p
                          className="text-[11px] italic line-clamp-2 leading-snug bg-slate-50 dark:bg-slate-800/60 px-2 py-1 rounded-lg border border-slate-100 dark:border-slate-700/60"
                          title={t.solucion_detalle}
                        >
                          "{t.solucion_detalle}"
                        </p>
                      ) : (
                        <span className="text-slate-400 text-[11px] italic">Atención satisfactoria</span>
                      )}
                    </td>

                    {!isTechRole && (
                      <td className="py-3 px-2 text-center whitespace-nowrap">
                        {t.encuesta_puntuacion && t.encuesta_puntuacion > 0 ? (
                          <div className="inline-flex items-center space-x-1 px-2 py-0.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg text-amber-900 dark:text-amber-300 font-extrabold text-[11px]">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-500 shrink-0" />
                            <span>{t.encuesta_puntuacion}/5</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[10px] italic">—</span>
                        )}
                      </td>
                    )}

                    <td className="py-3 px-3 text-right whitespace-nowrap print:hidden">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTicketDetail(t.id, t.codigo_correlativo, t.estado);
                        }}
                        title="Ver detalle completo del ticket"
                        className="px-2.5 py-1.5 bg-unalm-50 dark:bg-slate-800 hover:bg-unalm-100 dark:hover:bg-slate-700 text-unalm-700 dark:text-emerald-300 rounded-xl border border-unalm-200 dark:border-slate-700 font-bold text-[11px] transition-colors inline-flex items-center space-x-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden xl:inline">Ver Detalle</span>
                        <span className="xl:hidden">Ver</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Vista en Tarjetas para Móviles (Sin scroll horizontal) */}
        <div className="block md:hidden p-3.5 space-y-3 bg-slate-50/60 dark:bg-slate-950/40">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl animate-pulse space-y-3">
                  <div className="flex justify-between">
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-24" />
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-16" />
                  </div>
                  <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                </div>
              ))}
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
              <CheckCircle2 className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="font-bold text-slate-600 dark:text-slate-400 text-xs">No se encontraron tickets atendidos con los filtros actuales.</p>
            </div>
          ) : (
            paginatedTickets.map((t) => (
              <div
                key={t.id}
                onClick={() => onSelectTicketDetail(t.id, t.codigo_correlativo, t.estado)}
                className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs space-y-3 transition-all hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer"
              >
                {/* Encabezado: Código y Calificación CSAT */}
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-lg border font-mono text-xs font-extrabold bg-unalm-50 dark:bg-emerald-950/40 text-unalm-700 dark:text-emerald-300 border-unalm-200 dark:border-emerald-800">
                    {t.codigo_correlativo}
                  </span>
                  {!isTechRole && t.encuesta_puntuacion && t.encuesta_puntuacion > 0 ? (
                    <div className="inline-flex items-center space-x-1 px-2.5 py-0.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg text-amber-900 dark:text-amber-300 font-extrabold text-xs">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                      <span>{t.encuesta_puntuacion}/5</span>
                    </div>
                  ) : null}
                </div>

                {/* Título & Servicio */}
                <div className="space-y-1">
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-sm leading-snug line-clamp-2">
                    {t.titulo}
                  </h3>
                  <div className="flex items-center space-x-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
                    <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{t.categoria_nombre}</span>
                  </div>
                </div>

                {/* Solicitante y Fecha */}
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800/80 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center space-x-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {t.solicitante_nombre}
                    </span>
                  </div>
                  {t.solicitante_dependencia && (
                    <div className="flex items-center space-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{t.solicitante_dependencia}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                    <div className="flex items-center space-x-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>
                        Resuelto el:{' '}
                        {t.fecha_resolucion
                          ? new Date(t.fecha_resolucion).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })
                          : new Date(t.actualizado_en).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}
                      </span>
                    </div>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400 truncate max-w-[55%]">
                      Por: {getAttendedByLabel(t)}
                    </span>
                  </div>
                </div>

                {/* Solución Aplicada */}
                {t.solucion_detalle && (
                  <div className="text-xs text-slate-600 dark:text-slate-300 italic bg-emerald-50/50 dark:bg-emerald-950/20 p-2 rounded-xl border border-emerald-100 dark:border-emerald-900/40">
                    <span className="font-bold text-emerald-800 dark:text-emerald-300 not-italic block text-[10px] uppercase">Solución registrada:</span>
                    <p className="line-clamp-2 mt-0.5">"{t.solucion_detalle}"</p>
                  </div>
                )}

                {/* Botón Acción */}
                <div className="flex justify-end pt-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTicketDetail(t.id, t.codigo_correlativo, t.estado);
                    }}
                    className="w-full sm:w-auto px-4 py-2 bg-unalm-50 dark:bg-slate-800 hover:bg-unalm-100 dark:hover:bg-slate-700 text-unalm-700 dark:text-emerald-300 rounded-xl border border-unalm-200 dark:border-slate-700 font-bold text-xs transition-colors flex items-center justify-center space-x-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Ver Detalle del Ticket</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Paginación de 10 en 10 */}
        {!loading && filteredTickets.length > 0 && (
          <PaginationControls
            currentPage={currentPage}
            totalItems={filteredTickets.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            itemLabel="requerimientos atendidos"
          />
        )}
      </div>

      {/* Modal de Vista Previa e Impresión Oficial del Reporte */}
      {showReportModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/85 backdrop-blur-md p-4 sm:p-6 flex flex-col items-center justify-start print:p-0 print:m-0 print:bg-white print:static print:!h-auto print:!w-full print:overflow-visible"
          style={{ margin: 0, top: 0, left: 0, right: 0, bottom: 0 }}
        >
          {/* Barra superior no imprimible */}
          <div className="w-full max-w-4xl bg-slate-900 border border-slate-700 p-4 rounded-2xl mb-4 flex items-center justify-between text-white shadow-2xl print:hidden shrink-0">
            <div className="flex items-center space-x-2">
              <Printer className="w-5 h-5 text-emerald-400" />
              <span className="text-sm font-bold">Vista Previa del Reporte Oficial de Atenciones</span>
            </div>
            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf || filteredTickets.length === 0}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
              >
                {downloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{downloadingPdf ? 'Generando PDF...' : 'Descargar PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold border border-slate-600 transition-all flex items-center space-x-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir</span>
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={downloadingExcel || filteredTickets.length === 0}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold border border-slate-600 transition-all flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                <span>{downloadingExcel ? 'Generando...' : 'Excel (.xlsx)'}</span>
              </button>
              <button
                onClick={() => setShowReportModal(false)}
                className="px-3 py-2 bg-red-600/80 hover:bg-red-600 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                ✕ Cerrar
              </button>
            </div>
          </div>

          {/* Documento A4 Oficial Imprimible */}
          <div className="attended-report-print-document w-full max-w-4xl bg-white text-slate-900 p-8 sm:p-12 rounded-2xl shadow-2xl border border-slate-200 print:shadow-none print:border-none print:p-6 print:m-0 print:max-w-none print:w-full">
            {/* Cabecera Oficial UNALM */}
            <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4">
              <div className="flex items-center space-x-4">
                <img src="./escudo-color.png" alt="UNALM" className="w-16 h-16 object-contain" />
                <div>
                  <h2 className="text-sm font-black tracking-tight text-slate-950 uppercase leading-none">
                    Universidad Nacional Agraria La Molina
                  </h2>
                  <p className="text-xs font-bold text-slate-700 mt-1 uppercase">
                    Oficina de Tecnologías de la Información (OTIC)
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Mesa de Ayuda & Soporte Técnico Institucional
                  </p>
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-700 space-y-0.5">
                <span className="font-extrabold px-2 py-0.5 bg-slate-100 rounded border border-slate-300 block text-slate-900">
                  DOCUMENTO OFICIAL
                </span>
                <p><strong>Fecha:</strong> {new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}</p>
                <p><strong>Hora:</strong> {new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima' })}</p>
              </div>
            </div>

            {/* Título del Reporte */}
            <div className="text-center py-6">
              <h1 className="text-lg font-black uppercase tracking-wider text-slate-950">
                INFORME CONSOLIDADO DE REQUERIMIENTOS ATENDIDOS Y RESUELTOS
              </h1>
              <p className="text-xs text-slate-600 mt-1 font-medium">
                Registro pormenorizado de atenciones técnicas ejecutadas conforme a los requerimientos institucionales
              </p>
            </div>

            {/* Ficha Informativa del Responsable */}
            <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 mb-6 text-xs grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Especialista / Técnico:</span>
                <span className="font-extrabold text-slate-950 text-xs block mt-0.5">
                  {user?.nombres} {user?.apellidos}
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Cargo / Rol:</span>
                <span className="font-semibold text-slate-800 text-xs block mt-0.5">
                  {user?.cargo || (isTechRole ? 'Técnico Especialista' : user?.rol)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Dependencia:</span>
                <span className="font-semibold text-slate-800 text-xs block mt-0.5">
                  {user?.facultadDependencia || 'Oficina de Tecnologías de la Información'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Total Atendidos:</span>
                <span className="font-black text-emerald-800 text-xs block mt-0.5">
                  {filteredTickets.length} Requerimiento{filteredTickets.length !== 1 ? 's' : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Correo Electrónico:</span>
                <span className="font-medium text-slate-700 text-xs block mt-0.5">
                  {user?.email}
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Estado de Atención:</span>
                <span className="font-extrabold text-slate-900 text-xs block mt-0.5">
                  100% RESUELTO
                </span>
              </div>
            </div>

            {/* Tabla Oficial de Requerimientos */}
            <table className="w-full text-[11px] border-collapse border border-slate-400 mb-8">
              <thead>
                <tr className="bg-slate-100 text-slate-900 font-bold text-left border-b border-slate-400">
                  <th className="border border-slate-300 p-2 w-8 text-center">N°</th>
                  <th className="border border-slate-300 p-2 w-24">CÓDIGO</th>
                  <th className="border border-slate-300 p-2 w-20">FECHA RES.</th>
                  <th className="border border-slate-300 p-2 w-36">SOLICITANTE & ÁREA</th>
                  <th className="border border-slate-300 p-2 w-28">SERVICIO</th>
                  <th className="border border-slate-300 p-2 w-32">ATENDIDO POR</th>
                  <th className="border border-slate-300 p-2">INFORME TÉCNICO / SOLUCIÓN APLICADA</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="border border-slate-300 p-6 text-center text-slate-500 italic">
                      No se encontraron requerimientos atendidos bajo los criterios seleccionados.
                    </td>
                  </tr>
                ) : (
                  filteredTickets.map((t, idx) => (
                    <tr key={t.id} className="border-b border-slate-300 align-top">
                      <td className="border border-slate-300 p-2 text-center font-bold text-slate-700">{idx + 1}</td>
                      <td className="border border-slate-300 p-2 font-black text-slate-900 whitespace-nowrap">{t.codigo_correlativo}</td>
                      <td className="border border-slate-300 p-2 whitespace-nowrap text-slate-700">
                        {t.fecha_resolucion
                          ? new Date(t.fecha_resolucion).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })
                          : '-'}
                      </td>
                      <td className="border border-slate-300 p-2">
                        <span className="font-bold text-slate-900 block">{t.solicitante_nombre}</span>
                        <span className="text-[10px] text-slate-600 block">{t.solicitante_dependencia}</span>
                      </td>
                      <td className="border border-slate-300 p-2 font-medium text-slate-800">
                        {t.categoria_nombre || 'Soporte Técnico'}
                      </td>
                      <td className="border border-slate-300 p-2 font-semibold text-emerald-900">
                        {getAttendedByLabel(t)}
                      </td>
                      <td className="border border-slate-300 p-2 font-normal text-slate-800">
                        <p className="font-semibold text-slate-900 mb-0.5">{t.titulo}</p>
                        <p className="text-[10.5px] text-slate-700 whitespace-pre-wrap leading-relaxed">
                          {t.solucion_detalle || 'Incidencia solucionada y conformidad técnica otorgada.'}
                        </p>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {/* Bloque de Firmas Institucionales */}
            <div className="grid grid-cols-2 gap-12 pt-16 mt-8 text-center text-xs">
              <div className="border-t border-slate-900 pt-2">
                <p className="font-black text-slate-950 uppercase">{user?.nombres} {user?.apellidos}</p>
                <p className="text-[11px] text-slate-600 font-medium">Firma del Técnico Especialista Responsable</p>
                <p className="text-[10px] text-slate-500 mt-0.5">DNI: _______________________</p>
              </div>
              <div className="border-t border-slate-900 pt-2">
                <p className="font-black text-slate-950 uppercase">V°B° Mesa de Ayuda / Jefatura OTIC</p>
                <p className="text-[11px] text-slate-600 font-medium">Oficina de Tecnologías de la Información</p>
                <p className="text-[10px] text-slate-500 mt-0.5">UNALM - La Molina</p>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
