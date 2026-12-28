import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import {
  CheckCircle2,
  ShieldCheck,
  Search,
  AlertTriangle,
  XCircle,
  Clock,
  FileSignature,
  ArrowLeft,
  QrCode,
  FileCheck,
  UserCheck,
  Building2,
  Calendar,
  Hash,
} from 'lucide-react';

interface EettPublicVerifyPageProps {
  initialCode?: string;
}

const PHASES = [
  { key: 1, label: 'Requerimiento' },
  { key: 2, label: 'Borrador' },
  { key: 3, label: 'Revisión OTIC' },
  { key: 4, label: 'Validado OTIC' },
  { key: 5, label: 'Firma / V°B°' },
];

function computeCurrentPhase(doc: any): number {
  if (!doc) return 1;
  if (doc.firma_digital_estado && doc.firma_digital_estado !== 'PENDIENTE' && doc.estado === 'VALIDADO_OTIC') {
    return 5;
  }
  if (doc.estado === 'VALIDADO_OTIC') return 4;
  if (doc.estado === 'EN_REVISION_OTIC' || doc.estado === 'OBSERVADO') return 3;
  if (doc.estado === 'BORRADOR') return 2;
  return 1;
}

export const EettPublicVerifyPage: React.FC<EettPublicVerifyPageProps> = ({ initialCode = '' }) => {
  const [queryCode, setQueryCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [doc, setDoc] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfHashCheck, setPdfHashCheck] = useState<{
    fileName: string;
    computedSha256: string;
    matches: boolean | null;
  } | null>(null);

  const performVerify = async (codeToVerify: string) => {
    const clean = codeToVerify.trim();
    if (clean.length < 4) {
      setErrorMsg('Ingrese un código correlativo (ej. EETT-2026-00001) o código QR válido.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setPdfHashCheck(null);
    try {
      const res = await api.verifyEettPublicQr(clean);
      if (res.success && res.data) {
        setDoc(res.data);
      } else {
        setDoc(null);
        setErrorMsg(res.message || 'No se encontró ningún documento con ese código.');
      }
    } catch (err: any) {
      setDoc(null);
      setErrorMsg(err?.message || 'Documento no encontrado en el registro institucional UNALM.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode && initialCode.trim().length >= 4) {
      performVerify(initialCode);
    }
  }, [initialCode]);

  const handleLocalPdfShaVerify = async (file?: File | null) => {
    if (!file || !doc) return;
    try {
      const buf = await file.arrayBuffer();
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', buf);
      const hashHex = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const expected = String(doc.firma_digital_sha256 || '').toLowerCase();
      setPdfHashCheck({
        fileName: file.name,
        computedSha256: hashHex,
        matches: expected ? hashHex === expected : null,
      });
    } catch {
      setPdfHashCheck(null);
    }
  };

  const currentPhase = computeCurrentPhase(doc);

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/70 via-slate-50 to-sky-50/50 text-slate-800 flex flex-col">
      {/* Cabecera Institucional Luminosa UNALM */}
      <header className="bg-white border-b-4 border-emerald-700 shadow-xs">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 p-1.5 shadow-xs flex items-center justify-center shrink-0">
              <img src="./escudo-color.png" alt="Escudo UNALM" className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-700 block">
                Portal Público de Verificación Institucional • Sin Login
              </span>
              <h1 className="text-sm sm:text-base font-black text-slate-900 leading-tight">
                Universidad Nacional Agraria La Molina — OTIC
              </h1>
            </div>
          </div>

          <a
            href="./"
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-xs font-bold text-slate-700 hover:text-emerald-800 inline-flex items-center space-x-1.5 transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ir a Mesa de Ayuda</span>
          </a>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Buscador Rápido de Código QR / Correlativo */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            performVerify(queryCode);
          }}
          className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-3"
        >
          <div className="flex items-center space-x-2 text-xs font-extrabold text-emerald-800 uppercase tracking-wider">
            <QrCode className="w-4 h-4 text-emerald-700" />
            <span>Validación Oficial de Autenticidad — Anexo N° 02 (EE.TT. / TDR)</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={queryCode}
                onChange={(e) => setQueryCode(e.target.value)}
                placeholder="Ingrese Código EE.TT. (ej. EETT-2026-00001) o Código QR..."
                className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-300 rounded-2xl text-sm text-slate-900 placeholder-slate-400 focus:ring-2 focus:ring-emerald-600 outline-none font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-2xl text-xs font-black tracking-wide shadow-sm cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Verificando...' : 'Verificar Autenticidad'}
            </button>
          </div>
        </form>

        {/* Mensaje de Error / No Encontrado */}
        {errorMsg && (
          <div className="bg-rose-50 border border-rose-300 rounded-3xl p-6 flex items-start space-x-4 shadow-sm">
            <XCircle className="w-8 h-8 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-black text-rose-900">Documento No Verificado</h2>
              <p className="text-xs text-rose-700 mt-1">{errorMsg}</p>
            </div>
          </div>
        )}

        {/* Resultado Oficial CHECK de Validación */}
        {doc && (
          <div className="space-y-5 animate-fade-in">
            {/* Banner Principal CHECK */}
            <div
              className={`rounded-3xl p-6 sm:p-8 border shadow-md ${
                doc.estado === 'VALIDADO_OTIC'
                  ? 'bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-700 border-emerald-600 text-white'
                  : doc.estado === 'RECHAZADO' || doc.estado === 'OBSERVADO'
                    ? 'bg-gradient-to-r from-amber-600 to-rose-700 border-amber-500 text-white'
                    : 'bg-gradient-to-r from-sky-800 to-indigo-800 border-sky-700 text-white'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start space-x-4">
                  <div className="w-14 h-14 rounded-2xl bg-white p-2 flex items-center justify-center shrink-0 shadow-md">
                    {doc.estado === 'VALIDADO_OTIC' ? (
                      <CheckCircle2 className="w-9 h-9 text-emerald-700" />
                    ) : doc.estado === 'OBSERVADO' || doc.estado === 'RECHAZADO' ? (
                      <AlertTriangle className="w-9 h-9 text-amber-600" />
                    ) : (
                      <Clock className="w-9 h-9 text-sky-700" />
                    )}
                  </div>

                  <div>
                    <span className="text-[11px] font-black uppercase tracking-widest text-emerald-100">
                      {doc.estado === 'VALIDADO_OTIC'
                        ? 'CHECK OFICIAL • DOCUMENTO LEGÍTIMO'
                        : `ESTADO ACTUAL: ${String(doc.estado || '').replace(/_/g, ' ')}`}
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                      {doc.estado === 'VALIDADO_OTIC'
                        ? 'Especificación Técnica Validada por OTIC UNALM'
                        : 'Documento en Proceso — Aún sin Aprobación Final VALIDADO_OTIC'}
                    </h2>
                    <p className="text-xs text-white/90 mt-1">
                      Registro: <span className="font-mono font-bold text-white">{doc.codigo_correlativo}</span>
                      {' • '}QR Token: <span className="font-mono">{doc.codigo_verificacion_qr}</span>
                    </p>
                  </div>
                </div>

                {doc.firma_digital_estado && doc.firma_digital_estado !== 'PENDIENTE' && (
                  <div className="px-4 py-2.5 rounded-2xl bg-white/15 border border-white/30 text-white text-xs font-extrabold flex items-center space-x-2 shrink-0">
                    <FileSignature className="w-4 h-4" />
                    <span>{String(doc.firma_digital_estado).replace(/_/g, ' ')}</span>
                  </div>
                )}
              </div>

              {/* Trazabilidad Visual de las 5 Fases */}
              <div className="mt-6 pt-5 border-t border-white/20">
                <p className="text-[10px] font-black uppercase tracking-wider text-white/80 mb-3">
                  Progreso de Fases del Documento
                </p>
                <div className="grid grid-cols-5 gap-2">
                  {PHASES.map((p) => {
                    const completed = currentPhase >= p.key;
                    const isCurrent = currentPhase === p.key;
                    return (
                      <div key={p.key} className="flex flex-col items-center text-center space-y-1.5">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black border transition-all ${
                            completed
                              ? 'bg-white text-emerald-800 border-white shadow-sm'
                              : 'bg-black/20 text-white/60 border-white/25'
                          } ${isCurrent ? 'ring-4 ring-white/30' : ''}`}
                        >
                          {completed ? '✓' : p.key}
                        </div>
                        <span
                          className={`text-[10px] sm:text-[11px] font-bold leading-tight ${
                            completed ? 'text-white' : 'text-white/65'
                          }`}
                        >
                          {p.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Tarjetas Blancas Limpias: Quién Validó + Sello Institucional con Escudo */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3">
                <div className="flex items-center space-x-2 text-xs font-black text-emerald-800 uppercase">
                  <UserCheck className="w-4 h-4 text-emerald-700" />
                  <span>Aprobación y Validación OTIC</span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                    <span className="text-[10px] text-emerald-800 uppercase font-bold block">
                      Validado por (Especialista / OTIC)
                    </span>
                    <span className="text-sm font-black text-slate-900">
                      {doc.validador_nombre || 'Pendiente de validación OTIC'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-500 flex items-center space-x-1">
                        <Calendar className="w-3 h-3" />
                        <span>Fecha Validación</span>
                      </span>
                      <span className="font-bold text-slate-800 block mt-0.5">
                        {doc.fecha_validacion ? new Date(doc.fecha_validacion).toLocaleString('es-PE') : 'Pendiente'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Jefatura Anexo 02</span>
                      <span className="font-bold text-slate-800 block mt-0.5">{doc.jefatura_firmante}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3">
                <div className="flex items-center space-x-2 text-xs font-black text-sky-900 uppercase">
                  <ShieldCheck className="w-4 h-4 text-sky-700" />
                  <span>Firma Digital &amp; Sello Institucional</span>
                </div>
                {doc.firma_resumen ? (
                  <div className="space-y-2 text-xs">
                    <div className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-300 flex items-center space-x-3">
                      <img
                        src="./escudo-color.png"
                        alt="Escudo UNALM"
                        className="w-10 h-10 object-contain shrink-0 bg-white p-1 rounded-xl border border-emerald-200"
                      />
                      <div className="min-w-0">
                        <span className="text-[10px] text-emerald-800 font-black uppercase block">
                          Firmante Digital ({doc.firma_resumen.signMode})
                        </span>
                        <span className="text-sm font-black text-slate-900 block truncate">
                          {doc.firma_resumen.firmanteNombre}
                        </span>
                        {doc.firma_resumen.certificadoEmisor && (
                          <span className="text-[11px] text-slate-600 block truncate">
                            {doc.firma_resumen.certificadoEmisor}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-500 flex items-center space-x-1">
                        <Hash className="w-3 h-3" />
                        <span>Huella SHA-256 Registrada</span>
                      </span>
                      <span className="font-mono text-[10px] text-emerald-800 break-all block mt-0.5">
                        {doc.firma_digital_sha256}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                    Este documento aún no registra firma digital ni sello SHA-256 adjunto.
                  </div>
                )}
              </div>
            </div>

            {/* Datos Oficiales del Requerimiento */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4 text-xs">
              <div className="flex items-center space-x-2 font-black text-slate-800 uppercase">
                <Building2 className="w-4 h-4 text-emerald-700" />
                <span>Detalle del Bien y Unidad Solicitante</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-500 uppercase font-bold block">Denominación del Bien</span>
                  <span className="text-sm font-extrabold text-slate-900">{doc.nombre_equipo}</span>
                  <p className="text-[11px] text-slate-600 mt-1">{doc.objeto_contratacion}</p>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Cantidad / Medida</span>
                    <span className="font-black text-slate-900">
                      {doc.cantidad} {doc.unidad_medida}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Parámetros Técnicos</span>
                    <span className="font-bold text-emerald-700">{doc.specs_count} especificaciones</span>
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-500 block">Área Usuaria / Solicitante</span>
                  <span className="font-bold text-slate-800">{doc.dependencia_solicitante}</span>
                  <span className="text-[11px] text-slate-500 block">{doc.solicitante_nombre}</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-500 block">Unidad Operativa</span>
                  <span className="font-bold text-slate-800">{doc.unidad_operativa}</span>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-500 block">Modalidad / POI-PEI</span>
                  <span className="font-bold text-slate-800 block">{doc.modalidad_compra}</span>
                  <span className="font-mono text-[11px] text-slate-500">{doc.codigo_poi_pei}</span>
                </div>
              </div>
            </div>

            {/* Verificador Criptográfico Local de PDF */}
            {doc.has_signed_pdf && doc.firma_digital_sha256 && (
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3 text-xs">
                <div className="flex items-center space-x-2 font-black text-sky-900 uppercase">
                  <FileCheck className="w-4 h-4 text-sky-700" />
                  <span>Comprobar Integridad de un PDF Entregado (Local en su Navegador)</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Seleccione el archivo PDF que le entregaron para comprobar al 100% que coincide con la huella criptográfica UNALM.
                </p>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => handleLocalPdfShaVerify(e.target.files?.[0])}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-sky-700 file:text-white hover:file:bg-sky-800 cursor-pointer"
                />
                {pdfHashCheck && (
                  <div
                    className={`p-3 rounded-2xl border font-bold ${
                      pdfHashCheck.matches
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : 'bg-rose-50 border-rose-300 text-rose-900'
                    }`}
                  >
                    {pdfHashCheck.matches
                      ? `✓ AUTÉNTICO: "${pdfHashCheck.fileName}" coincide exactamente con la huella SHA-256 oficial.`
                      : `✕ ALERTA: "${pdfHashCheck.fileName}" NO coincide con la huella SHA-256 registrada (${pdfHashCheck.computedSha256.slice(0, 16)}...).`}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
