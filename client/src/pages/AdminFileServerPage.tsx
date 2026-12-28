import React, { useState, useEffect, useMemo, useRef } from 'react';
import mammoth from 'mammoth';
import { api } from '../services/api';
import { Modal } from '../components/Modal';
import { PaginationControls } from '../components/PaginationControls';
import { useToast } from '../components/Toast';
import {
  HardDrive,
  Folder,
  FolderPlus,
  FileText,
  FileImage,
  FileSpreadsheet,
  FileCode2,
  FileAudio,
  FileVideo,
  FileArchive,
  File as FileIcon,
  Upload,
  Download,
  Trash2,
  Edit2,
  Eye,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Search,
  LayoutGrid,
  List,
  ChevronRight,
  Home,
  Loader2,
  AlertTriangle,
  Copy,
  Check,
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

type TypeFilter = 'ALL' | 'FOLDERS' | 'DOCS' | 'IMAGES' | 'MEDIA' | 'OTHER';
type SortField = 'name' | 'size' | 'modifiedAt';
type PreviewKind = 'image' | 'pdf' | 'docx' | 'csv' | 'text' | 'audio' | 'video' | 'unsupported';

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico']);
const DOC_EXTS = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'rtf', 'odt', 'ods']);
const TEXT_EXTS = new Set(['txt', 'log', 'json', 'md', 'xml', 'sql', 'js', 'ts', 'tsx', 'jsx', 'css', 'html', 'htm', 'ini', 'yml', 'yaml', 'sh', 'bat', 'ps1', 'conf']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'mkv']);
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz']);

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

function getPreviewKind(ext: string): PreviewKind {
  const e = (ext || '').toLowerCase();
  if (IMAGE_EXTS.has(e)) return 'image';
  if (e === 'pdf') return 'pdf';
  if (e === 'docx') return 'docx';
  if (e === 'csv') return 'csv';
  if (TEXT_EXTS.has(e)) return 'text';
  if (AUDIO_EXTS.has(e)) return 'audio';
  if (VIDEO_EXTS.has(e)) return 'video';
  return 'unsupported';
}

function sanitizeDocxHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if ((ch === ',' || ch === ';') && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    rows.push(cells);
    if (rows.length >= 250) break;
  }
  return rows;
}

export const AdminFileServerPage: React.FC = () => {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [currentPath, setCurrentPath] = useState('');
  const [disk, setDisk] = useState<DiskInfo>({ totalBytes: 0, freeBytes: 0, usedBytes: 0, usedPercent: 0 });
  const [items, setItems] = useState<FsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [isDragging, setIsDragging] = useState(false);

  // Modales CRUD
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<FsItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FsItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Vista Previa Multi-Formato
  const [previewItem, setPreviewItem] = useState<FsItem | null>(null);
  const [previewKind, setPreviewKind] = useState<PreviewKind>('unsupported');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string>('');
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [previewCsvRows, setPreviewCsvRows] = useState<string[][]>([]);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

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

  const folderStats = useMemo(() => {
    let folders = 0;
    let files = 0;
    let totalSize = 0;
    for (const item of items) {
      if (item.isDirectory) folders += 1;
      else {
        files += 1;
        totalSize += item.size || 0;
      }
    }
    return { folders, files, totalSize };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q)) return false;
      const ext = (item.extension || '').toLowerCase();
      if (typeFilter === 'FOLDERS') return item.isDirectory;
      if (typeFilter === 'IMAGES') return !item.isDirectory && IMAGE_EXTS.has(ext);
      if (typeFilter === 'DOCS') return !item.isDirectory && DOC_EXTS.has(ext);
      if (typeFilter === 'MEDIA') return !item.isDirectory && (AUDIO_EXTS.has(ext) || VIDEO_EXTS.has(ext));
      if (typeFilter === 'OTHER') {
        return !item.isDirectory && !IMAGE_EXTS.has(ext) && !DOC_EXTS.has(ext) && !AUDIO_EXTS.has(ext) && !VIDEO_EXTS.has(ext);
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      let cmp = 0;
      if (sortField === 'name') cmp = a.name.localeCompare(b.name, 'es', { numeric: true });
      else if (sortField === 'size') cmp = (a.size || 0) - (b.size || 0);
      else cmp = new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime();
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [items, search, typeFilter, sortField, sortDir]);

  useEffect(() => {
    setCurrentPage(1);
  }, [currentPath, search, typeFilter, sortField, sortDir, itemsPerPage]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / itemsPerPage));
  const paginatedItems = useMemo(() => {
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * itemsPerPage;
    return filteredItems.slice(start, start + itemsPerPage);
  }, [filteredItems, currentPage, totalPages, itemsPerPage]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'modifiedAt' ? 'desc' : 'asc');
    }
  };

  const handleNavigate = (nextPath: string) => {
    setSearch('');
    setTypeFilter('ALL');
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

  const uploadFileList = async (files: FileList | null) => {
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
    const kind = getPreviewKind(item.extension);
    setPreviewItem(item);
    setPreviewKind(kind);
    setPreviewError(null);
    setPreviewText('');
    setPreviewHtml('');
    setPreviewCsvRows([]);
    setCopiedText(false);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    if (kind === 'unsupported') {
      setPreviewLoading(false);
      return;
    }

    try {
      setPreviewLoading(true);
      const blob = await api.fetchFileServerBlob(item.path, true);

      if (kind === 'docx') {
        const buffer = await blob.arrayBuffer();
        const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
        setPreviewHtml(sanitizeDocxHtml(result.value));
      } else if (kind === 'csv') {
        const raw = await blob.text();
        setPreviewCsvRows(parseCsvRows(raw));
        setPreviewText(raw);
      } else if (kind === 'text') {
        let raw = await blob.text();
        if (item.extension.toLowerCase() === 'json') {
          try {
            raw = JSON.stringify(JSON.parse(raw), null, 2);
          } catch {
            // Keep raw text if invalid JSON
          }
        }
        setPreviewText(raw);
      } else {
        setPreviewUrl(URL.createObjectURL(blob));
      }
    } catch (err: any) {
      setPreviewError(err.message || 'No se pudo generar la vista previa de este archivo.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewItem(null);
    setPreviewText('');
    setPreviewHtml('');
    setPreviewCsvRows([]);
    setPreviewError(null);
  };

  const handleCopyPreviewText = async () => {
    if (!previewText) return;
    try {
      await navigator.clipboard.writeText(previewText);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      toast.error('No se pudo copiar al portapapeles');
    }
  };

  const renderIcon = (item: FsItem, big = false) => {
    const cls = big ? 'w-11 h-11' : 'w-5 h-5';
    const ext = (item.extension || '').toLowerCase();
    if (item.isDirectory) return <Folder className={`${cls} text-amber-500 fill-amber-400/25 shrink-0`} />;
    if (IMAGE_EXTS.has(ext)) return <FileImage className={`${cls} text-sky-600 dark:text-sky-400 shrink-0`} />;
    if (ext === 'pdf') return <FileText className={`${cls} text-rose-600 dark:text-rose-400 shrink-0`} />;
    if (ext === 'docx' || ext === 'doc' || ext === 'odt' || ext === 'rtf') {
      return <FileText className={`${cls} text-blue-600 dark:text-blue-400 shrink-0`} />;
    }
    if (ext === 'xls' || ext === 'xlsx' || ext === 'csv' || ext === 'ods') {
      return <FileSpreadsheet className={`${cls} text-emerald-600 dark:text-emerald-400 shrink-0`} />;
    }
    if (AUDIO_EXTS.has(ext)) return <FileAudio className={`${cls} text-purple-600 dark:text-purple-400 shrink-0`} />;
    if (VIDEO_EXTS.has(ext)) return <FileVideo className={`${cls} text-pink-600 dark:text-pink-400 shrink-0`} />;
    if (ARCHIVE_EXTS.has(ext)) return <FileArchive className={`${cls} text-amber-600 dark:text-amber-400 shrink-0`} />;
    if (TEXT_EXTS.has(ext)) return <FileCode2 className={`${cls} text-indigo-600 dark:text-indigo-400 shrink-0`} />;
    return <FileIcon className={`${cls} text-slate-500 dark:text-slate-400 shrink-0`} />;
  };

  const canPreview = (ext: string) => getPreviewKind(ext) !== 'unsupported';

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
    );
  };

  return (
    <div className="space-y-4 w-full max-w-[1680px] mx-auto px-3 sm:px-6 py-2 sm:py-3 animate-soft-fade-up">
      {/* Banner de Telemetría del FileServer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xs relative overflow-hidden flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500" />
        <div className="flex items-start space-x-3.5">
          <div className="w-12 h-12 bg-gradient-to-br from-sky-500 to-indigo-600 text-white rounded-2xl shadow-md flex items-center justify-center shrink-0">
            <HardDrive className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Explorador de FileServer &amp; Almacenamiento
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
              Gestión integral con lector integrado para <strong className="text-slate-700 dark:text-slate-200">DOCX, PDF, CSV, JSON, TXT, imágenes, audio y video</strong>.
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2.5 text-[11px] font-bold">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70 tabular-nums">
                {folderStats.folders} carpeta{folderStats.folders !== 1 ? 's' : ''}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/70 tabular-nums">
                {folderStats.files} archivo{folderStats.files !== 1 ? 's' : ''}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70 tabular-nums">
                Peso en carpeta: {formatBytes(folderStats.totalSize)}
              </span>
            </div>
          </div>
        </div>

        {/* Medidor de Espacio en Disco */}
        <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 min-w-[300px] xl:w-[390px] space-y-2 shrink-0">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-slate-700 dark:text-slate-200 flex items-center space-x-1.5">
              <HardDrive className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Volumen FileServer UNALM</span>
            </span>
            <span className={`font-mono ${disk.usedPercent >= 85 ? 'text-rose-600 dark:text-rose-400' : disk.usedPercent >= 65 ? 'text-amber-600 dark:text-amber-400' : 'text-sky-700 dark:text-sky-300'}`}>
              {disk.usedPercent}% usado
            </span>
          </div>
          <div className="w-full h-3 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 rounded-full ${
                disk.usedPercent >= 85 ? 'bg-gradient-to-r from-rose-500 to-red-600' : disk.usedPercent >= 65 ? 'bg-gradient-to-r from-amber-400 to-orange-500' : 'bg-gradient-to-r from-sky-500 to-indigo-500'
              }`}
              style={{ width: `${Math.min(100, Math.max(2, disk.usedPercent))}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
            <span>Usado: <strong className="text-slate-900 dark:text-white">{formatBytes(disk.usedBytes)}</strong></span>
            <span>Libre: <strong className="text-emerald-700 dark:text-emerald-400">{formatBytes(disk.freeBytes)}</strong></span>
            <span>Total: <strong className="text-slate-800 dark:text-slate-200">{formatBytes(disk.totalBytes)}</strong></span>
          </div>
        </div>
      </div>

      {/* Ventana Explorador estilo Windows con Drag & Drop */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          uploadFileList(e.dataTransfer.files);
        }}
        className={`bg-white dark:bg-slate-900 border rounded-3xl shadow-xs hover:shadow-md transition-all duration-200 overflow-hidden relative ${
          isDragging ? 'border-sky-500 ring-4 ring-sky-500/20' : 'border-slate-200/90 dark:border-slate-800'
        }`}
      >
        <div className="h-1 w-full bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500" />

        {isDragging && (
          <div className="absolute inset-0 z-20 bg-sky-500/15 dark:bg-sky-500/20 backdrop-blur-xs flex flex-col items-center justify-center pointer-events-none">
            <Upload className="w-12 h-12 text-sky-600 dark:text-sky-300 animate-bounce" />
            <p className="mt-2 text-sm font-black text-sky-900 dark:text-white">
              Suelta los archivos aquí para subirlos a {currentPath ? `/${currentPath}` : 'Raíz FileServer'}
            </p>
          </div>
        )}

        {/* Barra de Herramientas */}
        <div className="p-3.5 sm:p-4 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2 flex-1 min-w-[260px]">
              <button
                type="button"
                disabled={!currentPath || loading}
                onClick={handleGoUp}
                title="Subir un nivel"
                className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ArrowUp className="w-4 h-4 text-slate-700 dark:text-slate-200" />
              </button>
              <button
                type="button"
                onClick={() => loadDirectory(currentPath)}
                title="Actualizar carpeta"
                className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-4 h-4 text-slate-700 dark:text-slate-200 ${loading ? 'animate-spin' : ''}`} />
              </button>

              {/* Breadcrumb */}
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
                      className="font-semibold text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-sky-400 hover:underline cursor-pointer shrink-0"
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
                  className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs w-44 text-slate-800 dark:text-slate-100"
                />
              </div>

              <select
                value={itemsPerPage}
                onChange={(e) => setItemsPerPage(Number(e.target.value))}
                title="Elementos por página"
                className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                <option value={10}>10 / pág.</option>
                <option value={20}>20 / pág.</option>
                <option value={50}>50 / pág.</option>
              </select>

              <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  title="Vista Detalles"
                  className={`p-1.5 rounded-lg cursor-pointer transition-colors ${viewMode === 'list' ? 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'}`}
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Vista Iconos"
                  className={`p-1.5 rounded-lg cursor-pointer transition-colors ${viewMode === 'grid' ? 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'}`}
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
                className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded-xl text-xs font-bold inline-flex items-center space-x-1.5 cursor-pointer transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Nueva Carpeta</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(e) => uploadFileList(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-1.5 bg-gradient-to-r from-sky-600 to-indigo-600 hover:brightness-110 text-white rounded-xl text-xs font-bold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 shadow-xs transition-all"
              >
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>{uploading ? 'Subiendo...' : 'Subir Archivos'}</span>
              </button>
            </div>
          </div>

          {/* Chips de Filtro por Tipo */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'ALL', label: 'Todos' },
                { key: 'FOLDERS', label: 'Carpetas' },
                { key: 'DOCS', label: 'Documentos' },
                { key: 'IMAGES', label: 'Imágenes' },
                { key: 'MEDIA', label: 'Audio / Video' },
                { key: 'OTHER', label: 'Otros' },
              ] as { key: TypeFilter; label: string }[]
            ).map((chip) => {
              const active = typeFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setTypeFilter(chip.key)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer border ${
                    active
                      ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Contenido */}
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center space-y-2 text-slate-400 text-xs">
            <Loader2 className="w-7 h-7 animate-spin text-sky-600 dark:text-sky-400" />
            <span>Leyendo contenido del FileServer...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 text-center space-y-2 text-slate-400">
            <Folder className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Sin elementos para mostrar</p>
            <p className="text-xs">No hay archivos ni subcarpetas que coincidan con los filtros actuales.</p>
          </div>
        ) : viewMode === 'list' ? (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-200 font-extrabold uppercase border-b border-slate-200 dark:border-slate-700 text-[10.5px] tracking-wider select-none">
                  <th
                    onClick={() => handleSort('name')}
                    className="py-3 px-4 w-[42%] cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1">NOMBRE {renderSortIcon('name')}</span>
                  </th>
                  <th className="py-3 px-3 w-[14%]">TIPO</th>
                  <th
                    onClick={() => handleSort('size')}
                    className="py-3 px-3 w-[12%] cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1">TAMAÑO {renderSortIcon('size')}</span>
                  </th>
                  <th
                    onClick={() => handleSort('modifiedAt')}
                    className="py-3 px-3 w-[16%] cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1">MODIFICADO {renderSortIcon('modifiedAt')}</span>
                  </th>
                  <th className="py-3 px-4 w-[16%] text-right">ACCIONES</th>
                </tr>
              </thead>
              <tbody key={`${currentPath}-${currentPage}-${typeFilter}-${sortField}-${sortDir}`} className="divide-y divide-slate-100 dark:divide-slate-800/80 animate-tab-panel">
                {paginatedItems.map((item) => (
                  <tr
                    key={item.path}
                    onDoubleClick={() => (item.isDirectory ? handleNavigate(item.path) : handlePreview(item))}
                    className="hover:bg-sky-50/50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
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
                        {!item.isDirectory && canPreview(item.extension) && (
                          <span className="hidden xl:inline-flex px-1.5 py-0.5 rounded-md text-[9px] font-extrabold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/70 uppercase shrink-0">
                            Vista previa
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                      {item.isDirectory ? 'Carpeta' : item.extension ? `.${item.extension.toUpperCase()}` : 'Archivo'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {item.isDirectory ? '—' : formatBytes(item.size)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 font-mono text-[11px] tabular-nums">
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
                        {!item.isDirectory && (
                          <button
                            type="button"
                            onClick={() => handlePreview(item)}
                            title={canPreview(item.extension) ? 'Abrir en lector / vista previa' : 'Ver información'}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!item.isDirectory && (
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            title="Descargar"
                            className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 cursor-pointer transition-colors"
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
                          className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 cursor-pointer transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Eliminar"
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 cursor-pointer transition-colors"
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
          <div
            key={`${currentPath}-${currentPage}-${typeFilter}-grid`}
            className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 animate-tab-panel"
          >
            {paginatedItems.map((item) => (
              <div
                key={item.path}
                onDoubleClick={() => (item.isDirectory ? handleNavigate(item.path) : handlePreview(item))}
                className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-300 dark:hover:border-sky-700 hover:bg-sky-50/40 dark:hover:bg-slate-800/80 transition-all flex flex-col items-center text-center space-y-2 group"
              >
                <div
                  className="cursor-pointer py-1"
                  onClick={() => (item.isDirectory ? handleNavigate(item.path) : handlePreview(item))}
                >
                  {renderIcon(item, true)}
                </div>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 line-clamp-2 w-full break-all" title={item.name}>
                  {item.name}
                </span>
                <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                  {item.isDirectory ? 'Carpeta' : formatBytes(item.size)}
                </span>
                <div className="flex items-center justify-center gap-1 pt-1">
                  {!item.isDirectory && (
                    <button
                      type="button"
                      onClick={() => handlePreview(item)}
                      className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      title="Vista previa"
                    >
                      <Eye className="w-3 h-3" />
                    </button>
                  )}
                  {!item.isDirectory && (
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 cursor-pointer"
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
                    className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-indigo-700 dark:text-indigo-300 cursor-pointer"
                    title="Renombrar"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-300 cursor-pointer"
                    title="Eliminar"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Paginación compartida */}
        <PaginationControls
          currentPage={currentPage}
          totalItems={filteredItems.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          itemLabel="elementos"
        />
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
            className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-xl text-sm"
            autoFocus
          />
          <div className="flex justify-end space-x-2">
            <button type="button" onClick={() => setIsNewFolderOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold cursor-pointer">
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
            className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-xl text-sm"
            autoFocus
          />
          <div className="flex justify-end space-x-2">
            <button type="button" onClick={() => setRenameTarget(null)} className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer">
              {submitting ? 'Guardando...' : 'Guardar Nombre'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Eliminar */}
      <Modal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Confirmar Eliminación" maxWidth="md">
        <div className="space-y-4">
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl flex items-start space-x-2.5 text-xs text-rose-900 dark:text-rose-200">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <div>
              <p className="font-bold">¿Estás seguro de eliminar "{deleteTarget?.name}"?</p>
              {deleteTarget?.isDirectory && (
                <p className="mt-1">Atención: se eliminará la carpeta y todo su contenido de forma irreversible.</p>
              )}
            </div>
          </div>
          <div className="flex justify-end space-x-2">
            <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
              Cancelar
            </button>
            <button type="button" disabled={submitting} onClick={handleDeleteConfirm} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer">
              {submitting ? 'Eliminando...' : 'Eliminar Definitivamente'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Lector / Vista Previa Multi-Formato */}
      <Modal
        isOpen={Boolean(previewItem)}
        onClose={closePreview}
        title={`Lector de Archivos: ${previewItem?.name || ''}`}
        maxWidth="4xl"
      >
        <div className="space-y-3">
          {previewItem && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
              <div className="flex items-center gap-2 font-semibold">
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono uppercase text-[10px]">
                  .{previewItem.extension || 'archivo'}
                </span>
                <span className="tabular-nums">{formatBytes(previewItem.size)}</span>
              </div>
              <div className="flex items-center gap-2">
                {(previewKind === 'text' || previewKind === 'csv') && previewText && (
                  <button
                    type="button"
                    onClick={handleCopyPreviewText}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedText ? 'Copiado' : 'Copiar texto'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDownload(previewItem)}
                  className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </button>
              </div>
            </div>
          )}

          <div className="min-h-[300px] max-h-[72vh] overflow-auto bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-center">
            {previewLoading ? (
              <div className="flex flex-col items-center gap-2 text-slate-400 text-xs">
                <Loader2 className="w-8 h-8 animate-spin text-sky-600" />
                <span>Cargando lector de documento...</span>
              </div>
            ) : previewError ? (
              <div className="text-center space-y-2 text-rose-600 dark:text-rose-400 text-xs p-6">
                <AlertTriangle className="w-8 h-8 mx-auto" />
                <p className="font-bold">{previewError}</p>
              </div>
            ) : previewKind === 'pdf' && previewUrl ? (
              <iframe src={previewUrl} title={previewItem?.name} className="w-full h-[68vh] rounded-xl border-0 bg-white" />
            ) : previewKind === 'image' && previewUrl ? (
              <img src={previewUrl} alt={previewItem?.name} className="max-h-[68vh] object-contain rounded-xl shadow-sm" />
            ) : previewKind === 'docx' ? (
              <div
                className="w-full bg-white text-slate-900 rounded-xl shadow-sm p-6 sm:p-8 text-sm leading-relaxed space-y-3 [&_h1]:text-xl [&_h1]:font-black [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-2 [&_th]:py-1"
                dangerouslySetInnerHTML={{ __html: previewHtml || '<p class="text-slate-400 italic">El documento no contiene texto visible.</p>' }}
              />
            ) : previewKind === 'csv' && previewCsvRows.length > 0 ? (
              <div className="w-full overflow-auto bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 self-start">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0">
                    <tr>
                      {previewCsvRows[0].map((col, idx) => (
                        <th key={idx} className="px-3 py-2 font-extrabold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 whitespace-nowrap">
                          {col || `Col ${idx + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {previewCsvRows.slice(1).map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : previewKind === 'text' ? (
              <pre className="w-full self-start bg-slate-950 text-slate-100 rounded-xl p-4 text-xs font-mono leading-relaxed overflow-auto whitespace-pre-wrap break-words">
                {previewText || '(Archivo vacío)'}
              </pre>
            ) : previewKind === 'audio' && previewUrl ? (
              <audio controls src={previewUrl} className="w-full max-w-lg" />
            ) : previewKind === 'video' && previewUrl ? (
              <video controls src={previewUrl} className="max-h-[66vh] w-full rounded-xl bg-black" />
            ) : (
              <div className="text-center space-y-2 text-slate-500 dark:text-slate-400 p-8">
                <FileIcon className="w-12 h-12 mx-auto opacity-50" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  Vista previa no disponible para .{previewItem?.extension?.toUpperCase() || 'archivo'}
                </p>
                <p className="text-xs">
                  {previewItem?.extension === 'doc'
                    ? 'El formato Word antiguo (.doc) no soporta lectura directa en navegador. Descárgalo o conviértelo a .docx.'
                    : 'Usa el botón Descargar para abrir este archivo en tu equipo.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};
