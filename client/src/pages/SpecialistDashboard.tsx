import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { api, getAssetUrl } from '../services/api';
import { Ticket, TicketStatus, Technician, ServiceCategory, TicketComplejidad } from '../types';
import { StatusBadge, PriorityBadge, ComplexityBadge } from '../components/Badge';
import { Drawer } from '../components/Drawer';
import { TechnicianProfileModal } from '../components/TechnicianProfileModal';
import { ServiceRequestModal } from '../components/ServiceRequestModal';
import { WorkOrderModal } from '../components/WorkOrderModal';
import { SGFieldTimelineTracker } from '../components/SGFieldTimelineTracker';
import { SearchableTechnicianSelect } from '../components/SearchableTechnicianSelect';
import { WhatsAppButton } from '../components/WhatsAppButton';
import { useAuth } from '../context/AuthContext';
import { TableSkeleton } from '../components/Skeleton';

import { Modal } from '../components/Modal';

import {
  Filter,
  Search,
  UserCheck,
  User,
  Phone,
  Clock,
  Send,
  AlertTriangle,
  RefreshCw,
  Eye,
  Lock,
  Layers,
  ArrowRightLeft,
  RotateCcw,
  CheckCircle2,
  Inbox,
  UserPlus,
  Zap,
  ShieldAlert,
  FileText,
  Wrench,
  Package,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Paperclip,
  MessageSquare,
  X,
  Users,
  Upload,
  CheckCircle,
  Building2,
  Laptop,
  AlertOctagon,
  Trash2,
  GitMerge,
  Link2,
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { EquipmentHistoryModal } from '../components/EquipmentHistoryModal';
import { EmergencyTicketModal } from '../components/EmergencyTicketModal';
import { PurgeTicketsModal } from '../components/PurgeTicketsModal';
import { MergeTicketsModal } from '../components/MergeTicketsModal';
import { PaginationControls } from '../components/PaginationControls';
import { parseInventoryCodes } from '../utils/inventoryCodes';

interface SpecialistDashboardProps {
  onSelectTicketDetail: (ticketId: number, ticketCode?: string, ticketStatus?: string) => void;
}

export const SpecialistDashboard: React.FC<SpecialistDashboardProps> = ({ onSelectTicketDetail }) => {
  const { user, hasRole } = useAuth();
  const toast = useToast();
  const isAdmin = hasRole('ADMIN');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEquipmentCode, setSelectedEquipmentCode] = useState<string | null>(null);
  const [isEmergencyModalOpen, setIsEmergencyModalOpen] = useState<boolean>(false);
  const [selectedTicketIds, setSelectedTicketIds] = useState<number[]>([]);
  const [isPurgeModalOpen, setIsPurgeModalOpen] = useState<boolean>(false);
  const [purgeInitialMode, setPurgeInitialMode] = useState<'selected' | 'all'>('selected');
  const [isMergeModalOpen, setIsMergeModalOpen] = useState<boolean>(false);

  const isSGUser = hasRole('MESA_AYUDA_SG', 'TECNICO_SG', 'SUPERVISOR_SG');
  const isMesaAyudaOrAdmin = hasRole('MESA_AYUDA', 'MESA_AYUDA_SG', 'ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG');
  const isEstadisticaReadOnly = hasRole('ESTADISTICA') && !isMesaAyudaOrAdmin && !hasRole('TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG');
  const canViewAllQueueTabs = isMesaAyudaOrAdmin || isEstadisticaReadOnly;
  const canSelectTickets = hasRole('ADMIN', 'MESA_AYUDA', 'MESA_AYUDA_SG', 'SUPERVISOR', 'SUPERVISOR_SG');
  const hasTechRole = hasRole('TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG');
  const isTechnicianOnly = hasTechRole && !isMesaAyudaOrAdmin;
  const canDeriveInOwnArea = Boolean(hasTechRole && user?.puedeDerivarArea);

  const userSpecialtyRoles = useMemo(() => {
    const SPECIALIST_ROLES = ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG'];
    const rolesList = user?.roles && user.roles.length > 0 ? user.roles : (user?.rol ? [user.rol] : []);
    return rolesList.filter((r) => SPECIALIST_ROLES.includes(r));
  }, [user]);

  const userModule = isSGUser && !hasRole('ADMIN', 'SUPERVISOR', 'MESA_AYUDA', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO')
    ? 'SERVICIOS_GENERALES'
    : (hasRole('MESA_AYUDA', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'SUPERVISOR') ? 'OTIC' : undefined);

  // Persistencia de pestaña, filtros, orden y página en sessionStorage al entrar a detalle y volver
  const queueStorageKey = `otic_queue_filters_v1_${user?.id || 'anon'}`;
  const readSavedQueueState = () => {
    try {
      const raw = sessionStorage.getItem(queueStorageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const savedQueueRef = useRef<any | null | undefined>(undefined);
  if (savedQueueRef.current === undefined) {
    savedQueueRef.current = readSavedQueueState();
  }
  const savedQueue = savedQueueRef.current;

  // Queue Tabs: 'ALL', 'REPORTADO', 'ASIGNADO', 'RESUELTO', 'SIGI_PREVENTIVA'
  const [activeQueueTab, setActiveQueueTab] = useState<string>(
    savedQueue?.activeQueueTab || (isTechnicianOnly ? 'ASIGNADO' : 'REPORTADO')
  );
  const [queuePage, setQueuePage] = useState<number>(
    Number(savedQueue?.queuePage) > 0 ? Number(savedQueue.queuePage) : 1
  );
  const queueItemsPerPage = 10;

  // Search & Filter
  const [filterCategory, setFilterCategory] = useState<string>(savedQueue?.filterCategory || '');
  const [filterTechnician, setFilterTechnician] = useState<string>(savedQueue?.filterTechnician || '');
  const [searchQuery, setSearchQuery] = useState<string>(savedQueue?.searchQuery || '');

  // Drawer Triage & Actions
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [drawerAction, setDrawerAction] = useState<'assign' | 'status' | 'derive' | 'reopen'>('assign');

  // Form states in Drawer
  const [targetTechId, setTargetTechId] = useState<number | ''>('');
  const [targetComplexity, setTargetComplexity] = useState<TicketComplejidad>('BAJA');
  const [additionalTechIds, setAdditionalTechIds] = useState<number[]>([]);
  const [resolucionArchivo, setResolucionArchivo] = useState<File | null>(null);
  const [targetStatus, setTargetStatus] = useState<TicketStatus>('ASIGNADO');
  const [solucionDetalle, setSolucionDetalle] = useState<string>('');
  const [materialesUsadosDrawer, setMaterialesUsadosDrawer] = useState<string>('');
  const [materialesSobrantesDrawer, setMaterialesSobrantesDrawer] = useState<string>('');
  const [targetCategoryId, setTargetCategoryId] = useState<number | ''>('');
  const [motivoDerivacion, setMotivoDerivacion] = useState<string>('');
  const [motivoReapertura, setMotivoReapertura] = useState<string>('');
  const [showAllTechsOverride, setShowAllTechsOverride] = useState<boolean>(false);
  const [submittingAction, setSubmittingAction] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedTechProfileId, setSelectedTechProfileId] = useState<number | null>(null);

  // Observar Ticket Modal State
  const [isObserveModalOpen, setIsObserveModalOpen] = useState<boolean>(false);
  const [observingTicket, setObservingTicket] = useState<Ticket | null>(null);
  const [observacionJustificacion, setObservacionJustificacion] = useState<string>('');
  const [observacionFoto, setObservacionFoto] = useState<File | null>(null);
  const [observacionFotoPreview, setObservacionFotoPreview] = useState<string | null>(null);
  const [submittingObservacion, setSubmittingObservacion] = useState<boolean>(false);
  const [observacionError, setObservacionError] = useState<string | null>(null);

  // Direct Unassigned Close Modal State (Cierre Excepcional Mesa de Ayuda en REPORTADO)
  const [isDirectCloseModalOpen, setIsDirectCloseModalOpen] = useState<boolean>(false);
  const [directCloseTicket, setDirectCloseTicket] = useState<Ticket | null>(null);
  const [directCloseReason, setDirectCloseReason] = useState<string>('');
  const [submittingDirectClose, setSubmittingDirectClose] = useState<boolean>(false);
  const [directCloseError, setDirectCloseError] = useState<string | null>(null);

  // Silent Auto-Refresh State (every 60s)
  const [isSilentRefreshing, setIsSilentRefreshing] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date>(new Date());

  // Portal Floating Description Tooltip State (never clipped by overflow-hidden)
  const [hoveredDescTooltip, setHoveredDescTooltip] = useState<{
    text: string;
    left: number;
    top: number;
    openUpward: boolean;
  } | null>(null);

  // Formato Días / Horas sin atender para ASIGNADOS (Lun-Vie 08:00-12:00 y 13:00-15:45 Lima; excluye almuerzo 12:00-13:00)
  const formatSinAtender = (fechaReferencia: string | Date) => {
    const startMs = new Date(fechaReferencia).getTime();
    const endMs = Date.now();
    if (isNaN(startMs) || endMs <= startMs) return '0h 0m';

    const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000; // UTC-5 fijo (Perú sin DST)
    const WORK_START_MIN = 8 * 60; // 08:00
    const LUNCH_START_MIN = 12 * 60; // 12:00
    const LUNCH_END_MIN = 13 * 60; // 13:00
    const WORK_END_MIN = 15 * 60 + 45; // 15:45
    const WORK_DAY_MIN = (LUNCH_START_MIN - WORK_START_MIN) + (WORK_END_MIN - LUNCH_END_MIN); // 405 min (6h 45m)

    const toLima = (ms: number) => {
      const d = new Date(ms - LIMA_OFFSET_MS);
      return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth(),
        day: d.getUTCDate(),
        dow: d.getUTCDay(), // 0=Dom, 1=Lun .. 5=Vie, 6=Sab
        minuteOfDay: d.getUTCHours() * 60 + d.getUTCMinutes(),
      };
    };

    const fromLima = (year: number, month: number, day: number, minuteOfDay: number) => {
      const h = Math.floor(minuteOfDay / 60);
      const m = minuteOfDay % 60;
      return Date.UTC(year, month, day, h, m, 0, 0) + LIMA_OFFSET_MS;
    };

    let totalMinutes = 0;
    let cursorMs = startMs;

    for (let guard = 0; guard < 400 && cursorMs < endMs; guard += 1) {
      const c = toLima(cursorMs);
      const isWeekday = c.dow >= 1 && c.dow <= 5;

      if (!isWeekday || c.minuteOfDay >= WORK_END_MIN) {
        cursorMs = fromLima(c.year, c.month, c.day + 1, WORK_START_MIN);
        continue;
      }

      const segments: Array<[number, number]> = [
        [WORK_START_MIN, LUNCH_START_MIN],
        [LUNCH_END_MIN, WORK_END_MIN],
      ];
      for (const [segStart, segEnd] of segments) {
        const windowStartMs = fromLima(c.year, c.month, c.day, segStart);
        const windowEndMs = fromLima(c.year, c.month, c.day, segEnd);
        if (endMs <= windowStartMs) break;
        const overlapStart = Math.max(windowStartMs, cursorMs);
        const overlapEnd = Math.min(windowEndMs, endMs);
        if (overlapEnd > overlapStart) {
          totalMinutes += Math.floor((overlapEnd - overlapStart) / 60000);
        }
      }

      cursorMs = fromLima(c.year, c.month, c.day + 1, WORK_START_MIN);
    }

    const days = Math.floor(totalMinutes / WORK_DAY_MIN);
    const remMinutes = totalMinutes % WORK_DAY_MIN;
    const hours = Math.floor(remMinutes / 60);
    const minutes = remMinutes % 60;

    if (days > 0) {
      return `${days}d ${hours}h`;
    }
    return `${hours}h ${minutes}m`;
  };

  // Official SG Documents Modal States
  const [sgServiceRequestTicket, setSgServiceRequestTicket] = useState<Ticket | null>(null);
  const [sgWorkOrderTicket, setSgWorkOrderTicket] = useState<Ticket | null>(null);

  // Sorting state for ticket table
  type SortField = 'codigo' | 'solicitante' | 'titulo' | 'categoria' | 'descripcion' | 'urgencia' | 'estado' | 'tecnico' | 'fecha' | null;
  const [sortField, setSortField] = useState<SortField>(savedQueue?.sortField ?? null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(
    savedQueue?.sortDirection === 'desc' ? 'desc' : 'asc'
  );

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // Overall counts for badges
  const [counts, setCounts] = useState<{
    reportados: number;
    observados: number;
    asignados: number;
    resueltos: number;
    sigiPreventiva: number;
    anidados: number;
    total: number;
  }>({
    reportados: 0,
    observados: 0,
    asignados: 0,
    resueltos: 0,
    sigiPreventiva: 0,
    anidados: 0,
    total: 0,
  });

  const loadData = useCallback(async (silent: boolean = false) => {
    try {
      if (silent) {
        setIsSilentRefreshing(true);
      } else {
        setLoading(true);
      }
      const params: Record<string, string> = {};

      if (activeQueueTab === 'SIGI_PREVENTIVA') {
        params.canal_origen = 'INSPECCION_SIGI';
        params.estado = 'REPORTADO';
      } else if (activeQueueTab === 'REPORTADO') {
        params.estado = 'REPORTADO';
        params.excluir_canal_origen = 'INSPECCION_SIGI';
      } else if (activeQueueTab === 'OBSERVADO') {
        params.estado = 'OBSERVADO';
      } else if (activeQueueTab !== 'ALL') {
        params.estado = activeQueueTab;
      }

      if (filterCategory) params.categoriaId = filterCategory;
      // En colas de no asignados los tickets no tienen técnico asignado
      if (filterTechnician && activeQueueTab !== 'REPORTADO' && activeQueueTab !== 'OBSERVADO' && activeQueueTab !== 'SIGI_PREVENTIVA' && activeQueueTab !== 'FUSIONADO') {
        params.tecnicoId = filterTechnician;
      }
      if (searchQuery) params.search = searchQuery;

      const [tickRes, techRes, catRes, allTicketsRes, fusedTicketsRes] = await Promise.all([
        api.getTickets(params),
        api.getTechnicians(userModule ? { modulo: userModule } : undefined),
        api.getCategories(userModule ? { modulo: userModule } : undefined),
        api.getTickets(), // Para calcular los contadores globales de las pestañas
        api.getTickets({ estado: 'FUSIONADO' }), // Tickets anidados
      ]);

      if (tickRes.success) setTickets(tickRes.data);
      if (techRes.success) setTechnicians(techRes.data);
      if (catRes.success) setCategories(catRes.data);
      if (allTicketsRes.success) {
        const allList: Ticket[] = allTicketsRes.data || [];
        const fusedCount = fusedTicketsRes.success && fusedTicketsRes.data ? fusedTicketsRes.data.length : 0;
        setCounts({
          reportados: allList.filter((t) => t.estado === 'REPORTADO' && t.canal_origen !== 'INSPECCION_SIGI').length,
          observados: allList.filter((t) => t.estado === 'OBSERVADO').length,
          sigiPreventiva: allList.filter((t) => t.canal_origen === 'INSPECCION_SIGI' && t.estado === 'REPORTADO').length,
          asignados: allList.filter((t) => t.estado === 'ASIGNADO').length,
          resueltos: allList.filter((t) => t.estado === 'RESUELTO').length,
          anidados: fusedCount,
          total: allList.length,
        });
      }
      setLastUpdatedAt(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setIsSilentRefreshing(false);
    }
  }, [activeQueueTab, filterCategory, filterTechnician, searchQuery, userModule]);

  const loadDataRef = useRef(loadData);
  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    loadData(false);
  }, [activeQueueTab, filterCategory, filterTechnician]);

  // Auto-actualización cada 60 segundos para monitoreo en TV (se pausa si hay algún modal o drawer abierto)
  const hasAnyModalOpen =
    isDrawerOpen ||
    isObserveModalOpen ||
    isDirectCloseModalOpen ||
    isEmergencyModalOpen ||
    isPurgeModalOpen ||
    isMergeModalOpen ||
    selectedEquipmentCode !== null ||
    selectedTechProfileId !== null;

  useEffect(() => {
    if (hasAnyModalOpen) return;

    const timer = setInterval(() => {
      loadDataRef.current(true);
    }, 60000);

    return () => clearInterval(timer);
  }, [hasAnyModalOpen]);

  useEffect(() => {
    if (!hoveredDescTooltip) return;
    const hideTooltip = () => setHoveredDescTooltip(null);
    window.addEventListener('scroll', hideTooltip, true);
    return () => window.removeEventListener('scroll', hideTooltip, true);
  }, [hoveredDescTooltip]);

  // Tickets sorted according to column clicks
  const sortedTickets = useMemo(() => {
    if (!sortField) return tickets;

    const urgencyWeights: Record<string, number> = {
      BAJA: 1,
      MEDIA: 2,
      ALTA: 3,
      CRITICA: 4,
    };

    return [...tickets].sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'codigo':
          comparison = a.codigo_correlativo.localeCompare(b.codigo_correlativo);
          break;
        case 'solicitante': {
          const textA = `${a.solicitante_nombre || ''} ${a.titulo || ''}`;
          const textB = `${b.solicitante_nombre || ''} ${b.titulo || ''}`;
          comparison = textA.localeCompare(textB);
          break;
        }
        case 'titulo': {
          const textA = `${a.titulo} ${a.solicitante_nombre || ''}`;
          const textB = `${b.titulo} ${b.solicitante_nombre || ''}`;
          comparison = textA.localeCompare(textB);
          break;
        }
        case 'descripcion':
          comparison = (a.descripcion || '').localeCompare(b.descripcion || '');
          break;
        case 'categoria':
          comparison = (a.categoria_nombre || '').localeCompare(b.categoria_nombre || '');
          break;
        case 'urgencia':
          comparison = (urgencyWeights[a.urgencia] || 0) - (urgencyWeights[b.urgencia] || 0);
          break;
        case 'estado':
          comparison = a.estado.localeCompare(b.estado);
          break;
        case 'tecnico':
          comparison = (a.tecnico_nombre || '').localeCompare(b.tecnico_nombre || '');
          break;
        case 'fecha': {
          const dateA = new Date(a.fecha_apertura).getTime();
          const dateB = new Date(b.fecha_apertura).getTime();
          comparison = dateA - dateB;
          break;
        }
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [tickets, sortField, sortDirection]);

  const hasMountedForPageResetRef = useRef(false);
  useEffect(() => {
    if (!hasMountedForPageResetRef.current) {
      hasMountedForPageResetRef.current = true;
      return;
    }
    setQueuePage(1);
  }, [activeQueueTab, filterCategory, filterTechnician, searchQuery, sortField, sortDirection]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        queueStorageKey,
        JSON.stringify({
          activeQueueTab,
          queuePage,
          filterCategory,
          filterTechnician,
          searchQuery,
          sortField,
          sortDirection,
        })
      );
    } catch {
      // Ignorar si sessionStorage está restringido
    }
  }, [queueStorageKey, activeQueueTab, queuePage, filterCategory, filterTechnician, searchQuery, sortField, sortDirection]);

  const queueTotalPages = Math.max(1, Math.ceil(sortedTickets.length / queueItemsPerPage));
  const paginatedTickets = useMemo(() => {
    const safePage = Math.min(queuePage, queueTotalPages);
    const start = (safePage - 1) * queueItemsPerPage;
    return sortedTickets.slice(start, start + queueItemsPerPage);
  }, [sortedTickets, queuePage, queueTotalPages]);


  const handleOpenDrawer = (ticket: Ticket, defaultAction: 'assign' | 'status' | 'derive' | 'reopen' = 'assign') => {
    setSelectedTicket(ticket);
    setShowAllTechsOverride(false);
    setDrawerAction(defaultAction);
    setTargetTechId(ticket.tecnico_id || '');
    setTargetComplexity(ticket.complejidad || 'BAJA');
    setAdditionalTechIds(
      ticket.tecnicos_adicionales && ticket.tecnicos_adicionales.length > 0
        ? ticket.tecnicos_adicionales.map((t) => t.id)
        : []
    );
    setResolucionArchivo(null);
    if (defaultAction === 'status' && isTechnicianOnly) {
      setTargetStatus('RESUELTO');
    } else {
      setTargetStatus(ticket.estado);
    }
    setSolucionDetalle(ticket.solucion_detalle || '');
    setMaterialesUsadosDrawer(ticket.materiales_usados || '');
    setMaterialesSobrantesDrawer(ticket.materiales_sobrantes || '');
    setTargetCategoryId(ticket.categoria_id);
    setMotivoDerivacion('');
    setMotivoReapertura('');
    setActionError(null);
    setIsDrawerOpen(true);
  };

  const handleAssignTechnician = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !targetTechId) return;

    setSubmittingAction(true);
    setActionError(null);
    try {
      const additionalToAssign =
        selectedTicket.modulo === 'OTIC' && targetComplexity === 'COMPLEJA'
          ? additionalTechIds
          : [];
      const res = await api.assignTechnician(
        selectedTicket.id,
        Number(targetTechId),
        targetComplexity,
        additionalToAssign
      );
      if (res.success) {
        setIsDrawerOpen(false);
        await loadData();
      }
    } catch (err: any) {
      setActionError(err.message || 'Error al asignar especialista');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;

    // Si es técnico resolviendo, el estado final siempre es RESUELTO
    const finalStatus: TicketStatus = isTechnicianOnly ? 'RESUELTO' : (targetStatus || selectedTicket.estado);

    setSubmittingAction(true);
    setActionError(null);
    try {
      const res = await api.updateStatus(
        selectedTicket.id,
        finalStatus,
        solucionDetalle,
        undefined,
        materialesUsadosDrawer,
        materialesSobrantesDrawer,
        resolucionArchivo
      );
      if (res.success) {
        setIsDrawerOpen(false);
        setResolucionArchivo(null);
        await loadData();
      }
    } catch (err: any) {
      setActionError(err.message || 'Error al actualizar estado');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleDeriveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !targetTechId) return;

    setSubmittingAction(true);
    setActionError(null);
    try {
      const res = await api.deriveTicket(
        selectedTicket.id,
        Number(targetTechId),
        isMesaAyudaOrAdmin && targetCategoryId ? Number(targetCategoryId) : undefined,
        targetComplexity,
        motivoDerivacion
      );
      if (res.success) {
        setIsDrawerOpen(false);
        await loadData();
      }
    } catch (err: any) {
      setActionError(err.message || 'Error al derivar ticket');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleReopenTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;

    setSubmittingAction(true);
    setActionError(null);
    try {
      const res = await api.reopenTicket(selectedTicket.id, motivoReapertura);
      if (res.success) {
        setIsDrawerOpen(false);
        await loadData();
      }
    } catch (err: any) {
      setActionError(err.message || 'Error al reabrir ticket');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleConfirmObservacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!observingTicket || !observacionJustificacion.trim()) return;

    setSubmittingObservacion(true);
    setObservacionError(null);
    try {
      const formData = new FormData();
      formData.append('justificacion', observacionJustificacion.trim());
      if (observacionFoto) {
        formData.append('file', observacionFoto);
      }

      const res = await api.observeTicket(observingTicket.id, formData);
      if (res.success) {
        setIsObserveModalOpen(false);
        setObservingTicket(null);
        setObservacionJustificacion('');
        setObservacionFoto(null);
        setObservacionFotoPreview(null);
        await loadData();
      }
    } catch (err: any) {
      setObservacionError(err.message || 'Error al observar el ticket');
    } finally {
      setSubmittingObservacion(false);
    }
  };

  const handleConfirmDirectClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directCloseTicket) return;
    const motivo = directCloseReason.trim();
    if (motivo.length < 5) {
      setDirectCloseError('Debe ingresar un motivo o comentario obligatorio (mínimo 5 caracteres).');
      return;
    }

    setSubmittingDirectClose(true);
    setDirectCloseError(null);
    try {
      const formattedReason =
        isAdmin && directCloseTicket.estado === 'ASIGNADO'
          ? `[Cierre Excepcional Admin General]: ${motivo}`
          : `[Cierre Excepcional Mesa de Ayuda]: ${motivo}`;
      const res = await api.updateTicketStatus(directCloseTicket.id, {
        estado: 'RESUELTO',
        solucionDetalle: formattedReason,
        comentario: formattedReason,
      });
      if (res.success) {
        toast.success(`Ticket ${directCloseTicket.codigo_correlativo} cerrado directamente.`, 'Cierre Excepcional');
        setIsDirectCloseModalOpen(false);
        setDirectCloseTicket(null);
        setDirectCloseReason('');
        await loadData(false);
      }
    } catch (err: any) {
      setDirectCloseError(err.message || 'Error al cerrar el ticket');
    } finally {
      setSubmittingDirectClose(false);
    }
  };

  const columnCount = useMemo(() => {
    let count = 5; // codigo, solicitante/servicio, descripcion, fecha, acciones
    if (canSelectTickets) count += 1; // checkbox seleccion
    if (activeQueueTab === 'ASIGNADO') count += 1; // dias/horas sin atender
    if (activeQueueTab !== 'REPORTADO') count += 1; // estado
    if (!isTechnicianOnly && activeQueueTab !== 'REPORTADO') count += 1; // tecnico
    return count;
  }, [activeQueueTab, isTechnicianOnly, canSelectTickets]);

  const pendingCount = tickets.filter((t) => t.estado === 'REPORTADO').length;

  // Determinar la especialidad técnica del servicio seleccionado para derivar con precisión
  const ticketSpecialty = useMemo(() => {
    if (!selectedTicket) return null;
    if (selectedTicket.modulo === 'SERVICIOS_GENERALES') return 'TECNICO_SG';

    // 1. Si estamos en modo derivación y se cambió la categoría en el select:
    const activeCatId = targetCategoryId || selectedTicket.categoria_id;
    const matchedCategory = categories.find((c) => c.id === activeCatId);
    if (matchedCategory?.rol_especialidad) {
      return matchedCategory.rol_especialidad;
    }

    // 2. Mapeo inteligente de contingencia por código o nombre del servicio
    const code = (matchedCategory?.codigo || (selectedTicket as any).categoria_codigo || '').toUpperCase();
    const name = (matchedCategory?.nombre || selectedTicket.categoria_nombre || selectedTicket.titulo || '').toLowerCase();

    if (
      code === 'NET_WIFI' ||
      name.includes('red') ||
      name.includes('wifi') ||
      name.includes('wi-fi') ||
      name.includes('conectividad') ||
      name.includes('eduroam')
    ) {
      return 'ESPECIALISTA_REDES';
    }
    if (
      code === 'SYS_ACAD' ||
      code === 'PW_DW' ||
      name.includes('académico') ||
      name.includes('academico') ||
      name.includes('desarrollo') ||
      name.includes('web') ||
      name.includes('sistema') ||
      name.includes('sira') ||
      name.includes('moodle')
    ) {
      return 'ESPECIALISTA_DESARROLLO';
    }
    if (
      code === 'AUTH_MAIL' ||
      code === 'HW_SUPP' ||
      code === 'DIG_SIGN' ||
      name.includes('correo') ||
      name.includes('cuenta') ||
      name.includes('hardware') ||
      name.includes('soporte') ||
      name.includes('periférico') ||
      name.includes('periferico') ||
      name.includes('firma') ||
      name.includes('certificado')
    ) {
      return 'TECNICO';
    }

    return null;
  }, [selectedTicket, targetCategoryId, categories]);

  const ticketSpecialtyLabel = useMemo(() => {
    if (ticketSpecialty === 'ESPECIALISTA_REDES') return 'Redes y Conectividad';
    if (ticketSpecialty === 'ESPECIALISTA_DESARROLLO') return 'Desarrollo Web y Sistemas';
    if (ticketSpecialty === 'TECNICO') return 'Soporte Técnico a Usuarios';
    if (ticketSpecialty === 'TECNICO_SG') return 'Servicios Generales e Infraestructura';
    return 'Cualquier Especialista';
  }, [ticketSpecialty]);

  const availableTechs = useMemo(() => {
    // Si es un especialista con permiso especial para derivar solo dentro de su área
    if (!isMesaAyudaOrAdmin && canDeriveInOwnArea && userSpecialtyRoles.length > 0) {
      return technicians.filter((tec) => {
        if (tec.id === user?.id) return false;
        const tecRoles = tec.roles && tec.roles.length > 0 ? tec.roles : [tec.rol];
        return userSpecialtyRoles.some((sr) => tecRoles.includes(sr));
      });
    }

    if (!selectedTicket?.modulo) return technicians;

    // Servicios Generales
    if (selectedTicket.modulo === 'SERVICIOS_GENERALES') {
      return technicians.filter((tec) => tec.rol === 'TECNICO_SG' || tec.rol === 'SUPERVISOR_SG');
    }

    // Si el operador pulsó ver todos los técnicos (excepción manual)
    if (showAllTechsOverride) {
      return technicians.filter((tec) =>
        ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'SUPERVISOR'].includes(tec.rol)
      );
    }

    // Filtrar estrictamente por la especialidad técnica requerida del servicio
    if (ticketSpecialty === 'ESPECIALISTA_REDES') {
      return technicians.filter((tec) => tec.rol === 'ESPECIALISTA_REDES');
    }
    if (ticketSpecialty === 'ESPECIALISTA_DESARROLLO') {
      return technicians.filter((tec) => tec.rol === 'ESPECIALISTA_DESARROLLO');
    }
    if (ticketSpecialty === 'TECNICO') {
      return technicians.filter((tec) => tec.rol === 'TECNICO');
    }

    return technicians.filter((tec) =>
      ['TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'SUPERVISOR'].includes(tec.rol)
    );
  }, [technicians, selectedTicket, ticketSpecialty, showAllTechsOverride, isMesaAyudaOrAdmin, canDeriveInOwnArea, userSpecialtyRoles, user?.id]);

  const availableCategories = categories.filter((c) => {
    if (!selectedTicket?.modulo) return true;
    return c.modulo === selectedTicket.modulo;
  });

  return (
    <div className="space-y-3.5 max-w-[1700px] w-full min-w-0 mx-auto px-3 sm:px-6 py-2 sm:py-3 animate-soft-fade-up overflow-hidden">
      {/* Top Header Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-5 py-3.5 sm:px-6 sm:py-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500" />
        <div>
          <div className="flex items-center space-x-2 text-unalm-600 dark:text-emerald-400 font-bold text-xs uppercase tracking-wider mb-1">
            <Zap className="w-4 h-4" />
            <span>
              {user?.rol === 'MESA_AYUDA_SG'
                ? 'Mesa de Ayuda Servicios Generales e Infraestructura'
                : user?.rol === 'MESA_AYUDA'
                  ? 'Mesa de Ayuda OTIC'
                  : isSGUser
                    ? 'Bandeja de Especialista - Servicios Generales (ROF 2023)'
                    : isMesaAyudaOrAdmin
                      ? 'Mesa de Ayuda OTIC'
                      : 'Bandeja Personal de Especialista OTIC'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {isEstadisticaReadOnly
              ? 'Cola de Requerimientos (Solo Lectura — Estadística)'
              : isMesaAyudaOrAdmin
                ? `Cola de Requerimientos & Asignación (${isSGUser ? 'Servicios Generales' : 'OTIC'})`
                : `Mis Tickets Asignados (${user?.nombres})`}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isEstadisticaReadOnly
              ? 'Consulta estadística de todos los tickets del sistema en modo solo lectura.'
              : isMesaAyudaOrAdmin
                ? 'Gestión de colas REPORTADO, asignación de especialistas y seguimiento en tiempo real.'
                : 'Atención directa de los tickets asignados a su persona.'}
          </p>
        </div>

        <div className="flex items-center space-x-3">
          {isMesaAyudaOrAdmin && (
            <button
              onClick={() => setIsEmergencyModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-rose-600 via-red-600 to-orange-600 hover:brightness-110 text-white font-extrabold text-xs rounded-2xl border border-rose-400/40 shadow-md shadow-rose-500/25 hover:shadow-lg hover:-translate-y-[1px] active:scale-95 transition-all cursor-pointer"
              title="Registrar ticket de emergencia o regularización"
            >
              <AlertOctagon className="w-4 h-4 text-white animate-pulse shrink-0" />
              <span className="hidden sm:inline">Ticket de Emergencia / Regularización</span>
              <span className="sm:hidden">Emergencia</span>
            </button>
          )}

          {isAdmin && (
            <button
              onClick={() => {
                setPurgeInitialMode(selectedTicketIds.length > 0 ? 'selected' : 'all');
                setIsPurgeModalOpen(true);
              }}
              className="p-2.5 bg-slate-100 hover:bg-red-50 dark:bg-slate-800 dark:hover:bg-red-950/40 rounded-xl text-slate-400 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 transition-all border border-slate-200 dark:border-slate-700 hover:border-red-200 dark:hover:border-red-900 shadow-2xs cursor-pointer active:scale-95"
              title="Depuración y Limpieza de Tickets con PIN Maestro (Admin General)"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={() => loadData(false)}
            className="p-2.5 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl text-slate-600 dark:text-slate-300 transition-all border border-slate-200 dark:border-slate-700 shadow-2xs cursor-pointer active:scale-95"
            title={`Refrescar lista ahora (Última actualización: ${lastUpdatedAt.toLocaleTimeString('es-PE')})`}
          >
            <RefreshCw className={`w-4 h-4 ${loading || isSilentRefreshing ? 'animate-spin text-unalm-600 dark:text-emerald-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Queue Tabs Bar — Tarjetas selectoras full-color modernas y fluidas */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:flex xl:items-stretch gap-2.5 pb-1">
        {canViewAllQueueTabs && (
          <button
            onClick={() => setActiveQueueTab('REPORTADO')}
            className={`w-full xl:flex-1 px-3.5 py-3 rounded-2xl text-xs font-bold transition-[background-color,border-color,box-shadow,color] duration-200 ease-out flex items-center justify-between gap-2 cursor-pointer active:scale-[0.985] ${
              activeQueueTab === 'REPORTADO'
                ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/20 border border-amber-400/80'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-amber-50/50 dark:hover:bg-amber-950/30 hover:shadow-sm border border-slate-200/90 dark:border-slate-800 hover:border-amber-300/90 dark:hover:border-amber-700/70'
            }`}
          >
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                activeQueueTab === 'REPORTADO' ? 'bg-white/20 text-white' : 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm'
              }`}>
                <Inbox className="w-4 h-4" />
              </div>
              <div className="text-left min-w-0">
                <span className="block truncate font-extrabold leading-tight">Reportados</span>
                <span className={`block text-[10px] truncate ${activeQueueTab === 'REPORTADO' ? 'text-amber-50' : 'text-slate-400'}`}>Sin asignar</span>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
              activeQueueTab === 'REPORTADO' ? 'bg-white text-amber-700 shadow-xs' : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
            }`}>
              {counts.reportados}
            </span>
          </button>
        )}

        {/* Pestaña OBSERVADOS */}
        {canViewAllQueueTabs && (
          <button
            onClick={() => setActiveQueueTab('OBSERVADO')}
            className={`w-full xl:flex-1 px-3.5 py-3 rounded-2xl text-xs font-bold transition-[background-color,border-color,box-shadow,color] duration-200 ease-out flex items-center justify-between gap-2 cursor-pointer active:scale-[0.985] ${
              activeQueueTab === 'OBSERVADO'
                ? 'bg-gradient-to-br from-rose-500 to-orange-600 text-white shadow-md shadow-rose-500/20 border border-rose-400/80'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-rose-50/50 dark:hover:bg-rose-950/30 hover:shadow-sm border border-slate-200/90 dark:border-slate-800 hover:border-rose-300/90 dark:hover:border-rose-700/70'
            }`}
          >
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                activeQueueTab === 'OBSERVADO' ? 'bg-white/20 text-white' : 'bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-sm'
              }`}>
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="text-left min-w-0">
                <span className="block truncate font-extrabold leading-tight">Observados</span>
                <span className={`block text-[10px] truncate ${activeQueueTab === 'OBSERVADO' ? 'text-rose-50' : 'text-slate-400'}`}>En espera</span>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
              activeQueueTab === 'OBSERVADO' ? 'bg-white text-rose-700 shadow-xs' : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
            }`}>
              {counts.observados}
            </span>
          </button>
        )}

        {/* Pestaña Exclusiva: Reportes desde Inspecciones Preventivas SIGI (Solo SG) */}
        {(isSGUser || user?.rol === 'MESA_AYUDA_SG') && (
          <button
            onClick={() => setActiveQueueTab('SIGI_PREVENTIVA')}
            className={`w-full xl:flex-1 px-3.5 py-3 rounded-2xl text-xs font-bold transition-[background-color,border-color,box-shadow,color] duration-200 ease-out flex items-center justify-between gap-2 cursor-pointer active:scale-[0.985] ${
              activeQueueTab === 'SIGI_PREVENTIVA'
                ? 'bg-gradient-to-br from-rose-600 to-pink-600 text-white shadow-md shadow-rose-500/20 border border-rose-400/80'
                : 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50/60 hover:shadow-sm border border-rose-200 dark:border-rose-900/50'
            }`}
          >
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                activeQueueTab === 'SIGI_PREVENTIVA' ? 'bg-white/20 text-white' : 'bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-sm'
              }`}>
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="text-left min-w-0">
                <span className="block truncate font-extrabold leading-tight">SIGI</span>
                <span className={`block text-[10px] truncate ${activeQueueTab === 'SIGI_PREVENTIVA' ? 'text-rose-50' : 'text-rose-400'}`}>Preventiva</span>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
              activeQueueTab === 'SIGI_PREVENTIVA' ? 'bg-white text-rose-800 shadow-xs' : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
            }`}>
              {counts.sigiPreventiva}
            </span>
          </button>
        )}

        <button
          onClick={() => setActiveQueueTab('ASIGNADO')}
          className={`w-full xl:flex-1 px-3.5 py-3 rounded-2xl text-xs font-bold transition-[background-color,border-color,box-shadow,color] duration-200 ease-out flex items-center justify-between gap-2 cursor-pointer active:scale-[0.985] ${
            activeQueueTab === 'ASIGNADO'
              ? 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md shadow-blue-500/20 border border-sky-400/80'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-sky-50/50 dark:hover:bg-sky-950/30 hover:shadow-sm border border-slate-200/90 dark:border-slate-800 hover:border-blue-300/90 dark:hover:border-blue-700/70'
          }`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeQueueTab === 'ASIGNADO' ? 'bg-white/20 text-white' : 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm'
            }`}>
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="text-left min-w-0">
              <span className="block truncate font-extrabold leading-tight">
                {isTechnicianOnly ? 'Mis Tickets' : 'Asignados'}
              </span>
              <span className={`block text-[10px] truncate ${activeQueueTab === 'ASIGNADO' ? 'text-sky-50' : 'text-slate-400'}`}>
                En atención
              </span>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
            activeQueueTab === 'ASIGNADO' ? 'bg-white text-blue-700 shadow-xs' : 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300'
          }`}>
            {counts.asignados}
          </span>
        </button>

        <button
          onClick={() => setActiveQueueTab('RESUELTO')}
          className={`w-full xl:flex-1 px-3.5 py-3 rounded-2xl text-xs font-bold transition-[background-color,border-color,box-shadow,color] duration-200 ease-out flex items-center justify-between gap-2 cursor-pointer active:scale-[0.985] ${
            activeQueueTab === 'RESUELTO'
              ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/20 border border-emerald-400/80'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 hover:shadow-sm border border-slate-200/90 dark:border-slate-800 hover:border-emerald-300/90 dark:hover:border-emerald-700/70'
          }`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeQueueTab === 'RESUELTO' ? 'bg-white/20 text-white' : 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm'
            }`}>
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="text-left min-w-0">
              <span className="block truncate font-extrabold leading-tight">Resueltos</span>
              <span className={`block text-[10px] truncate ${activeQueueTab === 'RESUELTO' ? 'text-emerald-50' : 'text-slate-400'}`}>Solucionados</span>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
            activeQueueTab === 'RESUELTO' ? 'bg-white text-emerald-700 shadow-xs' : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
          }`}>
            {counts.resueltos}
          </span>
        </button>

        <button
          onClick={() => setActiveQueueTab('ALL')}
          className={`w-full xl:flex-1 px-3.5 py-3 rounded-2xl text-xs font-bold transition-all duration-200 flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] ${
            !isSGUser && user?.rol !== 'MESA_AYUDA_SG' ? 'col-span-2 sm:col-span-1' : ''
          } ${
            activeQueueTab === 'ALL'
              ? 'bg-gradient-to-br from-slate-800 to-slate-900 text-white shadow-md shadow-slate-900/15 border border-slate-700'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 hover:shadow-sm border border-slate-200/90 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
          }`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              activeQueueTab === 'ALL' ? 'bg-white/15 text-white' : 'bg-gradient-to-br from-slate-600 to-slate-800 text-white shadow-sm'
            }`}>
              <Layers className="w-4 h-4" />
            </div>
            <div className="text-left min-w-0">
              <span className="block truncate font-extrabold leading-tight">Todos</span>
              <span className={`block text-[10px] truncate ${activeQueueTab === 'ALL' ? 'text-slate-300' : 'text-slate-400'}`}>Consolidado</span>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
            activeQueueTab === 'ALL' ? 'bg-white text-slate-900 shadow-xs' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}>
            {counts.total}
          </span>
        </button>

        {canViewAllQueueTabs && (
          <button
            onClick={() => setActiveQueueTab('FUSIONADO')}
            className={`w-full xl:flex-1 px-3.5 py-3 rounded-2xl text-xs font-bold transition-[background-color,border-color,box-shadow,color] duration-200 ease-out flex items-center justify-between gap-2 cursor-pointer active:scale-[0.985] ${
              activeQueueTab === 'FUSIONADO'
                ? 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/20 border border-indigo-400/80'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 hover:shadow-sm border border-slate-200/90 dark:border-slate-800 hover:border-indigo-300/90 dark:hover:border-indigo-700/70'
            }`}
            title="Ver tickets duplicados que han sido unificados y anidados en un ticket principal"
          >
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                activeQueueTab === 'FUSIONADO' ? 'bg-white/20 text-white' : 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm'
              }`}>
                <GitMerge className="w-4 h-4" />
              </div>
              <div className="text-left min-w-0">
                <span className="block truncate font-extrabold leading-tight">Anidados</span>
                <span className={`block text-[10px] truncate ${activeQueueTab === 'FUSIONADO' ? 'text-indigo-50' : 'text-slate-400'}`}>Unificados</span>
              </div>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
              activeQueueTab === 'FUSIONADO' ? 'bg-white text-indigo-700 shadow-xs' : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300'
            }`}>
              {counts.anidados}
            </span>
          </button>
        )}
      </div>

      {/* Filter Control Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs transition-colors">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadData(false)}
            placeholder="Buscar por código, título, solicitante..."
            className="w-full pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-unalm-500 dark:focus:ring-emerald-500 focus:outline-none transition-colors"
          />
        </div>

        {/* Filter Category */}
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 font-medium transition-colors"
        >
          <option value="">Todas las Especialidades</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id.toString()}>
              {c.nombre}
            </option>
          ))}
        </select>

        {/* Filter Technician (For Mesa de Ayuda / Admin) */}
        {isMesaAyudaOrAdmin ? (
          <select
            value={filterTechnician}
            onChange={(e) => setFilterTechnician(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 font-medium transition-colors"
          >
            <option value="">Todos los Especialistas</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id.toString()}>
                {t.nombres} {t.apellidos}
              </option>
            ))}
          </select>
        ) : (
          <div className="flex items-center px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-600 dark:text-slate-300 font-semibold">
            <UserCheck className="w-4 h-4 text-unalm-600 dark:text-emerald-400 mr-2" />
            <span>Filtrado a mis asignados</span>
          </div>
        )}

        <button
          onClick={() => loadData(false)}
          className="w-full py-2 bg-slate-800 hover:bg-slate-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-[0.985] shadow-2xs"
        >
          Aplicar Filtros
        </button>
      </div>

      {/* Ticket Table / Cards Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xs hover:shadow-md transition-shadow duration-200 overflow-hidden relative animate-soft-fade-up">
        {/* Franja superior dinámica acorde a la pestaña activa + shimmer suave al cambiar */}
        <div
          className={`h-1 w-full bg-gradient-to-r transition-all duration-300 ${loading ? 'animate-shimmer-bar' : ''} ${
            activeQueueTab === 'REPORTADO'
              ? 'from-amber-400 via-orange-500 to-amber-500'
              : activeQueueTab === 'OBSERVADO'
                ? 'from-rose-500 via-orange-500 to-amber-500'
                : activeQueueTab === 'ASIGNADO'
                  ? 'from-sky-500 via-blue-600 to-indigo-500'
                  : activeQueueTab === 'RESUELTO'
                    ? 'from-emerald-500 via-teal-500 to-green-500'
                    : activeQueueTab === 'FUSIONADO'
                      ? 'from-indigo-500 via-violet-600 to-purple-500'
                      : 'from-slate-600 via-slate-700 to-slate-800'
          }`}
        />
        {/* Vista en Tabla para Computadoras / Pantallas Medianas y Grandes */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full table-fixed text-left text-xs border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-slate-50 via-slate-100/95 to-slate-50 dark:from-slate-800 dark:via-slate-800/95 dark:to-slate-800 text-slate-600 dark:text-slate-200 font-extrabold uppercase tracking-wider border-b border-slate-200/90 dark:border-slate-700 select-none text-[10.5px]">
                {canSelectTickets && (
                  <th className="py-3.5 px-2 w-[36px] text-center">
                    <input
                      type="checkbox"
                      checked={
                        paginatedTickets.length > 0 &&
                        paginatedTickets.every((t) => selectedTicketIds.includes(t.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          const allIds = paginatedTickets.map((t) => t.id);
                          setSelectedTicketIds(Array.from(new Set([...selectedTicketIds, ...allIds])));
                        } else {
                          const curPageIds = new Set(paginatedTickets.map((t) => t.id));
                          setSelectedTicketIds(selectedTicketIds.filter((id) => !curPageIds.has(id)));
                        }
                      }}
                      className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                      title="Seleccionar / deseleccionar tickets visibles en esta página"
                    />
                  </th>
                )}
                <th
                  onClick={() => handleSort('codigo')}
                  className="py-3.5 px-2.5 w-[124px] cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                  title="Ordenar por Código"
                >
                  <div className="flex items-center space-x-1">
                    <span>CÓDIGO</span>
                    {sortField === 'codigo' ? (
                      sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-unalm-600" /> : <ArrowDown className="w-3.5 h-3.5 text-unalm-600" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('solicitante')}
                  className={`py-3.5 px-2.5 cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors ${
                    activeQueueTab === 'REPORTADO' ? 'w-[28%]' : activeQueueTab === 'ASIGNADO' ? 'w-[20%]' : 'w-[22%]'
                  }`}
                  title="Ordenar por Solicitante & Servicio"
                >
                  <div className="flex items-center space-x-1">
                    <span className="truncate">SOLICITANTE & SERVICIO</span>
                    {sortField === 'solicitante' ? (
                      sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-unalm-600 shrink-0" /> : <ArrowDown className="w-3.5 h-3.5 text-unalm-600 shrink-0" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('descripcion')}
                  className="py-3.5 px-2.5 cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                  title="Ordenar por Descripción"
                >
                  <div className="flex items-center space-x-1">
                    <span>DESCRIPCIÓN</span>
                    {sortField === 'descripcion' ? (
                      sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-unalm-600 shrink-0" /> : <ArrowDown className="w-3.5 h-3.5 text-unalm-600 shrink-0" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('fecha')}
                  className="py-3.5 px-2 w-[88px] cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                  title="Ordenar por Fecha de Reporte"
                >
                  <div className="flex items-center space-x-1">
                    <span>FECHA</span>
                    {sortField === 'fecha' ? (
                      sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-unalm-600 shrink-0" /> : <ArrowDown className="w-3.5 h-3.5 text-unalm-600 shrink-0" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
                    )}
                  </div>
                </th>
                {activeQueueTab === 'ASIGNADO' && (
                  <th className="py-3.5 px-2 w-[104px] whitespace-nowrap select-none">
                    <div className="flex items-center space-x-1 text-slate-700 dark:text-slate-200">
                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>SIN ATENDER</span>
                    </div>
                  </th>
                )}
                {activeQueueTab !== 'REPORTADO' && (
                  <th
                    onClick={() => handleSort('estado')}
                    className="py-3.5 px-2 w-[106px] cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                    title="Ordenar por Estado"
                  >
                    <div className="flex items-center space-x-1">
                      <span>ESTADO</span>
                      {sortField === 'estado' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-unalm-600 shrink-0" /> : <ArrowDown className="w-3.5 h-3.5 text-unalm-600 shrink-0" />
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
                      )}
                    </div>
                  </th>
                )}
                {!isTechnicianOnly && activeQueueTab !== 'REPORTADO' && (
                  <th
                    onClick={() => handleSort('tecnico')}
                    className="py-3.5 px-2.5 w-[185px] cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                    title="Ordenar por Especialista Asignado"
                  >
                    <div className="flex items-center space-x-1">
                      <span className="truncate">ESPECIALISTA</span>
                      {sortField === 'tecnico' ? (
                        sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-unalm-600 shrink-0" /> : <ArrowDown className="w-3.5 h-3.5 text-unalm-600 shrink-0" />
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
                      )}
                    </div>
                  </th>
                )}
                <th className="py-3.5 px-2.5 w-[118px] text-center bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-200">
                  ACCIONES
                </th>
              </tr>
            </thead>
            <tbody
              key={activeQueueTab}
              className={`divide-y divide-slate-100 dark:divide-slate-800/80 transition-opacity duration-200 animate-tab-panel ${
                loading && tickets.length > 0 ? 'opacity-50 pointer-events-none' : 'opacity-100'
              }`}
            >
              {loading && tickets.length === 0 ? (
                <TableSkeleton rows={6} columns={columnCount} />
              ) : paginatedTickets.length === 0 ? (
                <tr>
                  <td colSpan={columnCount} className="py-8 text-center text-slate-400">
                    No se encontraron tickets en esta cola.
                  </td>
                </tr>
              ) : (
                paginatedTickets.map((t) => {
                  const rowAccentCls = t.es_emergencia
                    ? 'border-l-red-500'
                    : t.estado === 'REPORTADO'
                      ? 'border-l-amber-400'
                      : t.estado === 'OBSERVADO'
                        ? 'border-l-rose-400'
                        : t.estado === 'ASIGNADO'
                          ? 'border-l-sky-500'
                          : t.estado === 'RESUELTO'
                            ? 'border-l-emerald-500'
                            : 'border-l-indigo-400';

                  return (
                  <tr
                    key={t.id}
                    className={`border-l-4 ${rowAccentCls} transition-[background-color,box-shadow] duration-150 ease-out group ${
                      selectedTicketIds.includes(t.id)
                        ? 'bg-red-50/70 dark:bg-red-950/40'
                        : t.es_emergencia
                        ? 'bg-red-50/35 hover:bg-red-50/80 dark:bg-red-950/20 dark:hover:bg-red-950/40'
                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50/90 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {canSelectTickets && (
                      <td className="py-3 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedTicketIds.includes(t.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedTicketIds([...selectedTicketIds, t.id]);
                            } else {
                              setSelectedTicketIds(selectedTicketIds.filter((id) => id !== t.id));
                            }
                          }}
                          className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                        />
                      </td>
                    )}
                    <td className="py-3.5 px-2.5 font-mono font-bold whitespace-nowrap">
                      <div className="flex flex-col items-start space-y-1.5">
                        <span className={`px-2.5 py-1 rounded-xl border font-mono text-[11px] font-black shadow-2xs w-fit ${t.modulo === 'SERVICIOS_GENERALES'
                          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border-amber-300/80 dark:border-amber-800'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-300/80 dark:border-emerald-800'
                          }`}>
                          {t.codigo_correlativo}
                        </span>
                        {Boolean(t.total_anidados && t.total_anidados > 0) && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black bg-indigo-100 text-indigo-900 dark:bg-indigo-950/70 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-800 w-fit"
                            title={`${t.total_anidados} ticket(s) anidado(s) y consolidados en esta atención`}
                          >
                            <GitMerge className="w-2.5 h-2.5 text-indigo-600 dark:text-indigo-400" />
                            <span>+{t.total_anidados} Anidado{(t.total_anidados ?? 0) > 1 ? 's' : ''}</span>
                          </span>
                        )}
                        {Boolean(t.ticket_principal_id) && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700 w-fit"
                            title="Este ticket está anidado dentro de un ticket principal"
                          >
                            <Link2 className="w-2.5 h-2.5 text-slate-500" />
                            <span>Anidado</span>
                          </span>
                        )}
                        {Boolean(t.es_emergencia) && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-2xs w-fit animate-pulse">
                            🚨 EMERGENCIA
                          </span>
                        )}
                        {t.canal_origen === 'INSPECCION_SIGI' && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-600 text-white shadow-2xs w-fit">
                            🚨 SIGI PREVENTIVA
                          </span>
                        )}
                        {t.numero_inventario && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const first = parseInventoryCodes(t.numero_inventario)[0] || t.numero_inventario!;
                              setSelectedEquipmentCode(first);
                            }}
                            className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-sans font-bold bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 transition-colors cursor-pointer w-fit"
                            title={`Bien(es) inventariado(s): ${t.numero_inventario} • Clic para consultar historial`}
                          >
                            <Laptop className="w-2.5 h-2.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span>
                              {(() => {
                                const cnt = parseInventoryCodes(t.numero_inventario).length;
                                return cnt > 1 ? `${cnt} bienes inv.` : 'Con bien inv.';
                              })()}
                            </span>
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-2.5 min-w-0">
                      <p
                        className="font-bold text-slate-900 dark:text-slate-100 text-[12.5px] leading-snug truncate"
                        title={t.canal_origen === 'INSPECCION_SIGI' ? 'Reporte de Inspección Preventiva' : t.solicitante_nombre}
                      >
                        {t.canal_origen === 'INSPECCION_SIGI' ? (
                          <span className="text-amber-800 dark:text-amber-400 font-bold">🔍 Reporte de Inspección Preventiva</span>
                        ) : (
                          t.solicitante_nombre
                        )}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1 min-w-0">
                        <span
                          className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-semibold border border-slate-200/70 dark:border-slate-700/70 max-w-full truncate"
                          title={t.titulo}
                        >
                          {t.titulo}
                        </span>
                      </div>
                      {t.solicitante_dependencia && t.canal_origen !== 'INSPECCION_SIGI' && (
                        <p
                          className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500 truncate"
                          title={t.solicitante_dependencia}
                        >
                          {t.solicitante_dependencia}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-2.5 min-w-0">
                      <div
                        className="relative"
                        onMouseEnter={(e) => {
                          if (!t.descripcion || t.descripcion.length <= 45) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const spaceBelow = window.innerHeight - rect.bottom;
                          const openUpward = spaceBelow < 180;
                          const clampedLeft = Math.max(16, Math.min(rect.left, window.innerWidth - 360));
                          setHoveredDescTooltip({
                            text: t.descripcion,
                            left: clampedLeft,
                            top: openUpward ? rect.top - 8 : rect.bottom + 6,
                            openUpward,
                          });
                        }}
                        onMouseLeave={() => setHoveredDescTooltip(null)}
                      >
                        <p className="text-[11.5px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed cursor-help select-text bg-slate-50/70 dark:bg-slate-800/40 px-2 py-1 rounded-lg border border-slate-100 dark:border-slate-800/80">
                          {t.descripcion || <span className="text-slate-400 italic">Sin descripción registrada</span>}
                        </p>
                      </div>
                    </td>
                    <td className="py-3.5 px-2 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-0.5">
                        <span className="font-bold text-slate-800 dark:text-slate-100 text-[11px] tabular-nums">
                          {new Date(t.fecha_apertura).toLocaleDateString('es-PE', {
                            timeZone: 'America/Lima',
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                          })}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-md tabular-nums">
                          {new Date(t.fecha_apertura).toLocaleTimeString('es-PE', {
                            timeZone: 'America/Lima',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </td>
                    {activeQueueTab === 'ASIGNADO' && (
                      <td className="py-3 px-2 whitespace-nowrap">
                        <div className="flex items-center space-x-1 font-mono text-[11px]">
                          <span className="inline-flex items-center px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800 font-bold shadow-2xs">
                            <Clock className="w-3 h-3 mr-1 text-amber-600 dark:text-amber-400 shrink-0" />
                            {formatSinAtender(t.fecha_asignacion || t.fecha_apertura)}
                          </span>
                        </div>
                      </td>
                    )}
                    {activeQueueTab !== 'REPORTADO' && (
                      <td className="py-3 px-2 whitespace-nowrap">
                        <StatusBadge status={t.estado} size="sm" />
                      </td>
                    )}
                    {!isTechnicianOnly && activeQueueTab !== 'REPORTADO' && (
                      <td className="py-3 px-2.5 text-slate-700 dark:text-slate-200 min-w-0">
                        {t.tecnico_nombre ? (
                          <div className="flex items-center space-x-1.5 min-w-0">
                            <div
                              className="flex items-center space-x-1.5 cursor-pointer group/tech min-w-0 flex-1"
                              onClick={() => {
                                if (t.tecnico_id) setSelectedTechProfileId(t.tecnico_id);
                              }}
                              title={`${t.tecnico_nombre} • Clic para ver récord del especialista`}
                            >
                              {t.tecnico_foto ? (
                                <img
                                  src={getAssetUrl(t.tecnico_foto)}
                                  alt={t.tecnico_nombre}
                                  className="w-6 h-6 rounded-full object-cover border border-amber-300 shadow-2xs group-hover/tech:ring-2 group-hover/tech:ring-amber-300 transition-all shrink-0"
                                />
                              ) : (
                                <span className="w-6 h-6 rounded-full bg-unalm-100 dark:bg-emerald-950/60 text-unalm-700 dark:text-emerald-300 font-extrabold flex items-center justify-center text-[9px] group-hover/tech:bg-amber-100 shrink-0">
                                  {t.tecnico_nombre.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              <span className="font-semibold text-slate-800 dark:text-slate-100 group-hover/tech:text-unalm-700 dark:group-hover/tech:text-emerald-400 transition-colors truncate text-[11px]">
                                {t.tecnico_nombre}
                              </span>
                            </div>
                            {t.tecnicos_adicionales && t.tecnicos_adicionales.length > 0 && (
                              <span
                                className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs cursor-help shrink-0"
                                title={`Equipo de apoyo técnico: ${t.tecnicos_adicionales.map((a) => a.nombre_completo || `${a.nombres} ${a.apellidos}`).join(', ')}`}
                              >
                                +{t.tecnicos_adicionales.length}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300 font-extrabold bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-lg border border-amber-300 dark:border-amber-800 inline-block text-[11px] animate-pulse">
                            Sin Asignar
                          </span>
                        )}
                      </td>
                    )}

                    <td className="py-2.5 px-2 align-middle whitespace-nowrap">
                      <div className="flex flex-col items-stretch gap-1.5 w-full max-w-[108px] mx-auto">
                        {isMesaAyudaOrAdmin && (
                          <>
                            {/* En tickets resueltos: Reabrir Ticket */}
                            {t.estado === 'RESUELTO' || activeQueueTab === 'RESUELTO' ? (
                              <button
                                onClick={() => handleOpenDrawer(t, 'reopen')}
                                className="w-full px-2.5 py-1.5 bg-gradient-to-r from-rose-500 to-orange-500 hover:brightness-110 text-white rounded-xl text-[11px] font-bold shadow-2xs hover:shadow-sm hover:-translate-y-[1px] active:scale-95 transition-all duration-150 cursor-pointer inline-flex items-center justify-center space-x-1"
                                title="Reabrir ticket para continuar atención"
                              >
                                <RotateCcw className="w-3 h-3 shrink-0" />
                                <span>Reabrir</span>
                              </button>
                            ) : t.estado === 'OBSERVADO' || activeQueueTab === 'OBSERVADO' ? (
                              /* En tickets OBSERVADOS: No permitir asignar hasta que el solicitante responda */
                              <span className="w-full text-center text-[10px] font-extrabold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 px-1.5 py-1 rounded-xl">
                                En aclaración
                              </span>
                            ) : !t.tecnico_id && t.estado !== 'ASIGNADO' ? (
                              /* En tickets REPORTADOS sin asignar: Asignar, Observar y Cerrar Excepcional apilados */
                              <>
                                <button
                                  onClick={() => handleOpenDrawer(t, 'assign')}
                                  className="w-full px-2.5 py-1.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-white rounded-xl text-[11px] font-extrabold shadow-2xs hover:shadow-sm hover:-translate-y-[1px] active:scale-95 transition-all duration-150 cursor-pointer inline-flex items-center justify-center"
                                >
                                  Asignar
                                </button>
                                <button
                                  onClick={() => {
                                    setObservingTicket(t);
                                    setObservacionJustificacion('');
                                    setObservacionFoto(null);
                                    setObservacionFotoPreview(null);
                                    setObservacionError(null);
                                    setIsObserveModalOpen(true);
                                  }}
                                  className="w-full px-2.5 py-1.5 bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-white rounded-xl text-[11px] font-bold shadow-2xs hover:shadow-sm hover:-translate-y-[1px] active:scale-95 transition-all duration-150 cursor-pointer inline-flex items-center justify-center space-x-1"
                                  title="Observar requerimiento y solicitar aclaración al solicitante"
                                >
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>Observar</span>
                                </button>
                                {t.estado === 'REPORTADO' && (
                                  <button
                                    onClick={() => {
                                      setDirectCloseTicket(t);
                                      setDirectCloseReason('');
                                      setDirectCloseError(null);
                                      setIsDirectCloseModalOpen(true);
                                    }}
                                    className="w-full px-2.5 py-1.5 bg-slate-800 dark:bg-slate-700 hover:bg-rose-600 dark:hover:bg-rose-600 text-white rounded-xl text-[11px] font-bold shadow-2xs hover:shadow-sm hover:-translate-y-[1px] active:scale-95 transition-all duration-150 cursor-pointer inline-flex items-center justify-center space-x-1"
                                    title="Cierre excepcional directo sin asignar (requiere comentario del motivo)"
                                  >
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                    <span>Cerrar</span>
                                  </button>
                                )}
                              </>
                            ) : (
                              /* En tickets asignados en curso: Reasignar / Derivar técnico */
                              <button
                                onClick={() => handleOpenDrawer(t, 'assign')}
                                className="w-full px-2.5 py-1.5 bg-gradient-to-r from-indigo-500 to-violet-600 hover:brightness-110 text-white rounded-xl text-[11px] font-bold shadow-2xs hover:shadow-sm hover:-translate-y-[1px] active:scale-95 transition-all duration-150 cursor-pointer inline-flex items-center justify-center"
                                title="Reasignar a otro técnico especialista"
                              >
                                Derivar
                              </button>
                            )}
                          </>
                        )}

                        {/* Solo el técnico asignado (principal o apoyo) puede resolver su propio ticket */}
                        {isTechnicianOnly && t.estado !== 'RESUELTO' && (t.tecnico_id === user?.id || (t.tecnicos_adicionales && t.tecnicos_adicionales.some((a) => a.id === user?.id))) && (
                          <>
                            <button
                              onClick={() => {
                                setTargetStatus('RESUELTO');
                                handleOpenDrawer(t, 'status');
                              }}
                              className="w-full px-2.5 py-1.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-white rounded-xl text-[11px] font-bold shadow-2xs hover:shadow-sm hover:-translate-y-[1px] active:scale-95 transition-all duration-150 cursor-pointer inline-flex items-center justify-center"
                            >
                              Resolver
                            </button>
                            {canDeriveInOwnArea && (
                              <button
                                onClick={() => {
                                  handleOpenDrawer(t, 'derive');
                                  setTargetTechId('');
                                }}
                                className="w-full px-2.5 py-1.5 bg-gradient-to-r from-indigo-500 to-violet-600 hover:brightness-110 text-white rounded-xl text-[11px] font-bold shadow-2xs hover:shadow-sm hover:-translate-y-[1px] active:scale-95 transition-all duration-150 cursor-pointer inline-flex items-center justify-center space-x-1"
                                title="Derivar a otro especialista de tu misma área de especialidad"
                              >
                                <ArrowRightLeft className="w-3 h-3 shrink-0" />
                                <span>Derivar</span>
                              </button>
                            )}
                          </>
                        )}

                        <button
                          onClick={() => onSelectTicketDetail(t.id, t.codigo_correlativo, t.estado)}
                          className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-900 hover:text-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-[11px] font-bold border border-slate-200 dark:border-slate-700 hover:border-slate-900 shadow-2xs hover:shadow-sm hover:-translate-y-[1px] active:scale-95 transition-all duration-150 cursor-pointer inline-flex items-center justify-center space-x-1"
                        >
                          <Eye className="w-3 h-3 shrink-0" />
                          <span>Ver Detalle</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Vista en Tarjetas para Teléfonos Móviles (Full Responsivo y sin scroll horizontal) */}
        <div className="block md:hidden p-3.5 space-y-3 bg-slate-50/60 dark:bg-slate-950/40">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl animate-pulse space-y-3">
                  <div className="flex justify-between">
                    <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-24" />
                    <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-16" />
                  </div>
                  <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                  <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : paginatedTickets.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
              <Inbox className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">No se encontraron tickets en esta cola.</p>
            </div>
          ) : (
            paginatedTickets.map((t) => {
              const isSG = t.modulo === 'SERVICIOS_GENERALES';
              return (
                <div
                  key={t.id}
                  className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs space-y-3 transition-all hover:border-slate-300 dark:hover:border-slate-700"
                >
                  {/* Encabezado: Código, Módulo, Urgencia y Estado */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                      {canSelectTickets && (
                        <input
                          type="checkbox"
                          checked={selectedTicketIds.includes(t.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedTicketIds([...selectedTicketIds, t.id]);
                            } else {
                              setSelectedTicketIds(selectedTicketIds.filter((id) => id !== t.id));
                            }
                          }}
                          className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4 mr-1 cursor-pointer"
                        />
                      )}
                      <span className={`px-2 py-0.5 rounded-lg border font-mono text-xs font-extrabold ${
                        isSG
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                          : 'bg-unalm-50 dark:bg-unalm-950/40 text-unalm-700 dark:text-emerald-300 border-unalm-200 dark:border-emerald-800'
                      }`}>
                        {t.codigo_correlativo}
                      </span>
                      {Boolean(t.total_anidados && t.total_anidados > 0) && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-black bg-indigo-100 text-indigo-900 dark:bg-indigo-950/70 dark:text-indigo-200 border border-indigo-300">
                          <GitMerge className="w-2.5 h-2.5" />
                          <span>+{t.total_anidados}</span>
                        </span>
                      )}
                      {Boolean(t.ticket_principal_id) && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300">
                          <Link2 className="w-2.5 h-2.5" />
                          <span>Anidado</span>
                        </span>
                      )}
                      {Boolean(t.es_emergencia) && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-2xs animate-pulse">
                          🚨 EMERGENCIA
                        </span>
                      )}
                      {t.canal_origen === 'INSPECCION_SIGI' && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-600 text-white shadow-2xs">
                          🚨 SIGI
                        </span>
                      )}
                      {isSG && (
                        <span className="text-[9px] bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 px-1.5 py-0.5 rounded font-bold">
                          SG
                        </span>
                      )}
                      {t.numero_inventario && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEquipmentCode(t.numero_inventario!);
                          }}
                          className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                        >
                          <Laptop className="w-3 h-3 text-blue-500" />
                          <span>#{t.numero_inventario}</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center space-x-1.5">
                      {activeQueueTab !== 'REPORTADO' && <StatusBadge status={t.estado} />}
                    </div>
                  </div>

                  {/* Solicitante & Servicio */}
                  <div
                    className="space-y-1 cursor-pointer"
                    onClick={() => onSelectTicketDetail(t.id, t.codigo_correlativo, t.estado)}
                  >
                    <h3 className="font-extrabold text-slate-900 dark:text-white text-sm leading-snug line-clamp-1 hover:text-unalm-600 dark:hover:text-emerald-400 transition-colors">
                      {t.canal_origen === 'INSPECCION_SIGI' ? '🔍 Reporte de Inspección Preventiva' : t.solicitante_nombre}
                    </h3>
                    <div className="flex items-center space-x-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                      <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{t.titulo}</span>
                      {t.solicitante_dependencia && t.canal_origen !== 'INSPECCION_SIGI' && (
                        <span className="text-slate-400 truncate">• {t.solicitante_dependencia}</span>
                      )}
                    </div>
                  </div>

                  {/* Descripción en Móvil */}
                  {t.descripcion && (
                    <div
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                      onClick={() => onSelectTicketDetail(t.id, t.codigo_correlativo, t.estado)}
                    >
                      <span className="text-[10px] font-bold text-slate-400 block mb-0.5">Descripción:</span>
                      <p className="line-clamp-2 leading-relaxed">{t.descripcion}</p>
                    </div>
                  )}

                  {/* Solicitante, Dependencia y Fecha */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800/80 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <div className="flex items-center space-x-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {t.canal_origen === 'INSPECCION_SIGI' ? 'Inspección Preventiva' : t.solicitante_nombre}
                      </span>
                    </div>

                    {t.solicitante_dependencia && t.canal_origen !== 'INSPECCION_SIGI' && (
                      <div className="flex items-center space-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{t.solicitante_dependencia}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                      <div className="flex items-center space-x-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        <span>
                          {new Date(t.fecha_apertura).toLocaleDateString('es-PE', {
                            timeZone: 'America/Lima',
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      {activeQueueTab === 'ASIGNADO' && (
                        <span className="inline-flex items-center font-mono font-bold text-[10px] text-amber-700 dark:text-amber-400">
                          {formatSinAtender(t.fecha_asignacion || t.fecha_apertura)}
                        </span>
                      )}
                    </div>

                    {!isTechnicianOnly && activeQueueTab !== 'REPORTADO' && (
                      <div className="pt-1 text-[11px] flex items-center justify-between">
                        <span className="text-slate-400">Especialista:</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {t.tecnico_nombre || 'Sin Asignar'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Barra de Acciones Táctiles */}
                  <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                    {(t.contacto_local || t.solicitante_telefono) && (
                      <WhatsAppButton
                        phone={t.contacto_local || t.solicitante_telefono}
                        defaultMessage={`Hola, me comunico de la Mesa de Ayuda UNALM respecto a su ticket ${t.codigo_correlativo}: ${t.titulo}`}
                        compact
                        label="WhatsApp"
                      />
                    )}

                    {isMesaAyudaOrAdmin && (
                      <>
                        {t.estado === 'RESUELTO' || activeQueueTab === 'RESUELTO' ? (
                          <button
                            onClick={() => handleOpenDrawer(t, 'reopen')}
                            className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-bold border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer inline-flex items-center space-x-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reabrir</span>
                          </button>
                        ) : t.estado === 'OBSERVADO' || activeQueueTab === 'OBSERVADO' ? (
                          <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl">
                            Observado
                          </span>
                        ) : !t.tecnico_id && t.estado !== 'ASIGNADO' ? (
                          <>
                            <button
                              onClick={() => handleOpenDrawer(t, 'assign')}
                              className="px-3 py-1.5 bg-unalm-50 dark:bg-emerald-950/40 hover:bg-unalm-100 text-unalm-700 dark:text-emerald-300 rounded-xl text-xs font-bold border border-unalm-200 dark:border-emerald-800 transition-colors cursor-pointer"
                            >
                              Asignar
                            </button>
                            <button
                              onClick={() => {
                                setObservingTicket(t);
                                setObservacionJustificacion('');
                                setObservacionFoto(null);
                                setObservacionFotoPreview(null);
                                setObservacionError(null);
                                setIsObserveModalOpen(true);
                              }}
                              className="px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 rounded-xl text-xs font-bold border border-amber-300 dark:border-amber-800 transition-colors cursor-pointer inline-flex items-center space-x-1"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                              <span>Observar</span>
                            </button>
                            {t.estado === 'REPORTADO' && (
                              <button
                                onClick={() => {
                                  setDirectCloseTicket(t);
                                  setDirectCloseReason('');
                                  setDirectCloseError(null);
                                  setIsDirectCloseModalOpen(true);
                                }}
                                className="px-3 py-1.5 bg-slate-800 dark:bg-slate-700 hover:bg-rose-700 text-white rounded-xl text-xs font-bold border border-slate-700 transition-colors cursor-pointer inline-flex items-center space-x-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Cerrar</span>
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            onClick={() => handleOpenDrawer(t, 'assign')}
                            className="px-3 py-1.5 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 text-purple-700 dark:text-purple-300 rounded-xl text-xs font-bold border border-purple-200 dark:border-purple-800 transition-colors cursor-pointer"
                          >
                            Derivar
                          </button>
                        )}
                      </>
                    )}

                    {isTechnicianOnly && t.estado !== 'RESUELTO' && (t.tecnico_id === user?.id || (t.tecnicos_adicionales && t.tecnicos_adicionales.some((a) => a.id === user?.id))) && (
                      <>
                        <button
                          onClick={() => {
                            setTargetStatus('RESUELTO');
                            handleOpenDrawer(t, 'status');
                          }}
                          className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-bold border border-emerald-200 dark:border-emerald-800 transition-colors cursor-pointer inline-flex items-center space-x-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Resolver</span>
                        </button>
                        {canDeriveInOwnArea && (
                          <button
                            onClick={() => {
                              handleOpenDrawer(t, 'derive');
                              setTargetTechId('');
                            }}
                            className="px-3 py-1.5 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 text-purple-700 dark:text-purple-300 rounded-xl text-xs font-bold border border-purple-200 dark:border-purple-800 transition-colors cursor-pointer inline-flex items-center space-x-1"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Derivar</span>
                          </button>
                        )}
                      </>
                    )}

                    <button
                      onClick={() => onSelectTicketDetail(t.id)}
                      className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold border border-slate-300 dark:border-slate-700 transition-colors flex items-center space-x-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver Detalle</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <PaginationControls
          currentPage={queuePage}
          totalItems={sortedTickets.length}
          itemsPerPage={queueItemsPerPage}
          onPageChange={setQueuePage}
          itemLabel="requerimientos"
        />
      </div>

      {/* Drawer Side Panel Triage & Actions */}
      {selectedTicket && (
        <Drawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          title={`Gestión de Ticket: ${selectedTicket.codigo_correlativo}`}
          subtitle={`${selectedTicket.modulo === 'SERVICIOS_GENERALES' ? '🏗️ Servicios Generales' : '💻 OTIC'} — ${selectedTicket.titulo}`}
        >
          <div className="space-y-4">
            {/* Aviso de Requerimiento de Emergencia / Regularización */}
            {Boolean(selectedTicket.es_emergencia) && (
              <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-2xl text-xs space-y-1.5 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 font-black text-red-700 dark:text-red-300">
                    <AlertOctagon className="w-4 h-4 text-red-600 animate-pulse" />
                    <span>🚨 TICKET DE EMERGENCIA / REGULARIZACIÓN</span>
                  </div>
                  {selectedTicket.canal_origen && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800">
                      {selectedTicket.canal_origen}
                    </span>
                  )}
                </div>
                {selectedTicket.justificacion_emergencia && (
                  <p className="text-[11px] text-red-900 dark:text-red-200 leading-relaxed font-medium bg-white/70 dark:bg-slate-900/60 p-2.5 rounded-xl border border-red-200/60">
                    <strong>Motivo:</strong> {selectedTicket.justificacion_emergencia}
                  </p>
                )}
              </div>
            )}

            {/* Tarjeta de Contacto Rápido del Solicitante & WhatsApp */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800/80 shadow-xs overflow-hidden">
              <div className="px-3.5 py-2.5 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white dark:from-emerald-950/50 dark:via-slate-800 dark:to-slate-800 border-b border-emerald-100/80 dark:border-slate-700 flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                  <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
                    <User className="w-3.5 h-3.5" />
                  </span>
                  <span>Contacto del Solicitante</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTicketIds([selectedTicket.id]);
                        setPurgeInitialMode('selected');
                        setIsPurgeModalOpen(true);
                      }}
                      className="text-[11px] font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer bg-red-50 hover:bg-red-100 px-2.5 py-1 rounded-xl border border-red-200 transition-colors"
                      title="Eliminar este ticket con PIN Maestro (Admin General)"
                    >
                      <Trash2 className="w-3 h-3 text-red-500" />
                      <span>Eliminar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsDrawerOpen(false);
                      onSelectTicketDetail(selectedTicket.id, selectedTicket.codigo_correlativo, selectedTicket.estado);
                    }}
                    className="text-[11px] font-bold text-unalm-700 hover:text-unalm-900 flex items-center gap-1 cursor-pointer bg-white dark:bg-slate-900 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs hover:border-unalm-300 transition-colors"
                  >
                    <Eye className="w-3 h-3 text-unalm-600" />
                    <span>Ver Detalle Completo</span>
                  </button>
                </div>
              </div>

              <div className="p-3.5 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Solicitante:</span>
                  <span className="font-bold text-slate-900 dark:text-white text-right">{selectedTicket.solicitante_nombre}</span>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Dependencia:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200 text-[11px] text-right leading-snug max-w-[230px]">
                    {selectedTicket.ubicacion_oficina || selectedTicket.solicitante_dependencia || 'Campus Universitario UNALM'}
                  </span>
                </div>

                {selectedTicket.solicitante_telefono && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-700/70">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Celular Solicitante:</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">{selectedTicket.solicitante_telefono}</span>
                      <WhatsAppButton
                        phone={selectedTicket.solicitante_telefono}
                        label="WhatsApp"
                        defaultMessage={`Hola ${selectedTicket.solicitante_nombre}, le escribimos de la Mesa de Ayuda UNALM respecto a su ticket ${selectedTicket.codigo_correlativo}: "${selectedTicket.titulo}".`}
                      />
                    </div>
                  </div>
                )}

                {selectedTicket.contacto_local && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-700/70">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Ref. Contacto:</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">{selectedTicket.contacto_local}</span>
                      <WhatsAppButton
                        phone={selectedTicket.contacto_local}
                        label="WhatsApp"
                        defaultMessage={`Hola, le escribimos de la Mesa de Ayuda UNALM respecto al requerimiento ${selectedTicket.codigo_correlativo}: "${selectedTicket.titulo}".`}
                      />
                    </div>
                  </div>
                )}

                {selectedTicket.horario_acceso && (
                  <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-700/70">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Horario Atención:</span>
                    <span className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1 text-[11px] bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-lg border border-amber-200/80 dark:border-amber-800/70">
                      <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>{selectedTicket.horario_acceso}</span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Action Selector Tabs (Segmented Pill Bar) */}
            {!isTechnicianOnly ? (
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100/90 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
                {isMesaAyudaOrAdmin && (
                  <>
                    {/* Asignar / Reasignar Especialista: Solo disponible si NO está en OBSERVADO */}
                    {selectedTicket.estado !== 'OBSERVADO' && (
                      <button
                        type="button"
                        onClick={() => setDrawerAction('assign')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center gap-1.5 ${drawerAction === 'assign'
                          ? 'bg-white dark:bg-unalm-600 text-unalm-700 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-emerald-500/40'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                          }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{selectedTicket.estado === 'ASIGNADO' ? 'Reasignar Especialista' : 'Asignar Especialista'}</span>
                      </button>
                    )}

                    {/* Cierre Excepcional directo en REPORTADO sin técnico (o ASIGNADO para Admin General) */}
                    {((selectedTicket.estado === 'REPORTADO' && !selectedTicket.tecnico_id) ||
                      (isAdmin && selectedTicket.estado === 'ASIGNADO')) && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsDrawerOpen(false);
                          setDirectCloseTicket(selectedTicket);
                          setDirectCloseReason('');
                          setDirectCloseError(null);
                          setIsDirectCloseModalOpen(true);
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/70 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 dark:hover:text-white transition-all duration-150 cursor-pointer flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{selectedTicket.estado === 'ASIGNADO' ? 'Cerrar Ticket (Admin)' : 'Cierre Excepcional'}</span>
                      </button>
                    )}

                    {/* Quitar 'Derivar Ticket' desde ASIGNADOS y OBSERVADOS según requerimiento */}
                    {selectedTicket.estado !== 'ASIGNADO' && selectedTicket.estado !== 'OBSERVADO' && (
                      <button
                        type="button"
                        onClick={() => setDrawerAction('derive')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center gap-1.5 ${drawerAction === 'derive'
                          ? 'bg-white dark:bg-purple-600 text-purple-700 dark:text-white shadow-sm ring-1 ring-purple-200 dark:ring-purple-500/40'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                          }`}
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>Derivar Ticket</span>
                      </button>
                    )}
                  </>
                )}

                {/* Quitar 'Cambiar Estado' desde ASIGNADOS y OBSERVADOS según requerimiento */}
                {selectedTicket.estado !== 'ASIGNADO' && selectedTicket.estado !== 'OBSERVADO' && (
                  <button
                    type="button"
                    onClick={() => setDrawerAction('status')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center gap-1.5 ${drawerAction === 'status'
                      ? 'bg-white dark:bg-emerald-600 text-emerald-700 dark:text-white shadow-sm ring-1 ring-emerald-200 dark:ring-emerald-500/40'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                      }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Cambiar Estado</span>
                  </button>
                )}

                {isMesaAyudaOrAdmin && selectedTicket.estado === 'RESUELTO' && (
                  <button
                    type="button"
                    onClick={() => setDrawerAction('reopen')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center gap-1.5 ${drawerAction === 'reopen'
                      ? 'bg-white dark:bg-amber-600 text-amber-800 dark:text-white shadow-sm ring-1 ring-amber-200 dark:ring-amber-500/40'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                      }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reabrir Ticket</span>
                  </button>
                )}
              </div>
            ) : canDeriveInOwnArea && selectedTicket.estado !== 'RESUELTO' && (
              <div className="flex items-center gap-1.5 p-1.5 bg-slate-100/90 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => {
                    setTargetStatus('RESUELTO');
                    setDrawerAction('status');
                  }}
                  className={`flex-1 px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1.5 ${drawerAction === 'status'
                    ? 'bg-white dark:bg-emerald-600 text-emerald-700 dark:text-white shadow-sm ring-1 ring-emerald-200 dark:ring-emerald-500/40'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                    }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Resolver Atención</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetTechId('');
                    setDrawerAction('derive');
                  }}
                  className={`flex-1 px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1.5 ${drawerAction === 'derive'
                    ? 'bg-white dark:bg-purple-600 text-purple-700 dark:text-white shadow-sm ring-1 ring-purple-200 dark:ring-purple-500/40'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                    }`}
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>Derivar (Mi Área)</span>
                </button>
              </div>
            )}

            {/* Documentos Oficiales de Servicios Generales en Drawer */}
            {selectedTicket.modulo === 'SERVICIOS_GENERALES' && (
              <div className="space-y-3">
                <SGFieldTimelineTracker
                  status={selectedTicket.estado}
                  fechaApertura={selectedTicket.fecha_apertura}
                  fechaPrimeraRespuesta={selectedTicket.fecha_primera_respuesta}
                  fechaResolucion={selectedTicket.fecha_resolucion}
                  tecnicoNombre={selectedTicket.tecnico_nombre}
                  contactoLocal={selectedTicket.contacto_local}
                  ubicacionOficina={selectedTicket.ubicacion_oficina}
                  materialesUsados={selectedTicket.materiales_usados}
                />

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                    Formatos Oficiales de Servicios Generales
                  </span>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => setSgServiceRequestTicket(selectedTicket)}
                      className="flex-1 px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-800 border border-slate-200 hover:border-emerald-400 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer shadow-2xs"
                    >
                      <FileText className="w-3.5 h-3.5 text-emerald-600" />
                      <span>📄 Solicitud Área Usuaria</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSgWorkOrderTicket(selectedTicket)}
                      className="flex-1 px-3 py-1.5 bg-white hover:bg-amber-50 text-amber-900 border border-slate-200 hover:border-amber-400 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer shadow-2xs"
                    >
                      <Wrench className="w-3.5 h-3.5 text-amber-600" />
                      <span>📋 Orden de Trabajo SG</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {actionError && (
              <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-xl border border-rose-200 font-semibold">
                {actionError}
              </p>
            )}

            {/* ACTION 1: ASIGNAR TÉCNICO & COMPLEJIDAD (Mesa de Ayuda) */}
            {drawerAction === 'assign' && (
              <form
                onSubmit={handleAssignTechnician}
                className="space-y-4 p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs animate-soft-fade-up"
              >
                <div className="flex items-start gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-unalm-600 to-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                      Designación de Técnico & Nivel de Complejidad
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Seleccione el técnico asignado y el nivel de dificultad técnica del requerimiento.
                    </p>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {selectedTicket?.modulo === 'OTIC' && targetComplexity === 'COMPLEJA'
                        ? 'Técnico Especialista Principal / Responsable (*)'
                        : 'Seleccionar Técnico Especialista (*)'}
                    </label>
                    {ticketSpecialty && selectedTicket?.modulo === 'OTIC' && (
                      <button
                        type="button"
                        onClick={() => setShowAllTechsOverride((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-[11px] font-extrabold border transition-all cursor-pointer shadow-2xs active:scale-95 ${
                          showAllTechsOverride
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                            : 'bg-sky-50 hover:bg-sky-600 text-sky-800 hover:text-white dark:bg-sky-950/60 dark:hover:bg-sky-600 dark:text-sky-300 dark:hover:text-white border-sky-300 dark:border-sky-700'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>{showAllTechsOverride ? 'Filtrar por Especialidad' : 'Ver Todos los Técnicos'}</span>
                      </button>
                    )}
                  </div>

                  {ticketSpecialty && selectedTicket?.modulo === 'OTIC' && (
                    <div className="mb-2 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center justify-between">
                      <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center space-x-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span>
                          Filtro activo: <strong>{ticketSpecialtyLabel}</strong>
                        </span>
                      </span>
                      <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-700">
                        {availableTechs.length} disponibles
                      </span>
                    </div>
                  )}

                  <SearchableTechnicianSelect
                    technicians={availableTechs as any}
                    selectedTechId={targetTechId}
                    onSelect={(id) => {
                      setTargetTechId(id);
                      if (id) {
                        setAdditionalTechIds((prev) => prev.filter((aid) => aid !== id));
                      }
                    }}
                    placeholder={`Buscar técnico de ${ticketSpecialtyLabel}...`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    Nivel de Complejidad Técnica (*)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      {
                        value: 'BAJA' as TicketComplejidad,
                        title: 'Baja',
                        desc: 'Estándar',
                        activeCls: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/20',
                        dotCls: 'bg-emerald-500',
                      },
                      {
                        value: 'MEDIA' as TicketComplejidad,
                        title: 'Media',
                        desc: 'Mayor dificultad',
                        activeCls: 'border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200 ring-2 ring-sky-500/20',
                        dotCls: 'bg-sky-500',
                      },
                      {
                        value: 'ALTA' as TicketComplejidad,
                        title: 'Alta',
                        desc: 'Complejo',
                        activeCls: 'border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 ring-2 ring-amber-500/20',
                        dotCls: 'bg-amber-500',
                      },
                      {
                        value: 'COMPLEJA' as TicketComplejidad,
                        title: 'Crítica',
                        desc: 'Especializada',
                        activeCls: 'border-rose-500 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 ring-2 ring-rose-500/20',
                        dotCls: 'bg-rose-500',
                      },
                    ].map((opt) => {
                      const isActive = targetComplexity === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            setTargetComplexity(opt.value);
                            if (opt.value !== 'COMPLEJA') {
                              setAdditionalTechIds([]);
                            }
                          }}
                          className={`px-3 py-2.5 rounded-xl border text-left transition-all duration-150 cursor-pointer flex items-center gap-2.5 ${
                            isActive
                              ? opt.activeCls
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dotCls} ${isActive ? 'ring-4 ring-current/15' : 'opacity-60'}`} />
                          <div className="min-w-0">
                            <span className="block text-xs font-extrabold leading-tight">{opt.title}</span>
                            <span className="block text-[10px] opacity-75 truncate">{opt.desc}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ASIGNACIÓN MÚLTIPLE DE TÉCNICOS: SOLO MESA DE AYUDA OTIC (NO SERVICIOS GENERALES) Y COMPLEJIDAD CRÍTICA */}
                {selectedTicket?.modulo === 'OTIC' && targetComplexity === 'COMPLEJA' && (
                  <div className="p-3.5 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/30 border border-amber-300 dark:border-amber-800/70 rounded-2xl space-y-2.5 animate-soft-fade-up">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-amber-950 dark:text-amber-200 flex items-center space-x-1.5">
                        <Users className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                        <span>Designar Técnicos de Apoyo / Colaboradores</span>
                      </label>
                      <span className="text-[10px] uppercase font-extrabold bg-amber-200 dark:bg-amber-900/70 text-amber-900 dark:text-amber-200 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700 shrink-0">
                        Equipo Multidisciplinario
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-800 dark:text-amber-300/90 leading-tight">
                      Por ser un caso de complejidad <strong>Crítica / Muy Compleja</strong> en OTIC, puede designar más técnicos para la atención técnica conjunta.
                    </p>

                    {/* Chips de técnicos de apoyo seleccionados */}
                    {additionalTechIds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {additionalTechIds.map((techId) => {
                          const tec = technicians.find((t) => t.id === techId);
                          if (!tec) return null;
                          return (
                            <span
                              key={techId}
                              className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-semibold shadow-2xs"
                            >
                              <span>{tec.nombres} {tec.apellidos}</span>
                              <button
                                type="button"
                                onClick={() => setAdditionalTechIds((prev) => prev.filter((id) => id !== techId))}
                                className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 font-bold ml-1 cursor-pointer"
                                title="Quitar técnico colaborador"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Selector visual moderno para añadir técnicos de apoyo */}
                    {availableTechs.filter((t) => t.id !== targetTechId && !additionalTechIds.includes(t.id)).length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[10.5px] font-bold text-amber-900 dark:text-amber-300 block">
                          Toca un especialista para sumarlo al equipo:
                        </span>
                        <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                          {availableTechs
                            .filter((t) => t.id !== targetTechId && !additionalTechIds.includes(t.id))
                            .map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setAdditionalTechIds((prev) => [...prev, t.id])}
                                className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/70 hover:border-amber-500 hover:bg-amber-100/60 dark:hover:bg-amber-950/60 text-left transition-all cursor-pointer group"
                              >
                                <span className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-black text-[10px] flex items-center justify-center shrink-0 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                                  {t.nombres.charAt(0)}{t.apellidos.charAt(0)}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <span className="block text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                                    {t.nombres} {t.apellidos}
                                  </span>
                                  <span className="block text-[9.5px] text-amber-700 dark:text-amber-400 truncate">
                                    + Agregar al equipo
                                  </span>
                                </div>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submittingAction || !targetTechId}
                    className="w-full py-2.5 bg-gradient-to-r from-unalm-600 to-emerald-600 hover:from-unalm-700 hover:to-emerald-700 text-white rounded-xl text-xs font-extrabold shadow-md shadow-emerald-600/20 hover:shadow-lg transition-all duration-150 disabled:opacity-50 cursor-pointer"
                  >
                    {submittingAction ? 'Asignando...' : 'Asignar Técnico y Pasar a [ASIGNADO]'}
                  </button>
                </div>
              </form>
            )}

            {/* ACTION 2: DERIVAR TICKET (Mesa de Ayuda o Especialista con permiso de área) */}
            {drawerAction === 'derive' && (
              <form onSubmit={handleDeriveTicket} className="space-y-4 p-4 bg-purple-50/50 dark:bg-purple-950/20 rounded-2xl border border-purple-200 dark:border-purple-800">
                <div className="space-y-1">
                  <h3 className="text-xs font-bold text-purple-900 dark:text-purple-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <ArrowRightLeft className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                    <span>
                      {isMesaAyudaOrAdmin
                        ? 'Derivar Ticket a Otro Especialista'
                        : 'Derivar Ticket dentro de mi Área de Especialidad'}
                    </span>
                  </h3>
                  <p className="text-[11px] text-purple-700 dark:text-purple-300/90">
                    {isMesaAyudaOrAdmin
                      ? 'Reasigna el ticket a otro especialista o área técnica manteniendo la trazabilidad histórica.'
                      : 'Permiso especial habilitado: únicamente puedes derivar el requerimiento a colegas de tu misma especialidad.'}
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Nuevo Técnico Especialista de Destino (*)
                    </label>
                    {isMesaAyudaOrAdmin && ticketSpecialty && selectedTicket?.modulo === 'OTIC' && (
                      <button
                        type="button"
                        onClick={() => setShowAllTechsOverride((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-[11px] font-extrabold border transition-all cursor-pointer shadow-2xs active:scale-95 ${
                          showAllTechsOverride
                            ? 'bg-purple-600 hover:bg-purple-700 text-white border-purple-600'
                            : 'bg-purple-50 hover:bg-purple-600 text-purple-800 hover:text-white dark:bg-purple-950/60 dark:hover:bg-purple-600 dark:text-purple-300 dark:hover:text-white border-purple-300 dark:border-purple-700'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>{showAllTechsOverride ? 'Filtrar por Especialidad' : 'Ver Todos los Técnicos'}</span>
                      </button>
                    )}
                  </div>

                  {((!isMesaAyudaOrAdmin && canDeriveInOwnArea) || (ticketSpecialty && selectedTicket?.modulo === 'OTIC')) && (
                    <div className="mb-2 px-3 py-1.5 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl flex items-center justify-between">
                      <span className="text-[11px] font-bold text-purple-800 dark:text-purple-300 flex items-center space-x-1.5">
                        <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
                        <span>
                          {!isMesaAyudaOrAdmin
                            ? 'Solo colegas de tu especialidad'
                            : <>Especialidad: <strong>{ticketSpecialtyLabel}</strong></>}
                        </span>
                      </span>
                      <span className="text-[10px] font-extrabold text-purple-700 dark:text-purple-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-purple-200 dark:border-purple-700">
                        {availableTechs.length} disponibles
                      </span>
                    </div>
                  )}

                  <SearchableTechnicianSelect
                    technicians={availableTechs as any}
                    selectedTechId={targetTechId}
                    onSelect={(id) => setTargetTechId(id)}
                    placeholder={`Buscar especialista de ${!isMesaAyudaOrAdmin ? 'tu especialidad' : ticketSpecialtyLabel}...`}
                  />
                </div>

                {isMesaAyudaOrAdmin && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Cambiar Categoría / Especialidad (Opcional)
                    </label>
                    <select
                      value={targetCategoryId}
                      onChange={(e) => setTargetCategoryId(e.target.value ? Number(e.target.value) : '')}
                      className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 dark:text-slate-100 font-semibold"
                    >
                      <option value="">Mantener categoría actual</option>
                      {availableCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Motivo de la Derivación
                  </label>
                  <textarea
                    rows={2}
                    value={motivoDerivacion}
                    onChange={(e) => setMotivoDerivacion(e.target.value)}
                    placeholder="Indique el motivo de la derivación o traslado de área..."
                    className="w-full p-2.5 border border-slate-300 rounded-xl text-xs"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submittingAction || !targetTechId}
                    className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {submittingAction ? 'Derivando...' : 'Confirmar Derivación'}
                  </button>
                </div>
              </form>
            )}

            {/* ACTION 3: RESOLUCIÓN O CAMBIO DE ESTADO */}
            {drawerAction === 'status' && (
              <form onSubmit={handleUpdateStatus} className="space-y-4 p-4 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="space-y-1">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    {isTechnicianOnly
                      ? 'Resolución Técnica del Requerimiento'
                      : selectedTicket.modulo === 'SERVICIOS_GENERALES'
                        ? 'Actualizar Fase Operativa en Campo (Servicios Generales)'
                        : 'Actualizar Estado del Ticket'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isTechnicianOnly
                      ? 'Registre el informe técnico o solución aplicada para dar por concluido el requerimiento asignado.'
                      : selectedTicket.modulo === 'SERVICIOS_GENERALES'
                        ? 'Gestione el avance de campo, cubicación, espera de materiales o conclusión técnica.'
                        : 'Estados oficiales vigentes: REPORTADO, ASIGNADO y RESUELTO.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nuevo Estado</label>
                  {isTechnicianOnly ? (
                    <div className="w-full p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-xs font-black text-emerald-900 flex items-center justify-between">
                      <span>RESUELTO (Incidencia Solucionada / OT Concluida)</span>
                      <span className="text-[10px] bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-md uppercase font-bold">
                        Listo para cierre
                      </span>
                    </div>
                  ) : (
                    <select
                      value={targetStatus}
                      onChange={(e) => setTargetStatus(e.target.value as TicketStatus)}
                      className="w-full p-2.5 border border-slate-300 rounded-xl text-xs bg-white font-bold text-slate-800"
                    >
                      {selectedTicket.modulo === 'SERVICIOS_GENERALES' ? (
                        <>
                          <option value="REPORTADO">1. REPORTADO (Solicitud del Área Usuaria)</option>
                          <option value="EVALUACION_INSPECCION">2. INSPECCIÓN / EVALUACIÓN (Cubicación in situ)</option>
                          <option value="ESPERA_MATERIALES">3. ESPERA DE MATERIALES (Almacén Central / Logística)</option>
                          <option value="ESPERA_MATERIALES_SOLICITANTE">3.1 ESPERA DE MATERIALES (Usuario Solicitante - 15 Días)</option>
                          <option value="ASIGNADO">4. ASIGNADO / OT EMITIDA (Despachado a Campo)</option>
                          <option value="EN_EJECUCION">5. EN EJECUCIÓN (Trabajos en Taller / Aula)</option>
                          {!isMesaAyudaOrAdmin && (
                            <option value="RESUELTO">6. CONCLUIDO / RESUELTO (Solución & Recepción)</option>
                          )}
                        </>
                      ) : (
                        <>
                          <option value="REPORTADO">REPORTADO (Cola inicial sin atender)</option>
                          <option value="ASIGNADO">ASIGNADO (En atención por especialista)</option>
                          {!isMesaAyudaOrAdmin && (
                            <option value="RESUELTO">RESUELTO (Incidencia solucionada)</option>
                          )}
                        </>
                      )}
                    </select>
                  )}
                </div>

                {/* Banner Informativo para Espera de Materiales del Solicitante */}
                {targetStatus === 'ESPERA_MATERIALES_SOLICITANTE' && (
                  <div className="p-3 bg-amber-100/90 rounded-xl border border-amber-300 flex items-start space-x-2 text-amber-950 animate-in fade-in">
                    <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="text-[11px] leading-relaxed">
                      <span className="font-extrabold block">⏳ Plazo Institucional: 15 Días Calendario</span>
                      <span>Se otorga un plazo de 15 días calendario para que el usuario solicitante adquiera y provea los materiales necesarios para ejecutar el servicio.</span>
                    </div>
                  </div>
                )}

                {/* Campos de materiales e insumos para Servicios Generales */}
                {selectedTicket.modulo === 'SERVICIOS_GENERALES' && (
                  <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-200 space-y-3">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-900 block">
                      Control de Materiales & Insumos de la Orden de Trabajo
                    </span>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Materiales y Aditivos Utilizados en Campo
                      </label>
                      <input
                        type="text"
                        value={materialesUsadosDrawer}
                        onChange={(e) => setMaterialesUsadosDrawer(e.target.value)}
                        placeholder="Ej: 01 AFLOJATODO, TRAPO INDUSTRIAL, 02 TANQUES DE AIRE"
                        className="w-full p-2 border border-slate-300 rounded-lg text-xs bg-white uppercase font-medium"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Devolución de Materiales Sobrantes (Taller / Almacén)
                      </label>
                      <input
                        type="text"
                        value={materialesSobrantesDrawer}
                        onChange={(e) => setMaterialesSobrantesDrawer(e.target.value)}
                        placeholder="Ej: 1/2 galón de pintura devuelto, retazos de cable"
                        className="w-full p-2 border border-slate-300 rounded-lg text-xs bg-white uppercase"
                      />
                    </div>
                  </div>
                )}

                {/* Cuadro de texto para informe técnico / solución del trabajo finalizado */}
                {(targetStatus === 'RESUELTO' || isTechnicianOnly) && (
                  <div className="space-y-3 p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-200">
                    <div>
                      <label className="block text-xs font-black text-emerald-950 uppercase tracking-wide flex items-center space-x-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>
                          {selectedTicket.modulo === 'SERVICIOS_GENERALES'
                            ? 'Informe Técnico sobre la Ejecución de la Orden (*)'
                            : 'Informe Técnico / Trabajo Finalizado (*)'}
                        </span>
                      </label>
                      <p className="text-[11px] text-emerald-800 leading-relaxed mb-1.5">
                        Registre con claridad las acciones técnicas aplicadas, pruebas realizadas o trabajo finalizado para dar por resuelto este ticket.
                      </p>
                      <textarea
                        rows={4}
                        required
                        value={solucionDetalle}
                        onChange={(e) => setSolucionDetalle(e.target.value)}
                        placeholder="Ej: Se procedió a reemplazar el conector dañado, verificación de conectividad Gigabit 1000 Mbps y pruebas con el usuario conformes..."
                        className="w-full p-3 border border-emerald-300 rounded-xl text-xs bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium uppercase shadow-2xs"
                      />
                    </div>

                    {/* ADJUNTAR INFORME TÉCNICO O DOCUMENTO OPCIONAL (NUEVO REQUERIMIENTO) */}
                    <div className="pt-2 border-t border-emerald-200/80 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-emerald-950 flex items-center space-x-1.5">
                          <Paperclip className="w-4 h-4 text-emerald-700" />
                          <span>Añadir Informe Técnico o Documento</span>
                        </label>
                        <span className="text-[10px] font-bold uppercase text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full border border-emerald-300">
                          Opcional
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-800 leading-tight">
                        Adjunte un reporte técnico firmado, acta de conformidad, documento de diagnóstico o evidencia (PDF, Word, Excel o imágenes).
                      </p>

                      {resolucionArchivo ? (
                        <div className="flex items-center justify-between p-2.5 bg-white border border-emerald-300 rounded-xl text-xs shadow-2xs">
                          <div className="flex items-center space-x-2 truncate">
                            <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                            <div className="truncate">
                              <span className="font-bold text-slate-800 truncate block">{resolucionArchivo.name}</span>
                              <span className="text-[10px] text-slate-500">{(resolucionArchivo.size / 1024).toFixed(1)} KB</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setResolucionArchivo(null)}
                            className="p-1 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title="Quitar archivo"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center space-x-2 p-2.5 bg-white hover:bg-emerald-100/50 border border-dashed border-emerald-400 rounded-xl text-xs text-emerald-800 font-semibold cursor-pointer transition-colors shadow-2xs">
                          <Upload className="w-4 h-4 text-emerald-600" />
                          <span>Seleccionar informe o documento técnico...</span>
                          <input
                            type="file"
                            onChange={(e) => {
                              if (e.target.files && e.target.files[0]) {
                                setResolucionArchivo(e.target.files[0]);
                              }
                            }}
                            className="hidden"
                            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.zip,.rar"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submittingAction}
                    className="w-full py-2.5 bg-slate-800 hover:bg-slate-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {submittingAction
                      ? 'Guardando...'
                      : isTechnicianOnly
                        ? 'Confirmar y Resolver Ticket'
                        : `Guardar como [${targetStatus}]`}
                  </button>
                </div>
              </form>
            )}

            {/* ACTION 4: REABRIR TICKET */}
            {drawerAction === 'reopen' && (
              <form onSubmit={handleReopenTicket} className="space-y-4 p-4 sm:p-5 bg-rose-50/50 dark:bg-rose-950/25 rounded-2xl border border-rose-200 dark:border-rose-900/70 animate-soft-fade-up">
                <div className="space-y-1">
                  <h3 className="text-xs font-bold text-rose-900 uppercase tracking-wider flex items-center space-x-1.5">
                    <RotateCcw className="w-4 h-4 text-rose-600" />
                    <span>Reapertura de Ticket</span>
                  </h3>
                  <p className="text-[11px] text-rose-700">
                    Reabre el ticket para que vuelva a estado ASIGNADO si el inconveniente persiste.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Motivo de Reapertura
                  </label>
                  <textarea
                    rows={3}
                    value={motivoReapertura}
                    onChange={(e) => setMotivoReapertura(e.target.value)}
                    placeholder="Indique por qué se reabre la solicitud..."
                    className="w-full p-2.5 border border-slate-300 rounded-xl text-xs"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submittingAction}
                    className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md transition-all disabled:opacity-50"
                  >
                    {submittingAction ? 'Reabriendo...' : 'Confirmar Reapertura'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </Drawer>
      )}

      {/* Technician History & Reviews Modal */}
      <TechnicianProfileModal
        isOpen={!!selectedTechProfileId}
        onClose={() => setSelectedTechProfileId(null)}
        technicianId={selectedTechProfileId}
      />

      {/* Official Service Request Modal (Servicios Generales) */}
      {sgServiceRequestTicket && (
        <ServiceRequestModal
          isOpen={!!sgServiceRequestTicket}
          onClose={() => setSgServiceRequestTicket(null)}
          ticket={sgServiceRequestTicket}
        />
      )}

      {/* Official Work Order Modal (Servicios Generales) */}
      {sgWorkOrderTicket && (
        <WorkOrderModal
          isOpen={!!sgWorkOrderTicket}
          onClose={() => setSgWorkOrderTicket(null)}
          ticket={sgWorkOrderTicket}
        />
      )}

      {/* Modal: Cierre Excepcional Directo (Solo tickets REPORTADO sin asignación) */}
      {isDirectCloseModalOpen && directCloseTicket && (
        <Modal
          isOpen={isDirectCloseModalOpen}
          onClose={() => {
            if (!submittingDirectClose) {
              setIsDirectCloseModalOpen(false);
              setDirectCloseTicket(null);
            }
          }}
          title="Cierre Excepcional de Ticket (Sin Asignación)"
          maxWidth="md"
        >
          <form onSubmit={handleConfirmDirectClose} className="space-y-4">
            <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-black text-rose-900 dark:text-rose-200">
                  {directCloseTicket.codigo_correlativo}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                  REPORTADO (Sin asignar)
                </span>
              </div>
              <p className="font-bold text-slate-800 dark:text-slate-100">{directCloseTicket.titulo}</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Solicitante: <strong>{directCloseTicket.solicitante_nombre}</strong>
              </p>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Esta acción cerrará directamente el requerimiento pasando a estado <strong>RESUELTO</strong> sin derivarlo a un técnico especialista. El motivo ingresado será visible para el solicitante y quedará auditado.
            </div>

            {directCloseError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl">
                {directCloseError}
              </div>
            )}

            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1.5">
                Motivo / Comentario de Cierre Excepcional (*)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[
                  'Atendido de inmediato en primer contacto por Mesa de Ayuda',
                  'Solicitud fuera de alcance / Política institucional vigente',
                  'Cerrado a solicitud del usuario reportante',
                  'Requerimiento duplicado o ya solucionado previamente',
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setDirectCloseReason(chip)}
                    className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                required
                value={directCloseReason}
                onChange={(e) => setDirectCloseReason(e.target.value)}
                placeholder="Explique detalladamente por qué se cierra este ticket directamente sin asignar a un especialista..."
                className="w-full p-3 border border-slate-300 dark:border-slate-700 rounded-2xl text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-rose-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={submittingDirectClose}
                onClick={() => {
                  setIsDirectCloseModalOpen(false);
                  setDirectCloseTicket(null);
                  setDirectCloseReason('');
                  setDirectCloseError(null);
                }}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingDirectClose || directCloseReason.trim().length < 5}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold rounded-xl shadow-md transition-all flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submittingDirectClose ? 'Cerrando Ticket...' : 'Confirmar Cierre Directo'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Observar Ticket */}
      {isObserveModalOpen && observingTicket && (
        <Modal
          isOpen={isObserveModalOpen}
          onClose={() => {
            setIsObserveModalOpen(false);
            setObservingTicket(null);
            setObservacionJustificacion('');
            setObservacionFoto(null);
            setObservacionFotoPreview(null);
            setObservacionError(null);
          }}
          title={`Observar Requerimiento: ${observingTicket.codigo_correlativo}`}
          subtitle="Mesa de Ayuda OTIC • Solicitud de Información / Aclaración al Solicitante"
          maxWidth="lg"
        >
          <form onSubmit={handleConfirmObservacion} className="space-y-4">
            <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 rounded-2xl border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs flex items-start space-x-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold block">Aclaración previa a la asignación técnica</span>
                <p className="text-[11px] text-amber-800 dark:text-amber-300/90 leading-relaxed">
                  Al registrar esta observación, el ticket pasará al estado <strong>OBSERVADO</strong>, se enviará una notificación por correo al solicitante (<strong>{observingTicket.solicitante_email || 'correo institucional'}</strong>) y se habilitará un canal de comunicación directo en el detalle del ticket para que el solicitante pueda responder y adjuntar la información necesaria antes de asignar al técnico especialista.
                </p>
              </div>
            </div>

            {observacionError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium">
                {observacionError}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Motivo o Justificación de la Observación *
              </label>
              <textarea
                required
                rows={4}
                value={observacionJustificacion}
                onChange={(e) => setObservacionJustificacion(e.target.value)}
                placeholder="Indique con claridad qué información, aclaración o evidencia necesita que el solicitante proporcione para poder atender y asignar su requerimiento..."
                className="w-full p-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Fotografía / Evidencia de Referencia (Opcional)
              </label>
              <div className="flex items-center space-x-3">
                <label className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors flex items-center space-x-2 cursor-pointer border border-slate-200 dark:border-slate-700">
                  <Paperclip className="w-4 h-4 text-slate-500" />
                  <span>{observacionFoto ? 'Cambiar archivo' : 'Adjuntar foto o documento'}</span>
                  <input
                    type="file"
                    accept="image/*,.pdf,.doc,.docx"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        const file = e.target.files[0];
                        setObservacionFoto(file);
                        if (file.type.startsWith('image/')) {
                          setObservacionFotoPreview(URL.createObjectURL(file));
                        } else {
                          setObservacionFotoPreview(null);
                        }
                      }
                    }}
                    className="hidden"
                  />
                </label>
                {observacionFoto && (
                  <div className="flex items-center space-x-2 text-xs text-slate-700 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                    <span className="truncate max-w-[200px] font-medium">{observacionFoto.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setObservacionFoto(null);
                        setObservacionFotoPreview(null);
                      }}
                      className="text-rose-500 hover:text-rose-700 p-0.5"
                      title="Quitar archivo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {observacionFotoPreview && (
                <div className="mt-2 relative w-32 h-24 rounded-xl overflow-hidden border border-slate-200">
                  <img src={observacionFotoPreview} alt="Vista previa" className="w-full h-full object-cover" />
                </div>
              )}
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsObserveModalOpen(false);
                  setObservingTicket(null);
                  setObservacionJustificacion('');
                  setObservacionFoto(null);
                  setObservacionFotoPreview(null);
                  setObservacionError(null);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingObservacion || !observacionJustificacion.trim()}
                className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold rounded-xl shadow-md transition-all flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer"
              >
                {submittingObservacion ? (
                  <span>Registrando observación...</span>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-200" />
                    <span>Confirmar Observación</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Historial de Atenciones del Bien */}
      {selectedEquipmentCode && (
        <EquipmentHistoryModal
          isOpen={Boolean(selectedEquipmentCode)}
          onClose={() => setSelectedEquipmentCode(null)}
          numeroInventario={selectedEquipmentCode}
          onSelectTicketDetail={onSelectTicketDetail}
        />
      )}

      {/* Modal: Registrar Ticket de Emergencia / Regularización */}
      {isEmergencyModalOpen && (
        <EmergencyTicketModal
          isOpen={isEmergencyModalOpen}
          onClose={() => setIsEmergencyModalOpen(false)}
          categories={categories}
          technicians={technicians}
          onTicketCreated={async (newTicket) => {
            await loadData();
            if (newTicket?.id) {
              onSelectTicketDetail(newTicket.id, newTicket.codigoCorrelativo, 'REPORTADO');
            }
          }}
        />
      )}

      {/* Barra Flotante de Acciones en Lote (Mesa de Ayuda & Admin con Tickets Seleccionados) */}
      {canSelectTickets && selectedTicketIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-md text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700/80 flex items-center space-x-3.5 animate-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center space-x-2 text-xs font-bold">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center font-black text-[11px] shadow-sm">
              {selectedTicketIds.length}
            </span>
            <span className="text-slate-200">ticket(s) seleccionado(s)</span>
          </div>
          <div className="h-4 w-px bg-slate-700" />

          {/* Botón para Unificar y Anidar Tickets Duplicados (Mesa de Ayuda & Admin con 2 o más tickets) */}
          {selectedTicketIds.length >= 2 && (
            <button
              type="button"
              onClick={() => setIsMergeModalOpen(true)}
              className="px-3.5 py-1.5 bg-gradient-to-r from-teal-600 via-emerald-600 to-indigo-600 hover:from-teal-500 hover:to-indigo-500 text-white text-xs font-black rounded-xl shadow-md transition-all flex items-center space-x-1.5 cursor-pointer active:scale-95"
              title="Unificar los tickets seleccionados en uno solo"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>Unificar en 1 Ticket ({selectedTicketIds.length})</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setPurgeInitialMode('selected');
                setIsPurgeModalOpen(true);
              }}
              className="px-3.5 py-1.5 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white text-xs font-black rounded-xl shadow-md transition-all flex items-center space-x-1.5 cursor-pointer active:scale-95"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar con PIN</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSelectedTicketIds([])}
            className="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Deseleccionar
          </button>
        </div>
      )}

      {/* Modal: Unificar y Anidar Tickets Duplicados (Mesa de Ayuda & Admin) */}
      {isMergeModalOpen && (
        <MergeTicketsModal
          isOpen={isMergeModalOpen}
          onClose={() => setIsMergeModalOpen(false)}
          selectedTickets={tickets.filter((t) => selectedTicketIds.includes(t.id))}
          onMergeSuccess={(principalCode, mergedCount) => {
            setSelectedTicketIds([]);
            toast.success(`Se anidaron exitosamente ${mergedCount} ticket(s) en el Ticket Principal #${principalCode}`);
            loadData();
          }}
        />
      )}

      {/* Portal Global: Globo flotante de Descripción (evita recorte en tablas) */}
      {hoveredDescTooltip &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              left: `${hoveredDescTooltip.left}px`,
              top: `${hoveredDescTooltip.top}px`,
              transform: hoveredDescTooltip.openUpward ? 'translateY(-100%)' : 'none',
            }}
            className="z-[9999] w-80 max-w-[90vw] p-3.5 bg-slate-900/95 dark:bg-slate-800/95 text-white text-xs rounded-xl shadow-2xl backdrop-blur-xs border border-slate-700 pointer-events-none whitespace-pre-line break-words animate-in fade-in zoom-in-95 duration-100"
          >
            <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Descripción completa:</span>
            <p className="leading-relaxed">{hoveredDescTooltip.text}</p>
          </div>,
          document.body
        )}

      {/* Modal: Depuración y Eliminación Segura de Tickets con PIN Maestro */}
      {isAdmin && isPurgeModalOpen && (
        <PurgeTicketsModal
          isOpen={isPurgeModalOpen}
          onClose={() => setIsPurgeModalOpen(false)}
          selectedTicketIds={selectedTicketIds}
          selectedTicketCodes={tickets
            .filter((t) => selectedTicketIds.includes(t.id))
            .map((t) => t.codigo_correlativo)}
          totalTicketsCount={tickets.length}
          initialMode={purgeInitialMode}
          onPurgeSuccess={(deletedCount, msg) => {
            setSelectedTicketIds([]);
            toast.success(msg || `Se eliminaron ${deletedCount} ticket(s) exitosamente.`);
            loadData();
          }}
        />
      )}
    </div>
  );
};

