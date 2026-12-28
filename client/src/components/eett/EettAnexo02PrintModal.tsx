import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FileSignature, Download, ExternalLink, RefreshCw, AlertTriangle } from 'lucide-react';
import { api } from '../../services/api';

interface EettAnexo02PrintModalProps {
  doc: any;
  fallbackJefatura?: string;
  fallbackCargo?: string;
  onClose: () => void;
}

export function buildPublicVerifyUrl(doc: any): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mesadeayuda.lamolina.edu.pe';
  const verifyCode = doc?.codigo_verificacion_qr || doc?.codigo_correlativo || '';
  return `${origin}/?verifyEett=${encodeURIComponent(verifyCode)}`;
}

export const EettAnexo02PrintModal: React.FC<EettAnexo02PrintModalProps> = ({
  doc,
  fallbackJefatura,
  fallbackCargo,
  onClose,
}) => {
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string>('');
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [loadingPdf, setLoadingPdf] = useState<boolean>(true);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const publicVerifyUrl =
    doc?.codigo_correlativo && doc.codigo_correlativo !== 'BORRADOR-ANEXO02' ? buildPublicVerifyUrl(doc) : '';

  useEffect(() => {
    if (!doc) return;
    let active = true;
    let createdUrl = '';

    setLoadingPdf(true);
    setPdfError(null);

    const payload = {
      ...doc,
      condiciones_anexo: {
        jefatura_firmante: fallbackJefatura,
        jefatura_cargo: fallbackCargo,
        ...(doc.condiciones_anexo || {}),
      },
    };

    api
      .fetchEettOfficialPdfBlob(payload)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setPdfBlob(blob);
        setPdfBlobUrl(createdUrl);
      })
      .catch((err: any) => {
        if (!active) return;
        setPdfError(err?.message || 'Error generando el archivo PDF Oficial.');
      })
      .finally(() => {
        if (active) setLoadingPdf(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [doc, fallbackJefatura, fallbackCargo]);

  if (!doc || typeof document === 'undefined') return null;

  const handleDownloadOfficialPdf = () => {
    if (!pdfBlob && !pdfBlobUrl) return;
    const url = pdfBlobUrl || (pdfBlob ? URL.createObjectURL(pdfBlob) : '');
    const a = document.createElement('a');
    a.href = url;
    a.download = `ANEXO_02_${doc.codigo_correlativo || 'BORRADOR'}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadSigned = async () => {
    if (!doc.id || !doc.firma_digital_ruta) return;
    try {
      await api.downloadEettSignedPdf(doc.id, `${doc.codigo_correlativo}_FIRMADO.pdf`);
    } catch {
      // Silenciado
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-slate-800/65 backdrop-blur-sm p-3 sm:p-5 flex flex-col items-center">
      {/* Barra superior institucional UNALM */}
      <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 border-t-4 border-t-emerald-700 p-3.5 sm:p-4 rounded-2xl mb-3 flex flex-wrap items-center justify-between gap-3 text-slate-900 dark:text-white shadow-xl">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 p-1 flex items-center justify-center shrink-0">
            <img src="./escudo-color.png" alt="UNALM" className="w-full h-full object-contain" />
          </div>
          <div>
            <span className="text-sm font-extrabold block text-slate-900 dark:text-white">
              Documento PDF Oficial UNALM — Anexo N° 02 ({doc.codigo_correlativo || 'Vista Previa'})
            </span>
            <span className="text-[11px] text-slate-500 flex items-center space-x-1">
              <FileSignature className="w-3 h-3 text-emerald-700" />
              <span>PDF vectorial oficial listo para descargar, imprimir o firmar digitalmente</span>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {publicVerifyUrl && (
            <a
              href={publicVerifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold inline-flex items-center space-x-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Check QR</span>
            </a>
          )}
          {doc.firma_digital_ruta && (
            <button
              type="button"
              onClick={handleDownloadSigned}
              className="px-3.5 py-2 bg-sky-700 hover:bg-sky-800 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>PDF Firmado</span>
            </button>
          )}
          <button
            type="button"
            disabled={loadingPdf || !pdfBlobUrl}
            onClick={handleDownloadOfficialPdf}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-extrabold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Descargar Archivo PDF (.pdf)</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 rounded-xl cursor-pointer transition-colors"
            title="Cerrar visor PDF"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Visor PDF Embebido Real */}
      <div className="w-full max-w-5xl flex-1 bg-slate-200 border border-slate-300 rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center">
        {loadingPdf ? (
          <div className="text-center text-slate-700 space-y-2 p-8 bg-white/90 rounded-2xl shadow-sm">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-emerald-700" />
            <p className="text-sm font-bold">Generando documento PDF Oficial Anexo N° 02...</p>
          </div>
        ) : pdfError ? (
          <div className="text-center text-rose-700 space-y-2 p-8 max-w-md bg-white rounded-2xl shadow-sm">
            <AlertTriangle className="w-8 h-8 mx-auto text-rose-500" />
            <p className="text-sm font-bold">{pdfError}</p>
          </div>
        ) : (
          <iframe
            src={pdfBlobUrl}
            title={`Anexo 02 ${doc.codigo_correlativo || 'PDF'}`}
            className="w-full h-full border-0 bg-white"
          />
        )}
      </div>
    </div>,
    document.body
  );
};
