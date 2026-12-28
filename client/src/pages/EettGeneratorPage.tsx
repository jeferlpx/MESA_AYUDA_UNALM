import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { EettAnexo02PrintModal, buildPublicVerifyUrl } from '../components/eett/EettAnexo02PrintModal';
import { EettCacheManagerTab, EettSpecRow } from '../components/eett/EettCacheManagerTab';
import { EettPlantillasTab } from '../components/eett/EettPlantillasTab';
import { EettDigitalSignPanel } from '../components/eett/EettDigitalSignPanel';
import { EettAccessControlPanel } from '../components/eett/EettAccessControlPanel';
import {
  Sparkles,
  FileCheck2,
  Database,
  Shield,
  Search,
  RefreshCw,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Printer,
  Send,
  Save,
  Eye,
  Clock,
  Activity,
  ToggleLeft,
  ToggleRight,
  Cpu,
  BookOpen,
  FileSignature,
  Play,
  QrCode,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';

const WORKFLOW_PHASES = [
  { step: 1, title: 'Requerimiento & IA', desc: 'Búsqueda + Plantilla' },
  { step: 2, title: 'Borrador Anexo 02', desc: 'Edición Puntos 1–8' },
  { step: 3, title: 'Revisión OTIC', desc: 'Control Técnico' },
  { step: 4, title: 'VALIDADO OTIC', desc: 'Aprobación Oficial' },
  { step: 5, title: 'V°B° Firma & QR', desc: 'Navegador o PDF' },
];

const BRAND_WORDS_REGEX = /\b(hp|hewlett|dell|lenovo|acer|asus|apple|macbook|cisco|mikrotik|epson|canon|brother|kyocera|samsung|lg|xiaomi)\b/i;

function computeSolicitudPhase(sol: any): number {
  if (!sol) return 1;
  if (sol.firma_digital_estado && sol.firma_digital_estado !== 'PENDIENTE' && sol.estado === 'VALIDADO_OTIC') {
    return 5;
  }
  if (sol.estado === 'VALIDADO_OTIC') return 4;
  if (sol.estado === 'EN_REVISION_OTIC' || sol.estado === 'OBSERVADO') return 3;
  if (sol.estado === 'BORRADOR') return 2;
  return 1;
}

interface EettConfigState {
  isAdmin: boolean;
  canGenerate: boolean;
  canValidate: boolean;
  canAccess: boolean;
  moduloActivo: boolean;
  permisoSolicitante: boolean;
  permisoValidadorOtic: boolean;
  cacheTtlMeses: number;
  geminiModelo?: string;
  apiKeyConfigured?: boolean;
  cronAutoRefresh?: boolean;
  cronHora?: string;
  cronUltimaEjecucion?: string;
  cronUltimoResumen?: string;
  jefaturaFirmante?: string;
  jefaturaCargo?: string;
  unidadOperativaDefecto?: string;
  poiPeiDefecto?: string;
}

const PRESET_QUERIES = [
  'Laptop Corporativa Core i7 16GB RAM 512GB SSD 15.6"',
  'Computadora de Escritorio Core i5 16GB RAM + Monitor 24"',
  'Switch Administrable Capa 2/3 de 48 Puertos Gigabit PoE+',
  'Impresora Multifuncional Láser Monocromática de Red',
  'Guantes para examen descartable de nitrilo caja por 100 unidades',
  'Cable Patch Cord Cat6A 3m Certificado + Conectores RJ45',
];

const DEFAULT_ANEXO_STATE = {
  modalidadCompra: 'CONTRATO_MENOR' as 'CONTRATO_MENOR' | 'PERU_COMPRAS' | 'MIXTO',
  plantillaId: null as number | null,
  unidadOperativa: '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
  codigoPoiPei: 'AOI00009600027',
  unidadMedida: 'Unidad',
  lugarEntrega:
    'Los bienes deben ser verificados en el Almacén Central de la UNALM (Av. la Universidad S/N Lima-Lima-La Molina) Referencia (frente al Huerto).',
  horarioEntrega:
    'El horario del Almacén Central de la UNALM, de Lunes a Viernes de 8:00 a.m. a 12:00 m y de 1:00 p.m. a 3:00 p.m.',
  requisitosProveedor:
    'Contar con Registro Nacional de Proveedores vigente.\nContar con RUC activo y habido.\nNo estar impedido para contratar con el Estado.\nPertenecer al rubro objeto de la contratación.',
  tiempoMinimoExperiencia: 'NO APLICA',
  requierePersonalEspecializado: 'NO APLICA',
  formaPagoConformidad:
    'El pago único después de cumplir con la entrega del bien, verificación y puesta en marcha del equipo (en caso de ser necesario), capacitación y conformidad respectiva del usuario.',
  totalPagos: 'Pago ÚNICO',
  condicionesAnexo: {
    otras_penalidades: 'NO APLICA',
    embalaje: 'Empaque original de fábrica debidamente sellado y rotulado.',
    transporte:
      'El proveedor será el único responsable del transporte de los bienes, debiendo garantizar que los mismos sean entregados en el Almacén Central en condiciones óptimas, sin daños y en estado nuevo.',
    acondicionamiento: 'NO APLICA',
    capacitacion: 'NO APLICA',
    visitas_muestras: 'NO APLICA',
    mantenimiento_preventivo: 'NO APLICA',
    soporte_tecnico: 'Soporte técnico ante fallas dentro del periodo de garantía comercial.',
    garantia: 'Garantía comercial mínima de 12 a 36 meses según naturaleza del bien.',
    seguros: 'No corresponde',
    jefatura_firmante: 'Ing. Jorge Luis Escobar Espinoza',
    jefatura_cargo: 'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
  },
};

export const EettGeneratorPage: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();

  const [config, setConfig] = useState<EettConfigState | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [activeTab, setActiveTab] = useState<'generator' | 'requests' | 'cache' | 'templates' | 'permissions'>(
    'generator'
  );

  // Plantillas & Base de Conocimiento
  const [plantillas, setPlantillas] = useState<any[]>([]);

  // Generator state
  const [promptQuery, setPromptQuery] = useState('');
  const [cantidad, setCantidad] = useState<number>(1);
  const [dependencia, setDependencia] = useState<string>(user?.facultadDependencia || 'OTIC - UNALM');
  const [finalidadInput, setFinalidadInput] = useState('');
  const [forzarRenovacion, setForzarRenovacion] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [anexoFields, setAnexoFields] = useState(DEFAULT_ANEXO_STATE);
  const [draft, setDraft] = useState<any | null>(null);
  const [savingSolicitud, setSavingSolicitud] = useState(false);

  // Requests / Validation / Digital Signature state
  const [solicitudes, setSolicitudes] = useState<any[]>([]);
  const [loadingSolicitudes, setLoadingSolicitudes] = useState(false);
  const [filterEstado, setFilterEstado] = useState('ALL');
  const [searchSol, setSearchSol] = useState('');
  const [selectedSol, setSelectedSol] = useState<any | null>(null);
  const [solForm, setSolForm] = useState<any | null>(null);
  const [validatingSol, setValidatingSol] = useState(false);
  const [showAdvancedAnexo, setShowAdvancedAnexo] = useState(true);

  // Print preview state
  const [printDocument, setPrintDocument] = useState<any | null>(null);

  // Cache state
  const [cacheItems, setCacheItems] = useState<any[]>([]);
  const [loadingCache, setLoadingCache] = useState(false);

  // Admin Permissions & Gemini Diagnostics & Institutional Defaults
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingApi, setTestingApi] = useState(false);
  const [apiDiagnostic, setApiDiagnostic] = useState<any | null>(null);
  const [runningBatch, setRunningBatch] = useState(false);
  const [adminDefaults, setAdminDefaults] = useState({
    jefaturaFirmante: '',
    jefaturaCargo: '',
    unidadOperativaDefecto: '',
    poiPeiDefecto: '',
  });

  const loadConfig = async () => {
    try {
      setLoadingConfig(true);
      const res = await api.getEettConfig();
      if (res.success && res.data) {
        setConfig(res.data);
        setAdminDefaults({
          jefaturaFirmante: res.data.jefaturaFirmante || 'Ing. Jorge Luis Escobar Espinoza',
          jefaturaCargo: res.data.jefaturaCargo || 'Jefe, Oficina de Tecnología de Información y Comunicaciones (OTIC)',
          unidadOperativaDefecto:
            res.data.unidadOperativaDefecto ||
            '01.100.05.00 OFICINA DE TECNOLOGÍA DE INFORMACIÓN Y COMUNICACIONES (OTIC)',
          poiPeiDefecto: res.data.poiPeiDefecto || 'AOI00009600027',
        });
        setAnexoFields((prev) => ({
          ...prev,
          unidadOperativa: res.data.unidadOperativaDefecto || prev.unidadOperativa,
          codigoPoiPei: res.data.poiPeiDefecto || prev.codigoPoiPei,
          condicionesAnexo: {
            ...prev.condicionesAnexo,
            jefatura_firmante: res.data.jefaturaFirmante || prev.condicionesAnexo.jefatura_firmante,
            jefatura_cargo: res.data.jefaturaCargo || prev.condicionesAnexo.jefatura_cargo,
          },
        }));
      }
    } catch (err) {
      console.error('Error cargando config EE.TT.:', err);
    } finally {
      setLoadingConfig(false);
    }
  };

  const loadPlantillas = async (all = false) => {
    try {
      const res = await api.getEettPlantillas(all);
      if (res.success) setPlantillas(res.data || []);
    } catch {
      // Silenciado si no hay acceso
    }
  };

  const loadSolicitudes = async () => {
    try {
      setLoadingSolicitudes(true);
      const res = await api.getEettSolicitudes({ estado: filterEstado, search: searchSol });
      if (res.success) setSolicitudes(res.data || []);
    } catch (err: any) {
      toast.error(err.message || 'Error al cargar bandeja de EE.TT.');
    } finally {
      setLoadingSolicitudes(false);
    }
  };

  const loadCache = async () => {
    try {
      setLoadingCache(true);
      const res = await api.getEettCache();
      if (res.success) setCacheItems(res.data || []);
    } catch (err: any) {
      toast.error(err.message || 'Error al cargar catálogo local');
    } finally {
      setLoadingCache(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  useEffect(() => {
    if (!config?.canAccess) return;
    loadPlantillas(config.isAdmin);
    if (activeTab === 'requests') loadSolicitudes();
    if (activeTab === 'cache') loadCache();
    if (activeTab === 'templates') loadPlantillas(config.isAdmin);
  }, [activeTab, filterEstado, config?.canAccess, config?.isAdmin]);

  const applyTemplateToGenerator = (tpl: any, switchTab = false) => {
    setAnexoFields((prev) => ({
      ...prev,
      modalidadCompra: tpl.tipo_contratacion || 'CONTRATO_MENOR',
      plantillaId: tpl.id,
      unidadOperativa: tpl.unidad_operativa || prev.unidadOperativa,
      codigoPoiPei: tpl.codigo_poi_pei || prev.codigoPoiPei,
      unidadMedida: tpl.unidad_medida || 'Unidad',
      lugarEntrega: tpl.lugar_entrega || prev.lugarEntrega,
      horarioEntrega: tpl.horario_entrega || prev.horarioEntrega,
      requisitosProveedor: tpl.requisitos_proveedor || prev.requisitosProveedor,
      tiempoMinimoExperiencia: tpl.tiempo_experiencia || 'NO APLICA',
      requierePersonalEspecializado: tpl.requiere_personal_especializado || 'NO APLICA',
      formaPagoConformidad: tpl.forma_pago || prev.formaPagoConformidad,
      totalPagos: tpl.total_pagos || 'Pago ÚNICO',
      condicionesAnexo: {
        ...prev.condicionesAnexo,
        ...(tpl.condiciones_complementarias || {}),
        jefatura_firmante: tpl.jefatura_firmante || prev.condicionesAnexo.jefatura_firmante,
        jefatura_cargo: tpl.jefatura_cargo || prev.condicionesAnexo.jefatura_cargo,
      },
    }));

    if (tpl.finalidad_publica_base && !finalidadInput) {
      setFinalidadInput(tpl.finalidad_publica_base);
    }

    if (Array.isArray(tpl.especificaciones_base) && tpl.especificaciones_base.length > 0 && !draft) {
      setDraft({
        nombre_equipo: tpl.denominacion_base || tpl.nombre,
        categoria_peru_compras: tpl.categoria || 'Plantilla Base OTIC',
        codigo_referencia: tpl.codigo,
        resumen_objeto: tpl.denominacion_base || tpl.nombre,
        finalidad_publica_sugerida: tpl.finalidad_publica_base || '',
        objetivo_contratacion_sugerido: tpl.objetivo_contratacion_base || '',
        especificaciones: [...tpl.especificaciones_base],
        garantia_condiciones: tpl.condiciones_complementarias?.garantia || '',
        entregables_y_pruebas: 'Guía de remisión, accesorios originales y certificado de garantía.',
        plazo_entrega_sugerido: tpl.plazo_entrega || '',
        observaciones_normativa: `Plantilla institucional aplicada: ${tpl.nombre}`,
        modelo_ia_usado: 'PLANTILLA_INTERNA_OTIC',
      });
    }

    toast.success(`Plantilla "${tpl.nombre}" aplicada al formulario Anexo N° 02`);
    if (switchTab) setActiveTab('generator');
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (promptQuery.trim().length < 3) {
      toast.error('Describa el equipo tecnológico o bien a adquirir (mínimo 3 caracteres).');
      return;
    }

    setGenerating(true);
    try {
      const res = await api.generateEettDraft({
        query: promptQuery.trim(),
        cantidad,
        dependencia,
        finalidadPublica: finalidadInput.trim() || undefined,
        modalidadCompra: anexoFields.modalidadCompra,
        plantillaId: anexoFields.plantillaId,
        forzarRenovacion,
      });

      if (res.success && res.data) {
        const d = res.data;
        setDraft(d);
        setAnexoFields((prev) => ({
          ...prev,
          modalidadCompra: d.modalidad_sugerida || prev.modalidadCompra,
          unidadMedida: d.unidad_medida_sugerida || prev.unidadMedida,
          condicionesAnexo: {
            ...prev.condicionesAnexo,
            garantia: d.garantia_condiciones || prev.condicionesAnexo.garantia,
            soporte_tecnico: d.soporte_tecnico_sugerido || prev.condicionesAnexo.soporte_tecnico,
            mantenimiento_preventivo:
              d.mantenimiento_preventivo_sugerido || prev.condicionesAnexo.mantenimiento_preventivo,
            capacitacion: d.capacitacion_sugerida || prev.condicionesAnexo.capacitacion,
          },
        }));
        toast.success(
          d.fromCache
            ? 'Especificaciones cargadas desde catálogo local vigente.'
            : `Especificaciones generadas por Gemini IA (${d.modelo_ia_usado}).`,
          'Anexo N° 02 Listo'
        );
      }
    } catch (err: any) {
      toast.error(err.message || 'No se pudo generar especificaciones con Gemini IA');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveSolicitud = async (enviarARevision: boolean) => {
    if (!draft) return;
    if (!draft.nombre_equipo?.trim() || !draft.resumen_objeto?.trim() || !draft.especificaciones?.length) {
      toast.error('Debe completar denominación, objeto de contratación y al menos una especificación.');
      return;
    }

    setSavingSolicitud(true);
    try {
      const res = await api.createEettSolicitud({
        cacheId: draft.cacheId || null,
        modalidadCompra: anexoFields.modalidadCompra,
        plantillaId: anexoFields.plantillaId,
        unidadOperativa: anexoFields.unidadOperativa,
        codigoPoiPei: anexoFields.codigoPoiPei,
        nombreEquipo: draft.nombre_equipo,
        cantidad,
        unidadMedida: anexoFields.unidadMedida,
        dependenciaSolicitante: dependencia,
        categoriaPeruCompras: draft.categoria_peru_compras,
        objetoContratacion: draft.resumen_objeto,
        finalidadPublica: draft.finalidad_publica_sugerida,
        objetivoContratacion: draft.objetivo_contratacion_sugerido || draft.resumen_objeto,
        especificaciones: draft.especificaciones,
        garantiaCondiciones: anexoFields.condicionesAnexo.garantia || draft.garantia_condiciones,
        entregablesYPruebas: draft.entregables_y_pruebas,
        plazoEntrega: draft.plazo_entrega_sugerido,
        lugarEntrega: anexoFields.lugarEntrega,
        horarioEntrega: anexoFields.horarioEntrega,
        requisitosProveedor: anexoFields.requisitosProveedor,
        tiempoMinimoExperiencia: anexoFields.tiempoMinimoExperiencia,
        requierePersonalEspecializado: anexoFields.requierePersonalEspecializado,
        formaPagoConformidad: anexoFields.formaPagoConformidad,
        totalPagos: anexoFields.totalPagos,
        observacionesContratacion: draft.observaciones_normativa,
        condicionesAnexo: anexoFields.condicionesAnexo,
        enviarARevision,
      });

      if (res.success) {
        toast.success(res.message || 'EE.TT. registrado correctamente');
        setActiveTab('requests');
        loadSolicitudes();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error guardando EE.TT.');
    } finally {
      setSavingSolicitud(false);
    }
  };

  const handleOpenSolicitudModal = (sol: any) => {
    setSelectedSol(sol);
    setSolForm({
      nombreEquipo: sol.nombre_equipo || '',
      cantidad: sol.cantidad || 1,
      unidadMedida: sol.unidad_medida || 'Unidad',
      dependenciaSolicitante: sol.dependencia_solicitante || '',
      modalidadCompra: sol.modalidad_compra || 'CONTRATO_MENOR',
      unidadOperativa: sol.unidad_operativa || '',
      codigoPoiPei: sol.codigo_poi_pei || '',
      categoriaPeruCompras: sol.categoria_peru_compras || '',
      objetoContratacion: sol.objeto_contratacion || '',
      finalidadPublica: sol.finalidad_publica || '',
      objetivoContratacion: sol.objetivo_contratacion || '',
      especificaciones: Array.isArray(sol.especificaciones) ? [...sol.especificaciones] : [],
      garantiaCondiciones: sol.garantia_condiciones || '',
      entregablesYPruebas: sol.entregables_y_pruebas || '',
      plazoEntrega: sol.plazo_entrega || '',
      lugarEntrega: sol.lugar_entrega || '',
      horarioEntrega: sol.horario_entrega || '',
      requisitosProveedor: sol.requisitos_proveedor || '',
      tiempoMinimoExperiencia: sol.tiempo_minimo_experiencia || 'NO APLICA',
      requierePersonalEspecializado: sol.requiere_personal_especializado || 'NO APLICA',
      formaPagoConformidad: sol.forma_pago_conformidad || '',
      totalPagos: sol.total_pagos || 'Pago ÚNICO',
      observacionValidador: sol.observacion_validador || '',
      condicionesAnexo: {
        ...(sol.condiciones_anexo || {}),
      },
    });
  };

  const handleValidateAction = async (targetEstado?: string) => {
    if (!selectedSol || !solForm) return;
    if (
      (targetEstado === 'OBSERVADO' || targetEstado === 'RECHAZADO') &&
      String(solForm.observacionValidador || '').trim().length < 5
    ) {
      toast.error('Ingrese una observación técnica detallada (mínimo 5 caracteres).');
      return;
    }

    setValidatingSol(true);
    try {
      const res = await api.updateEettSolicitud(selectedSol.id, {
        ...solForm,
        garantiaCondiciones: solForm.condicionesAnexo?.garantia || solForm.garantiaCondiciones,
        ...(targetEstado ? { estado: targetEstado } : {}),
      });
      if (res.success) {
        toast.success(res.message || 'Actualizado correctamente');
        setSelectedSol(null);
        loadSolicitudes();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al procesar validación');
    } finally {
      setValidatingSol(false);
    }
  };

  const handleDeleteSolicitud = async (sol: any) => {
    if (
      !window.confirm(
        `¿Eliminar definitivamente el registro ${sol.codigo_correlativo} (${sol.nombre_equipo}) de la base de datos?`
      )
    ) {
      return;
    }
    try {
      const res = await api.deleteEettSolicitud(sol.id);
      if (res.success) {
        toast.success(res.message);
        if (selectedSol?.id === sol.id) setSelectedSol(null);
        loadSolicitudes();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error eliminando registro');
    }
  };

  const handleToggleConfigField = async (patch: Record<string, any>) => {
    if (!config) return;
    setSavingConfig(true);
    try {
      const res = await api.updateEettConfig(patch);
      if (res.success && res.data) {
        setConfig((prev) => (prev ? { ...prev, ...res.data } : prev));
        await loadConfig();
        toast.success('Configuración actualizada en tiempo real.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al guardar configuración');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingApi(true);
    setApiDiagnostic(null);
    try {
      const res = await api.testEettGeminiConnection();
      setApiDiagnostic(res.data || { connected: res.success, message: res.message });
      if (res.success) toast.success(res.message, 'Gemini API Conectada');
      else toast.error(res.message || 'Fallo en conectividad Gemini', 'Diagnóstico API');
    } catch (err: any) {
      toast.error(err.message || 'Error ejecutando diagnóstico');
    } finally {
      setTestingApi(false);
    }
  };

  const handleRunAutoBatchAdmin = async () => {
    setRunningBatch(true);
    try {
      const res = await api.runEettAutoRefreshNow();
      if (res.success) {
        toast.success(res.message);
        await loadConfig();
      }
    } catch (err: any) {
      toast.error(err.message || 'Error ejecutando renovación automática');
    } finally {
      setRunningBatch(false);
    }
  };

  const handleLoadCacheItemToGenerator = (item: any) => {
    setDraft({
      fromCache: true,
      cacheId: item.id,
      actualizadoEn: item.actualizado_en,
      expiraEn: item.expira_en,
      nombre_equipo: item.nombre_equipo,
      categoria_peru_compras: item.categoria_peru_compras,
      codigo_referencia: item.codigo_referencia,
      resumen_objeto: item.resumen_objeto,
      finalidad_publica_sugerida: item.finalidad_publica_sugerida,
      objetivo_contratacion_sugerido: item.resumen_objeto,
      especificaciones: item.especificaciones || [],
      garantia_condiciones: item.garantia_condiciones,
      entregables_y_pruebas: item.entregables_y_pruebas,
      plazo_entrega_sugerido: item.plazo_entrega_sugerido,
      observaciones_normativa: item.observaciones_normativa,
      modelo_ia_usado: item.modelo_ia_usado,
    });
    setAnexoFields((prev) => ({
      ...prev,
      modalidadCompra:
        item.modalidad_compra === 'PERU_COMPRAS'
          ? 'PERU_COMPRAS'
          : item.modalidad_compra === 'CONTRATO_MENOR'
            ? 'CONTRATO_MENOR'
            : 'MIXTO',
      unidadMedida: item.unidad_medida || 'Unidad',
      condicionesAnexo: {
        ...prev.condicionesAnexo,
        garantia: item.garantia_condiciones || prev.condicionesAnexo.garantia,
      },
    }));
    setActiveTab('generator');
    toast.success(`Producto "${item.nombre_equipo}" cargado en el generador.`);
  };

  const getStatusPill = (estado: string) => {
    switch (estado) {
      case 'VALIDADO_OTIC':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>VALIDADO OTIC</span>
          </span>
        );
      case 'EN_REVISION_OTIC':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">
            <Clock className="w-3.5 h-3.5" />
            <span>EN REVISIÓN OTIC</span>
          </span>
        );
      case 'OBSERVADO':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>OBSERVADO</span>
          </span>
        );
      case 'RECHAZADO':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700">
            <XCircle className="w-3.5 h-3.5" />
            <span>RECHAZADO</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <span>BORRADOR</span>
          </span>
        );
    }
  };

  if (loadingConfig) {
    return (
      <div className="p-10 text-center text-sm text-slate-500 font-medium">
        Verificando permisos del Generador Inteligente de Especificaciones Técnicas...
      </div>
    );
  }

  if (!config?.canAccess) {
    return (
      <div className="max-w-xl mx-auto mt-12 p-8 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-center space-y-3 shadow-sm">
        <Shield className="w-12 h-12 mx-auto text-amber-500" />
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          Módulo en Etapa Controlada de Pruebas
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed">
          El <strong>Generador Inteligente de EE.TT. (Anexo N° 02 UNALM)</strong> se encuentra restringido temporalmente al Administrador General mientras concluyen las pruebas de homologación.
        </p>
      </div>
    );
  }

  const canEditSelected = config.isAdmin || config.canValidate || selectedSol?.estado !== 'VALIDADO_OTIC';

  const brandMatchesFound = draft
    ? [
        draft.nombre_equipo,
        draft.resumen_objeto,
        ...(draft.especificaciones || []).map((s: EettSpecRow) => `${s.parametro} ${s.requerimiento_minimo}`),
      ]
        .join(' ')
        .match(BRAND_WORDS_REGEX)
    : null;

  const qualityChecks = draft
    ? [
        { label: 'Objeto definido', ok: Boolean(draft.resumen_objeto?.trim()) },
        { label: `Parámetros (${draft.especificaciones?.length || 0})`, ok: (draft.especificaciones?.length || 0) >= 3 },
        {
          label: 'Garantía comercial',
          ok: Boolean((anexoFields.condicionesAnexo.garantia || draft.garantia_condiciones || '').trim()),
        },
        {
          label: 'Pluralidad sin marcas cerradas',
          ok: !brandMatchesFound,
        },
      ]
    : [];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Cabecera Institucional UNALM (Psicología del color: Verde institucional + Blanco de confianza) */}
      <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white p-6 rounded-3xl border border-emerald-200 dark:border-emerald-800 border-t-4 border-t-emerald-700 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 p-1.5 flex items-center justify-center shrink-0">
            <img src="./escudo-color.png" alt="UNALM" className="w-full h-full object-contain" />
          </div>
          <div className="space-y-1">
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[10.5px] font-extrabold">
                <Sparkles className="w-3 h-3" />
                <span>ANEXO N° 02 UNALM • LEY N° 32069 • IA &amp; BASE INTERNA</span>
              </span>
              {config.isAdmin && !config.permisoSolicitante && !config.permisoValidadorOtic && (
                <span className="px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded-full text-[10px] font-black">
                  SOLO ADMIN (FASE 1)
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              Generador Inteligente de Especificaciones Técnicas (EE.TT. / TDR)
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-3xl">
              Redacción asistida para Contratos Menores (Anexo N° 02 oficial UNALM) y Catálogos PERÚ COMPRAS, con PDF oficial descargable, código QR público sin login, catálogo personalizable y firma digital dual.
            </p>
          </div>
        </div>

        {/* Navegación por Pestañas */}
        <div className="flex flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 shrink-0">
          {(config.canGenerate || config.canValidate || config.isAdmin) && (
            <button
              onClick={() => setActiveTab('generator')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-all ${
                activeTab === 'generator'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generador</span>
            </button>
          )}
          <button
            onClick={() => setActiveTab('requests')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-all ${
              activeTab === 'requests'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Bandeja &amp; V°B°</span>
          </button>
          {(config.isAdmin || config.canValidate) && (
            <button
              onClick={() => setActiveTab('cache')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-all ${
                activeTab === 'cache'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Catálogo &amp; Caché</span>
            </button>
          )}
          <button
            onClick={() => setActiveTab('templates')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-all ${
              activeTab === 'templates'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Plantillas &amp; Base</span>
          </button>
          {config.isAdmin && (
            <button
              onClick={() => setActiveTab('permissions')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-all ${
                activeTab === 'permissions'
                  ? 'bg-sky-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Permisos &amp; Cron</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: GENERADOR IA + EDITOR ANEXO N° 02 UNALM */}
      {activeTab === 'generator' && (
        <div className="space-y-6">
          <form
            onSubmit={handleGenerate}
            className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-5"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-6">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1.5">
                  Bien, Equipo Tecnológico o Insumo a Requerir (*)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={promptQuery}
                    onChange={(e) => setPromptQuery(e.target.value)}
                    placeholder="Ej: Laptop Core i7 16GB RAM o Guantes descartables de nitrilo caja x 100"
                    className="w-full pl-10 pr-4 py-3 border border-slate-300 dark:border-slate-700 rounded-2xl text-sm bg-slate-50 dark:bg-slate-800 focus:ring-2 focus:ring-unalm-500 outline-none"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1.5">
                  Modalidad de Contratación
                </label>
                <select
                  value={anexoFields.modalidadCompra}
                  onChange={(e) =>
                    setAnexoFields({ ...anexoFields, modalidadCompra: e.target.value as any })
                  }
                  className="w-full py-3 px-3 border border-slate-300 dark:border-slate-700 rounded-2xl text-xs font-bold bg-slate-50 dark:bg-slate-800"
                >
                  <option value="CONTRATO_MENOR">Contrato Menor (Anexo N° 02 UNALM)</option>
                  <option value="PERU_COMPRAS">Catálogo PERÚ COMPRAS</option>
                  <option value="MIXTO">Mixto (Menor c/ Ref. Perú Compras)</option>
                </select>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1.5">
                  Plantilla / Base Interna OTIC
                </label>
                <select
                  value={anexoFields.plantillaId || ''}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    const found = plantillas.find((p) => p.id === id);
                    if (found) applyTemplateToGenerator(found, false);
                    else setAnexoFields({ ...anexoFields, plantillaId: null });
                  }}
                  className="w-full py-3 px-3 border border-slate-300 dark:border-slate-700 rounded-2xl text-xs font-bold bg-slate-50 dark:bg-slate-800"
                >
                  <option value="">-- Estándar Anexo N° 02 General --</option>
                  {plantillas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                  Cantidad
                </label>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={cantidad}
                  onChange={(e) => setCantidad(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-full py-2.5 px-3 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 font-bold text-center"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                  Unidad Medida
                </label>
                <input
                  type="text"
                  value={anexoFields.unidadMedida}
                  onChange={(e) => setAnexoFields({ ...anexoFields, unidadMedida: e.target.value })}
                  className="w-full py-2.5 px-3 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 font-bold"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                  Área Usuaria / Dependencia Solicitante
                </label>
                <input
                  type="text"
                  value={dependencia}
                  onChange={(e) => setDependencia(e.target.value)}
                  className="w-full py-2.5 px-3 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                  Finalidad de Uso (Opcional)
                </label>
                <input
                  type="text"
                  value={finalidadInput}
                  onChange={(e) => setFinalidadInput(e.target.value)}
                  placeholder="Ej: Para mantenimiento de equipos y laboratorio"
                  className="w-full py-2.5 px-3 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-bold text-slate-500">Sugerencias rápidas:</span>
              {PRESET_QUERIES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPromptQuery(preset)}
                  className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-unalm-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              {(config.isAdmin || config.canValidate) ? (
                <label className="inline-flex items-center space-x-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={forzarRenovacion}
                    onChange={(e) => setForzarRenovacion(e.target.checked)}
                    className="rounded border-slate-300 text-unalm-600"
                  />
                  <span>Forzar consulta en vivo a Gemini IA (omitir caché vigente)</span>
                </label>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Usa automáticamente el catálogo local vigente antes de consultar IA.
                </span>
              )}

              <button
                type="submit"
                disabled={generating}
                className="px-6 py-3 bg-gradient-to-r from-unalm-600 to-emerald-600 hover:from-unalm-700 hover:to-emerald-700 text-white rounded-2xl text-xs font-extrabold shadow-md flex items-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                {generating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Generando Anexo N° 02 con Gemini IA...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generar Especificaciones Técnicas (IA)</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* EDITOR ANEXO N° 02 COMPLETO */}
          {draft && (
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="flex items-center space-x-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        draft.fromCache
                          ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                      }`}
                    >
                      {draft.fromCache ? 'Catálogo Local Vigente' : 'Generado por IA en Vivo'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">Fuente: {draft.modelo_ia_usado}</span>
                  </div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-white mt-1">
                    Anexo N° 02 Editable — {draft.nombre_equipo}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setPrintDocument({
                      codigo_correlativo: 'BORRADOR-ANEXO02',
                      estado: 'BORRADOR',
                      modalidad_compra: anexoFields.modalidadCompra,
                      unidad_operativa: anexoFields.unidadOperativa,
                      codigo_poi_pei: anexoFields.codigoPoiPei,
                      nombre_equipo: draft.nombre_equipo,
                      cantidad,
                      unidad_medida: anexoFields.unidadMedida,
                      dependencia_solicitante: dependencia,
                      categoria_peru_compras: draft.categoria_peru_compras,
                      objeto_contratacion: draft.resumen_objeto,
                      finalidad_publica: draft.finalidad_publica_sugerida,
                      objetivo_contratacion: draft.objetivo_contratacion_sugerido,
                      especificaciones: draft.especificaciones,
                      garantia_condiciones: anexoFields.condicionesAnexo.garantia || draft.garantia_condiciones,
                      entregables_y_pruebas: draft.entregables_y_pruebas,
                      plazo_entrega: draft.plazo_entrega_sugerido,
                      lugar_entrega: anexoFields.lugarEntrega,
                      horario_entrega: anexoFields.horarioEntrega,
                      requisitos_proveedor: anexoFields.requisitosProveedor,
                      tiempo_minimo_experiencia: anexoFields.tiempoMinimoExperiencia,
                      requiere_personal_especializado: anexoFields.requierePersonalEspecializado,
                      forma_pago_conformidad: anexoFields.formaPagoConformidad,
                      total_pagos: anexoFields.totalPagos,
                      observaciones_contratacion: draft.observaciones_normativa,
                      condiciones_anexo: anexoFields.condicionesAnexo,
                      solicitante_nombre: `${user?.nombres || ''} ${user?.apellidos || ''}`.trim(),
                    })
                  }
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold flex items-center space-x-1.5 border border-slate-300 dark:border-slate-700 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Vista Previa Anexo N° 02 (QR / PDF)</span>
                </button>
              </div>

              {/* Monitor de Calidad Normativa en Vivo */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase mr-1">
                    Chequeo Normativo:
                  </span>
                  {qualityChecks.map((chk) => (
                    <span
                      key={chk.label}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        chk.ok
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                      }`}
                    >
                      {chk.ok ? '✓' : '⚠'} {chk.label}
                    </span>
                  ))}
                </div>
                {brandMatchesFound && (
                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    Detectada posible referencia de marca (&quot;{brandMatchesFound[0]}&quot;): asegure pluralidad (&quot;o equivalente&quot;).
                  </span>
                )}
              </div>

              {/* Puntos 1 y 2 del Anexo N° 02 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    1. Denominación del Bien / Objeto
                  </label>
                  <input
                    type="text"
                    value={draft.nombre_equipo}
                    onChange={(e) => setDraft({ ...draft, nombre_equipo: e.target.value })}
                    className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Referencia Normativa / Perú Compras
                  </label>
                  <input
                    type="text"
                    value={draft.categoria_peru_compras}
                    onChange={(e) => setDraft({ ...draft, categoria_peru_compras: e.target.value })}
                    className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    2. Unidad Operativa
                  </label>
                  <input
                    type="text"
                    value={anexoFields.unidadOperativa}
                    onChange={(e) => setAnexoFields({ ...anexoFields, unidadOperativa: e.target.value })}
                    className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Actividad del POI / Acción Estratégica PEI
                  </label>
                  <input
                    type="text"
                    value={anexoFields.codigoPoiPei}
                    onChange={(e) => setAnexoFields({ ...anexoFields, codigoPoiPei: e.target.value })}
                    className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Denominación de la Contratación
                  </label>
                  <textarea
                    rows={2}
                    value={draft.resumen_objeto}
                    onChange={(e) => setDraft({ ...draft, resumen_objeto: e.target.value })}
                    className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Finalidad Pública de la Contratación
                  </label>
                  <textarea
                    rows={2}
                    value={draft.finalidad_publica_sugerida}
                    onChange={(e) => setDraft({ ...draft, finalidad_publica_sugerida: e.target.value })}
                    className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Objetivo de la Contratación
                  </label>
                  <textarea
                    rows={2}
                    value={draft.objetivo_contratacion_sugerido || ''}
                    onChange={(e) => setDraft({ ...draft, objetivo_contratacion_sugerido: e.target.value })}
                    className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Punto 3: Tabla Editable de Parámetros Técnicos */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                    3. Características Técnicas Mínimas ({draft.especificaciones.length} filas)
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        especificaciones: [
                          ...draft.especificaciones,
                          { categoria: 'General', parametro: '', requerimiento_minimo: '', observacion_tecnica: '' },
                        ],
                      })
                    }
                    className="px-3 py-1.5 bg-unalm-50 dark:bg-emerald-950/50 text-unalm-700 dark:text-emerald-300 border border-unalm-200 dark:border-emerald-800 rounded-xl text-xs font-bold flex items-center space-x-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar Parámetro</span>
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-2xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700">
                        <th className="p-2.5 w-40">Categoría</th>
                        <th className="p-2.5 w-44">Parámetro</th>
                        <th className="p-2.5">Requerimiento Técnico Mínimo</th>
                        <th className="p-2.5 w-52">Criterio / Observación</th>
                        <th className="p-2.5 w-10 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {draft.especificaciones.map((row: EettSpecRow, idx: number) => (
                        <tr key={idx}>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={row.categoria}
                              onChange={(e) => {
                                const next = [...draft.especificaciones];
                                next[idx] = { ...next[idx], categoria: e.target.value };
                                setDraft({ ...draft, especificaciones: next });
                              }}
                              className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 font-bold"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={row.parametro}
                              onChange={(e) => {
                                const next = [...draft.especificaciones];
                                next[idx] = { ...next[idx], parametro: e.target.value };
                                setDraft({ ...draft, especificaciones: next });
                              }}
                              className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 font-semibold"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={row.requerimiento_minimo}
                              onChange={(e) => {
                                const next = [...draft.especificaciones];
                                next[idx] = { ...next[idx], requerimiento_minimo: e.target.value };
                                setDraft({ ...draft, especificaciones: next });
                              }}
                              className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={row.observacion_tecnica || ''}
                              onChange={(e) => {
                                const next = [...draft.especificaciones];
                                next[idx] = { ...next[idx], observacion_tecnica: e.target.value };
                                setDraft({ ...draft, especificaciones: next });
                              }}
                              className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  especificaciones: draft.especificaciones.filter((_: any, i: number) => i !== idx),
                                })
                              }
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Puntos 4, 5, 6 y Condiciones Complementarias (Punto 8) Colapsable */}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvancedAnexo((v) => !v)}
                  className="w-full p-4 flex items-center justify-between text-left cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
                >
                  <div>
                    <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                      Puntos 4 al 8 del Anexo N° 02 (Lugar, Plazo, Requisitos Proveedor, Forma de Pago y Garantía)
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Pre-llenado automáticamente según tu plantilla institucional • Haz clic para desplegar o contraer
                    </p>
                  </div>
                  {showAdvancedAnexo ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
                </button>
                {showAdvancedAnexo && (
                <div className="p-4 pt-0 grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      4. Lugar de Entrega
                    </label>
                    <input
                      type="text"
                      value={anexoFields.lugarEntrega}
                      onChange={(e) => setAnexoFields({ ...anexoFields, lugarEntrega: e.target.value })}
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      4. Plazo de Entrega
                    </label>
                    <input
                      type="text"
                      value={draft.plazo_entrega_sugerido}
                      onChange={(e) => setDraft({ ...draft, plazo_entrega_sugerido: e.target.value })}
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      8. Garantía Comercial
                    </label>
                    <textarea
                      rows={2}
                      value={anexoFields.condicionesAnexo.garantia}
                      onChange={(e) =>
                        setAnexoFields({
                          ...anexoFields,
                          condicionesAnexo: { ...anexoFields.condicionesAnexo, garantia: e.target.value },
                        })
                      }
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      8. Soporte Técnico / DOA
                    </label>
                    <textarea
                      rows={2}
                      value={anexoFields.condicionesAnexo.soporte_tecnico}
                      onChange={(e) =>
                        setAnexoFields({
                          ...anexoFields,
                          condicionesAnexo: { ...anexoFields.condicionesAnexo, soporte_tecnico: e.target.value },
                        })
                      }
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Entregables y Pruebas de Operatividad
                    </label>
                    <textarea
                      rows={2}
                      value={draft.entregables_y_pruebas}
                      onChange={(e) => setDraft({ ...draft, entregables_y_pruebas: e.target.value })}
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      6. Forma de Pago y Conformidad
                    </label>
                    <textarea
                      rows={2}
                      value={anexoFields.formaPagoConformidad}
                      onChange={(e) => setAnexoFields({ ...anexoFields, formaPagoConformidad: e.target.value })}
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={savingSolicitud}
                  onClick={() => handleSaveSolicitud(false)}
                  className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar como Borrador</span>
                </button>
                <button
                  type="button"
                  disabled={savingSolicitud}
                  onClick={() => handleSaveSolicitud(true)}
                  className="px-6 py-2.5 bg-unalm-600 hover:bg-unalm-700 text-white rounded-xl text-xs font-extrabold shadow-md flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{savingSolicitud ? 'Enviando...' : 'Enviar a Revisión OTIC'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BANDEJA, VALIDACIÓN Y FIRMA DIGITAL V°B° */}
      {activeTab === 'requests' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {['ALL', 'BORRADOR', 'EN_REVISION_OTIC', 'OBSERVADO', 'VALIDADO_OTIC', 'RECHAZADO'].map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterEstado(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    filterEstado === st
                      ? 'bg-unalm-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {st === 'ALL' ? 'Todos' : st.replace(/_/g, ' ')}
                </button>
              ))}
            </div>

            <div className="flex items-center space-x-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchSol}
                  onChange={(e) => setSearchSol(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadSolicitudes()}
                  placeholder="Buscar código o equipo..."
                  className="pl-8 pr-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                />
              </div>
              <button
                onClick={loadSolicitudes}
                className="p-2 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                title="Actualizar"
              >
                <RefreshCw className={`w-4 h-4 ${loadingSolicitudes ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-4">CÓDIGO</th>
                  <th className="py-3 px-4">BIEN / MODALIDAD</th>
                  <th className="py-3 px-4 text-center">CANT.</th>
                  <th className="py-3 px-4">SOLICITANTE &amp; ÁREA</th>
                  <th className="py-3 px-4">ESTADO &amp; FIRMA DIGITAL</th>
                  <th className="py-3 px-4 text-right">ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loadingSolicitudes ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Cargando solicitudes EE.TT...
                    </td>
                  </tr>
                ) : solicitudes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No hay registros para el filtro seleccionado.
                    </td>
                  </tr>
                ) : (
                  solicitudes.map((sol) => (
                    <tr key={sol.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-4 font-mono font-bold text-unalm-700 dark:text-emerald-400 whitespace-nowrap">
                        {sol.codigo_correlativo}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900 dark:text-white">{sol.nombre_equipo}</p>
                        <p className="text-[10px] text-slate-500">
                          {sol.modalidad_compra === 'PERU_COMPRAS' ? 'Perú Compras' : sol.modalidad_compra === 'MIXTO' ? 'Mixto' : 'Contrato Menor'} • {sol.categoria_peru_compras}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-center font-extrabold">
                        {sol.cantidad} <span className="text-[10px] font-normal text-slate-400">{sol.unidad_medida}</span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{sol.solicitante_nombre}</p>
                        <p className="text-[10px] text-slate-500">{sol.dependencia_solicitante}</p>
                      </td>
                      <td className="py-3 px-4 space-y-1 whitespace-nowrap">
                        <div className="flex items-center space-x-1.5">
                          {getStatusPill(sol.estado)}
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            Fase {computeSolicitudPhase(sol)}/5
                          </span>
                        </div>
                        {sol.firma_digital_estado && sol.firma_digital_estado !== 'PENDIENTE' ? (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">
                            <FileSignature className="w-3 h-3" />
                            <span>{sol.firma_digital_estado.replace(/_/g, ' ')}</span>
                          </span>
                        ) : (
                          <span className="block text-[10px] text-slate-400">Sin firma digital</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleOpenSolicitudModal(sol)}
                          className="px-2.5 py-1 bg-unalm-50 dark:bg-emerald-950/50 text-unalm-700 dark:text-emerald-300 border border-unalm-200 dark:border-emerald-800 rounded-lg font-bold text-[11px] inline-flex items-center space-x-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{config.canValidate ? 'Revisar / V°B°' : 'Ver / Editar'}</span>
                        </button>
                        <button
                          onClick={() => setPrintDocument(sol)}
                          className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-[11px] inline-flex items-center space-x-1 cursor-pointer"
                          title="Abrir Formato Oficial Anexo N° 02 (QR / PDF)"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Anexo 02</span>
                        </button>
                        <a
                          href={buildPublicVerifyUrl(sol)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg font-bold text-[11px] inline-flex items-center space-x-1"
                          title="Abrir Página Pública de Verificación Check QR (sin login)"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR</span>
                        </a>
                        {config.isAdmin && (
                          <button
                            onClick={() => handleDeleteSolicitud(sol)}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                            title="Eliminar definitivamente (Admin)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CATÁLOGO Y CACHÉ PERSONALIZABLE */}
      {activeTab === 'cache' && (
        <EettCacheManagerTab
          items={cacheItems}
          loading={loadingCache}
          isAdmin={config.isAdmin}
          cacheTtlMeses={config.cacheTtlMeses}
          onRefreshList={loadCache}
          onLoadToGenerator={handleLoadCacheItemToGenerator}
        />
      )}

      {/* TAB 4: BASE DE CONOCIMIENTO Y PLANTILLAS PARAMETRIZABLES */}
      {activeTab === 'templates' && (
        <EettPlantillasTab
          plantillas={plantillas}
          isAdmin={config.isAdmin}
          onRefresh={() => loadPlantillas(config.isAdmin)}
          onApplyTemplate={(tpl) => applyTemplateToGenerator(tpl, true)}
        />
      )}

      {/* TAB 5: CONTROL ADMIN, PERMISOS POR ROL/PERSONA, CRON NOCTURNO Y PARÁMETROS INSTITUCIONALES */}
      {activeTab === 'permissions' && config.isAdmin && (
        <div className="space-y-6">
          <EettAccessControlPanel
            moduloActivo={config.moduloActivo}
            onToggleModuloActivo={() => handleToggleConfigField({ moduloActivo: !config.moduloActivo })}
            savingGlobal={savingConfig}
            onAccessUpdated={loadConfig}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Cron Nocturno Automático */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center space-x-2">
                  <Shield className="w-4 h-4 text-indigo-600" />
                  <span>Renovación Automática Nocturna de Caché IA</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Programa la renovación nocturna automática de catálogo en tiempo real sin modificar productos curados manualmente.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <span className="text-xs font-black text-indigo-950 dark:text-indigo-200 block">
                      Tarea Programada Nocturna de Renovación IA
                    </span>
                    <span className="text-[11px] text-indigo-700 dark:text-indigo-300">
                      Renueva automáticamente productos frecuentes 15 días antes de vencer (sin tocar ítems curados manualmente).
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => handleToggleConfigField({ cronAutoRefresh: !config.cronAutoRefresh })}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center space-x-1.5 cursor-pointer shrink-0 ${
                      config.cronAutoRefresh ? 'bg-indigo-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700'
                    }`}
                  >
                    {config.cronAutoRefresh ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                    <span>{config.cronAutoRefresh ? 'Automático ON' : 'Manual / OFF'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Hora Nocturna (Lima)
                    </label>
                    <input
                      type="time"
                      value={config.cronHora || '02:00'}
                      onChange={(e) => handleToggleConfigField({ cronHora: e.target.value })}
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Vigencia de Caché
                    </label>
                    <select
                      value={config.cacheTtlMeses}
                      disabled={savingConfig}
                      onChange={(e) => handleToggleConfigField({ cacheTtlMeses: Number(e.target.value) })}
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold bg-white dark:bg-slate-800"
                    >
                      <option value={3}>Cada 3 meses</option>
                      <option value={6}>Cada 6 meses (Recomendado)</option>
                      <option value={12}>Cada 12 meses (1 Año)</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300">
                    {config.cronUltimoResumen || 'Aún no se ha ejecutado el lote nocturno.'}
                  </span>
                  <button
                    type="button"
                    disabled={runningBatch}
                    onClick={handleRunAutoBatchAdmin}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3 h-3" />
                    <span>{runningBatch ? 'Ejecutando...' : 'Ejecutar Ahora (Manual)'}</span>
                  </button>
                </div>
              </div>
            </div>

          {/* Parámetros Anexo N° 02 + Diagnóstico Gemini */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Parámetros Institucionales por Defecto — Anexo N° 02 UNALM
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Jefatura Firmante (Pie de Documento)
                  </label>
                  <input
                    type="text"
                    value={adminDefaults.jefaturaFirmante}
                    onChange={(e) => setAdminDefaults({ ...adminDefaults, jefaturaFirmante: e.target.value })}
                    className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Cargo de Jefatura
                  </label>
                  <input
                    type="text"
                    value={adminDefaults.jefaturaCargo}
                    onChange={(e) => setAdminDefaults({ ...adminDefaults, jefaturaCargo: e.target.value })}
                    className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Unidad Operativa por Defecto
                  </label>
                  <input
                    type="text"
                    value={adminDefaults.unidadOperativaDefecto}
                    onChange={(e) => setAdminDefaults({ ...adminDefaults, unidadOperativaDefecto: e.target.value })}
                    className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Actividad POI / PEI por Defecto
                  </label>
                  <input
                    type="text"
                    value={adminDefaults.poiPeiDefecto}
                    onChange={(e) => setAdminDefaults({ ...adminDefaults, poiPeiDefecto: e.target.value })}
                    className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => handleToggleConfigField(adminDefaults)}
                  className="px-4 py-2 bg-unalm-600 hover:bg-unalm-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Guardar Datos Institucionales</span>
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center space-x-2">
                <Cpu className="w-4 h-4 text-emerald-600" />
                <span>Seguridad API Key &amp; Diagnóstico Gemini</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center space-x-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      config.apiKeyConfigured ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                    }`}
                  />
                  <span className="text-xs font-bold">
                    {config.apiKeyConfigured ? 'GEMINI_API_KEY activa en .env' : 'Sin API Key'}
                  </span>
                </div>
                <select
                  value={config.geminiModelo || 'auto'}
                  onChange={(e) => handleToggleConfigField({ geminiModelo: e.target.value })}
                  className="p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold bg-white dark:bg-slate-800"
                >
                  <option value="auto">Cascada automática (Recomendado)</option>
                  <option value="gemini-flash-lite-latest">Gemini Flash Lite Latest</option>
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite</option>
                  <option value="gemini-flash-latest">Gemini Flash Latest</option>
                  <option value="gemini-3.8-flash">Gemini 3.8 Flash</option>
                </select>
              </div>

              <button
                type="button"
                disabled={testingApi}
                onClick={handleTestConnection}
                className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-2xl text-xs font-extrabold flex items-center justify-center space-x-2 cursor-pointer"
              >
                <Activity className={`w-4 h-4 ${testingApi ? 'animate-spin' : ''}`} />
                <span>{testingApi ? 'Probando conectividad...' : 'Probar Conexión con Gemini API Ahora'}</span>
              </button>

              {apiDiagnostic && (
                <div
                  className={`p-3 rounded-2xl border text-xs ${
                    apiDiagnostic.connected
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <p className="font-extrabold">{apiDiagnostic.message}</p>
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* MODAL DE REVISIÓN, EDICIÓN TOTAL ANEXO N° 02 Y FIRMA DIGITAL V°B° */}
      {selectedSol && solForm && (
        <Modal
          isOpen={!!selectedSol}
          onClose={() => !validatingSol && setSelectedSol(null)}
          title={`EE.TT. ${selectedSol.codigo_correlativo}: ${selectedSol.nombre_equipo}`}
          maxWidth="3xl"
        >
          <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  Solicitante: {selectedSol.solicitante_nombre} ({selectedSol.dependencia_solicitante})
                </p>
                <p className="text-[11px] text-slate-500">
                  QR: <span className="font-mono">{selectedSol.codigo_verificacion_qr}</span> • POI/PEI: {solForm.codigoPoiPei}
                </p>
              </div>
              <div className="flex items-center space-x-2">
                {getStatusPill(selectedSol.estado)}
                <button
                  type="button"
                  onClick={() => setPrintDocument({ ...selectedSol, ...solForm })}
                  className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-white rounded-xl text-[11px] font-bold inline-flex items-center space-x-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>PDF Anexo 02</span>
                </button>
              </div>
            </div>

            {/* Progreso de Fases de este documento */}
            <div className="grid grid-cols-5 gap-1.5 p-2.5 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 text-[10px]">
              {WORKFLOW_PHASES.map((phase) => {
                const cur = computeSolicitudPhase(selectedSol);
                const ok = cur >= phase.step;
                return (
                  <div key={phase.step} className="flex items-center space-x-1.5">
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center font-black shrink-0 ${
                        ok ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                      }`}
                    >
                      {ok ? '✓' : phase.step}
                    </span>
                    <span className={`font-bold truncate ${ok ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`}>
                      {phase.title}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Edición completa Puntos 1–6 para Admin / Validador */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-bold mb-1">Denominación del Bien</label>
                <input
                  type="text"
                  disabled={!canEditSelected}
                  value={solForm.nombreEquipo}
                  onChange={(e) => setSolForm({ ...solForm, nombreEquipo: e.target.value })}
                  className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Cant.</label>
                  <input
                    type="number"
                    min={1}
                    disabled={!canEditSelected}
                    value={solForm.cantidad}
                    onChange={(e) => setSolForm({ ...solForm, cantidad: Number(e.target.value) || 1 })}
                    className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Unidad</label>
                  <input
                    type="text"
                    disabled={!canEditSelected}
                    value={solForm.unidadMedida}
                    onChange={(e) => setSolForm({ ...solForm, unidadMedida: e.target.value })}
                    className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold mb-1">Denominación / Objeto de Contratación</label>
                <textarea
                  rows={2}
                  disabled={!canEditSelected}
                  value={solForm.objetoContratacion}
                  onChange={(e) => setSolForm({ ...solForm, objetoContratacion: e.target.value })}
                  className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Unidad Operativa / POI</label>
                <input
                  type="text"
                  disabled={!canEditSelected}
                  value={solForm.codigoPoiPei}
                  onChange={(e) => setSolForm({ ...solForm, codigoPoiPei: e.target.value })}
                  className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 font-mono"
                />
              </div>
            </div>

            {/* Tabla de especificaciones */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Especificaciones Técnicas ({solForm.especificaciones.length} filas)
                </span>
                {canEditSelected && (
                  <button
                    type="button"
                    onClick={() =>
                      setSolForm({
                        ...solForm,
                        especificaciones: [
                          ...solForm.especificaciones,
                          { categoria: 'General', parametro: '', requerimiento_minimo: '', observacion_tecnica: '' },
                        ],
                      })
                    }
                    className="text-[11px] font-bold text-unalm-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    + Añadir fila
                  </button>
                )}
              </div>
              <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                {solForm.especificaciones.map((row: EettSpecRow, idx: number) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 p-2 text-xs items-center">
                    <input
                      type="text"
                      disabled={!canEditSelected}
                      value={row.categoria}
                      onChange={(e) => {
                        const next = [...solForm.especificaciones];
                        next[idx] = { ...next[idx], categoria: e.target.value };
                        setSolForm({ ...solForm, especificaciones: next });
                      }}
                      className="sm:col-span-3 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-bold"
                    />
                    <input
                      type="text"
                      disabled={!canEditSelected}
                      value={row.parametro}
                      onChange={(e) => {
                        const next = [...solForm.especificaciones];
                        next[idx] = { ...next[idx], parametro: e.target.value };
                        setSolForm({ ...solForm, especificaciones: next });
                      }}
                      className="sm:col-span-3 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-semibold"
                    />
                    <input
                      type="text"
                      disabled={!canEditSelected}
                      value={row.requerimiento_minimo}
                      onChange={(e) => {
                        const next = [...solForm.especificaciones];
                        next[idx] = { ...next[idx], requerimiento_minimo: e.target.value };
                        setSolForm({ ...solForm, especificaciones: next });
                      }}
                      className="sm:col-span-5 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800"
                    />
                    {canEditSelected && (
                      <button
                        type="button"
                        onClick={() =>
                          setSolForm({
                            ...solForm,
                            especificaciones: solForm.especificaciones.filter((_: any, i: number) => i !== idx),
                          })
                        }
                        className="sm:col-span-1 text-rose-500 flex justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Garantía y Soporte (Punto 8)</label>
                <textarea
                  rows={2}
                  disabled={!canEditSelected}
                  value={solForm.condicionesAnexo?.garantia || solForm.garantiaCondiciones}
                  onChange={(e) =>
                    setSolForm({
                      ...solForm,
                      garantiaCondiciones: e.target.value,
                      condicionesAnexo: { ...solForm.condicionesAnexo, garantia: e.target.value },
                    })
                  }
                  className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Plazo y Lugar de Entrega (Punto 4)</label>
                <textarea
                  rows={2}
                  disabled={!canEditSelected}
                  value={solForm.plazoEntrega}
                  onChange={(e) => setSolForm({ ...solForm, plazoEntrega: e.target.value })}
                  className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            {/* PANEL DUAL DE FIRMA DIGITAL: DESDE NAVEGADOR O SUBIR PDF FIRMADO */}
            {(config.isAdmin || config.canValidate) && (
              <EettDigitalSignPanel
                solicitud={selectedSol}
                defaultSignerName={`${user?.nombres || ''} ${user?.apellidos || ''}`.trim()}
                defaultSignerCargo={user?.cargo || 'Especialista Técnico OTIC'}
                onOpenPrintModal={() => setPrintDocument({ ...selectedSol, ...solForm })}
                onSignedSuccess={(updatedSol) => {
                  setSelectedSol(updatedSol);
                  loadSolicitudes();
                }}
              />
            )}

            {/* Dictamen Validador OTIC */}
            {config.canValidate ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Observación Técnica / Dictamen del Validador OTIC
                </label>
                <textarea
                  rows={2}
                  value={solForm.observacionValidador}
                  onChange={(e) => setSolForm({ ...solForm, observacionValidador: e.target.value })}
                  placeholder="Requerido si observa o rechaza..."
                  className="w-full p-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800"
                />
              </div>
            ) : (
              selectedSol.observacion_validador && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs">
                  <strong className="block text-amber-900 dark:text-amber-300">Nota del Validador OTIC:</strong>
                  <p className="text-amber-800 dark:text-amber-200">{selectedSol.observacion_validador}</p>
                </div>
              )
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div>
                {config.isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDeleteSolicitud(selectedSol)}
                    className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar Registro</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {config.canValidate ? (
                  <>
                    {selectedSol.estado === 'VALIDADO_OTIC' && (
                      <>
                        <button
                          type="button"
                          disabled={validatingSol}
                          onClick={() => handleValidateAction('BORRADOR')}
                          className="px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                          title="Quitar validación y devolver a Borrador"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Devolver a Borrador</span>
                        </button>
                        <button
                          type="button"
                          disabled={validatingSol}
                          onClick={() => handleValidateAction('EN_REVISION_OTIC')}
                          className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                          title="Quitar sello VALIDADO_OTIC y retroceder a Revisión OTIC"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Quitar Validado OTIC</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={validatingSol}
                      onClick={() => handleValidateAction('OBSERVADO')}
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      Observar
                    </button>
                    <button
                      type="button"
                      disabled={validatingSol}
                      onClick={() => handleValidateAction()}
                      className="px-3.5 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Guardar Cambios
                    </button>
                    {selectedSol.estado !== 'VALIDADO_OTIC' && (
                      <button
                        type="button"
                        disabled={validatingSol}
                        onClick={() => handleValidateAction('VALIDADO_OTIC')}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold shadow-md flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Aprobar VALIDADO_OTIC</span>
                      </button>
                    )}
                  </>
                ) : (
                  selectedSol.estado !== 'VALIDADO_OTIC' && (
                    <button
                      type="button"
                      disabled={validatingSol}
                      onClick={() => handleValidateAction('EN_REVISION_OTIC')}
                      className="px-4 py-2 bg-unalm-600 hover:bg-unalm-700 text-white rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      Guardar y Enviar a Revisión OTIC
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL OFICIAL ANEXO N° 02 CON QR Y PDF */}
      {printDocument && (
        <EettAnexo02PrintModal
          doc={printDocument}
          fallbackJefatura={config.jefaturaFirmante}
          fallbackCargo={config.jefaturaCargo}
          onClose={() => setPrintDocument(null)}
        />
      )}
    </div>
  );
};
