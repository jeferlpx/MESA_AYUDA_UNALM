import React, { useState } from 'react';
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
  Sparkles,
  FolderLock,
  FileText,
  Camera,
  Cpu,
} from 'lucide-react';

export interface SvgIconItem {
  id: string;
  name: string;
  category: 'Redes y Conectividad' | 'Desarrollo Web y Sistemas' | 'Soporte Técnico a Usuarios' | 'Servicios Generales e Infraestructura' | 'Seguridad & Accesos';
  tags: string[];
  component: React.ComponentType<{ className?: string }>;
}

export const SVG_ICON_CATALOG: SvgIconItem[] = [
  // --- 1. REDES Y CONECTIVIDAD (OTIC) ---
  { id: 'Wifi', name: 'Wi-Fi Campus / Eduroam', category: 'Redes y Conectividad', tags: ['wifi', 'internet', 'red', 'eduroam', 'wireless', 'inalambrica'], component: Wifi },
  { id: 'Router', name: 'Router & Switches', category: 'Redes y Conectividad', tags: ['router', 'switch', 'punto de red', 'vlan', 'puertos'], component: Router },
  { id: 'Network', name: 'Red Cableada / LAN', category: 'Redes y Conectividad', tags: ['cableado', 'lan', 'red', 'ethernet', 'rj45'], component: Network },
  { id: 'Cable', name: 'Fibra Óptica & Enlaces', category: 'Redes y Conectividad', tags: ['fibra', 'cable', 'patch cord', 'enlace', 'troncal'], component: Cable },
  { id: 'Radio', name: 'Antena / Radioenlace', category: 'Redes y Conectividad', tags: ['radio', 'antena', 'enlace', 'ap', 'telecomunicaciones'], component: Radio },
  { id: 'Share2', name: 'Recursos Compartidos de Red', category: 'Redes y Conectividad', tags: ['compartir', 'red', 'carpetas', 'servidor de archivos'], component: Share2 },
  { id: 'Globe2', name: 'Conectividad WAN & Internet', category: 'Redes y Conectividad', tags: ['wan', 'internet', 'proveedor', 'ancho de banda'], component: Globe2 },
  { id: 'ShieldCheck', name: 'Firewall & Red Segura', category: 'Redes y Conectividad', tags: ['firewall', 'seguridad', 'vpn', 'perimetro'], component: ShieldCheck },

  // --- 2. DESARROLLO WEB Y SISTEMAS (OTIC) ---
  { id: 'Code', name: 'Desarrollo Web & Portales', category: 'Desarrollo Web y Sistemas', tags: ['codigo', 'web', 'programacion', 'portal', 'sitio web'], component: Code },
  { id: 'Terminal', name: 'Servicios & Scripts Backend', category: 'Desarrollo Web y Sistemas', tags: ['consola', 'terminal', 'backend', 'linux', 'cron'], component: Terminal },
  { id: 'FileCode', name: 'APIs & Código Fuente', category: 'Desarrollo Web y Sistemas', tags: ['api', 'rest', 'fuente', 'script', 'json'], component: FileCode },
  { id: 'Database', name: 'Bases de Datos (SQL)', category: 'Desarrollo Web y Sistemas', tags: ['bd', 'database', 'sql', 'mysql', 'datos', 'oracle'], component: Database },
  { id: 'Layers', name: 'Arquitectura & Plataformas', category: 'Desarrollo Web y Sistemas', tags: ['arquitectura', 'capas', 'plataforma', 'sistemas'], component: Layers },
  { id: 'Bug', name: 'Corrección de Errores / Bugs', category: 'Desarrollo Web y Sistemas', tags: ['bug', 'falla', 'error', 'parche', 'depuracion'], component: Bug },
  { id: 'GitBranch', name: 'Versiones & Repositorios', category: 'Desarrollo Web y Sistemas', tags: ['git', 'version', 'rama', 'despliegue'], component: GitBranch },
  { id: 'GraduationCap', name: 'Sistemas Académicos (SIRA / Moodle)', category: 'Desarrollo Web y Sistemas', tags: ['sira', 'aula virtual', 'moodle', 'matricula', 'docente', 'alumno'], component: GraduationCap },
  { id: 'AppWindow', name: 'Aplicaciones Web & Frontend', category: 'Desarrollo Web y Sistemas', tags: ['app', 'frontend', 'interfaz', 'formulario', 'vista'], component: AppWindow },
  { id: 'Server', name: 'Servidores & Hosting Web', category: 'Desarrollo Web y Sistemas', tags: ['server', 'servidor', 'datacenter', 'nube', 'hosting'], component: Server },
  { id: 'Globe', name: 'Página Web Institucional', category: 'Desarrollo Web y Sistemas', tags: ['web', 'portal', 'lamolina', 'dominio'], component: Globe },

  // --- 3. SOPORTE TÉCNICO A USUARIOS (OTIC) ---
  { id: 'Monitor', name: 'Computadora / PC de Escritorio', category: 'Soporte Técnico a Usuarios', tags: ['pc', 'computadora', 'monitor', 'pantalla', 'desktop'], component: Monitor },
  { id: 'Laptop', name: 'Laptop / Portátil Institucional', category: 'Soporte Técnico a Usuarios', tags: ['laptop', 'notebook', 'portatil'], component: Laptop },
  { id: 'Printer', name: 'Impresora / Escáner', category: 'Soporte Técnico a Usuarios', tags: ['impresora', 'scanner', 'escaner', 'tinta', 'toner', 'impresion'], component: Printer },
  { id: 'HardDrive', name: 'Disco Duro & Recuperación de Datos', category: 'Soporte Técnico a Usuarios', tags: ['disco', 'backup', 'disco duro', 'ssd', 'recuperacion'], component: HardDrive },
  { id: 'Headphones', name: 'Soporte a Usuario & Videoconferencias', category: 'Soporte Técnico a Usuarios', tags: ['audio', 'microfono', 'auricular', 'zoom', 'meet', 'teams'], component: Headphones },
  { id: 'Mouse', name: 'Periféricos & Accesorios', category: 'Soporte Técnico a Usuarios', tags: ['mouse', 'teclado', 'periferico', 'cable', 'usb'], component: Mouse },
  { id: 'Mail', name: 'Correo Institucional (@lamolina.edu.pe)', category: 'Soporte Técnico a Usuarios', tags: ['mail', 'correo', 'email', 'gmail', 'outlook', 'cuenta'], component: Mail },
  { id: 'KeyRound', name: 'Cuentas Directorio Activo & Claves', category: 'Soporte Técnico a Usuarios', tags: ['password', 'clave', 'acceso', 'login', 'ad', 'usuario'], component: KeyRound },
  { id: 'FileCheck', name: 'Firma Digital & Certificados RENIEC', category: 'Soporte Técnico a Usuarios', tags: ['firma', 'digital', 'refirma', 'token', 'certificado'], component: FileCheck },
  { id: 'Smartphone', name: 'Telefonía IP & Celulares', category: 'Soporte Técnico a Usuarios', tags: ['telefono', 'celular', 'anexo', 'central', 'ip'], component: Smartphone },
  { id: 'Wrench', name: 'Mantenimiento Preventivo & Correctivo', category: 'Soporte Técnico a Usuarios', tags: ['mantenimiento', 'reparacion', 'soporte', 'limpieza', 'hardware'], component: Wrench },
  { id: 'Settings', name: 'Configuración de Software & Drivers', category: 'Soporte Técnico a Usuarios', tags: ['configuracion', 'setup', 'instalacion', 'driver'], component: Settings },
  { id: 'Cpu', name: 'Hardware Interno / Memoria RAM', category: 'Soporte Técnico a Usuarios', tags: ['cpu', 'procesador', 'memoria', 'ram', 'placa'], component: Cpu },
  { id: 'Camera', name: 'Cámaras & Equipos Multimedia', category: 'Soporte Técnico a Usuarios', tags: ['camara', 'proyector', 'video', 'multimedia', 'ecran'], component: Camera },
  { id: 'FileText', name: 'Ofimática & Licencias de Software', category: 'Soporte Técnico a Usuarios', tags: ['office', 'word', 'excel', 'licencia', 'windows'], component: FileText },
  { id: 'HelpCircle', name: 'Atención General & Requerimientos OTIC', category: 'Soporte Técnico a Usuarios', tags: ['general', 'ayuda', 'consulta', 'otro', 'soporte'], component: HelpCircle },

  // --- 4. SEGURIDAD & ACCESOS ---
  { id: 'Shield', name: 'Ciberseguridad & Antivirus', category: 'Seguridad & Accesos', tags: ['antivirus', 'seguridad', 'firewall', 'malware', 'virus'], component: Shield },
  { id: 'Lock', name: 'Permisos & Seguridad de Red', category: 'Seguridad & Accesos', tags: ['permisos', 'seguridad', 'bloqueo', 'acceso'], component: Lock },
  { id: 'FolderLock', name: 'Trámite Documentario Seguro', category: 'Seguridad & Accesos', tags: ['tramite', 'sgd', 'documentos', 'mesa de partes'], component: FolderLock },

  // --- 5. SERVICIOS GENERALES E INFRAESTRUCTURA (SG) ---
  { id: 'Building2', name: 'Obras Civiles, Albañilería & Cerrajería', category: 'Servicios Generales e Infraestructura', tags: ['obras', 'cerradura', 'puerta', 'pared', 'edificio', 'construccion'], component: Building2 },
  { id: 'Zap', name: 'Mantenimiento Eléctrico & Iluminación', category: 'Servicios Generales e Infraestructura', tags: ['electricidad', 'luz', 'tablero', 'tomacorriente', 'fluorescente'], component: Zap },
  { id: 'Droplets', name: 'Sanitarias, Gasfitería & Tuberías', category: 'Servicios Generales e Infraestructura', tags: ['agua', 'desagüe', 'bomba', 'griferia', 'sanitario', 'gasfiteria'], component: Droplets },
  { id: 'Fan', name: 'Climatización & Aire Acondicionado', category: 'Servicios Generales e Infraestructura', tags: ['clima', 'aire', 'ventilacion', 'refrigeracion', 'calefaccion'], component: Fan },
  { id: 'Trees', name: 'Áreas Verdes, Forestación & Jardinería', category: 'Servicios Generales e Infraestructura', tags: ['arboles', 'jardin', 'pasto', 'plantas', 'areas verdes'], component: Trees },
  { id: 'Flower2', name: 'Jardines & Viveros Institucionales', category: 'Servicios Generales e Infraestructura', tags: ['flores', 'vivero', 'jardineria', 'riego'], component: Flower2 },
  { id: 'Trash2', name: 'Limpieza, Saneamiento & Residuos', category: 'Servicios Generales e Infraestructura', tags: ['limpieza', 'basura', 'desinfeccion', 'saneamiento', 'reciclaje'], component: Trash2 },
  { id: 'Truck', name: 'Transporte, Mudanza Interna & Logística', category: 'Servicios Generales e Infraestructura', tags: ['transporte', 'mudanza', 'vehiculo', 'camion', 'logistica'], component: Truck },
  { id: 'Hammer', name: 'Carpintería, Mobiliario & Soldadura', category: 'Servicios Generales e Infraestructura', tags: ['madera', 'muebles', 'silla', 'mesa', 'soldadura', 'metal'], component: Hammer },
  { id: 'PaintBucket', name: 'Pintura & Acabados de Infraestructura', category: 'Servicios Generales e Infraestructura', tags: ['pintura', 'pared', 'fachada', 'acabados'], component: PaintBucket },
];

export const getServiceIconComponent = (iconId: string): React.ComponentType<{ className?: string }> => {
  const found = SVG_ICON_CATALOG.find((item) => item.id.toLowerCase() === (iconId || '').toLowerCase());
  return found ? found.component : HelpCircle;
};

interface SvgIconPickerProps {
  selectedIcon: string;
  onSelectIcon: (iconId: string) => void;
}

export const SvgIconPicker: React.FC<SvgIconPickerProps> = ({ selectedIcon, onSelectIcon }) => {
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('Todos');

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

  const CurrentIconComp = getServiceIconComponent(selectedIcon);

  return (
    <div className="space-y-4 bg-slate-50/90 dark:bg-slate-900/90 p-4 sm:p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xs">
      {/* Active Selected Icon Preview Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-3.5 bg-white dark:bg-slate-800/90 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs">
        <div className="flex items-center space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-unalm-700 to-unalm-500 text-white flex items-center justify-center shadow-md shrink-0">
            <CurrentIconComp className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">
                Logo SVG: <span className="text-unalm-600 dark:text-emerald-400 font-extrabold">{selectedIcon || 'HelpCircle'}</span>
              </span>
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                Seleccionado
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Este icono se mostrará a los usuarios en el catálogo de atención y tickets.
            </p>
          </div>
        </div>
        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700/60 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-600">
          {SVG_ICON_CATALOG.length} Iconos Especializados OTIC / SG
        </span>
      </div>

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar icono por palabra clave (wifi, fibra, router, código, web, pc, soporte, luz)..."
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

      {/* Spacious Grid of Icons */}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8 gap-2.5 max-h-72 overflow-y-auto p-2 bg-white/70 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700">
        {filteredIcons.map((icon) => {
          const IconComp = icon.component;
          const isSelected = selectedIcon.toLowerCase() === icon.id.toLowerCase();
          return (
            <button
              key={icon.id}
              type="button"
              onClick={() => onSelectIcon(icon.id)}
              className={`flex flex-col items-center justify-center p-2.5 rounded-2xl border transition-all duration-150 text-center ${
                isSelected
                  ? 'bg-unalm-600 text-white border-unalm-700 shadow-md scale-105 ring-2 ring-unalm-400 ring-offset-1 dark:ring-offset-slate-900'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200/90 dark:border-slate-700 hover:border-unalm-400 dark:hover:border-emerald-500 hover:bg-slate-50 dark:hover:bg-slate-750 hover:scale-102 shadow-2xs'
              }`}
              title={`${icon.name} (${icon.category})`}
            >
              <IconComp className={`w-5 h-5 mb-1.5 ${isSelected ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`} />
              <span className="text-[10px] font-bold truncate w-full block">
                {icon.id}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
