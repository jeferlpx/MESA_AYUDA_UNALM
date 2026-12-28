import React, { useState, useEffect, useMemo, useRef } from 'react';
import { api } from '../services/api';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import {
  HardDrive,
  Folder,
  FolderPlus,
  FileText,
  FileImage,
  File as FileIcon,
  Upload,
  Download,
  Trash2,
  Edit2,
  Eye,
  ArrowUp,
  RefreshCw,
  Search,
  LayoutGrid,
  List,
  ChevronRight,
  Home,
  Loader2,
  AlertTriangle,
} from 'lucide-react';

interface FsItem {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  extension: string;
}

interface DiskInfo {
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : idx >= 3 ? 2 : 1)} ${units[idx]}`;
}

export const AdminFileServerPage: React.FC = () => {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [currentPath, setCurrentPath] = useState('');
  const [disk, setDisk] = useState<DiskInfo>({ totalBytes: 0, freeBytes: 0, usedBytes: 0, usedPercent: 0 });
  const [items, setItems] = useState<FsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  // Modales CRUD
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<FsItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FsItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Vista Previa
  const [previewItem, setPreviewItem] = useState<FsItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadDirectory = async (targetPath = currentPath) => {
    try {
      setLoading(true);
      const res = await api.getFileServerList(targetPath);
      if (res.success && res.data) {
        setCurrentPath(res.data.currentPath || '');
        setDisk(res.data.disk || { totalBytes: 0, freeBytes: 0, usedBytes: 0, usedPercent: 0 });
        setItems(res.data.items || []);
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al leer el FileServer');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectory('');
  }, []);

  const breadcrumbs = useMemo(() => {
    if (!currentPath) return [];
    const parts = currentPath.split('/').filter(Boolean);
    return parts.map((name, idx) => ({
      name,
      path: parts.slice(0, idx + 1).join('/'),
    }));
  }, [currentPath]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => i.name.toLowerCase().includes(q));
  }, [items, search]);

  const handleNavigate = (nextPath: string) => {
    setSearch('');
    loadDirectory(nextPath);
  };

  const handleGoUp = () => {
    if (!currentPath) return;
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    handleNavigate(parts.join('/'));
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      setSubmitting(true);
      const res = await api.createFileServerFolder(currentPath, newFolderName.trim());
      if (res.success) {
        toast.success(res.message || 'Carpeta creada');
        setIsNewFolderOpen(false);
        setNewFolderName('');
        loadDirectory(currentPath);
      }
    } catch (err: any) {
      toast.error(err.message || 'No se pudo crear la carpeta');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      setUploading(true);
      const res = await api.uploadFileServerFiles(currentPath, files);
      if (res.success) {
        toast.success(res.message || 'Archivos subidos al FileServer');
        loadDirectory(currentPath);
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al subir archivos');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    try {
      setSubmitting(true);
      const res = await api.renameFileServerItem(renameTarget.path, renameValue.trim());
      if (res.success) {
        toast.success(res.message || 'Renombrado');
        setRenameTarget(null);
        loadDirectory(currentPath);
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al renombrar');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    try {
      setSubmitting(true);
      const res = await api.deleteFileServerItem(deleteTarget.path);
      if (res.success) {
        toast.success(res.message || 'Elemento eliminado');
        setDeleteTarget(null);
        loadDirectory(currentPath);
      }
    } catch (err: any) {
      toast.error(err.message || 'No se pudo eliminar');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownload = async (item: FsItem) => {
    try {
      const blob = await api.fetchFileServerBlob(item.path, false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err.message || 'Error al descargar');
    }
  };

  const handlePreview = async (item: FsItem) => {
    try {
      setPreviewItem(item);
      setPreviewLoading(true);
      const blob = await api.fetchFileServerBlob(item.path, true);
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo previsualizar');
      setPreviewItem(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewItem(null);
  };

  const renderIcon = (item: FsItem, big = false) => {
    const cls = big ? 'w-11 h-11' : 'w-5 h-5';
    if (item.isDirectory) return <Folder className={`${cls} text-amber-500 fill-amber-400/30 shrink-0`} />;
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(item.extension)) {
      return <FileImage className={`${cls} text-sky-600 shrink-0`} />;
    }
    if (['pdf', 'txt', 'csv', 'log', 'json', 'md'].includes(item.extension)) {
      return <FileText className={`${cls} text-rose-600 shrink-0`} />;
    }
    return <FileIcon className={`${cls} text-slate-500 shrink-0`} />;
  };

  const isPreviewable = (ext: string) => ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'txt', 'log', 'csv'].includes(ext);

  return (
    <div className="space-y-4 w-full max-w-[1680px] mx-auto px-3 sm:px-6 py-3 sm:py-4 animate-soft-fade-up">
      {/* Banner de Telemetría del FileServer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xs relative overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500" />
        <div className="flex items-start space-x-3.5">
          <div className="w-12 h-12 bg-gradient-to-br from-sky-500 to-indigo-600 text-white rounded-2xl shadow-md flex items-center justify-center shrink-0">
            <HardDrive className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Explorador de FileServer &amp; Almacenamiento
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Gestión integral tipo explorador de archivos sobre el repositorio institucional (carpetas, evidencias, documentos y espacio en disco).
            </p>
          </div>
        </div>

        {/* Medidor de Espacio en Disco estilo Windows */}
        <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 min-w-[300px] lg:w-[380px] space-y-2 shrink-0">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-slate-700 dark:text-slate-200 flex items-center space-x-1.5">
              <HardDrive className="w-3.5 h-3.5 text-sky-600" />
              <span>Volumen FileServer UNALM</span>
            </span>
            <span className="font-mono text-sky-700 dark:text-sky-300">{disk.usedPercent}% usado</span>
          </div>
          <div className="w-full h-3 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                disk.usedPercent >= 85 ? 'bg-rose-600' : disk.usedPercent >= 65 ? 'bg-amber-500' : 'bg-sky-600'
              }`}
              style={{ width: `${Math.min(100, Math.max(2, disk.usedPercent))}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
            <span>Usado: <strong className="text-slate-900 dark:text-white">{formatBytes(disk.usedBytes)}</strong></span>
            <span>Libre: <strong className="text-emerald-700 dark:text-emerald-400">{formatBytes(disk.freeBytes)}</strong></span>
            <span>Total: <strong>{formatBytes(disk.totalBytes)}</strong></span>
          </div>
        </div>
      </div>

      {/* Ventana Explorador estilo Windows */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xs hover:shadow-md transition-shadow duration-200 overflow-hidden relative">
        <div className="h-1 w-full bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500" />
        {/* Barra de Herramientas */}
        <div className="p-3.5 sm:p-4 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-2 flex-1 min-w-[260px]">
            <button
              type="button"
              disabled={!currentPath || loading}
              onClick={handleGoUp}
              title="Subir un nivel"
              className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ArrowUp className="w-4 h-4 text-slate-700 dark:text-slate-200" />
            </button>
            <button
              type="button"
              onClick={() => loadDirectory(currentPath)}
              title="Actualizar carpeta"
              className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-slate-700 dark:text-slate-200 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {/* Barra de ruta / Breadcrumb */}
            <div className="flex-1 flex items-center space-x-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => handleNavigate('')}
                className="inline-flex items-center space-x-1 font-bold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer shrink-0"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Raíz FileServer</span>
              </button>
              {breadcrumbs.map((b) => (
                <React.Fragment key={b.path}>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => handleNavigate(b.path)}
                    className="font-semibold text-slate-700 dark:text-slate-200 hover:text-sky-700 hover:underline cursor-pointer shrink-0"
                  >
                    {b.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar en carpeta..."
                className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs w-44"
              />
            </div>

            <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                title="Vista Detalles"
                className={`p-1.5 rounded-lg cursor-pointer ${viewMode === 'list' ? 'bg-sky-100 text-sky-700' : 'text-slate-400'}`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title="Vista Iconos"
                className={`p-1.5 rounded-lg cursor-pointer ${viewMode === 'grid' ? 'bg-sky-100 text-sky-700' : 'text-slate-400'}`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setNewFolderName('');
                setIsNewFolderOpen(true);
              }}
              className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-xl text-xs font-bold inline-flex items-center space-x-1.5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Nueva Carpeta</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handleUploadFiles}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{uploading ? 'Subiendo...' : 'Subir Archivos'}</span>
            </button>
          </div>
        </div>

        {/* Contenido */}
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center space-y-2 text-slate-400 text-xs">
            <Loader2 className="w-7 h-7 animate-spin text-sky-600" />
            <span>Leyendo contenido del FileServer...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 text-center space-y-2 text-slate-400">
            <Folder className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Carpeta vacía</p>
            <p className="text-xs">No hay archivos ni subcarpetas en esta ubicación.</p>
          </div>
        ) : viewMode === 'list' ? (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700 text-[11px]">
                  <th className="py-3 px-4 w-[42%]">NOMBRE</th>
                  <th className="py-3 px-3 w-[14%]">TIPO</th>
                  <th className="py-3 px-3 w-[12%]">TAMAÑO</th>
                  <th className="py-3 px-3 w-[16%]">MODIFICADO</th>
                  <th className="py-3 px-4 w-[16%] text-right">ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.map((item) => (
                  <tr
                    key={item.path}
                    onDoubleClick={() => (item.isDirectory ? handleNavigate(item.path) : isPreviewable(item.extension) && handlePreview(item))}
                    className="hover:bg-sky-50/50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <td
                      className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100"
                      onClick={() => item.isDirectory && handleNavigate(item.path)}
                    >
                      <div className="flex items-center space-x-2.5 min-w-0">
                        {renderIcon(item)}
                        <span className="truncate" title={item.name}>
                          {item.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                      {item.isDirectory ? 'Carpeta de archivos' : item.extension ? `Archivo .${item.extension.toUpperCase()}` : 'Archivo'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                      {item.isDirectory ? '—' : formatBytes(item.size)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px]">
                      {new Date(item.modifiedAt).toLocaleString('es-PE', {
                        timeZone: 'America/Lima',
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="flex items-center justify-end space-x-1">
                        {!item.isDirectory && isPreviewable(item.extension) && (
                          <button
                            type="button"
                            onClick={() => handlePreview(item)}
                            title="Vista previa"
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!item.isDirectory && (
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            title="Descargar"
                            className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(item);
                            setRenameValue(item.name);
                          }}
                          title="Renombrar"
                          className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Eliminar"
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {filteredItems.map((item) => (
              <div
                key={item.path}
                onDoubleClick={() => (item.isDirectory ? handleNavigate(item.path) : isPreviewable(item.extension) && handlePreview(item))}
                className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-300 hover:bg-sky-50/40 transition-all flex flex-col items-center text-center space-y-2 group"
              >
                <div
                  className="cursor-pointer py-1"
                  onClick={() => (item.isDirectory ? handleNavigate(item.path) : isPreviewable(item.extension) && handlePreview(item))}
                >
                  {renderIcon(item, true)}
                </div>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 line-clamp-2 w-full break-all" title={item.name}>
                  {item.name}
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  {item.isDirectory ? 'Carpeta' : formatBytes(item.size)}
                </span>
                <div className="flex items-center justify-center gap-1 pt-1">
                  {!item.isDirectory && (
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      className="p-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-700 cursor-pointer"
                      title="Descargar"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTarget(item);
                      setRenameValue(item.name);
                    }}
                    className="p-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-indigo-700 cursor-pointer"
                    title="Renombrar"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="p-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-rose-700 cursor-pointer"
                    title="Eliminar"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex items-center justify-between">
          <span>{filteredItems.length} elemento(s) en esta carpeta</span>
          <span>Doble clic en carpeta para abrir • Clic en acciones para descargar/renombrar/eliminar</span>
        </div>
      </div>

      {/* Modal Nueva Carpeta */}
      <Modal isOpen={isNewFolderOpen} onClose={() => setIsNewFolderOpen(false)} title="Nueva Carpeta en FileServer" maxWidth="md">
        <form onSubmit={handleCreateFolder} className="space-y-4">
          <input
            type="text"
            required
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Nombre de la carpeta..."
            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm"
            autoFocus
          />
          <div className="flex justify-end space-x-2">
            <button type="button" onClick={() => setIsNewFolderOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-600">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 bg-sky-600 text-white rounded-xl text-xs font-bold cursor-pointer">
              {submitting ? 'Creando...' : 'Crear Carpeta'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Renombrar */}
      <Modal isOpen={Boolean(renameTarget)} onClose={() => setRenameTarget(null)} title="Renombrar Elemento" maxWidth="md">
        <form onSubmit={handleRenameSubmit} className="space-y-4">
          <input
            type="text"
            required
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm"
            autoFocus
          />
          <div className="flex justify-end space-x-2">
            <button type="button" onClick={() => setRenameTarget(null)} className="px-4 py-2 text-xs font-bold text-slate-600">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold cursor-pointer">
              {submitting ? 'Guardando...' : 'Guardar Nombre'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Eliminar */}
      <Modal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Confirmar Eliminación" maxWidth="md">
        <div className="space-y-4">
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-2.5 text-xs text-rose-900">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <div>
              <p className="font-bold">¿Estás seguro de eliminar "{deleteTarget?.name}"?</p>
              {deleteTarget?.isDirectory && (
                <p className="mt-1">Atención: se eliminará la carpeta y todo su contenido de forma irreversible.</p>
              )}
            </div>
          </div>
          <div className="flex justify-end space-x-2">
            <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-xs font-bold text-slate-600">
              Cancelar
            </button>
            <button type="button" disabled={submitting} onClick={handleDeleteConfirm} className="px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold cursor-pointer">
              {submitting ? 'Eliminando...' : 'Eliminar Definitivamente'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Vista Previa */}
      <Modal isOpen={Boolean(previewItem)} onClose={closePreview} title={`Vista Previa: ${previewItem?.name || ''}`} maxWidth="4xl">
        <div className="min-h-[300px] flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-2xl overflow-hidden p-2">
          {previewLoading ? (
            <Loader2 className="w-8 h-8 animate-spin text-sky-600" />
          ) : previewUrl && previewItem?.extension === 'pdf' ? (
            <iframe src={previewUrl} title={previewItem.name} className="w-full h-[70vh] rounded-xl border-0" />
          ) : previewUrl ? (
            <img src={previewUrl} alt={previewItem?.name} className="max-h-[70vh] object-contain rounded-xl" />
          ) : null}
        </div>
      </Modal>
    </div>
  );
};
