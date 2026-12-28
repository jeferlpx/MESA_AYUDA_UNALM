import React, { useEffect, useRef, useState } from 'react';
import { Palette, Image as ImageIcon, Upload, Loader2, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '../services/api';
import { CATALOG_BANNER_GRADIENTS, getBannerGradientClass } from './SvgIconPicker';

export const CatalogBannerCustomizer: React.FC = () => {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<'gradient' | 'image'>('gradient');
  const [gradient, setGradient] = useState('unalm-modern');
  const [imageUrl, setImageUrl] = useState('');
  const [overlayOpacity, setOverlayOpacity] = useState(55);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.getCatalogBannerConfig();
        if (res.success && res.data) {
          setMode(res.data.mode === 'image' ? 'image' : 'gradient');
          setGradient(res.data.gradient || 'unalm-modern');
          setImageUrl(res.data.imageUrl || '');
          setOverlayOpacity(Number(res.data.overlayOpacity || 55));
        }
      } catch {
        // Silenciar
      }
    })();
  }, []);

  const handleSave = async (nextMode = mode, nextGradient = gradient, nextImage = imageUrl, nextOverlay = overlayOpacity) => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await api.updateCatalogBannerConfig({
        mode: nextMode,
        gradient: nextGradient,
        imageUrl: nextImage,
        overlayOpacity: nextOverlay,
      });
      if (res.success) {
        setMsg({ type: 'ok', text: 'Fondo del banner del catálogo actualizado.' });
      } else {
        setMsg({ type: 'err', text: res.message || 'No se pudo guardar.' });
      }
    } catch (err: any) {
      setMsg({ type: 'err', text: err?.message || 'Error al guardar.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMsg(null);
    try {
      const res = await api.uploadCatalogBannerImage(file);
      if (res.success && res.data?.url) {
        setImageUrl(res.data.url);
        setMode('image');
        setMsg({ type: 'ok', text: 'Imagen de fondo subida a catalog-assets/banners y activada.' });
      } else {
        setMsg({ type: 'err', text: res.message || 'Error al subir imagen.' });
      }
    } catch (err: any) {
      setMsg({ type: 'err', text: err?.message || 'Error al subir imagen.' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const gradClass = getBannerGradientClass(gradient);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
      >
        <div className="flex items-center space-x-3 text-left">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Palette className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Personalizar Banner del Catálogo de Servicios
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Elige un degradado moderno o sube una imagen de fondo (almacenada aparte en FileServer).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-block text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            {mode === 'image' && imageUrl ? 'Imagen Activa' : 'Degradado Activo'}
          </span>
          {expanded ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
        </div>
      </button>

      {expanded && (
        <div className="px-6 pb-6 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
          {/* Vista previa compacta */}
          <div
            className={`relative rounded-2xl overflow-hidden px-5 py-4 text-white shadow-md ${
              mode === 'image' && imageUrl ? 'bg-slate-900' : gradClass
            }`}
          >
            {mode === 'image' && imageUrl && (
              <>
                <img src={imageUrl} alt="Vista previa banner" className="absolute inset-0 w-full h-full object-cover" />
                <div
                  className="absolute inset-0 bg-slate-950"
                  style={{ opacity: overlayOpacity / 100 }}
                />
              </>
            )}
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Vista previa del banner compacto
                </span>
                <p className="text-sm font-extrabold">¿En qué servicio o requerimiento podemos ayudarte hoy?</p>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-white/95 text-slate-400 text-[11px] font-medium">
                Buscar servicio...
              </div>
            </div>
          </div>

          {/* Selector de modo */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMode('gradient')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center space-x-1.5 cursor-pointer ${
                mode === 'gradient'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Usar Degradado</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('image')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center space-x-1.5 cursor-pointer ${
                mode === 'image'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Usar Imagen de Fondo</span>
            </button>
          </div>

          {mode === 'gradient' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {CATALOG_BANNER_GRADIENTS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setGradient(preset.id)}
                  className={`rounded-2xl p-1 border-2 transition-all cursor-pointer ${
                    gradient === preset.id ? 'border-emerald-600 shadow-md scale-[1.02]' : 'border-transparent hover:border-slate-300'
                  }`}
                >
                  <div className={`h-12 rounded-xl ${preset.className} shadow-inner`} />
                  <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 block mt-1.5 truncate px-1">
                    {preset.name}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <input
                ref={fileRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={handleUploadBanner}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold inline-flex items-center space-x-2 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>{uploading ? 'Subiendo...' : 'Subir Imagen (PNG / JPG / WEBP)'}</span>
              </button>

              <div className="flex-1 space-y-1">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                  Oscuridad de capa para legibilidad del texto: {overlayOpacity}%
                </label>
                <input
                  type="range"
                  min={15}
                  max={85}
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              {msg && (
                <span
                  className={`text-xs font-semibold inline-flex items-center space-x-1.5 ${
                    msg.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{msg.text}</span>
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="px-5 py-2 rounded-xl bg-unalm-600 hover:bg-unalm-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Guardar Estilo del Banner'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
