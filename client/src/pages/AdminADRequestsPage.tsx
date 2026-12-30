import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { SolicitudCuentaAD } from '../types';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { PaginationControls } from '../components/PaginationControls';
import {
  UserPlus,
  Search,
  Filter,
  RefreshCw,
  Download,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  Mail,
  Phone,
  Building,
  ShieldCheck,
  AlertTriangle,
  Copy,
  ExternalLink,
  Calendar,
  FileText,
  Loader2,
  Check,
  Send,
  ShieldAlert,
} from 'lucide-react';

interface ADMatchUser {
  id: number;
  nombres: string;
  apellidos: string;
  email: string;
  ad_username?: string | null;
  facultad_dependencia?: string | null;
  cargo?: string | null;
  telefono?: string | null;
  anexo?: string | null;
  estado: string;
  fecha_registro_ad?: string | null;
}

interface ADMatchInfo {
  matchType: 'EXACTA_CORREO' | 'EXACTA_NOMBRE' | 'PARCIAL_NOMBRE';
  score: number;
  user: ADMatchUser;
}

interface SolicitudADEnriched extends SolicitudCuentaAD {
  ad_match?: ADMatchInfo | null;
}

export const AdminADRequestsPage: React.FC = () => {
  const { hasRole } = useAuth();
  const isReadOnly = hasRole('ESTADISTICA') && !hasRole('ADMIN', 'SUPERVISOR');
  const toast = useToast();
  const [requests, setRequests] = useState<SolicitudADEnriched[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'PENDIENTE' | 'CREADO' | 'RECHAZADO'>('TODOS');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 10;

  // Detail Modal
  const [selectedRequest, setSelectedRequest] = useState<SolicitudADEnriched | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  // Status Change Modal
  const [isStatusModalOpen, setIsStatusModalOpen] = useState<boolean>(false);
  const [targetStatus, setTargetStatus] = useState<'PENDIENTE' | 'CREADO' | 'RECHAZADO'>('CREADO');
  const [observacion, setObservacion] = useState<string>('');
  const [submittingStatus, setSubmittingStatus] = useState<boolean>(false);

  // Resend Urgent Modal
  const [resendTarget, setResendTarget] = useState<SolicitudADEnriched | null>(null);
  const [resendNote, setResendNote] = useState<string>('');
  const [resending, setResending] = useState<boolean>(false);

  const handleConfirmResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendTarget) return;
    try {
      setResending(true);
      const res = await api.resendADRequest(resendTarget.id, {
        urgente: true,
        nota: resendNote.trim() || undefined,
      });
      if (res.success) {
        toast.success(res.message || 'Solicitud reenviada con prioridad urgente');
        setResendTarget(null);
        setResendNote('');
        loadData();
      } else {
        toast.error(res.message || 'No se pudo reenviar la solicitud');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al reenviar solicitud');
    } finally {
      setResending(false);
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await api.getADRequests({
        search: search.trim() || undefined,
        estado: statusFilter,
      });
      if (res.success && res.data) {
        setRequests(res.data);
      }
    } catch (err: any) {
      toast.error('Error al cargar las solicitudes de cuenta en Directorio Activo');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
    loadData();
  }, [statusFilter]);

  // Handle Search submit
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    loadData();
  };

  const paginatedRequests = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(requests.length / itemsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * itemsPerPage;
    return requests.slice(start, start + itemsPerPage);
  }, [requests, currentPage]);

  // KPIs
  const stats = useMemo(() => {
    const total = requests.length;
    const pendientes = requests.filter((r) => r.estado === 'PENDIENTE').length;
    const creados = requests.filter((r) => r.estado === 'CREADO').length;
    const rechazados = requests.filter((r) => r.estado === 'RECHAZADO').length;
    const enAd = requests.filter((r) => Boolean(r.ad_match)).length;
    const pendientesEnAd = requests.filter((r) => r.estado === 'PENDIENTE' && Boolean(r.ad_match)).length;
    return { total, pendientes, creados, rechazados, enAd, pendientesEnAd };
  }, [requests]);

  // Export to CSV
  const handleExportCSV = () => {
    if (requests.length === 0) {
      toast.error('No hay datos para exportar.');
      return;
    }

    const headers = [
      'ID',
      'Nombres y Apellidos',
      'DNI',
      'Condición',
      'Correo de Contacto',
      'Facultad / Dependencia',
      'Celular',
      'Anexo',
      'Estado',
      'Observación / Motivo',
      'Fecha y Hora Registro',
      'Fecha Procesado',
      'Procesado Por',
    ];

    const rows = requests.map((r) => [
      r.id,
      `"${(r.nombre_completo || '').replace(/"/g, '""')}"`,
      `"${r.dni || ''}"`,
      `"${(r.condicion || '').replace(/"/g, '""')}"`,
      `"${r.email || ''}"`,
      `"${(r.facultad_dependencia || '').replace(/"/g, '""')}"`,
      `"${r.celular || ''}"`,
      `"${r.anexo || ''}"`,
      `"${r.estado}"`,
      `"${(r.observacion || '').replace(/"/g, '""')}"`,
      `"${new Date(r.creado_en).toLocaleString('es-PE')}"`,
      `"${r.procesado_en ? new Date(r.procesado_en).toLocaleString('es-PE') : ''}"`,
      `"${(r.procesado_por || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Solicitudes_Directorio_Activo_UNALM_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Reporte exportado exitosamente en formato CSV.');
  };

  // Open Status Change Modal
  const handleOpenStatusModal = (req: SolicitudCuentaAD, defaultStatus: 'PENDIENTE' | 'CREADO' | 'RECHAZADO') => {
    setSelectedRequest(req);
    setTargetStatus(defaultStatus);
    setObservacion(req.observacion || '');
    setIsStatusModalOpen(true);
  };

  const handleSubmitStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;

    try {
      setSubmittingStatus(true);
      const res = await api.updateADRequestStatus(selectedRequest.id, targetStatus, observacion);
      if (res.success) {
        toast.success(res.message || 'Estado actualizado correctamente');
        setIsStatusModalOpen(false);
        if (isDetailModalOpen) {
          setIsDetailModalOpen(false);
        }
        loadData();
      } else {
        toast.error(res.message || 'Error al actualizar el estado');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al actualizar la solicitud');
    } finally {
      setSubmittingStatus(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success('Información copiada al portapapeles');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-[1680px] w-full mx-auto px-2 sm:px-4 pb-12 min-w-0 overflow-hidden">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center space-x-3.5">
          <div className="p-3 bg-gradient-to-tr from-teal-600 to-emerald-600 text-white rounded-2xl shadow-md shadow-teal-950/20">
            <UserPlus className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Solicitudes de Cuenta en Directorio Activo
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Control, auditoría y trazabilidad de registros institucionales solicitados desde la pantalla de login.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-all cursor-pointer active:scale-95"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 border border-teal-200 dark:border-teal-800/80 transition-all cursor-pointer active:scale-95"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Total Solicitudes</span>
            <span className="p-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl">
              <FileText className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-2">{stats.total}</p>
          <span className="text-[11px] text-slate-400 font-medium">Registradas desde el portal</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-amber-200 dark:border-amber-900/50 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-700 dark:text-amber-400">Pendientes</span>
            <span className="p-2 bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300 rounded-xl">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-2">{stats.pendientes}</p>
          <span className="text-[11px] text-amber-700/80 dark:text-amber-400/80 font-medium">Por procesar en Redes</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/50 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Cuentas Creadas</span>
            <span className="p-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-300 rounded-xl">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">{stats.creados}</p>
          <span className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 font-medium">Activadas en el Directorio</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-rose-200 dark:border-rose-900/50 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-700 dark:text-rose-400">Rechazadas</span>
            <span className="p-2 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 rounded-xl">
              <XCircle className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2">{stats.rechazados}</p>
          <span className="text-[11px] text-rose-700/80 dark:text-rose-400/80 font-medium">Desestimadas o no conformes</span>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search Form */}
          <form onSubmit={handleSearchSubmit} className="flex-1 max-w-lg relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, DNI, correo, facultad o celular..."
              className="w-full pl-9 pr-20 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors"
            >
              Buscar
            </button>
          </form>

          {/* Estado Selector Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {(['TODOS', 'PENDIENTE', 'CREADO', 'RECHAZADO'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                  statusFilter === st
                    ? st === 'PENDIENTE'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : st === 'CREADO'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : st === 'RECHAZADO'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-teal-600 text-white shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st === 'TODOS'
                  ? `Todos (${stats.total})`
                  : st === 'PENDIENTE'
                  ? `Pendientes (${stats.pendientes})`
                  : st === 'CREADO'
                  ? `Creadas (${stats.creados})`
                  : `Rechazadas (${stats.rechazados})`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
            <p className="text-xs font-medium">Cargando registros de Directorio Activo...</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-3 text-slate-400">
            <UserPlus className="w-12 h-12 text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              No se encontraron solicitudes de cuenta
            </p>
            <p className="text-xs text-slate-400">
              {search ? 'Intente con otros términos de búsqueda.' : 'No hay registros en este estado actualmente.'}
            </p>
          </div>
        ) : (
          <>
            {/* Tabla Desktop — Encapsulada para verse completa sin scroll horizontal */}
            <div className="hidden lg:block w-full">
              <table className="w-full table-fixed text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-700 select-none text-[11px]">
                    <th className="py-3 px-2.5 w-[18%]">SOLICITANTE / DNI</th>
                    <th className="py-3 px-2 w-[9%]">CONDICIÓN</th>
                    <th className="py-3 px-2.5 w-[16%]">CORREO CONTACTO</th>
                    <th className="py-3 px-2.5 w-[17%]">FACULTAD / DEPENDENCIA</th>
                    <th className="py-3 px-2 w-[11%]">CELULAR / ANEXO</th>
                    <th className="py-3 px-2 w-[9%]">FECHA</th>
                    <th className="py-3 px-2 w-[9%] text-center">ESTADO</th>
                    <th className="py-3 px-2.5 w-[11%] text-right">ACCIONES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedRequests.map((r) => (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors group"
                    >
                      <td className="py-3 px-2.5 min-w-0">
                        <div className="flex items-center space-x-2 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 flex items-center justify-center font-black text-xs shrink-0">
                            {r.nombre_completo.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="font-bold text-slate-900 dark:text-white block truncate text-[11px]" title={r.nombre_completo}>
                              {r.nombre_completo}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block">
                              #{r.id} • DNI: {r.dni}
                            </span>
                            {r.ad_match ? (
                              <span
                                className={`inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-black border ${
                                  r.ad_match.matchType === 'PARCIAL_NOMBRE'
                                    ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                                    : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                }`}
                                title={`Coincidencia con ${r.ad_match.user.nombres} ${r.ad_match.user.apellidos} (${r.ad_match.user.email})`}
                              >
                                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                <span>
                                  {r.ad_match.matchType === 'EXACTA_CORREO'
                                    ? 'En A.D. (Correo)'
                                    : r.ad_match.matchType === 'EXACTA_NOMBRE'
                                      ? 'En A.D. (Nombre)'
                                      : `Posible A.D. (${r.ad_match.score}%)`}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                Sin ubicar en A.D.
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-2">
                        <span className="inline-block px-1.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[10px] border border-slate-200/80 dark:border-slate-700 truncate max-w-full" title={r.condicion}>
                          {r.condicion}
                        </span>
                      </td>

                      <td className="py-3 px-2.5 min-w-0 font-medium text-slate-600 dark:text-slate-300">
                        <a
                          href={`mailto:${r.email}`}
                          className="text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1 min-w-0"
                          title={r.email}
                        >
                          <Mail className="w-3 h-3 shrink-0" />
                          <span className="truncate text-[11px]">{r.email}</span>
                        </a>
                      </td>

                      <td className="py-3 px-2.5 min-w-0 text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-1 min-w-0" title={r.facultad_dependencia}>
                          <Building className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate text-[11px]">{r.facultad_dependencia}</span>
                        </div>
                      </td>

                      <td className="py-3 px-2 font-mono text-slate-700 dark:text-slate-300 text-[11px]">
                        <div className="flex items-center gap-1 truncate">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{r.celular}</span>
                        </div>
                        {r.anexo && <span className="text-slate-400 text-[10px] block pl-4">Anx: {r.anexo}</span>}
                      </td>

                      <td className="py-3 px-2 text-slate-600 dark:text-slate-400 font-medium text-[10.5px]">
                        <span className="block">
                          {new Date(r.creado_en).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}
                        </span>
                        <span className="text-slate-400 font-mono text-[10px]">
                          {new Date(r.creado_en).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </td>

                      <td className="py-3 px-2 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase tracking-wider ${
                            r.estado === 'PENDIENTE'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300/80 animate-pulse'
                              : r.estado === 'CREADO'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300/80'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300/80'
                          }`}
                        >
                          {r.estado === 'PENDIENTE' && <Clock className="w-2.5 h-2.5 mr-1 shrink-0" />}
                          {r.estado === 'CREADO' && <CheckCircle2 className="w-2.5 h-2.5 mr-1 shrink-0" />}
                          {r.estado === 'RECHAZADO' && <XCircle className="w-2.5 h-2.5 mr-1 shrink-0" />}
                          <span>{r.estado}</span>
                        </span>
                      </td>

                      <td className="py-3 px-2.5 text-right">
                        <div className="flex items-center justify-end space-x-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRequest(r);
                              setIsDetailModalOpen(true);
                            }}
                            className="px-2 py-1 text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Ver Ficha
                          </button>

                          {!isReadOnly && r.estado === 'PENDIENTE' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setResendTarget(r);
                                  setResendNote('');
                                }}
                                title="Reenviar solicitud urgente a redes@lamolina.edu.pe"
                                className="p-1 text-sky-700 dark:text-sky-300 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/50 dark:hover:bg-sky-900/50 rounded-lg transition-colors cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(r, 'CREADO')}
                                title="Marcar como cuenta creada en AD"
                                className="p-1 text-emerald-700 dark:text-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 rounded-lg transition-colors cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(r, 'RECHAZADO')}
                                title="Desestimar o rechazar solicitud"
                                className="p-1 text-rose-700 dark:text-rose-300 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 rounded-lg transition-colors cursor-pointer"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Vista Tarjetas Móvil / Tablet */}
            <div className="lg:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedRequests.map((r) => (
                <div key={r.id} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 dark:text-white block truncate">{r.nombre_completo}</span>
                      <span className="font-mono text-[10px] text-slate-500">#{r.id} • DNI: {r.dni} • {r.condicion}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-800">{r.estado}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                    <p className="truncate">{r.email}</p>
                    <p className="truncate">{r.facultad_dependencia}</p>
                    <p className="font-mono">{r.celular} {r.anexo ? `(Anx: ${r.anexo})` : ''}</p>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRequest(r);
                        setIsDetailModalOpen(true);
                      }}
                      className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg font-bold text-xs cursor-pointer"
                    >
                      Ver Ficha
                    </button>
                    {!isReadOnly && r.estado === 'PENDIENTE' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenStatusModal(r, 'CREADO')}
                          className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-lg font-bold text-xs cursor-pointer"
                        >
                          Crear
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenStatusModal(r, 'RECHAZADO')}
                          className="px-2.5 py-1 bg-rose-50 text-rose-700 rounded-lg font-bold text-xs cursor-pointer"
                        >
                          Rechazar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <PaginationControls
              currentPage={currentPage}
              totalItems={requests.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              itemLabel="solicitudes de cuenta AD"
            />
          </>
        )}
      </div>

      {/* Modal: Ficha Detallada de la Solicitud */}
      {isDetailModalOpen && selectedRequest && (
        <Modal
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          title={`Ficha de Solicitud #${selectedRequest.id}: ${selectedRequest.nombre_completo}`}
          maxWidth="2xl"
        >
          <div className="space-y-5">
            {/* Cabecera Solicitante */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-4">
              <div className="flex items-center space-x-3.5">
                <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center font-black text-lg shadow-md">
                  {selectedRequest.nombre_completo.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {selectedRequest.nombre_completo}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    DNI: <strong className="font-mono text-slate-800 dark:text-slate-200">{selectedRequest.dni}</strong> • Condición: {selectedRequest.condicion}
                  </p>
                </div>
              </div>

              <span
                className={`px-3 py-1 rounded-full text-xs font-black uppercase ${
                  selectedRequest.estado === 'PENDIENTE'
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : selectedRequest.estado === 'CREADO'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : 'bg-rose-100 text-rose-800 border border-rose-300'
                }`}
              >
                {selectedRequest.estado}
              </span>
            </div>

            {/* Grid de Datos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1">
                <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  Correo Electrónico de Contacto
                </span>
                <p className="font-bold text-slate-900 dark:text-white break-all flex items-center justify-between">
                  <span>{selectedRequest.email}</span>
                  <a
                    href={`mailto:${selectedRequest.email}`}
                    className="text-teal-600 hover:text-teal-700"
                    title="Enviar correo"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1">
                <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  Celular & Anexo Institucional
                </span>
                <p className="font-bold text-slate-900 dark:text-white">
                  {selectedRequest.celular}{' '}
                  {selectedRequest.anexo ? `(Anexo: ${selectedRequest.anexo})` : '(Sin anexo)'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1 sm:col-span-2">
                <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  Facultad / Dependencia / Unidad Orgánica
                </span>
                <p className="font-bold text-slate-900 dark:text-white">
                  {selectedRequest.facultad_dependencia}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1 sm:col-span-2">
                <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  Fecha y Hora de Envío desde Login
                </span>
                <p className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {new Date(selectedRequest.creado_en).toLocaleString('es-PE', {
                    dateStyle: 'full',
                    timeStyle: 'medium',
                  })}
                </p>
              </div>

              {selectedRequest.procesado_en && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1 sm:col-span-2">
                  <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                    Atención / Procesamiento
                  </span>
                  <p className="text-slate-700 dark:text-slate-300">
                    Procesado por <strong>{selectedRequest.procesado_por || 'Administrador'}</strong> el{' '}
                    {new Date(selectedRequest.procesado_en).toLocaleString('es-PE')}
                  </p>
                  {selectedRequest.observacion && (
                    <p className="text-slate-600 dark:text-slate-400 italic pt-1">
                      "{selectedRequest.observacion}"
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Comparativo Inteligente: Cómo llegó vs Cómo figura en A.D. */}
            {selectedRequest.ad_match ? (
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/90 to-sky-50/60 dark:from-emerald-950/40 dark:to-sky-950/30 border border-emerald-300/80 dark:border-emerald-800/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="text-xs font-black text-emerald-900 dark:text-emerald-200 uppercase tracking-wide">
                      Comparativo: Solicitud vs Directorio Activo (A.D.)
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white">
                    {selectedRequest.ad_match.matchType === 'EXACTA_CORREO'
                      ? 'Coincidencia Exacta (Correo)'
                      : selectedRequest.ad_match.matchType === 'EXACTA_NOMBRE'
                        ? 'Coincidencia Exacta (Nombre)'
                        : `Coincidencia por Nombre (${selectedRequest.ad_match.score}%)`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                  <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 space-y-1">
                    <span className="text-[10px] font-black uppercase text-slate-500 block">Cómo llegó en la solicitud</span>
                    <p><strong className="text-slate-700 dark:text-slate-200">Nombre:</strong> {selectedRequest.nombre_completo}</p>
                    <p><strong className="text-slate-700 dark:text-slate-200">Correo:</strong> {selectedRequest.email}</p>
                    <p><strong className="text-slate-700 dark:text-slate-200">Dependencia:</strong> {selectedRequest.facultad_dependencia}</p>
                    <p><strong className="text-slate-700 dark:text-slate-200">Condición:</strong> {selectedRequest.condicion}</p>
                  </div>

                  <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 space-y-1">
                    <span className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">Cómo está en A.D. / Sistema</span>
                    <p><strong className="text-slate-700 dark:text-slate-200">Nombre:</strong> {selectedRequest.ad_match.user.nombres} {selectedRequest.ad_match.user.apellidos}</p>
                    <p><strong className="text-slate-700 dark:text-slate-200">Correo:</strong> <span className="font-mono">{selectedRequest.ad_match.user.email}</span></p>
                    <p><strong className="text-slate-700 dark:text-slate-200">Usuario A.D.:</strong> <span className="font-mono font-bold text-sky-700 dark:text-sky-300">{selectedRequest.ad_match.user.ad_username || selectedRequest.ad_match.user.email.split('@')[0]}</span></p>
                    <p><strong className="text-slate-700 dark:text-slate-200">Dependencia:</strong> {selectedRequest.ad_match.user.facultad_dependencia || '—'}</p>
                    <p><strong className="text-slate-700 dark:text-slate-200">Estado:</strong> {selectedRequest.ad_match.user.estado}</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Aún no se encuentra coincidencia en el Directorio Activo sincronizado.</p>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    Si el usuario te solicitó agilizar su alta, puedes usar el botón <strong>Reenviar Solicitud Urgente</strong> para volver a notificar a <code className="font-mono">redes@lamolina.edu.pe</code>.
                  </p>
                </div>
              </div>
            )}

            {/* Acciones del Modal */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      `SOLICITUD ALTA CUENTA AD UNALM\nNombre: ${selectedRequest.nombre_completo}\nDNI: ${selectedRequest.dni}\nCondición: ${selectedRequest.condicion}\nEmail: ${selectedRequest.email}\nDependencia: ${selectedRequest.facultad_dependencia}\nCelular: ${selectedRequest.celular}\nAnexo: ${selectedRequest.anexo || 'N/A'}`
                    )
                  }
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center space-x-1.5 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? '¡Copiado!' : 'Copiar Ficha'}</span>
                </button>

                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setResendTarget(selectedRequest);
                      setResendNote('');
                    }}
                    className="px-3 py-2 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 flex items-center space-x-1.5 cursor-pointer shadow-xs transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Reenviar Urgente</span>
                  </button>
                )}
              </div>

              {!isReadOnly && (
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => handleOpenStatusModal(selectedRequest, 'CREADO')}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 flex items-center space-x-1.5 cursor-pointer shadow-xs transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Marcar Creado en AD</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenStatusModal(selectedRequest, 'RECHAZADO')}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 flex items-center space-x-1.5 cursor-pointer border border-rose-200 dark:border-rose-800 transition-colors"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Rechazar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Cambiar Estado y Registrar Observación */}
      {isStatusModalOpen && selectedRequest && (
        <Modal
          isOpen={isStatusModalOpen}
          onClose={() => setIsStatusModalOpen(false)}
          title={`Actualizar Solicitud #${selectedRequest.id}`}
          maxWidth="md"
        >
          <form onSubmit={handleSubmitStatus} className="space-y-4">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Usuario: <strong className="text-slate-900 dark:text-white">{selectedRequest.nombre_completo}</strong>
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                Nuevo Estado *
              </label>
              <select
                value={targetStatus}
                onChange={(e) => setTargetStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-teal-500"
              >
                <option value="CREADO">✅ CREADO (Cuenta habilitada en Directorio Activo)</option>
                <option value="RECHAZADO">❌ RECHAZADO (Solicitud desestimada / incompleta)</option>
                <option value="PENDIENTE">⏳ PENDIENTE (En revisión por Redes)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                Observación o Comentario de Atención
              </label>
              <textarea
                rows={3}
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                placeholder="Ej: Cuenta institucional creada bajo el usuario xxxx@lamolina.edu.pe y comunicada por correo..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={() => setIsStatusModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingStatus}
                className="px-5 py-2 rounded-xl text-xs font-black text-white bg-teal-600 hover:bg-teal-700 transition-colors flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                {submittingStatus ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  <span>Guardar Estado</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {/* Modal: Reenviar Solicitud Urgente */}
      {resendTarget && (
        <Modal
          isOpen={Boolean(resendTarget)}
          onClose={() => !resending && setResendTarget(null)}
          title={`Reenviar Solicitud Urgente #${resendTarget.id}`}
          subtitle="Se volverá a enviar el correo formal a redes@lamolina.edu.pe"
          maxWidth="md"
        >
          <form onSubmit={handleConfirmResend} className="space-y-4">
            <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-xs text-sky-900 dark:text-sky-200 space-y-1">
              <p><strong>Solicitante:</strong> {resendTarget.nombre_completo}</p>
              <p><strong>DNI:</strong> {resendTarget.dni} • <strong>Correo:</strong> {resendTarget.email}</p>
              <p><strong>Dependencia:</strong> {resendTarget.facultad_dependencia}</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Nota adicional de urgencia (opcional)
              </label>
              <textarea
                rows={3}
                value={resendNote}
                onChange={(e) => setResendNote(e.target.value)}
                placeholder="Ej: Solicitado por el usuario para atender trámites urgentes en su oficina..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={resending}
                onClick={() => setResendTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={resending}
                className="px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-gradient-to-r from-sky-600 to-indigo-600 hover:brightness-110 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {resending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>{resending ? 'Reenviando...' : 'Reenviar Ahora'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
