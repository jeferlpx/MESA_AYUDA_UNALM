import React, { useState, useEffect, useMemo, useRef } from 'react';
import { api } from '../services/api';
import { Ticket, ServiceCategory, TicketType } from '../types';
import { StatusBadge, UrgencyBadge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { FileUploader } from '../components/FileUploader';
import { TicketCreatedSuccessModal, CreatedTicketPayload } from '../components/TicketCreatedSuccessModal';
import { SatisfactionSurveyModal } from '../components/SatisfactionSurveyModal';
import { TechnicianProfileModal } from '../components/TechnicianProfileModal';
import { ServiceRequestModal } from '../components/ServiceRequestModal';
import { WorkOrderModal } from '../components/WorkOrderModal';
import { ServiceIconAvatar, getServiceIconStyle, getBannerGradientClass } from '../components/SvgIconPicker';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { ServiceCatalogSkeleton, TicketListSkeleton } from '../components/Skeleton';
import { SearchableDependenciaSelect } from '../components/SearchableDependenciaSelect';
import { PaginationControls } from '../components/PaginationControls';
import { WhatsAppButton } from '../components/WhatsAppButton';
import { MultiInventoryInput } from '../components/MultiInventoryInput';
import { parseInventoryCodes } from '../utils/inventoryCodes';
import { validatePeruvianPhone, handlePhoneInputChange } from '../utils/phoneValidator';

import {
  Search,
  PlusCircle,
  HelpCircle,
  ChevronRight,
  ArrowLeft,
  FileText,
  AlertCircle,
  Star,
  RotateCcw,
  Clock,
  Layers,
  Inbox,
  Sparkles,
  ArrowRight,
  Filter,
  Wrench,
  Building2,
  Phone,
  Calendar,
  Truck,
  CheckCircle2,
  Laptop,
} from 'lucide-react';

interface SolicitantPortalProps {
  onSelectTicketDetail: (ticketId: number, ticketCode?: string, ticketStatus?: string) => void;
  viewMode?: 'all' | 'catalog' | 'my-tickets' | 'pending-surveys';
  onNavigateTab?: (tab: string) => void;
}

const SUGGESTED_SERVICE_TITLES: Record<string, string[]> = {
  // 1. GESTIÓN DE CUENTAS, ACCESOS E IDENTIDAD DIGITAL
  cuentas: [
    'Restablecimiento de Contraseña de Correo',
    'Atención de Problemas de Correo',
    'Reseteo de Clave de Intranet / Portal',
    'Soporte a Software de Firma Digital',
  ],
  // 2. SOPORTE TÉCNICO A EQUIPOS Y HARDWARE
  hardware: [
    'Diagnóstico de Falla de Encendido / Arranque',
    'Reparación y Reemplazo de Componentes',
    'Mantenimiento Preventivo de Hardware',
    'Instalación y Configuración de Impresoras/Escáneres',
    'Atención de Fallas de Impresión o Escaneo',
    'Instalación de Periféricos Especializados',
  ],
  // 3. SOFTWARE, SISTEMAS OPERATIVOS Y OFIMÁTICA
  software: [
    'Instalación de Microsoft Office / Google Workspace',
    'Instalación y Problemas con Antivirus',
    'Configuración de VPN UNALM',
    'Soporte a Herramientas de Videoconferencia',
  ],
  // 4. REDES, CONECTIVIDAD Y TELEFONÍA
  redes: [
    'Soporte de Conexión Wi-Fi Campus',
    'Habilitación / Reparación de Punto de Red (LAN)',
    'Atención por Lentitud o Corte de Internet',
    'Atención de Fallas en Teléfono IP',
  ],
  // 5. AULAS, AUDITORIOS Y EVENTOS MULTIMEDIA
  multimedia: [
    'Atención de Emergencia en Aulas / Laboratorios',
    'Soporte Técnico en Eventos Híbridos / Transmisión',
  ],
  // 6. SERVICIOS WEB, PLATAFORMAS ACADÉMICAS Y E-LEARNING
  sistemas: [
    'Atención de Inconsistencias en Aula Virtual',
    'Reporte de Errores o Caídas en Páginas Web',
  ],
  // 7. SERVICIOS DE SEGURIDAD Y RESPALDO DE INFORMACIÓN
  seguridad: [
    'Asistencia para Copia de Seguridad (Backup)',
    'Reporte de Correo Sospechoso / Phishing',
    'Atención por Infección de Malware / Ransomware',
  ],
  // SERVICIOS GENERALES (MANTENIMIENTO)
  electricidad: [
    'Mantenimiento de luminarias y fluorescentes',
    'Revisión de tomacorrientes sin energía eléctrica',
    'Corte o baja de tensión en oficina / pabellón',
    'Instalación o cambio de interruptor / llave termomagnética',
    'Reparación de tablero eléctrico y cableado',
    'Revisión de ventilador de techo o extractor de aire',
  ],
  gasfitería: [
    'Fuga de agua en servicios higiénicos / lavatorio',
    'Inodoro atorado / Desatoro de tubería y desagüe',
    'Baja presión o corte de suministro de agua potable',
    'Reparación o cambio de grifería y llaves de paso',
    'Mantenimiento de tanque elevado o bomba de agua',
  ],
  carpintería: [
    'Reparación de puerta de madera / ventana',
    'Mantenimiento y encolado de mobiliario / escritorios / sillas',
    'Confección o ajuste de estantes / repisas de madera',
    'Ajuste de bisagras, cerraduras y cajonería de oficinas',
  ],
  cerrajería: [
    'Apertura de puerta por llave trabada o extraviada',
    'Cambio o instalación de chapa / cerradura institucional',
    'Copia y duplicado de llaves de oficinas / laboratorios',
    'Mantenimiento y soldadura de rejas o portones metálicos',
  ],
  'pintura y albañilería': [
    'Resane y pintura de paredes en oficina / aula',
    'Reparación o cambio de baldosas de cielo raso',
    'Reparación de veredas, sardineles o fisuras en pisos',
    'Impermeabilización de techos ante filtraciones de lluvia',
  ],
  'áreas verdes': [
    'Poda y corte de césped en jardines / áreas verdes',
    'Retiro de ramas secas o árboles en riesgo de caída',
    'Riego, abono y fertilización de áreas verdes',
    'Limpieza de maleza y deshierbe en exteriores',
  ],
  'limpieza y saneamiento': [
    'Fumigación y control de plagas en ambientes',
    'Desinfección integral de oficinas / laboratorios',
    'Limpieza profunda y lavado de canaletas / techos',
    'Recojo de desmonte o residuos especiales de campo',
  ],
  'mecánica automotriz': [
    'Mantenimiento preventivo de vehículo institucional',
    'Revisión del sistema de frenos y dirección',
    'Cambio de aceite, filtros y fluidos vehiculares',
  ],
  general: [
    'Mantenimiento preventivo y revisión de operatividad',
    'Reparación por falla o avería imprevista',
    'Solicitud de apoyo logístico para evento académico',
    'Inspección técnica y diagnóstico en ambiente',
  ],
};

export const SolicitantPortal: React.FC<SolicitantPortalProps> = ({
  onSelectTicketDetail,
  viewMode = 'all',
  onNavigateTab,
}) => {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [myTickets, setMyTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCatalogModule, setActiveCatalogModule] = useState<'ALL' | 'OTIC' | 'SERVICIOS_GENERALES'>('OTIC');
  const [activeTicketModule, setActiveTicketModule] = useState<'ALL' | 'OTIC' | 'SERVICIOS_GENERALES'>('ALL');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<'ALL' | 'REPORTADO' | 'OBSERVADO' | 'ASIGNADO' | 'RESUELTO'>('ALL');
  const [myTicketsPage, setMyTicketsPage] = useState<number>(1);
  const myTicketsPerPage = 10;

  // Modal State for Required Contact Check before Ticket Creation
  const [isRequireContactModalOpen, setIsRequireContactModalOpen] = useState(false);
  const [pendingCategoryForTicket, setPendingCategoryForTicket] = useState<ServiceCategory | null>(null);
  const [contactPhone, setContactPhone] = useState('');
  const [contactAnexo, setContactAnexo] = useState('');
  const [contactDependencia, setContactDependencia] = useState('');
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const contactPhoneValidation = useMemo(
    () => validatePeruvianPhone(contactPhone, true),
    [contactPhone]
  );

  // Modal State for New Ticket
  const [isModalOpen, setIsModalOpen] = useState(false);
  const descriptionTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory | null>(null);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [referenciaUbicacion, setReferenciaUbicacion] = useState('');
  const [tipo, setTipo] = useState<TicketType>('INCIDENTE');
  const [urgencia, setUrgencia] = useState<'BAJA' | 'MEDIA' | 'ALTA' | 'CRITICA'>('MEDIA');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Autofocus en el campo de descripción cuando se abre el modal
  useEffect(() => {
    if (isModalOpen) {
      const timer = setTimeout(() => {
        descriptionTextareaRef.current?.focus();
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [isModalOpen]);

  // Campos de campo para Servicios Generales
  const [contactoLocal, setContactoLocal] = useState('');
  const [horarioAcceso, setHorarioAcceso] = useState('');
  const [subtipoIntervencion, setSubtipoIntervencion] = useState('MANTENIMIENTO_CORRECTIVO');
  const [datosVehiculares, setDatosVehiculares] = useState('');
  const [materialesUsados, setMaterialesUsados] = useState('');
  const [esEquipo, setEsEquipo] = useState(false);
  const [numeroInventario, setNumeroInventario] = useState('');

  // Modals
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [createdTicketInfo, setCreatedTicketInfo] = useState<CreatedTicketPayload | null>(null);
  const [titleSuggestionsOpen, setTitleSuggestionsOpen] = useState(false);
  const suggestionsBoxRef = useRef<HTMLDivElement>(null);

  // Click outside to close title suggestions
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (suggestionsBoxRef.current && !suggestionsBoxRef.current.contains(e.target as Node)) {
        setTitleSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const [serviceRequestModalTicket, setServiceRequestModalTicket] = useState<{ ticket: Ticket; previewImageUrl?: string | null } | null>(null);
  const [workOrderModalTicket, setWorkOrderModalTicket] = useState<Ticket | null>(null);
  const [isSurveyModalOpen, setIsSurveyModalOpen] = useState(false);
  const [surveyTicket, setSurveyTicket] = useState<Ticket | null>(null);
  const [selectedTechForModal, setSelectedTechForModal] = useState<number | null>(null);
  const [reopeningTicket, setReopeningTicket] = useState<Ticket | null>(null);
  const [motivoReapertura, setMotivoReapertura] = useState('');
  const [submittingReopen, setSubmittingReopen] = useState(false);
  const [reopenError, setReopenError] = useState<string | null>(null);

  // Helper to obtain suggestions strictly for current category
  const currentCategorySuggestions = useMemo(() => {
    if (!selectedCategory) return [];
    const catName = selectedCategory.nombre.toLowerCase();
    const catDesc = (selectedCategory.descripcion || '').toLowerCase();
    const catCode = (selectedCategory.codigo || '').toLowerCase();
    const fullText = `${catName} ${catDesc} ${catCode}`;

    let list: string[] = [];

    // Categorías OTIC Oficiales (7 categorías del ROF / Catálogo)
    if (fullText.includes('web') || fullText.includes('académica') || fullText.includes('academica') || fullText.includes('e-learning') || fullText.includes('elearning') || fullText.includes('aula virtual') || fullText.includes('página') || fullText.includes('pagina') || fullText.includes('sistemas') || catCode.includes('sis')) {
      list = [...SUGGESTED_SERVICE_TITLES.sistemas];
    } else if (fullText.includes('cuenta') || fullText.includes('identidad') || fullText.includes('acceso') || fullText.includes('correo') || fullText.includes('clave') || catCode.includes('cue')) {
      list = [...SUGGESTED_SERVICE_TITLES.cuentas];
    } else if (fullText.includes('hardware') || fullText.includes('equipo') || fullText.includes('impresora') || fullText.includes('periféric') || fullText.includes('periferic') || fullText.includes('disco') || fullText.includes('arranque') || catCode.includes('har')) {
      list = [...SUGGESTED_SERVICE_TITLES.hardware];
    } else if (fullText.includes('software') || fullText.includes('operativo') || fullText.includes('ofimática') || fullText.includes('ofimatica') || fullText.includes('office') || fullText.includes('vpn') || fullText.includes('antivirus') || catCode.includes('sof')) {
      list = [...SUGGESTED_SERVICE_TITLES.software];
    } else if (fullText.includes('red') || fullText.includes('conectividad') || fullText.includes('telef') || fullText.includes('wifi') || fullText.includes('internet') || fullText.includes('lan') || catCode.includes('red')) {
      list = [...SUGGESTED_SERVICE_TITLES.redes];
    } else if (fullText.includes('aula') || fullText.includes('auditorio') || fullText.includes('multimedia') || fullText.includes('evento') || fullText.includes('transmisi') || catCode.includes('mul')) {
      list = [...SUGGESTED_SERVICE_TITLES.multimedia];
    } else if (fullText.includes('seguridad') || fullText.includes('respaldo') || fullText.includes('backup') || fullText.includes('phishing') || fullText.includes('malware') || fullText.includes('ransomware') || catCode.includes('seg')) {
      list = [...SUGGESTED_SERVICE_TITLES.seguridad];
    }
    // Categorías Servicios Generales
    else if (fullText.includes('eléctric') || fullText.includes('electric') || fullText.includes('iluminac')) {
      list = [...SUGGESTED_SERVICE_TITLES.electricidad];
    } else if (fullText.includes('sanitari') || fullText.includes('gasfiter') || fullText.includes('agua')) {
      list = [...SUGGESTED_SERVICE_TITLES.gasfitería];
    } else if (fullText.includes('carpinter')) {
      list = [...SUGGESTED_SERVICE_TITLES.carpintería];
    } else if (fullText.includes('cerraj')) {
      list = [...SUGGESTED_SERVICE_TITLES.cerrajería];
    } else if (fullText.includes('civil') || fullText.includes('albañil') || fullText.includes('pintur')) {
      list = [...SUGGESTED_SERVICE_TITLES['pintura y albañilería']];
    } else if (fullText.includes('verde') || fullText.includes('jardín') || fullText.includes('jardin') || fullText.includes('forest')) {
      list = [...SUGGESTED_SERVICE_TITLES['áreas verdes']];
    } else if (fullText.includes('limpieza') || fullText.includes('saneam') || fullText.includes('residu')) {
      list = [...SUGGESTED_SERVICE_TITLES['limpieza y saneamiento']];
    } else if (fullText.includes('transporte') || fullText.includes('mudanza') || fullText.includes('vehicul') || fullText.includes('mecánic') || fullText.includes('mecanic')) {
      list = [...SUGGESTED_SERVICE_TITLES['mecánica automotriz']];
    }

    if (list.length === 0) {
      list = selectedCategory.modulo === 'SERVICIOS_GENERALES'
        ? SUGGESTED_SERVICE_TITLES.general
        : SUGGESTED_SERVICE_TITLES.sistemas;
    }

    list = Array.from(new Set(list));

    if (!titulo.trim()) {
      return list;
    }

    const q = titulo.toLowerCase().trim();
    return list.filter((item) => item.toLowerCase().includes(q));
  }, [selectedCategory, titulo]);

  const [bannerConfig, setBannerConfig] = useState<{
    mode: 'gradient' | 'image';
    gradient: string;
    imageUrl: string;
    overlayOpacity: number;
  }>({
    mode: 'gradient',
    gradient: 'unalm-modern',
    imageUrl: '',
    overlayOpacity: 55,
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [catRes, tickRes, bannerRes] = await Promise.all([
        api.getCategories(),
        api.getTickets(),
        api.getCatalogBannerConfig().catch(() => ({ success: false })),
      ]);
      if (catRes.success) {
        const sorted = (catRes.data || []).sort((a: ServiceCategory, b: ServiceCategory) => (a.orden ?? 0) - (b.orden ?? 0));
        setCategories(sorted);
      }
      if (tickRes.success) {
        setMyTickets(tickRes.data || []);
      }
      if (bannerRes && (bannerRes as any).success && (bannerRes as any).data) {
        setBannerConfig({
          mode: (bannerRes as any).data.mode === 'image' ? 'image' : 'gradient',
          gradient: (bannerRes as any).data.gradient || 'unalm-modern',
          imageUrl: (bannerRes as any).data.imageUrl || '',
          overlayOpacity: Number((bannerRes as any).data.overlayOpacity || 55),
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenCategoryModal = (cat: ServiceCategory) => {
    // Regla: Obligatorio Celular, Anexo y Dependencia válida antes de hacer un ticket
    const isMissingPhone = !user?.telefono || user.telefono.trim().length < 9;
    const isMissingAnexo = !user?.anexo || user.anexo.trim().length === 0;
    const isMissingDep =
      !user?.facultadDependencia ||
      user.facultadDependencia.trim() === '' ||
      user.facultadDependencia.includes('#N/D');

    if (isMissingPhone || isMissingAnexo || isMissingDep) {
      setPendingCategoryForTicket(cat);
      setContactPhone(user?.telefono || '');
      setContactAnexo(user?.anexo || '');
      setContactDependencia(isMissingDep ? '' : user?.facultadDependencia || '');
      setContactError(null);
      setIsRequireContactModalOpen(true);
      return;
    }

    proceedToOpenTicketModal(cat);
  };

  const proceedToOpenTicketModal = (cat: ServiceCategory, customContact?: string) => {
    setSelectedCategory(cat);
    setTitulo(cat.nombre); // Asignación automática del título con el nombre del servicio
    setDescripcion('');
    setReferenciaUbicacion('');
    setContactoLocal(''); // Contacto de referencia extra siempre inicia en blanco como se requiere
    setHorarioAcceso('');
    setSubtipoIntervencion('MANTENIMIENTO_CORRECTIVO');
    setDatosVehiculares('');
    setMaterialesUsados('');
    setEsEquipo(false);
    setNumeroInventario('');
    setTipo(cat.modulo === 'SERVICIOS_GENERALES' ? 'SOLICITUD_SERVICIO' : 'INCIDENTE');
    setUrgencia('MEDIA');
    setFiles([]);
    setFormError(null);
    setTitleSuggestionsOpen(false);
    setIsModalOpen(true);

    // Enfocar y preseleccionar directamente el campo de descripción detallada
    setTimeout(() => {
      descriptionTextareaRef.current?.focus();
    }, 120);
  };

  const handleSaveRequiredContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);

    const isMissingDep =
      !user?.facultadDependencia ||
      user.facultadDependencia.trim() === '' ||
      user.facultadDependencia.includes('#N/D');

    if (!contactPhoneValidation.isValid) {
      setContactError(`Número de celular no válido: ${contactPhoneValidation.error}`);
      return;
    }

    if (!contactAnexo.trim()) {
      setContactError('Debe ingresar su anexo telefónico o colocar "S/A" si no cuenta con anexo físico.');
      return;
    }

    if (isMissingDep && (!contactDependencia.trim() || contactDependencia.includes('#N/D'))) {
      setContactError('Debe seleccionar su centro de labores, facultad o dependencia UNALM de la lista.');
      return;
    }

    setSavingContact(true);
    try {
      const res = await api.updateUserProfile({
        telefono: contactPhoneValidation.cleanNumber,
        anexo: contactAnexo.trim(),
        facultadDependencia: isMissingDep ? contactDependencia.trim() : undefined,
      });

      if (res.success && res.data) {
        updateUser(res.data);
        toast.success(
          'Sus datos de contacto han sido registrados en su perfil y asociados al ticket.',
          '¡Datos Guardados Exitosamente!'
        );
        setIsRequireContactModalOpen(false);

        if (pendingCategoryForTicket) {
          const contactStr = `${contactPhoneValidation.cleanNumber} / Anexo ${contactAnexo.trim()}`;
          proceedToOpenTicketModal(pendingCategoryForTicket, contactStr);
        }
      } else {
        throw new Error(res.message || 'Error al actualizar perfil');
      }
    } catch (err: any) {
      setContactError(err.message || 'No se pudieron guardar sus datos. Intente nuevamente.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitulo = titulo.trim() || selectedCategory?.nombre || 'Requerimiento de Usuario';
    if (!selectedCategory || !descripcion.trim()) {
      setFormError('Por favor complete la descripción detallada del requerimiento (*)');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      const formData = new FormData();
      formData.append('titulo', finalTitulo);
      formData.append('descripcion', descripcion.trim());
      formData.append('tipo', tipo);
      formData.append('urgencia', urgencia);
      formData.append('categoriaId', String(selectedCategory.id));
      // Ubicación se obtiene automáticamente del perfil del usuario
      formData.append('ubicacionOficina', user?.facultadDependencia || 'Campus Universitario UNALM');
      if (referenciaUbicacion.trim()) {
        formData.append('referenciaUbicacion', referenciaUbicacion.trim());
      }
      if (contactoLocal.trim()) {
        formData.append('contactoLocal', contactoLocal.trim());
      }
      if (user?.telefono) {
        formData.append('telefono', user.telefono);
      }
      if (user?.anexo) {
        formData.append('anexo', user.anexo);
      }
      if (horarioAcceso.trim()) {
        formData.append('horarioAcceso', horarioAcceso.trim());
      }
      if (subtipoIntervencion.trim()) {
        formData.append('subtipoIntervencion', subtipoIntervencion.trim());
      }
      if (datosVehiculares.trim()) {
        formData.append('datosVehiculares', datosVehiculares.trim());
      }
      if (materialesUsados.trim()) {
        formData.append('materialesUsados', materialesUsados.trim());
      }
      if (esEquipo) {
        formData.append('esEquipo', 'true');
        const parsed = parseInventoryCodes(numeroInventario);
        if (parsed.length > 0) {
          formData.append('numeroInventario', parsed.join(', '));
        } else if (numeroInventario.trim()) {
          formData.append('numeroInventario', numeroInventario.trim());
        }
      }
      if (files.length > 0) {
        files.forEach((f) => {
          formData.append('files', f);
        });
        formData.append('file', files[0]);
      }

      const res = await api.createTicket(formData);
      if (res.success) {
        const firstImg = files.find((f) => f.type.startsWith('image/'));
        const previewUrl = firstImg ? URL.createObjectURL(firstImg) : null;
        setCreatedTicketInfo({
          id: res.data.id,
          codigoCorrelativo: res.data.codigoCorrelativo || res.data.codigo,
          titulo: finalTitulo,
          descripcion: descripcion.trim(),
          categoriaNombre: selectedCategory.nombre,
          urgencia: urgencia,
          modulo: selectedCategory.modulo,
          solicitanteNombre: user ? `${user.nombres} ${user.apellidos}` : 'Usuario Solicitante',
          solicitanteDependencia: user?.facultadDependencia || 'Campus Universitario UNALM',
          ubicacionOficina: user?.facultadDependencia || 'Campus Universitario UNALM',
          contactoLocal: contactoLocal.trim(),
          horarioAcceso: horarioAcceso.trim(),
          subtipoIntervencion: subtipoIntervencion.trim(),
          datosVehiculares: datosVehiculares.trim(),
          materialesUsados: materialesUsados.trim(),
          fechaApertura: res.data.fechaApertura || new Date().toISOString(),
          fechaLimiteResolucion: res.data.fechaLimiteResolucion,
          previewImageUrl: previewUrl,
        });
        setEsEquipo(false);
        setNumeroInventario('');
        setIsModalOpen(false);
        setIsSuccessModalOpen(true);
        loadData();
      }
    } catch (err: any) {
      setFormError(err.message || 'Error al registrar el requerimiento');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintServiceRequestFromCreated = (payload: CreatedTicketPayload) => {
    const simulatedTicket: Ticket = {
      id: payload.id,
      codigo_correlativo: payload.codigoCorrelativo,
      modulo: 'SERVICIOS_GENERALES',
      titulo: payload.titulo,
      descripcion: payload.descripcion || '',
      tipo: 'SOLICITUD_SERVICIO',
      prioridad: 'MEDIA',
      impacto: 'MEDIO',
      urgencia: (payload.urgencia as any) || 'MEDIA',
      estado: 'REPORTADO',
      solicitante_id: user?.id || 0,
      solicitante_nombre: payload.solicitanteNombre || (user ? `${user.nombres} ${user.apellidos}` : 'Usuario Solicitante'),
      solicitante_dependencia: payload.solicitanteDependencia || user?.facultadDependencia || 'Campus Universitario UNALM',
      ubicacion_oficina: payload.ubicacionOficina,
      contacto_local: payload.contactoLocal,
      horario_acceso: payload.horarioAcceso,
      subtipo_intervencion: payload.subtipoIntervencion,
      datos_vehiculares: payload.datosVehiculares,
      materiales_usados: payload.materialesUsados,
      categoria_id: 0,
      categoria_nombre: payload.categoriaNombre,
      canal_origen: 'PORTAL_WEB',
      fecha_apertura: payload.fechaApertura || new Date().toISOString(),
      creado_en: new Date().toISOString(),
      actualizado_en: new Date().toISOString(),
    };
    setServiceRequestModalTicket({ ticket: simulatedTicket, previewImageUrl: payload.previewImageUrl });
  };

  const handlePrintWorkOrderFromCreated = (payload: CreatedTicketPayload) => {
    const simulatedTicket: Ticket = {
      id: payload.id,
      codigo_correlativo: payload.codigoCorrelativo,
      modulo: 'SERVICIOS_GENERALES',
      titulo: payload.titulo,
      descripcion: payload.descripcion || '',
      tipo: 'SOLICITUD_SERVICIO',
      prioridad: 'MEDIA',
      impacto: 'MEDIO',
      urgencia: (payload.urgencia as any) || 'MEDIA',
      estado: 'REPORTADO',
      solicitante_id: user?.id || 0,
      solicitante_nombre: payload.solicitanteNombre || (user ? `${user.nombres} ${user.apellidos}` : 'Usuario Solicitante'),
      solicitante_dependencia: payload.solicitanteDependencia || user?.facultadDependencia || 'Campus Universitario UNALM',
      ubicacion_oficina: payload.ubicacionOficina,
      contacto_local: payload.contactoLocal,
      horario_acceso: payload.horarioAcceso,
      subtipo_intervencion: payload.subtipoIntervencion,
      datos_vehiculares: payload.datosVehiculares,
      materiales_usados: payload.materialesUsados,
      categoria_id: 0,
      categoria_nombre: payload.categoriaNombre,
      canal_origen: 'PORTAL_WEB',
      fecha_apertura: payload.fechaApertura || new Date().toISOString(),
      creado_en: new Date().toISOString(),
      actualizado_en: new Date().toISOString(),
    };
    setWorkOrderModalTicket(simulatedTicket);
  };

  const handleOpenSurvey = (t: Ticket, e: React.MouseEvent) => {
    e.stopPropagation();
    setSurveyTicket(t);
    setIsSurveyModalOpen(true);
  };

  const handleSurveySuccess = () => {
    setIsSurveyModalOpen(false);
    setSurveyTicket(null);
    loadData();
  };

  const handleOpenReopenModal = (ticket: Ticket, e: React.MouseEvent) => {
    e.stopPropagation();
    setReopeningTicket(ticket);
    setMotivoReapertura('');
    setReopenError(null);
  };

  const handleConfirmReopenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopeningTicket) return;
    if (!motivoReapertura.trim()) {
      setReopenError('Por favor ingrese el motivo de la reapertura del ticket.');
      return;
    }
    if (motivoReapertura.trim().length < 5) {
      setReopenError('Por favor detalle un poco más el motivo (mínimo 5 caracteres).');
      return;
    }

    setSubmittingReopen(true);
    setReopenError(null);
    try {
      const res = await api.reopenTicket(reopeningTicket.id, motivoReapertura.trim());
      if (res.success) {
        setReopeningTicket(null);
        setMotivoReapertura('');
        toast.success('El ticket ha sido reaperturado exitosamente para continuar su atención técnica.', 'Reapertura Registrada');
        loadData();
      }
    } catch (err: any) {
      setReopenError(err.message || 'Error al reabrir ticket');
    } finally {
      setSubmittingReopen(false);
    }
  };

  const isEligibleForReopen = (ticket: Ticket): boolean => {
    if (ticket.estado !== 'RESUELTO' || !ticket.fecha_resolucion) return false;
    const diffMs = Date.now() - new Date(ticket.fecha_resolucion).getTime();
    const diffDays = diffMs / (1000 * 60 * 60 * 24);
    return diffDays <= 5;
  };

  // Filtrado de categorías para el catálogo
  const filteredCategories = categories.filter((cat) => {
    const matchesModule = activeCatalogModule === 'ALL' || cat.modulo === activeCatalogModule;
    const matchesSearch =
      cat.nombre.toLowerCase().includes(searchQuery.toLowerCase()) ||
      cat.descripcion.toLowerCase().includes(searchQuery.toLowerCase()) ||
      cat.codigo.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesModule && matchesSearch;
  });

  const countOTICCategories = categories.filter((c) => c.modulo === 'OTIC' || !c.modulo).length;
  const countSGCategories = categories.filter((c) => c.modulo === 'SERVICIOS_GENERALES').length;

  // Filtrado de tickets para mis requerimientos
  const filteredTickets = myTickets.filter((t) => {
    const matchesModule = activeTicketModule === 'ALL' || t.modulo === activeTicketModule;
    const matchesStatus = ticketStatusFilter === 'ALL' || t.estado === ticketStatusFilter;
    return matchesModule && matchesStatus;
  });

  useEffect(() => {
    setMyTicketsPage(1);
  }, [activeTicketModule, ticketStatusFilter, myTickets.length]);

  const myTicketsTotalPages = Math.max(1, Math.ceil(filteredTickets.length / myTicketsPerPage));
  const paginatedMyTickets = useMemo(() => {
    const safePage = Math.min(myTicketsPage, myTicketsTotalPages);
    const start = (safePage - 1) * myTicketsPerPage;
    return filteredTickets.slice(start, start + myTicketsPerPage);
  }, [filteredTickets, myTicketsPage, myTicketsTotalPages]);

  // Contadores por estado
  const countReportados = myTickets.filter((t) => (activeTicketModule === 'ALL' || t.modulo === activeTicketModule) && t.estado === 'REPORTADO').length;
  const countObservados = myTickets.filter((t) => (activeTicketModule === 'ALL' || t.modulo === activeTicketModule) && t.estado === 'OBSERVADO').length;
  const countAsignados = myTickets.filter((t) => (activeTicketModule === 'ALL' || t.modulo === activeTicketModule) && t.estado === 'ASIGNADO').length;
  const countResueltos = myTickets.filter((t) => (activeTicketModule === 'ALL' || t.modulo === activeTicketModule) && t.estado === 'RESUELTO').length;

  // Tickets resueltos pendientes de calificar (usuario actual vs seguimiento global para Admin)
  const isSurveyAdmin = Boolean(user?.rol && ['ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG'].includes(user.rol));
  const [adminSurveySearch, setAdminSurveySearch] = useState('');
  const [adminSurveyPeriod, setAdminSurveyPeriod] = useState<'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'RANGE'>('ALL');
  const [adminSurveyFrom, setAdminSurveyFrom] = useState('');
  const [adminSurveyTo, setAdminSurveyTo] = useState('');
  const [adminSurveyPage, setAdminSurveyPage] = useState(1);

  const pendingSurveyTickets = myTickets.filter(
    (t) => t.solicitante_id === user?.id && t.estado === 'RESUELTO' && (!t.encuesta_puntuacion || t.encuesta_puntuacion === 0)
  );

  const totalUnratedBase = useMemo(
    () => myTickets.filter((t) => t.estado === 'RESUELTO' && (!t.encuesta_puntuacion || t.encuesta_puntuacion === 0)).length,
    [myTickets]
  );

  const allUnratedResolvedTickets = useMemo(() => {
    const q = adminSurveySearch.trim().toLowerCase();
    const toLimaDateKey = (input: string | Date) => {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Lima',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(input));
      } catch {
        return '';
      }
    };
    const todayKey = toLimaDateKey(new Date());
    const nowLimaMs = new Date(`${todayKey}T00:00:00-05:00`).getTime();
    const weekAgoKey = toLimaDateKey(new Date(nowLimaMs - 6 * 86400000));
    const monthPrefix = todayKey.slice(0, 7);

    return myTickets
      .filter((t) => t.estado === 'RESUELTO' && (!t.encuesta_puntuacion || t.encuesta_puntuacion === 0))
      .filter((t) => {
        if (adminSurveyPeriod === 'ALL') return true;
        const rawDate = t.fecha_resolucion || t.actualizado_en || t.fecha_apertura;
        if (!rawDate) return false;
        const dKey = toLimaDateKey(rawDate);
        if (!dKey) return false;
        if (adminSurveyPeriod === 'TODAY') return dKey === todayKey;
        if (adminSurveyPeriod === 'WEEK') return dKey >= weekAgoKey && dKey <= todayKey;
        if (adminSurveyPeriod === 'MONTH') return dKey.startsWith(monthPrefix);
        if (adminSurveyPeriod === 'RANGE') {
          if (adminSurveyFrom && dKey < adminSurveyFrom) return false;
          if (adminSurveyTo && dKey > adminSurveyTo) return false;
          return true;
        }
        return true;
      })
      .filter((t) => {
        if (!q) return true;
        return [
          t.codigo_correlativo,
          t.solicitante_nombre,
          t.solicitante_email,
          t.solicitante_dependencia,
          t.tecnico_nombre,
          t.titulo,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => new Date(b.fecha_resolucion || b.actualizado_en || 0).getTime() - new Date(a.fecha_resolucion || a.actualizado_en || 0).getTime());
  }, [myTickets, adminSurveySearch, adminSurveyPeriod, adminSurveyFrom, adminSurveyTo]);

  const adminSurveyTotalPages = Math.max(1, Math.ceil(allUnratedResolvedTickets.length / 10));
  const paginatedAdminSurveys = useMemo(() => {
    const safePage = Math.min(adminSurveyPage, adminSurveyTotalPages);
    const start = (safePage - 1) * 10;
    return allUnratedResolvedTickets.slice(start, start + 10);
  }, [allUnratedResolvedTickets, adminSurveyPage, adminSurveyTotalPages]);

  const uniquePendingSolicitants = useMemo(() => {
    const set = new Set<string>();
    allUnratedResolvedTickets.forEach((t) => set.add(String(t.solicitante_id || t.solicitante_email || t.solicitante_nombre)));
    return set.size;
  }, [allUnratedResolvedTickets]);

  const showCatalogSection = viewMode === 'catalog' || viewMode === 'all';
  const showTicketsSection = viewMode === 'my-tickets' || viewMode === 'all';
  const showPendingSurveysSection = viewMode === 'pending-surveys';

  return (
    <div className="space-y-4 sm:space-y-5 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-0.5 pb-4 sm:pb-6 overflow-hidden">
      {/* =========================================================================
         SECCIÓN 1: CATÁLOGO DE SERVICIOS
         ========================================================================= */}
      {showCatalogSection && (
        <div className="space-y-3 w-full">
          {/* Banner compacto y personalizable (Degradado o Imagen de Fondo) */}
          <div
            className={`rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 text-white shadow-lg relative overflow-hidden w-full ${
              bannerConfig.mode === 'image' && bannerConfig.imageUrl
                ? 'bg-slate-900'
                : getBannerGradientClass(bannerConfig.gradient)
            }`}
          >
            {bannerConfig.mode === 'image' && bannerConfig.imageUrl && (
              <>
                <img
                  src={bannerConfig.imageUrl}
                  alt="Fondo institucional"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div
                  className="absolute inset-0 bg-slate-950"
                  style={{ opacity: bannerConfig.overlayOpacity / 100 }}
                />
              </>
            )}

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200 bg-black/25 px-2.5 py-0.5 rounded-full inline-block mb-1.5 border border-amber-200/30">
                  Soporte de servicios tecnológicos y servicios generales y mantenimiento
                </span>
                <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight leading-tight">
                  ¿En qué servicio o requerimiento podemos ayudarte hoy?
                </h1>
                <p className="text-[11px] sm:text-xs text-white/85 mt-0.5 font-medium">
                  Selecciona la categoría correspondiente para registrar una incidencia o solicitar un servicio oficial.
                </p>
              </div>

              {/* Buscador compacto en la misma banda en pantallas grandes */}
              <div className="relative w-full lg:w-[410px] shrink-0">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar servicio (Wi-Fi, Electricidad, Correo, SIRA...)"
                  className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 rounded-xl shadow-md border border-transparent dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-300 text-xs sm:text-sm font-medium transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Module Selector Tabs for Catalog */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 w-full">
            <div className="grid grid-cols-3 sm:flex sm:items-center gap-1 sm:gap-2 bg-slate-100 dark:bg-slate-800/80 p-1 sm:p-1.5 rounded-2xl w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveCatalogModule('ALL')}
                className={`py-2 px-1.5 sm:px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 sm:gap-2 cursor-pointer ${
                  activeCatalogModule === 'ALL'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>🌐</span>
                <span className="sm:hidden text-[11px]">Todos</span>
                <span className="hidden sm:inline">Todos los Servicios</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                  activeCatalogModule === 'ALL'
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}>
                  {categories.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveCatalogModule('OTIC')}
                className={`py-2 px-1.5 sm:px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 sm:gap-2 cursor-pointer ${
                  activeCatalogModule === 'OTIC'
                    ? 'bg-unalm-600 text-white shadow-xs ring-2 ring-emerald-400/30'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>💻</span>
                <span className="sm:hidden text-[11px]">OTIC</span>
                <span className="hidden sm:inline">Tecnologías de Información (OTIC)</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                  activeCatalogModule === 'OTIC' ? 'bg-unalm-800 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}>
                  {countOTICCategories}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveCatalogModule('SERVICIOS_GENERALES')}
                className={`py-2 px-1.5 sm:px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 sm:gap-2 cursor-pointer ${
                  activeCatalogModule === 'SERVICIOS_GENERALES'
                    ? 'bg-amber-600 text-white shadow-xs ring-2 ring-amber-400/30'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>🏗️</span>
                <span className="sm:hidden text-[11px] truncate">Serv. Gen.</span>
                <span className="hidden sm:inline">Servicios Generales & Mantenimiento</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                  activeCatalogModule === 'SERVICIOS_GENERALES' ? 'bg-amber-800 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}>
                  {countSGCategories}
                </span>
              </button>
            </div>

            <span className="text-xs text-slate-500 dark:text-slate-400 font-bold bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200/60 dark:border-slate-700/60 self-start sm:self-auto shrink-0">
              {filteredCategories.length} Servicios Disponibles
            </span>
          </div>

          {/* Service Catalog Grid */}
          <div>
            {loading ? (
              <ServiceCatalogSkeleton count={6} />
            ) : filteredCategories.length === 0 ? (
              <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 text-slate-500 space-y-2">
                <Inbox className="w-10 h-10 mx-auto text-slate-300" />
                <p className="font-bold">No se encontraron servicios con el término de búsqueda ingresado.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredCategories.map((cat) => {
                  const isSG = cat.modulo === 'SERVICIOS_GENERALES';
                  const { gradient, accentHex } = getServiceIconStyle(cat.icono, isSG);
                  return (
                    <button
                      key={cat.id}
                      onClick={() => handleOpenCategoryModal(cat)}
                      className="flex flex-col text-left p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xs hover:shadow-lg hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-slate-600 transition-all duration-200 group relative overflow-hidden cursor-pointer active:scale-[0.99]"
                    >
                      {/* Franja superior full-color sutil */}
                      <div
                        className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${gradient} opacity-80 group-hover:opacity-100 transition-opacity`}
                      />

                      <div className="flex items-start justify-between w-full mb-3 gap-2">
                        <div className="transition-transform duration-200 group-hover:scale-105">
                          <ServiceIconAvatar icon={cat.icono} isSG={isSG} size="md" />
                        </div>
                        <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border shrink-0 ${
                          isSG
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        }`}>
                          {isSG ? 'Serv. Generales' : 'OTIC'}
                        </span>
                      </div>
                      <h3 className="font-extrabold text-slate-900 dark:text-white text-[15px] leading-snug transition-colors">
                        {cat.nombre}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed flex-1">
                        {cat.descripcion}
                      </p>
                      <div
                        className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-extrabold"
                        style={{ color: accentHex }}
                      >
                        <span>Registrar Requerimiento</span>
                        <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
         SECCIÓN 2: HISTORIAL DE MIS REQUERIMIENTOS
         ========================================================================= */}
      {showTicketsSection && (
        <div className={`space-y-6 ${viewMode === 'all' ? 'pt-6 border-t border-slate-200 dark:border-slate-800' : ''}`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Mis Requerimientos Registrados
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Consulta el estado y seguimiento de todos tus tickets institucionales.
              </p>
            </div>

            {onNavigateTab && viewMode === 'my-tickets' && (
              <div className="flex items-center space-x-2 shrink-0 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => onNavigateTab('catalog')}
                  className="px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 rounded-2xl text-xs font-bold shadow-2xs transition-all flex items-center space-x-1.5 cursor-pointer"
                  title="Regresar al catálogo de servicios"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Volver al Catálogo</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateTab('catalog')}
                  className="px-5 py-2.5 bg-unalm-600 hover:bg-unalm-700 text-white rounded-2xl text-xs font-extrabold shadow-md transition-all flex items-center space-x-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Nuevo Requerimiento</span>
                </button>
              </div>
            )}
          </div>

          {/* Module Filter Tabs for My Tickets */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 w-full">
            <div className="grid grid-cols-3 sm:flex sm:items-center gap-1 sm:gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 sm:p-1.5 rounded-2xl w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveTicketModule('ALL')}
                className={`py-2 px-1.5 sm:px-3.5 sm:py-1.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer ${
                  activeTicketModule === 'ALL'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>Todos ({myTickets.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTicketModule('OTIC')}
                className={`py-2 px-1.5 sm:px-3.5 sm:py-1.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer ${
                  activeTicketModule === 'OTIC'
                    ? 'bg-unalm-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>💻 OTIC ({myTickets.filter((t) => t.modulo === 'OTIC' || !t.modulo).length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTicketModule('SERVICIOS_GENERALES')}
                className={`py-2 px-1.5 sm:px-3.5 sm:py-1.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer ${
                  activeTicketModule === 'SERVICIOS_GENERALES'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="sm:hidden truncate block">🏗️ Serv. Gen. ({myTickets.filter((t) => t.modulo === 'SERVICIOS_GENERALES').length})</span>
                <span className="hidden sm:inline">🏗️ Servicios Generales ({myTickets.filter((t) => t.modulo === 'SERVICIOS_GENERALES').length})</span>
              </button>
            </div>

            {/* Status Filter Tabs */}
            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-2xl overflow-x-auto max-w-full no-scrollbar min-w-0">
              <button
                type="button"
                onClick={() => setTicketStatusFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer shrink-0 ${
                  ticketStatusFilter === 'ALL'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Todos ({myTickets.filter((t) => activeTicketModule === 'ALL' || t.modulo === activeTicketModule).length})
              </button>
              <button
                type="button"
                onClick={() => setTicketStatusFilter('REPORTADO')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer shrink-0 ${
                  ticketStatusFilter === 'REPORTADO'
                    ? 'bg-amber-500 text-slate-950 shadow-xs font-extrabold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Reportados ({countReportados})
              </button>
              <button
                type="button"
                onClick={() => setTicketStatusFilter('OBSERVADO')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer shrink-0 ${
                  ticketStatusFilter === 'OBSERVADO'
                    ? 'bg-amber-600 text-white shadow-xs font-extrabold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Observados ({countObservados})
              </button>
              <button
                type="button"
                onClick={() => setTicketStatusFilter('ASIGNADO')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer shrink-0 ${
                  ticketStatusFilter === 'ASIGNADO'
                    ? 'bg-blue-600 text-white shadow-xs font-extrabold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Asignados ({countAsignados})
              </button>
              <button
                type="button"
                onClick={() => setTicketStatusFilter('RESUELTO')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all text-center cursor-pointer shrink-0 ${
                  ticketStatusFilter === 'RESUELTO'
                    ? 'bg-emerald-600 text-white shadow-xs font-extrabold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Resueltos ({countResueltos})
              </button>
            </div>
          </div>

          {/* Tickets List */}
          {loading ? (
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
              <TicketListSkeleton count={4} />
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 text-slate-500 space-y-2">
              <Inbox className="w-10 h-10 mx-auto text-slate-300" />
              <p className="font-bold">No tienes requerimientos registrados con este filtro.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {paginatedMyTickets.map((ticket) => {
                const isSG = ticket.modulo === 'SERVICIOS_GENERALES';
                return (
                  <div
                    key={ticket.id}
                    onClick={() => onSelectTicketDetail(ticket.id, ticket.codigo_correlativo, ticket.estado)}
                    className="p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xs card-hover-effect hover:border-unalm-500/70 dark:hover:border-emerald-500/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4 cursor-pointer group active:scale-[0.99]"
                  >
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-lg border ${
                          isSG
                            ? 'bg-amber-50 text-amber-900 border-amber-200'
                            : 'bg-unalm-50 text-unalm-700 border-unalm-200'
                        }`}>
                          {ticket.codigo_correlativo}
                        </span>
                        <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-lg">
                          {ticket.categoria_nombre}
                        </span>
                        <StatusBadge status={ticket.estado} />
                        <UrgencyBadge urgency={ticket.urgencia} />
                        {Boolean(ticket.es_emergencia) && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-2xs animate-pulse">
                            🚨 EMERGENCIA / REGULARIZADO
                          </span>
                        )}
                        {ticket.numero_inventario && (
                          <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            💻 Bien: #{ticket.numero_inventario}
                          </span>
                        )}
                      </div>

                      <h3 className="font-bold text-slate-900 dark:text-white text-sm group-hover:text-unalm-700 dark:group-hover:text-emerald-400 transition-colors truncate">
                        {ticket.titulo}
                      </h3>

                      <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs text-slate-500 dark:text-slate-400 font-medium">
                        <div className="flex items-center space-x-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {new Date(ticket.fecha_apertura).toLocaleDateString('es-PE', {
                              timeZone: 'America/Lima',
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {ticket.ubicacion_oficina && (
                          <div className="flex items-center space-x-1">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            <span className="truncate max-w-xs">{ticket.ubicacion_oficina}</span>
                          </div>
                        )}

                        {ticket.tecnico_nombre && (
                          <div className="flex items-center space-x-1 text-unalm-700 font-bold flex-wrap">
                            <span>
                              {ticket.tecnicos_adicionales && ticket.tecnicos_adicionales.length > 0
                                ? `Especialistas: ${ticket.tecnico_nombre} (+ ${ticket.tecnicos_adicionales.map((a) => a.nombre_completo || a.nombres).join(', ')})`
                                : `Especialista: ${ticket.tecnico_nombre}`}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0 self-end md:self-center">
                      {ticket.estado === 'RESUELTO' && (!ticket.encuesta_puntuacion || ticket.encuesta_puntuacion === 0) && (
                        <button
                          type="button"
                          onClick={(e) => handleOpenSurvey(ticket, e)}
                          className="px-3 py-1.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-orange-500 text-slate-950 font-black text-xs rounded-xl shadow-sm shadow-amber-400/30 transition-all flex items-center space-x-1 cursor-pointer animate-pulse hover:animate-none"
                        >
                          <Star className="w-3.5 h-3.5 fill-slate-950" />
                          <span>Calificar</span>
                        </button>
                      )}

                      {isEligibleForReopen(ticket) && (
                        <button
                          type="button"
                          onClick={(e) => handleOpenReopenModal(ticket, e)}
                          className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs rounded-xl transition-colors flex items-center space-x-1 cursor-pointer"
                          title="Reabrir ticket dentro de los 5 días posteriores a la resolución"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reabrir</span>
                        </button>
                      )}

                      <span className="text-xs font-bold text-slate-400 group-hover:text-unalm-600 flex items-center space-x-1">
                        <span>Ver Detalle</span>
                        <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </span>
                    </div>
                  </div>
                );
              })}

              <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
                <PaginationControls
                  currentPage={myTicketsPage}
                  totalItems={filteredTickets.length}
                  itemsPerPage={myTicketsPerPage}
                  onPageChange={setMyTicketsPage}
                  itemLabel="requerimientos"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
         SECCIÓN 3: CALIFICACIONES PENDIENTES (Solicitante + Seguimiento Admin)
         ========================================================================= */}
      {showPendingSurveysSection && (
        <div className="space-y-5 pt-1 animate-soft-fade-up">
          {/* Header Banner Moderno */}
          <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 dark:from-amber-950/90 dark:via-slate-900 dark:to-orange-950/80 text-white shadow-lg border border-amber-300/40 dark:border-amber-800/70 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/20 text-[10.5px] font-black uppercase tracking-wider">
                <Star className="w-3.5 h-3.5 fill-amber-200 text-amber-200" />
                <span>{isSurveyAdmin ? 'Análisis & Seguimiento Global' : 'Evaluación de Calidad de Servicio'}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">
                {isSurveyAdmin ? 'Seguimiento de Calificaciones Pendientes' : 'Calificaciones Pendientes de Servicio'}
              </h2>
              <p className="text-xs text-amber-50/95 dark:text-amber-200/85 max-w-2xl leading-relaxed">
                {isSurveyAdmin
                  ? 'Identifica qué usuarios aún tienen atenciones resueltas sin calificar y envíales un recordatorio rápido por WhatsApp.'
                  : 'Tu opinión toma solo 10 segundos y ayuda a reconocer el trabajo de los especialistas que atendieron tus requerimientos.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isSurveyAdmin ? (
                <>
                  <div className="bg-black/20 backdrop-blur-xs border border-white/20 px-4 py-2.5 rounded-2xl text-center min-w-[96px]">
                    <span className="text-[9.5px] font-bold uppercase text-amber-100 block">Pendientes</span>
                    <span className="text-xl font-black tabular-nums">{allUnratedResolvedTickets.length}</span>
                  </div>
                  <div className="bg-black/20 backdrop-blur-xs border border-white/20 px-4 py-2.5 rounded-2xl text-center min-w-[96px]">
                    <span className="text-[9.5px] font-bold uppercase text-amber-100 block">Usuarios</span>
                    <span className="text-xl font-black tabular-nums">{uniquePendingSolicitants}</span>
                  </div>
                </>
              ) : (
                onNavigateTab && (
                  <button
                    onClick={() => onNavigateTab('my-tickets')}
                    className="px-4 py-2.5 bg-white/95 hover:bg-white text-amber-900 rounded-2xl text-xs font-extrabold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
                  >
                    <span>Ver Mis Solicitudes</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )
              )}
            </div>
          </div>

          {/* Vista ADMIN: Tabla detallada de quiénes faltan calificar */}
          {isSurveyAdmin && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xs overflow-hidden space-y-0">
              <div className="p-4 bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Usuarios con Tickets Resueltos Sin Calificar
                    </span>
                    {(adminSurveyPeriod !== 'ALL' || adminSurveySearch.trim()) && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 text-[10.5px] font-bold tabular-nums">
                        {allUnratedResolvedTickets.length} de {totalUnratedBase}
                      </span>
                    )}
                  </div>

                  <div className="relative w-full lg:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={adminSurveySearch}
                      onChange={(e) => {
                        setAdminSurveySearch(e.target.value);
                        setAdminSurveyPage(1);
                      }}
                      placeholder="Buscar solicitante, código, técnico..."
                      className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                {/* Filtros por periodo: Todos / Hoy / Semana / Mes / Rango */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    {([
                      { id: 'ALL', label: 'Todos' },
                      { id: 'TODAY', label: 'Hoy' },
                      { id: 'WEEK', label: 'Últ. 7 días' },
                      { id: 'MONTH', label: 'Este mes' },
                      { id: 'RANGE', label: 'Rango de fechas' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAdminSurveyPeriod(opt.id);
                          setAdminSurveyPage(1);
                        }}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          adminSurveyPeriod === opt.id
                            ? 'bg-amber-600 text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {adminSurveyPeriod === 'RANGE' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        <span>Desde</span>
                        <input
                          type="date"
                          value={adminSurveyFrom}
                          onChange={(e) => {
                            setAdminSurveyFrom(e.target.value);
                            setAdminSurveyPage(1);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        <span>Hasta</span>
                        <input
                          type="date"
                          value={adminSurveyTo}
                          onChange={(e) => {
                            setAdminSurveyTo(e.target.value);
                            setAdminSurveyPage(1);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </label>
                    </div>
                  )}

                  {(adminSurveyPeriod !== 'ALL' || adminSurveySearch.trim() || adminSurveyFrom || adminSurveyTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminSurveyPeriod('ALL');
                        setAdminSurveySearch('');
                        setAdminSurveyFrom('');
                        setAdminSurveyTo('');
                        setAdminSurveyPage(1);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 transition-colors cursor-pointer"
                    >
                      Limpiar filtros
                    </button>
                  )}
                </div>
              </div>

              {allUnratedResolvedTickets.length === 0 ? (
                <div className="p-10 text-center text-slate-500 dark:text-slate-400 text-xs space-y-1">
                  <p className="font-bold text-slate-700 dark:text-slate-200">
                    {totalUnratedBase === 0
                      ? 'No hay tickets resueltos pendientes de calificación.'
                      : 'Ningún ticket pendiente coincide con el filtro de fecha o búsqueda.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse min-w-[760px]">
                    <thead>
                      <tr className="bg-slate-100/70 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 font-extrabold uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-700">
                        <th className="py-3 px-4">CÓDIGO</th>
                        <th className="py-3 px-3">SOLICITANTE PENDIENTE</th>
                        <th className="py-3 px-3">ATENDIDO POR</th>
                        <th className="py-3 px-3">RESUELTO</th>
                        <th className="py-3 px-3 text-center">ANTIGÜEDAD</th>
                        <th className="py-3 px-4 text-right">RECORDATORIO</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {paginatedAdminSurveys.map((st) => {
                        const resDate = st.fecha_resolucion || st.actualizado_en;
                        const daysAgo = resDate ? Math.max(0, Math.floor((Date.now() - new Date(resDate).getTime()) / 86400000)) : 0;
                        return (
                          <tr key={st.id} className="hover:bg-amber-50/40 dark:hover:bg-slate-800/50 transition-colors">
                            <td className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onSelectTicketDetail(st.id, st.codigo_correlativo, st.estado)}
                                className="font-mono text-[11px] font-black text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-lg border border-amber-200 dark:border-amber-800 hover:underline cursor-pointer"
                              >
                                {st.codigo_correlativo}
                              </button>
                            </td>
                            <td className="py-3 px-3">
                              <p className="font-bold text-slate-900 dark:text-white">{st.solicitante_nombre}</p>
                              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate max-w-[230px]">
                                {st.solicitante_email || st.solicitante_dependencia || 'UNALM'}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-slate-700 dark:text-slate-200 font-semibold">
                              {st.tecnico_nombre || 'Sin asignar'}
                            </td>
                            <td className="py-3 px-3 text-slate-500 dark:text-slate-400 font-mono text-[11px] whitespace-nowrap">
                              {resDate ? new Date(resDate).toLocaleDateString('es-PE') : '—'}
                            </td>
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                                daysAgo >= 7
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                                  : daysAgo >= 3
                                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                              }`}>
                                {daysAgo === 0 ? 'Hoy' : `${daysAgo} d`}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {st.solicitante_telefono && (
                                  <WhatsAppButton
                                    phone={st.solicitante_telefono}
                                    label="Recordar"
                                    defaultMessage={`Hola ${st.solicitante_nombre}, le escribimos de la Mesa de Ayuda UNALM. Su ticket ${st.codigo_correlativo} ya fue resuelto; ¿podría ayudarnos calificándolo en el portal? ¡Muchas gracias!`}
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => onSelectTicketDetail(st.id, st.codigo_correlativo, st.estado)}
                                  className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] cursor-pointer"
                                >
                                  Ver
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

              <PaginationControls
                currentPage={adminSurveyPage}
                totalItems={allUnratedResolvedTickets.length}
                itemsPerPage={10}
                onPageChange={setAdminSurveyPage}
                itemLabel="pendientes de calificar"
              />
            </div>
          )}

          {/* Vista SOLICITANTE (o propias del Admin): Tarjetas atractivas para calificar */}
          {!isSurveyAdmin && (
            pendingSurveyTickets.length === 0 ? (
              <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 space-y-3">
                <div className="w-14 h-14 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <p className="font-extrabold text-slate-800 dark:text-white text-sm">¡Al día! No tienes solicitudes pendientes de calificación</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Todos tus requerimientos atendidos han sido calificados. Muchas gracias por contribuir a la mejora continua del servicio.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingSurveyTickets.map((st) => (
                  <div
                    key={st.id}
                    className="bg-white dark:bg-slate-900 p-5 rounded-3xl border-2 border-amber-200 dark:border-amber-800/80 hover:border-amber-400 dark:hover:border-amber-500 shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          {st.codigo_correlativo}
                        </span>
                        <span className="text-[11px] font-bold text-slate-400">
                          Resuelto el {st.fecha_resolucion ? new Date(st.fecha_resolucion).toLocaleDateString('es-PE') : 'Recientemente'}
                        </span>
                      </div>

                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                        {st.titulo}
                      </h3>

                      <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                        <p>
                          <strong className="text-slate-700 dark:text-slate-200">Categoría:</strong> {st.categoria_nombre}
                        </p>
                        <p>
                          <strong className="text-slate-700 dark:text-slate-200">Especialista:</strong>{' '}
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                            {st.tecnico_nombre || (st.modulo === 'SERVICIOS_GENERALES' ? 'Especialista Serv. Generales' : 'Especialista OTIC')}
                          </span>
                        </p>
                      </div>

                      {/* Vista previa motivadora de estrellas */}
                      <div className="flex items-center gap-1 pt-1">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star key={s} className="w-4 h-4 text-amber-400 fill-amber-400/30" />
                        ))}
                        <span className="text-[10.5px] font-semibold text-amber-700 dark:text-amber-400 ml-1.5">
                          ¡Cuéntanos cómo fue tu atención!
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectTicketDetail(st.id, st.codigo_correlativo, st.estado)}
                        className="text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Ver Detalle
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleOpenSurvey(st, e)}
                        className="px-4 py-2 bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-black text-xs rounded-xl shadow-md shadow-amber-500/25 transition-all flex items-center gap-1.5 cursor-pointer hover:scale-[1.03] active:scale-95"
                      >
                        <Star className="w-4 h-4 fill-slate-950" />
                        <span>Calificar Servicio Ahora</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}

      {/* =========================================================================
         MODAL: REGISTRAR NUEVO REQUERIMIENTO
         ========================================================================= */}
      {selectedCategory && (() => {
        const isSelectedSG = selectedCategory.modulo === 'SERVICIOS_GENERALES';
        const { gradient: selectedGradient } = getServiceIconStyle(selectedCategory.icono, isSelectedSG);
        const urgencyOptions: Array<{
          value: 'BAJA' | 'MEDIA' | 'ALTA' | 'CRITICA';
          label: string;
          desc: string;
          activeCls: string;
          dotCls: string;
        }> = [
          {
            value: 'BAJA',
            label: 'Baja',
            desc: 'Programable',
            activeCls: 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 text-sky-900 dark:text-sky-200 ring-2 ring-sky-400/40 shadow-sm',
            dotCls: 'bg-sky-500',
          },
          {
            value: 'MEDIA',
            label: 'Media',
            desc: 'Parcial',
            activeCls: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-400/40 shadow-sm',
            dotCls: 'bg-emerald-500',
          },
          {
            value: 'ALTA',
            label: 'Alta',
            desc: 'Urgente',
            activeCls: 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 text-amber-900 dark:text-amber-200 ring-2 ring-amber-400/40 shadow-sm',
            dotCls: 'bg-amber-500',
          },
          {
            value: 'CRITICA',
            label: 'Crítica',
            desc: 'Emergencia',
            activeCls: 'bg-rose-50 dark:bg-rose-950/50 border-rose-500 text-rose-900 dark:text-rose-200 ring-2 ring-rose-400/40 shadow-sm',
            dotCls: 'bg-rose-500',
          },
        ];

        return (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={selectedCategory.nombre}
          subtitle={isSelectedSG ? 'Servicios Generales e Infraestructura • Nuevo Ticket' : 'Tecnologías de la Información (OTIC) • Nuevo Ticket'}
          maxWidth="2xl"
          accentBarClassName={`bg-gradient-to-r ${selectedGradient}`}
          headerAccent={<ServiceIconAvatar icon={selectedCategory.icono} isSG={isSelectedSG} size="sm" />}
        >
          <form onSubmit={handleCreateTicket} className="space-y-4">
            {formError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl text-rose-800 dark:text-rose-300 text-xs font-bold flex items-center space-x-2 animate-soft-fade-up">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Barra superior de contexto */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center space-x-1.5 cursor-pointer py-1 px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Regresar al catálogo sin enviar"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver al Catálogo</span>
              </button>

              <span className="text-xs text-slate-500 font-medium">
                Solicitante:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {user?.nombres} {user?.apellidos}
                </strong>
              </span>
            </div>

            {/* Nivel de Urgencia: Selector visual colorido */}
            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                1. ¿Qué tan urgente es tu solicitud? *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {urgencyOptions.map((opt) => {
                  const isActive = urgencia === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setUrgencia(opt.value)}
                      className={`p-2.5 rounded-2xl border text-left transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                        isActive
                          ? opt.activeCls
                          : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${opt.dotCls} shrink-0`} />
                        <span className="text-xs font-extrabold">{opt.label}</span>
                      </div>
                      <span className="text-[10px] opacity-80 block mt-0.5 pl-4.5">
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Descripción Detallada */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50/50 to-slate-50/80 dark:from-emerald-950/20 dark:to-slate-900/60 border border-emerald-200/70 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  2. Describe brevemente tu requerimiento *
                </label>
                <span className="text-[10px] text-slate-400 font-mono">
                  {descripcion.length} car.
                </span>
              </div>
              <textarea
                ref={descriptionTextareaRef}
                autoFocus
                required
                rows={4}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Cuéntanos con claridad qué ocurre o qué necesitas (ej: oficina, equipo, mensaje de error)..."
                className="w-full p-3.5 border border-slate-300/90 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:outline-none font-medium text-slate-900 dark:text-white bg-white dark:bg-slate-900 placeholder-slate-400 dark:placeholder-slate-500 shadow-2xs transition-all"
              />
            </div>

            {/* Checkbox: ¿Es un equipo o bien de la institución? */}
            <div className="p-3.5 bg-sky-50/40 dark:bg-slate-900/50 border border-sky-200/70 dark:border-slate-800 rounded-2xl space-y-2.5 transition-all">
              <label className="flex items-center space-x-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={esEquipo}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setEsEquipo(checked);
                    if (!checked) setNumeroInventario('');
                  }}
                  className="w-4 h-4 rounded text-unalm-600 focus:ring-unalm-500 border-slate-300 dark:border-slate-700 cursor-pointer accent-unalm-600"
                />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center space-x-1.5">
                  <Laptop className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>¿Es un equipo o bien de la institución?</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal hidden sm:inline">(PC, Laptop, Impresora, etc.)</span>
                </span>
              </label>

              {esEquipo && (
                <div className="pt-2.5 border-t border-sky-200/60 dark:border-slate-700/80 animate-soft-fade-up">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-unalm-800 dark:text-emerald-400">
                      N° de Inventario / Códigos Patrimoniales *
                    </label>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                      Uno o varios separados por espacio o coma
                    </span>
                  </div>
                  <MultiInventoryInput
                    required={esEquipo}
                    value={numeroInventario}
                    onChange={setNumeroInventario}
                    accentColor="emerald"
                  />
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 block">
                    Si ingresa varios códigos separados por espacios o comas, el sistema los registrará como bienes independientes automáticamente.
                  </span>
                </div>
              )}
            </div>

            {/* Datos de Coordinación y Visita Técnica (Opcionales) */}
            <div className="p-3.5 bg-indigo-50/35 dark:bg-slate-900/50 border border-indigo-200/60 dark:border-slate-800 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-indigo-900 dark:text-indigo-300 uppercase tracking-wider flex items-center space-x-1.5">
                  <Phone className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>3. Coordinación de Visita Técnica</span>
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-full">
                  Opcional
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Contacto de Referencia (N° Celular)
                  </label>
                  <input
                    type="text"
                    value={contactoLocal}
                    onChange={(e) => setContactoLocal(e.target.value)}
                    placeholder="Ej: 998 877 665"
                    className="w-full px-3 py-2 border border-slate-300/90 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none font-medium text-slate-900 dark:text-white shadow-2xs placeholder-slate-400 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Horario disponible en oficina
                  </label>
                  <input
                    type="text"
                    value={horarioAcceso}
                    onChange={(e) => setHorarioAcceso(e.target.value)}
                    placeholder="Ej: Mañanas / Hoy desde las 2:00 PM"
                    className="w-full px-3 py-2 border border-slate-300/90 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-none font-medium text-slate-900 dark:text-white shadow-2xs placeholder-slate-400 transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Adjuntar Archivos o Evidencias */}
            <div className="p-3.5 bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 rounded-2xl space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  4. Adjuntar Evidencias o Fotos
                </label>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-full">
                  Opcional
                </span>
              </div>
              <FileUploader
                files={files}
                onFilesChange={setFiles}
                maxFiles={5}
                maxSizeBytes={25 * 1024 * 1024}
              />
            </div>

            {/* Submit Buttons */}
            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end space-x-2.5">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-all cursor-pointer active:scale-95"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`px-6 py-2.5 bg-gradient-to-r ${selectedGradient} hover:brightness-110 text-white text-xs font-extrabold rounded-xl shadow-md transition-all duration-150 flex items-center space-x-2 disabled:opacity-50 cursor-pointer active:scale-95`}
              >
                {submitting ? (
                  <span>Emitiendo Ticket...</span>
                ) : (
                  <>
                    <PlusCircle className="w-4 h-4" />
                    <span>Registrar Ticket</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
        );
      })()}

      {/* Success Notification Modal */}
      {isSuccessModalOpen && createdTicketInfo && (
        <TicketCreatedSuccessModal
          isOpen={isSuccessModalOpen}
          onClose={() => {
            setIsSuccessModalOpen(false);
            setCreatedTicketInfo(null);
          }}
          ticketData={createdTicketInfo}
          onViewTicket={(ticketId) => {
            setIsSuccessModalOpen(false);
            onSelectTicketDetail(ticketId, createdTicketInfo?.codigoCorrelativo, 'REPORTADO');
          }}
          onPrintServiceRequest={handlePrintServiceRequestFromCreated}
          onPrintWorkOrder={handlePrintWorkOrderFromCreated}
        />
      )}

      {/* Official SG Modals */}
      {serviceRequestModalTicket && (
        <ServiceRequestModal
          isOpen={Boolean(serviceRequestModalTicket)}
          onClose={() => setServiceRequestModalTicket(null)}
          ticket={serviceRequestModalTicket.ticket}
          previewImageUrl={serviceRequestModalTicket.previewImageUrl}
        />
      )}

      {workOrderModalTicket && (
        <WorkOrderModal
          isOpen={Boolean(workOrderModalTicket)}
          onClose={() => setWorkOrderModalTicket(null)}
          ticket={workOrderModalTicket}
        />
      )}

      {/* Satisfaction Survey Modal */}
      {surveyTicket && (
        <SatisfactionSurveyModal
          isOpen={isSurveyModalOpen}
          onClose={() => {
            setIsSurveyModalOpen(false);
            setSurveyTicket(null);
          }}
          ticketId={surveyTicket.id}
          ticketCodigo={surveyTicket.codigo_correlativo}
          tecnicoNombre={surveyTicket.tecnico_nombre || 'Especialista OTIC'}
          tecnicoFoto={surveyTicket.tecnico_foto}
          tecnicoPromedio={5.0}
          onSurveySubmitted={handleSurveySuccess}
        />
      )}

      {/* Technician Profile Modal */}
      {selectedTechForModal && (
        <TechnicianProfileModal
          isOpen={Boolean(selectedTechForModal)}
          onClose={() => setSelectedTechForModal(null)}
          technicianId={selectedTechForModal}
        />
      )}

      {/* Modal Obligatorio de Actualización de Celular, Anexo y Dependencia antes de crear Ticket */}
      <Modal
        isOpen={isRequireContactModalOpen}
        onClose={() => {
          setIsRequireContactModalOpen(false);
          setPendingCategoryForTicket(null);
        }}
        title="Datos de Contacto Requeridos"
        subtitle="Complete sus datos para brindar atención presencial y telefónica a su requerimiento"
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveRequiredContact} className="p-6 sm:p-7 space-y-5">
          <div className="p-4 sm:p-5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start space-x-3.5 text-xs sm:text-sm text-emerald-950 shadow-xs">
            <Phone className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-black text-emerald-950 text-sm sm:text-base mb-1">
                Datos de Comunicación Directa • Registro Obligatorio
              </p>
              <p className="text-xs sm:text-sm text-emerald-800 leading-relaxed font-medium">
                Estimado(a) usuario, para que el personal técnico de OTIC y Servicios Generales pueda comunicarse oportunamente con usted y acudir a su ambiente de trabajo, necesitamos sus datos de contacto. Se registrarán automáticamente en su perfil y en este ticket, por lo que en futuros requerimientos ya no se los volveremos a pedir.
              </p>
            </div>
          </div>

          {contactError && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs sm:text-sm text-rose-700 flex items-center space-x-3 font-semibold">
              <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
              <span>{contactError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs sm:text-sm font-bold text-slate-800">
                  Celular *
                </label>
                <span className="text-xs text-slate-500 font-medium">9 dígitos (MTC)</span>
              </div>
              <div className="relative">
                <input
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(handlePhoneInputChange(e.target.value))}
                  placeholder="Ej: 998 877 665"
                  maxLength={11}
                  className={`w-full px-4 py-2.5 pr-10 border rounded-2xl text-sm font-semibold focus:outline-none focus:ring-2 transition-all ${
                    contactPhone.trim().length === 0
                      ? 'border-slate-300 focus:ring-emerald-500'
                      : contactPhoneValidation.isValid
                      ? 'border-emerald-500 bg-emerald-50/20 text-emerald-900'
                      : 'border-rose-400 bg-rose-50/20 text-rose-900'
                  }`}
                />
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                  {contactPhone.trim().length > 0 && (
                    contactPhoneValidation.isValid ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-rose-500" />
                    )
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Número móvil donde se coordinará la atención técnica.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs sm:text-sm font-bold text-slate-800">
                  Anexo *
                </label>
                <span className="text-xs text-slate-500 font-medium">Central UNALM</span>
              </div>
              <input
                type="text"
                required
                value={contactAnexo}
                onChange={(e) => setContactAnexo(e.target.value)}
                placeholder="Ej: 234 o 'S/A' si no tiene"
                className="w-full px-4 py-2.5 border border-slate-300 rounded-2xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <p className="text-xs text-slate-500 mt-1">
                Si no cuenta con teléfono fijo en oficina, digite S/A.
              </p>
            </div>
          </div>

          {/* Dependencia Si falta o tiene #N/D */}
          {(!user?.facultadDependencia || user.facultadDependencia.trim() === '' || user.facultadDependencia.includes('#N/D')) && (
            <div className="pt-2">
              <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1">
                Ubicación de Centro de Labores / Dependencia *
              </label>
              <p className="text-xs sm:text-sm text-slate-600 mb-2">
                Ingrese su ubicación de centro de labores, dependencia, área o facultad en el recuadro interactivo:
              </p>
              <SearchableDependenciaSelect
                value={contactDependencia}
                onChange={(val) => {
                  setContactDependencia(val);
                  if (contactError) setContactError(null);
                }}
                label="Facultad o Dependencia UNALM"
                placeholder="Escriba su facultad, dirección, departamento o área..."
                required={true}
                theme="light"
              />
            </div>
          )}

          <div className="pt-5 flex items-center justify-end space-x-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setIsRequireContactModalOpen(false);
                setPendingCategoryForTicket(null);
              }}
              className="px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-2xl transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingContact}
              className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black rounded-2xl shadow-md shadow-emerald-700/20 transition-all flex items-center space-x-2.5 disabled:opacity-50 cursor-pointer"
            >
              {savingContact ? (
                <span>Guardando...</span>
              ) : (
                <>
                  <span>Guardar y Continuar con el Ticket</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Reapertura de Ticket por el Solicitante */}
      {reopeningTicket && (
        <Modal
          isOpen={Boolean(reopeningTicket)}
          onClose={() => {
            if (!submittingReopen) {
              setReopeningTicket(null);
              setMotivoReapertura('');
              setReopenError(null);
            }
          }}
          title="Reapertura del Ticket / Requerimiento"
          subtitle={`Ticket: ${reopeningTicket.codigo_correlativo} — ${reopeningTicket.titulo}`}
          maxWidth="md"
        >
          <form onSubmit={handleConfirmReopenSubmit} className="space-y-4">
            {reopenError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-bold flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{reopenError}</span>
              </div>
            )}

            <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-2xl text-xs text-rose-950 space-y-1">
              <div className="font-extrabold flex items-center space-x-1.5 text-rose-900">
                <RotateCcw className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Indique el Motivo de Reapertura</span>
              </div>
              <p className="text-[11px] text-rose-800 leading-relaxed">
                Por favor, describa con claridad la razón por la cual requiere reabrir este caso (por ejemplo: la falla continúa, el problema no quedó solucionado o fallaron las pruebas). Esta información se notificará al técnico y quedará registrada en la trazabilidad del ticket.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Motivo de la Reapertura *
              </label>
              <textarea
                required
                rows={4}
                value={motivoReapertura}
                onChange={(e) => setMotivoReapertura(e.target.value)}
                placeholder="Describa detalladamente el motivo de la reapertura (ej: El equipo sigue sin conexión a red tras el reinicio / Persiste la falla técnica reportada...)"
                className="w-full p-3 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none font-medium text-slate-900 placeholder-slate-400"
              />
              <span className="text-[10px] text-slate-400 mt-1 block">
                Mínimo 5 caracteres explicando la persistencia del requerimiento.
              </span>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={submittingReopen}
                onClick={() => {
                  setReopeningTicket(null);
                  setMotivoReapertura('');
                  setReopenError(null);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingReopen || !motivoReapertura.trim()}
                className="px-5 py-2 bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white text-xs font-extrabold rounded-xl shadow-md transition-all flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer"
              >
                {submittingReopen ? (
                  <span>Reaperturando...</span>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4" />
                    <span>Confirmar Reapertura</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};