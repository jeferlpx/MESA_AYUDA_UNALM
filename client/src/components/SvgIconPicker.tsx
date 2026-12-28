import React, { useEffect, useRef, useState } from 'react';
import {
  Wifi,
  Router,
  Radio,
  Network,
  Cable,
  Share2,
  Globe,
  Globe2,
  Code,
  Terminal,
  FileCode,
  Database,
  Layers,
  Bug,
  GitBranch,
  GraduationCap,
  AppWindow,
  Server,
  Wrench,
  Monitor,
  Laptop,
  Printer,
  HardDrive,
  Headphones,
  Mouse,
  Mail,
  KeyRound,
  FileCheck,
  Lock,
  Smartphone,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Settings,
  HelpCircle,
  Building2,
  Zap,
  Droplets,
  Fan,
  Trees,
  Flower2,
  Trash2,
  Truck,
  Hammer,
  PaintBucket,
  Search,
  FolderLock,
  FileText,
  Camera,
  Cpu,
  Cloud,
  Bot,
  Video,
  Mic,
  Activity,
  FileSpreadsheet,
  ClipboardCheck,
  Lightbulb,
  Car,
  Package,
  Fingerprint,
  ScanLine,
  Workflow,
  BarChart3,
  LifeBuoy,
  PhoneCall,
  Users,
  CalendarClock,
  Upload,
  Loader2,
  Trash,
  Image as ImageIcon,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../services/api';

export interface SvgIconItem {
  id: string;
  name: string;
  category:
    | 'Redes y Conectividad'
    | 'Desarrollo Web y Sistemas'
    | 'Soporte Técnico a Usuarios'
    | 'Servicios Generales e Infraestructura'
    | 'Seguridad & Accesos';
  tags: string[];
  component: React.ComponentType<{ className?: string }>;
  gradient: string;
  accentHex: string;
}

export interface BannerGradientPreset {
  id: string;
  name: string;
  className: string;
}

export const CATALOG_BANNER_GRADIENTS: BannerGradientPreset[] = [
  {
    id: 'unalm-modern',
    name: 'UNALM Verde & Esmeralda',
    className: 'bg-gradient-to-r from-[#00522b] via-[#047857] to-[#0f766e]',
  },
  {
    id: 'ocean-tech',
    name: 'Azul Tecnológico',
    className: 'bg-gradient-to-r from-slate-900 via-blue-800 to-cyan-700',
  },
  {
    id: 'emerald-gold',
    name: 'Verde Molinero & Ámbar',
    className: 'bg-gradient-to-r from-[#004d28] via-emerald-700 to-amber-600',
  },
  {
    id: 'indigo-violet',
    name: 'Índigo & Violeta Moderno',
    className: 'bg-gradient-to-r from-indigo-900 via-indigo-700 to-violet-700',
  },
  {
    id: 'sunset-amber',
    name: 'Terracota & Ámbar Cálido',
    className: 'bg-gradient-to-r from-amber-800 via-orange-700 to-rose-700',
  },
  {
    id: 'slate-pro',
    name: 'Azul Pizarra Ejecutivo',
    className: 'bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-800',
  },
];

export const getBannerGradientClass = (presetId?: string): string => {
  const found = CATALOG_BANNER_GRADIENTS.find((p) => p.id === presetId);
  return found ? found.className : CATALOG_BANNER_GRADIENTS[0].className;
};

const GRAD = {
  NET: { gradient: 'from-emerald-500 to-teal-600', accentHex: '#059669' },
  DEV: { gradient: 'from-indigo-500 to-violet-600', accentHex: '#4f46e5' },
  SUP: { gradient: 'from-sky-500 to-blue-600', accentHex: '#0284c7' },
  SEC: { gradient: 'from-rose-500 to-pink-600', accentHex: '#e11d48' },
  SG_ELEC: { gradient: 'from-amber-400 to-orange-500', accentHex: '#f59e0b' },
  SG_WATER: { gradient: 'from-cyan-500 to-blue-600', accentHex: '#06b6d4' },
  SG_GREEN: { gradient: 'from-green-500 to-emerald-600', accentHex: '#16a34a' },
  SG_BUILD: { gradient: 'from-orange-500 to-amber-600', accentHex: '#ea580c' },
  SG_CLIMA: { gradient: 'from-teal-400 to-cyan-600', accentHex: '#0d9488' },
};

export const SVG_ICON_CATALOG: SvgIconItem[] = [
  // --- 1. REDES Y CONECTIVIDAD (OTIC) ---
  { id: 'Wifi', name: 'Wi-Fi Campus / Eduroam', category: 'Redes y Conectividad', tags: ['wifi', 'internet', 'red', 'eduroam', 'wireless', 'inalambrica'], component: Wifi, ...GRAD.NET },
  { id: 'Router', name: 'Router & Switches', category: 'Redes y Conectividad', tags: ['router', 'switch', 'punto de red', 'vlan', 'puertos'], component: Router, ...GRAD.NET },
  { id: 'Network', name: 'Red Cableada / LAN', category: 'Redes y Conectividad', tags: ['cableado', 'lan', 'red', 'ethernet', 'rj45'], component: Network, ...GRAD.NET },
  { id: 'Cable', name: 'Fibra Óptica & Enlaces', category: 'Redes y Conectividad', tags: ['fibra', 'cable', 'patch cord', 'enlace', 'troncal'], component: Cable, ...GRAD.NET },
  { id: 'Radio', name: 'Antena / Radioenlace', category: 'Redes y Conectividad', tags: ['radio', 'antena', 'enlace', 'ap', 'telecomunicaciones'], component: Radio, ...GRAD.NET },
  { id: 'Share2', name: 'Recursos Compartidos de Red', category: 'Redes y Conectividad', tags: ['compartir', 'red', 'carpetas', 'servidor de archivos'], component: Share2, ...GRAD.NET },
  { id: 'Globe2', name: 'Conectividad WAN & Internet', category: 'Redes y Conectividad', tags: ['wan', 'internet', 'proveedor', 'ancho de banda'], component: Globe2, ...GRAD.NET },
  { id: 'ShieldCheck', name: 'Firewall & Red Segura', category: 'Redes y Conectividad', tags: ['firewall', 'seguridad', 'vpn', 'perimetro'], component: ShieldCheck, ...GRAD.SEC },
  { id: 'Activity', name: 'Monitoreo & Enlaces Activos', category: 'Redes y Conectividad', tags: ['monitoreo', 'trafico', 'latencia', 'ping', 'red'], component: Activity, ...GRAD.NET },
  { id: 'Cloud', name: 'Servicios en la Nube / Cloud', category: 'Redes y Conectividad', tags: ['nube', 'cloud', 'drive', 'storage', 'almacenamiento'], component: Cloud, ...GRAD.SUP },

  // --- 2. DESARROLLO WEB Y SISTEMAS (OTIC) ---
  { id: 'Code', name: 'Desarrollo Web & Portales', category: 'Desarrollo Web y Sistemas', tags: ['codigo', 'web', 'programacion', 'portal', 'sitio web'], component: Code, ...GRAD.DEV },
  { id: 'Terminal', name: 'Servicios & Scripts Backend', category: 'Desarrollo Web y Sistemas', tags: ['consola', 'terminal', 'backend', 'linux', 'cron'], component: Terminal, ...GRAD.DEV },
  { id: 'FileCode', name: 'APIs & Código Fuente', category: 'Desarrollo Web y Sistemas', tags: ['api', 'rest', 'fuente', 'script', 'json'], component: FileCode, ...GRAD.DEV },
  { id: 'Database', name: 'Bases de Datos (SQL)', category: 'Desarrollo Web y Sistemas', tags: ['bd', 'database', 'sql', 'mysql', 'datos', 'oracle'], component: Database, ...GRAD.DEV },
  { id: 'Layers', name: 'Arquitectura & Plataformas', category: 'Desarrollo Web y Sistemas', tags: ['arquitectura', 'capas', 'plataforma', 'sistemas'], component: Layers, ...GRAD.DEV },
  { id: 'Bug', name: 'Corrección de Errores / Bugs', category: 'Desarrollo Web y Sistemas', tags: ['bug', 'falla', 'error', 'parche', 'depuracion'], component: Bug, ...GRAD.SEC },
  { id: 'GitBranch', name: 'Versiones & Repositorios', category: 'Desarrollo Web y Sistemas', tags: ['git', 'version', 'rama', 'despliegue'], component: GitBranch, ...GRAD.DEV },
  { id: 'GraduationCap', name: 'Sistemas Académicos (SIRA / Moodle)', category: 'Desarrollo Web y Sistemas', tags: ['sira', 'aula virtual', 'moodle', 'matricula', 'docente', 'alumno'], component: GraduationCap, ...GRAD.DEV },
  { id: 'AppWindow', name: 'Aplicaciones Web & Frontend', category: 'Desarrollo Web y Sistemas', tags: ['app', 'frontend', 'interfaz', 'formulario', 'vista'], component: AppWindow, ...GRAD.DEV },
  { id: 'Server', name: 'Servidores & Hosting Web', category: 'Desarrollo Web y Sistemas', tags: ['server', 'servidor', 'datacenter', 'nube', 'hosting'], component: Server, ...GRAD.DEV },
  { id: 'Globe', name: 'Página Web Institucional', category: 'Desarrollo Web y Sistemas', tags: ['web', 'portal', 'lamolina', 'dominio'], component: Globe, ...GRAD.SUP },
  { id: 'Bot', name: 'Automatización & Asistencia IA', category: 'Desarrollo Web y Sistemas', tags: ['bot', 'ia', 'inteligencia', 'automatizacion', 'chatbot'], component: Bot, ...GRAD.DEV },
  { id: 'Workflow', name: 'Flujos & Procesos Digitales', category: 'Desarrollo Web y Sistemas', tags: ['flujo', 'workflow', 'integracion', 'proceso'], component: Workflow, ...GRAD.DEV },
  { id: 'BarChart3', name: 'Reportes, BI & Estadísticas', category: 'Desarrollo Web y Sistemas', tags: ['reporte', 'estadistica', 'dashboard', 'bi', 'graficos'], component: BarChart3, ...GRAD.DEV },
  { id: 'FileSpreadsheet', name: 'Exportaciones & Hojas de Cálculo', category: 'Desarrollo Web y Sistemas', tags: ['excel', 'spreadsheet', 'reporte', 'tabla'], component: FileSpreadsheet, ...GRAD.NET },

  // --- 3. SOPORTE TÉCNICO A USUARIOS (OTIC) ---
  { id: 'Monitor', name: 'Computadora / PC de Escritorio', category: 'Soporte Técnico a Usuarios', tags: ['pc', 'computadora', 'monitor', 'pantalla', 'desktop'], component: Monitor, ...GRAD.SUP },
  { id: 'Laptop', name: 'Laptop / Portátil Institucional', category: 'Soporte Técnico a Usuarios', tags: ['laptop', 'notebook', 'portatil'], component: Laptop, ...GRAD.SUP },
  { id: 'Printer', name: 'Impresora / Escáner', category: 'Soporte Técnico a Usuarios', tags: ['impresora', 'scanner', 'escaner', 'tinta', 'toner', 'impresion'], component: Printer, ...GRAD.SUP },
  { id: 'HardDrive', name: 'Disco Duro & Recuperación de Datos', category: 'Soporte Técnico a Usuarios', tags: ['disco', 'backup', 'disco duro', 'ssd', 'recuperacion'], component: HardDrive, ...GRAD.SUP },
  { id: 'Headphones', name: 'Soporte a Usuario & Videoconferencias', category: 'Soporte Técnico a Usuarios', tags: ['audio', 'microfono', 'auricular', 'zoom', 'meet', 'teams'], component: Headphones, ...GRAD.SUP },
  { id: 'Video', name: 'Videoconferencia & Streaming', category: 'Soporte Técnico a Usuarios', tags: ['video', 'zoom', 'meet', 'streaming', 'transmision'], component: Video, ...GRAD.DEV },
  { id: 'Mic', name: 'Audio, Sonido & Microfonía', category: 'Soporte Técnico a Usuarios', tags: ['audio', 'microfono', 'parlante', 'auditorio'], component: Mic, ...GRAD.SUP },
  { id: 'Mouse', name: 'Periféricos & Accesorios', category: 'Soporte Técnico a Usuarios', tags: ['mouse', 'teclado', 'periferico', 'cable', 'usb'], component: Mouse, ...GRAD.SUP },
  { id: 'Mail', name: 'Correo Institucional (@lamolina.edu.pe)', category: 'Soporte Técnico a Usuarios', tags: ['mail', 'correo', 'email', 'gmail', 'outlook', 'cuenta'], component: Mail, ...GRAD.SEC },
  { id: 'KeyRound', name: 'Cuentas Directorio Activo & Claves', category: 'Soporte Técnico a Usuarios', tags: ['password', 'clave', 'acceso', 'login', 'ad', 'usuario'], component: KeyRound, ...GRAD.SG_ELEC },
  { id: 'FileCheck', name: 'Firma Digital & Certificados RENIEC', category: 'Soporte Técnico a Usuarios', tags: ['firma', 'digital', 'refirma', 'token', 'certificado'], component: FileCheck, ...GRAD.NET },
  { id: 'Smartphone', name: 'Telefonía IP & Celulares', category: 'Soporte Técnico a Usuarios', tags: ['telefono', 'celular', 'anexo', 'central', 'ip'], component: Smartphone, ...GRAD.SUP },
  { id: 'PhoneCall', name: 'Central Telefónica & Anexos', category: 'Soporte Técnico a Usuarios', tags: ['anexo', 'llamada', 'central', 'voip'], component: PhoneCall, ...GRAD.NET },
  { id: 'Wrench', name: 'Mantenimiento Preventivo & Correctivo', category: 'Soporte Técnico a Usuarios', tags: ['mantenimiento', 'reparacion', 'soporte', 'limpieza', 'hardware'], component: Wrench, ...GRAD.SUP },
  { id: 'Settings', name: 'Configuración de Software & Drivers', category: 'Soporte Técnico a Usuarios', tags: ['configuracion', 'setup', 'instalacion', 'driver'], component: Settings, ...GRAD.SUP },
  { id: 'Cpu', name: 'Hardware Interno / Memoria RAM', category: 'Soporte Técnico a Usuarios', tags: ['cpu', 'procesador', 'memoria', 'ram', 'placa'], component: Cpu, ...GRAD.DEV },
  { id: 'Camera', name: 'Cámaras & Equipos Multimedia', category: 'Soporte Técnico a Usuarios', tags: ['camara', 'proyector', 'video', 'multimedia', 'ecran'], component: Camera, ...GRAD.SG_CLIMA },
  { id: 'FileText', name: 'Ofimática & Licencias de Software', category: 'Soporte Técnico a Usuarios', tags: ['office', 'word', 'excel', 'licencia', 'windows'], component: FileText, ...GRAD.SUP },
  { id: 'ScanLine', name: 'Digitalización & Escaneo Documental', category: 'Soporte Técnico a Usuarios', tags: ['escaner', 'pdf', 'ocr', 'digitalizar'], component: ScanLine, ...GRAD.SUP },
  { id: 'Users', name: 'Gestión de Usuarios & Perfiles', category: 'Soporte Técnico a Usuarios', tags: ['usuario', 'perfil', 'cuenta', 'alta', 'baja'], component: Users, ...GRAD.SUP },
  { id: 'LifeBuoy', name: 'Mesa de Ayuda & Atención General', category: 'Soporte Técnico a Usuarios', tags: ['mesa', 'ayuda', 'asistencia', 'soporte'], component: LifeBuoy, ...GRAD.NET },
  { id: 'ClipboardCheck', name: 'Evaluaciones & Conformidad Técnica', category: 'Soporte Técnico a Usuarios', tags: ['evaluacion', 'informe', 'dictamen', 'checklist'], component: ClipboardCheck, ...GRAD.NET },
  { id: 'CalendarClock', name: 'Agendamiento & Soporte Programado', category: 'Soporte Técnico a Usuarios', tags: ['agenda', 'turno', 'evento', 'horario'], component: CalendarClock, ...GRAD.DEV },
  { id: 'HelpCircle', name: 'Atención General & Requerimientos OTIC', category: 'Soporte Técnico a Usuarios', tags: ['general', 'ayuda', 'consulta', 'otro', 'soporte'], component: HelpCircle, ...GRAD.SUP },

  // --- 4. SEGURIDAD & ACCESOS ---
  { id: 'Shield', name: 'Ciberseguridad & Antivirus', category: 'Seguridad & Accesos', tags: ['antivirus', 'seguridad', 'firewall', 'malware', 'virus'], component: Shield, ...GRAD.SEC },
  { id: 'ShieldAlert', name: 'Incidentes de Seguridad & Alertas', category: 'Seguridad & Accesos', tags: ['incidente', 'alerta', 'phishing', 'virus'], component: ShieldAlert, ...GRAD.SEC },
  { id: 'Lock', name: 'Permisos & Seguridad de Red', category: 'Seguridad & Accesos', tags: ['permisos', 'seguridad', 'bloqueo', 'acceso'], component: Lock, ...GRAD.SEC },
  { id: 'Fingerprint', name: 'Biometría & Control de Acceso', category: 'Seguridad & Accesos', tags: ['huella', 'biometrico', 'asistencia', 'reloj'], component: Fingerprint, ...GRAD.SEC },
  { id: 'FolderLock', name: 'Trámite Documentario Seguro', category: 'Seguridad & Accesos', tags: ['tramite', 'sgd', 'documentos', 'mesa de partes'], component: FolderLock, ...GRAD.DEV },

  // --- 5. SERVICIOS GENERALES E INFRAESTRUCTURA (SG) ---
  { id: 'Building2', name: 'Obras Civiles, Albañilería & Cerrajería', category: 'Servicios Generales e Infraestructura', tags: ['obras', 'cerradura', 'puerta', 'pared', 'edificio', 'construccion'], component: Building2, ...GRAD.SG_BUILD },
  { id: 'Zap', name: 'Mantenimiento Eléctrico & Iluminación', category: 'Servicios Generales e Infraestructura', tags: ['electricidad', 'luz', 'tablero', 'tomacorriente', 'fluorescente'], component: Zap, ...GRAD.SG_ELEC },
  { id: 'Lightbulb', name: 'Luminarias, Focos & Reflectores', category: 'Servicios Generales e Infraestructura', tags: ['foco', 'led', 'lampara', 'iluminacion', 'luminaria'], component: Lightbulb, ...GRAD.SG_ELEC },
  { id: 'Droplets', name: 'Sanitarias, Gasfitería & Tuberías', category: 'Servicios Generales e Infraestructura', tags: ['agua', 'desagüe', 'bomba', 'griferia', 'sanitario', 'gasfiteria'], component: Droplets, ...GRAD.SG_WATER },
  { id: 'Fan', name: 'Climatización & Aire Acondicionado', category: 'Servicios Generales e Infraestructura', tags: ['clima', 'aire', 'ventilacion', 'refrigeracion', 'calefaccion'], component: Fan, ...GRAD.SG_CLIMA },
  { id: 'Trees', name: 'Áreas Verdes, Forestación & Jardinería', category: 'Servicios Generales e Infraestructura', tags: ['arboles', 'jardin', 'pasto', 'plantas', 'areas verdes'], component: Trees, ...GRAD.SG_GREEN },
  { id: 'Flower2', name: 'Jardines & Viveros Institucionales', category: 'Servicios Generales e Infraestructura', tags: ['flores', 'vivero', 'jardineria', 'riego'], component: Flower2, ...GRAD.SG_GREEN },
  { id: 'Trash2', name: 'Limpieza, Saneamiento & Residuos', category: 'Servicios Generales e Infraestructura', tags: ['limpieza', 'basura', 'desinfeccion', 'saneamiento', 'reciclaje'], component: Trash2, ...GRAD.SG_CLIMA },
  { id: 'Truck', name: 'Transporte, Mudanza Interna & Logística', category: 'Servicios Generales e Infraestructura', tags: ['transporte', 'mudanza', 'vehiculo', 'camion', 'logistica'], component: Truck, ...GRAD.SG_BUILD },
  { id: 'Car', name: 'Flota Vehicular & Movilidad', category: 'Servicios Generales e Infraestructura', tags: ['auto', 'vehiculo', 'chofer', 'combustible', 'movilidad'], component: Car, ...GRAD.SG_BUILD },
  { id: 'Package', name: 'Almacén, Insumos & Traslado', category: 'Servicios Generales e Infraestructura', tags: ['almacen', 'paquete', 'materiales', 'caja'], component: Package, ...GRAD.SG_BUILD },
  { id: 'Hammer', name: 'Carpintería, Mobiliario & Soldadura', category: 'Servicios Generales e Infraestructura', tags: ['madera', 'muebles', 'silla', 'mesa', 'soldadura', 'metal'], component: Hammer, ...GRAD.SG_BUILD },
  { id: 'PaintBucket', name: 'Pintura & Acabados de Infraestructura', category: 'Servicios Generales e Infraestructura', tags: ['pintura', 'pared', 'fachada', 'acabados'], component: PaintBucket, ...GRAD.SEC },
];

export const isCustomIconUrl = (iconId?: string | null): boolean => {
  const val = String(iconId || '').trim();
  return (
    val.startsWith('/api/catalog-assets/') ||
    val.startsWith('/catalog-assets/') ||
    val.startsWith('http://') ||
    val.startsWith('https://') ||
    val.startsWith('data:image/')
  );
};

export const getServiceIconComponent = (iconId: string): React.ComponentType<{ className?: string }> => {
  const found = SVG_ICON_CATALOG.find((item) => item.id.toLowerCase() === (iconId || '').toLowerCase());
  return found ? found.component : HelpCircle;
};

export const getServiceIconStyle = (
  iconId?: string | null,
  isSG?: boolean
): { gradient: string; accentHex: string } => {
  const found = SVG_ICON_CATALOG.find((item) => item.id.toLowerCase() === String(iconId || '').toLowerCase());
  if (found) return { gradient: found.gradient, accentHex: found.accentHex };
  return isSG
    ? { gradient: 'from-amber-500 to-orange-600', accentHex: '#d97706' }
    : { gradient: 'from-emerald-500 to-teal-600', accentHex: '#059669' };
};

interface ServiceIconAvatarProps {
  icon?: string | null;
  isSG?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const ServiceIconAvatar: React.FC<ServiceIconAvatarProps> = ({
  icon,
  isSG = false,
  size = 'md',
  className = '',
}) => {
  const sizeCls =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'lg'
        ? 'w-14 h-14 rounded-2xl'
        : 'w-12 h-12 rounded-2xl';
  const iconCls = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-6 h-6';

  if (isCustomIconUrl(icon)) {
    return (
      <div
        className={`${sizeCls} bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-sm overflow-hidden flex items-center justify-center p-1 shrink-0 ${className}`}
      >
        <img
          src={String(icon)}
          alt="Icono del servicio"
          className="w-full h-full object-contain rounded-lg"
        />
      </div>
    );
  }

  const IconComp = getServiceIconComponent(String(icon || 'HelpCircle'));
  const { gradient } = getServiceIconStyle(icon, isSG);

  return (
    <div
      className={`${sizeCls} bg-gradient-to-br ${gradient} text-white flex items-center justify-center shadow-md shrink-0 ${className}`}
    >
      <IconComp className={iconCls} />
    </div>
  );
};

interface CustomIconAsset {
  fileName: string;
  url: string;
  sizeBytes: number;
  updatedAt: string;
  isSvg: boolean;
}

interface SvgIconPickerProps {
  selectedIcon: string;
  onSelectIcon: (iconId: string) => void;
}

export const SvgIconPicker: React.FC<SvgIconPickerProps> = ({ selectedIcon, onSelectIcon }) => {
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('Todos');
  const [uploadedIcons, setUploadedIcons] = useState<CustomIconAsset[]>([]);
  const [loadingUploads, setLoadingUploads] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadUploadedIcons = async () => {
    try {
      setLoadingUploads(true);
      const res = await api.listCatalogIcons();
      if (res.success && Array.isArray(res.data)) {
        setUploadedIcons(res.data);
      }
    } catch {
      // Silenciar si aún no hay carpeta
    } finally {
      setLoadingUploads(false);
    }
  };

  useEffect(() => {
    loadUploadedIcons();
  }, []);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadMsg(null);
    try {
      const res = await api.uploadCatalogIcon(file);
      if (res.success && res.data?.url) {
        onSelectIcon(res.data.url);
        setUploadMsg({
          type: 'ok',
          text: res.message || 'Icono convertido a SVG y seleccionado.',
        });
        await loadUploadedIcons();
      } else {
        setUploadMsg({ type: 'err', text: res.message || 'No se pudo subir el icono.' });
      }
    } catch (err: any) {
      setUploadMsg({ type: 'err', text: err?.message || 'Error al subir icono.' });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteUploadedIcon = async (fileName: string, url: string) => {
    if (!window.confirm(`¿Eliminar "${fileName}" de la carpeta de iconos del catálogo?`)) return;
    try {
      const res = await api.deleteCatalogIcon(fileName);
      if (res.success) {
        if (selectedIcon === url) onSelectIcon('HelpCircle');
        await loadUploadedIcons();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const categories = [
    'Todos',
    'Redes y Conectividad',
    'Desarrollo Web y Sistemas',
    'Soporte Técnico a Usuarios',
    'Servicios Generales e Infraestructura',
    'Seguridad & Accesos',
  ];

  const filteredIcons = SVG_ICON_CATALOG.filter((item) => {
    const matchesCat = selectedCat === 'Todos' || item.category === selectedCat;
    const query = search.toLowerCase().trim();
    const matchesSearch =
      !query ||
      item.name.toLowerCase().includes(query) ||
      item.id.toLowerCase().includes(query) ||
      item.tags.some((t) => t.toLowerCase().includes(query));
    return matchesCat && matchesSearch;
  });

  return (
    <div className="space-y-4 bg-slate-50/90 dark:bg-slate-900/90 p-4 sm:p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xs">
      {/* Preview activo + Botón Subir PNG/JPG/SVG */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-3.5 bg-white dark:bg-slate-800/90 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs">
        <div className="flex items-center space-x-3.5 min-w-0">
          <ServiceIconAvatar icon={selectedIcon} size="md" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider truncate">
                Icono: <span className="text-unalm-600 dark:text-emerald-400 font-extrabold">
                  {isCustomIconUrl(selectedIcon) ? 'SVG Personalizado' : (selectedIcon || 'HelpCircle')}
                </span>
              </span>
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                Full Color
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Elige un icono moderno o sube un PNG / JPG / SVG (se convierte automático a SVG).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={handleUploadFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white rounded-xl text-xs font-bold shadow-sm inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{uploading ? 'Convirtiendo...' : 'Subir PNG / JPG / SVG'}</span>
          </button>
        </div>
      </div>

      {uploadMsg && (
        <div
          className={`px-3 py-2 rounded-xl text-[11px] font-semibold flex items-center space-x-2 border ${
            uploadMsg.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadMsg.text}</span>
        </div>
      )}

      {/* Galería de Iconos Personalizados Subidos al FileServer (catalog-assets/icons) */}
      {(uploadedIcons.length > 0 || loadingUploads) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 flex items-center space-x-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
              <span>Iconos Subidos al FileServer — Carpeta Independiente ({uploadedIcons.length})</span>
            </span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2 p-2 bg-indigo-50/50 dark:bg-slate-800/70 rounded-2xl border border-indigo-200/70 dark:border-slate-700 max-h-36 overflow-y-auto">
            {uploadedIcons.map((item) => {
              const isSelected = selectedIcon === item.url;
              return (
                <div
                  key={item.fileName}
                  className={`relative group rounded-xl p-1.5 border bg-white dark:bg-slate-900 flex flex-col items-center cursor-pointer transition-all ${
                    isSelected
                      ? 'border-indigo-600 ring-2 ring-indigo-400 shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                  onClick={() => onSelectIcon(item.url)}
                  title={item.fileName}
                >
                  <img src={item.url} alt={item.fileName} className="w-9 h-9 object-contain rounded-lg" />
                  <span className="text-[9px] font-mono text-slate-500 truncate w-full text-center mt-1">
                    {item.fileName.replace(/-\d+\.svg$/, '')}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteUploadedIcon(item.fileName, item.url);
                    }}
                    className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-rose-600 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-sm"
                    title="Eliminar icono"
                  >
                    <Trash className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filtros y búsqueda */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar icono (wifi, nube, ia, correo, luz, agua, pc, seguridad...)"
            className="w-full pl-9 pr-3 py-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-unalm-500"
          />
        </div>
        <select
          value={selectedCat}
          onChange={(e) => setSelectedCat(e.target.value)}
          className="w-full px-3 py-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold focus:outline-none focus:ring-2 focus:ring-unalm-500"
        >
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Grilla Full Color de Iconos Modernos */}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5 max-h-72 overflow-y-auto p-2 bg-white/70 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700">
        {filteredIcons.map((icon) => {
          const IconComp = icon.component;
          const isSelected = selectedIcon.toLowerCase() === icon.id.toLowerCase();
          return (
            <button
              key={icon.id}
              type="button"
              onClick={() => onSelectIcon(icon.id)}
              className={`flex flex-col items-center justify-center p-2.5 rounded-2xl border transition-all duration-150 text-center cursor-pointer ${
                isSelected
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 shadow-md scale-105 ring-2 ring-emerald-400/60'
                  : 'bg-white dark:bg-slate-800 border-slate-200/90 dark:border-slate-700 hover:border-slate-300 hover:shadow-sm hover:-translate-y-0.5'
              }`}
              title={`${icon.name} (${icon.category})`}
            >
              <div
                className={`w-9 h-9 rounded-xl bg-gradient-to-br ${icon.gradient} text-white flex items-center justify-center shadow-sm mb-1.5`}
              >
                <IconComp className="w-4.5 h-4.5" />
              </div>
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 truncate w-full block">
                {icon.id}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
