import React, { useEffect, useState } from 'react';
import { API_BASE, api } from '../../services/api';
import { useToast } from '../Toast';
import {
  FileSignature,
  Upload,
  Download,
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  ExternalLink,
  Laptop,
  RefreshCw,
} from 'lucide-react';
import { buildPublicVerifyUrl } from './EettAnexo02PrintModal';

interface EettDigitalSignPanelProps {
  solicitud: any;
  defaultSignerName: string;
  defaultSignerCargo: string;
  onOpenPrintModal: () => void;
  onSignedSuccess: (updatedSolicitud: any) => void;
}

const AGENT_CANDIDATE_HOSTS = ['http://127.0.0.1:48596', 'http://localhost:48596'];

export const EettDigitalSignPanel: React.FC<EettDigitalSignPanelProps> = ({
  solicitud,
  defaultSignerName,
  defaultSignerCargo,
  onSignedSuccess,
}) => {
  const toast = useToast();
  const [signChannel, setSignChannel] = useState<'BROWSER' | 'UPLOAD_PDF'>('BROWSER');
  const [browserSubMode, setBrowserSubMode] = useState<'LOCAL_AGENT' | 'INSTITUTIONAL_VB'>('LOCAL_AGENT');

  const [signerName, setSignerName] = useState(defaultSignerName);
  const [signNote, setSignNote] = useState('V°B° Técnico OTIC conforme a especificaciones técnicas UNALM');
  const [autoValidateOtic, setAutoValidateOtic] = useState(solicitud.estado !== 'VALIDADO_OTIC');

  // Agente Local PC (Windows CertStore / Token USB / DNIe)
  const [checkingAgent, setCheckingAgent] = useState(false);
  const [agentBaseUrl, setAgentBaseUrl] = useState<string | null>(null);
  const [pcCerts, setPcCerts] = useState<any[]>([]);
  const [selectedThumbprint, setSelectedThumbprint] = useState('');

  // Subir PDF firmado
  const [signedPdfFile, setSignedPdfFile] = useState<File | null>(null);
  const [certIssuerText, setCertIssuerText] = useState('Certificado Digital PC / Token USB / DNIe / ReFirma');
  const [certSerialText, setCertSerialText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const probeLocalAgent = async () => {
    setCheckingAgent(true);
    let connectedHost: string | null = null;
    for (const base of AGENT_CANDIDATE_HOSTS) {
      try {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 1800);
        const rHealth = await fetch(`${base}/health`, { signal: controller.signal });
        clearTimeout(t);
        if (rHealth.ok) {
          connectedHost = base;
          break;
        }
      } catch {
        // Probar siguiente host
      }
    }

    if (!connectedHost) {
      setAgentBaseUrl(null);
      setPcCerts([]);
      setCheckingAgent(false);
      return;
    }

    try {
      const rCerts = await fetch(`${connectedHost}/certificates`);
      const jCerts = await rCerts.json();
      setAgentBaseUrl(connectedHost);
      const certs = Array.isArray(jCerts.certificates) ? jCerts.certificates : [];
      setPcCerts(certs);
      if (certs.length > 0) {
        setSelectedThumbprint((prev) => prev || certs[0].thumbprint);
        if (certs[0].cn) setSignerName(certs[0].cn);
      }
    } catch {
      setAgentBaseUrl(null);
      setPcCerts([]);
    } finally {
      setCheckingAgent(false);
    }
  };

  useEffect(() => {
    if (signChannel === 'BROWSER' && browserSubMode === 'LOCAL_AGENT') {
      probeLocalAgent();
    }
  }, [signChannel, browserSubMode]);

  const handleDownloadOfficialForSigning = async () => {
    setDownloadingPdf(true);
    try {
      const blob = await api.fetchEettOfficialPdfBlob(solicitud);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ANEXO_02_${solicitud.codigo_correlativo}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err?.message || 'Error descargando PDF oficial');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSignInBrowser = async () => {
    setSubmitting(true);
    try {
      const canonicalPayload = JSON.stringify({
        codigo_correlativo: solicitud.codigo_correlativo,
        nombre_equipo: solicitud.nombre_equipo,
        cantidad: solicitud.cantidad,
        unidad_medida: solicitud.unidad_medida,
        objeto_contratacion: solicitud.objeto_contratacion,
        especificaciones: solicitud.especificaciones,
        garantia_condiciones: solicitud.garantia_condiciones,
      });

      if (browserSubMode === 'LOCAL_AGENT') {
        if (!agentBaseUrl || !selectedThumbprint) {
          toast.error('Inicie el Conector PC UNALM y seleccione un certificado instalado.');
          setSubmitting(false);
          return;
        }

        const rSign = await fetch(`${agentBaseUrl}/sign`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ thumbprint: selectedThumbprint, canonicalPayload }),
        });
        const jSign = await rSign.json();
        if (!rSign.ok || !jSign.ok) {
          throw new Error(jSign.message || 'No se pudo firmar con el certificado de la PC');
        }

        const res = await api.signEettFromBrowser(solicitud.id, {
          mode: 'LOCAL_AGENT',
          certificatePem: jSign.certificatePem,
          signatureBase64: jSign.signatureBase64,
          canonicalPayload,
          firmanteNombre: signerName.trim() || jSign.cn,
          firmanteCargo: defaultSignerCargo,
          observacionFirma: signNote.trim(),
          firmaEstado: autoValidateOtic ? 'FIRMADO_COMPLETO' : 'VB_TECNICO_FIRMADO',
          aprobarValidadoOtic: autoValidateOtic,
        });

        if (res.success) {
          toast.success(res.message, 'Certificado de PC Verificado');
          onSignedSuccess(res.data);
        }
      } else {
        const res = await api.signEettFromBrowser(solicitud.id, {
          mode: 'INSTITUTIONAL_VB',
          canonicalPayload,
          firmanteNombre: signerName.trim() || defaultSignerName,
          firmanteCargo: defaultSignerCargo,
          observacionFirma: signNote.trim(),
          firmaEstado: autoValidateOtic ? 'FIRMADO_COMPLETO' : 'VB_TECNICO_FIRMADO',
          aprobarValidadoOtic: autoValidateOtic,
        });

        if (res.success) {
          toast.success(res.message, 'V°B° Registrado desde Navegador');
          onSignedSuccess(res.data);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error ejecutando firma digital en navegador');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadSignedPdf = async () => {
    if (!signedPdfFile) {
      toast.error('Seleccione el documento PDF firmado digitalmente (.pdf).');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('signedPdf', signedPdfFile);
      fd.append('firmanteNombre', signerName.trim() || defaultSignerName);
      fd.append('firmanteCargo', defaultSignerCargo);
      fd.append('certificadoEmisor', certIssuerText.trim());
      fd.append('numeroSerieCertificado', certSerialText.trim());
      fd.append('observacionFirma', signNote.trim());
      fd.append('firmaEstado', autoValidateOtic ? 'FIRMADO_COMPLETO' : 'VB_TECNICO_FIRMADO');
      fd.append('aprobarValidadoOtic', String(autoValidateOtic));

      const res = await api.uploadEettSignedPdf(solicitud.id, fd);
      if (res.success) {
        toast.success(res.message, 'PDF Firmado Custodiado');
        setSignedPdfFile(null);
        onSignedSuccess(res.data);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error subiendo PDF firmado digitalmente');
    } finally {
      setSubmitting(false);
    }
  };

  const publicUrl = buildPublicVerifyUrl(solicitud);
  const agentDownloadUrl = `${API_BASE}/eett/signer-agent/download`;

  return (
    <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50/90 via-white to-emerald-50/70 dark:from-indigo-950/35 dark:via-slate-900 dark:to-emerald-950/25 border border-indigo-200 dark:border-indigo-800 space-y-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-black text-indigo-950 dark:text-indigo-200 flex items-center space-x-1.5">
            <FileSignature className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>V°B° y Firma Digital — Elige el Modo Preferido</span>
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
            Firma con el certificado instalado en tu PC / Token USB desde el navegador o sube el PDF firmado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-emerald-700 dark:text-emerald-300 rounded-xl font-bold inline-flex items-center space-x-1"
            title="Abrir Check QR público sin login"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Check QR</span>
          </a>
          {solicitud.firma_digital_ruta && (
            <button
              type="button"
              onClick={() => api.downloadEettSignedPdf(solicitud.id, `${solicitud.codigo_correlativo}_FIRMADO.pdf`)}
              className="px-2.5 py-1.5 bg-indigo-600 text-white rounded-xl font-bold inline-flex items-center space-x-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF Firmado</span>
            </button>
          )}
        </div>
      </div>

      {/* Estado Actual de Firma con Sello Institucional UNALM */}
      {solicitud.firma_digital_sha256 && (
        <div className="p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 flex items-start space-x-3">
          <img
            src="./escudo-color.png"
            alt="Escudo UNALM"
            className="w-10 h-10 object-contain shrink-0 bg-white p-1 rounded-xl border border-emerald-200 shadow-xs"
          />
          <div className="space-y-1 min-w-0 flex-1">
            <p className="font-black text-emerald-900 dark:text-emerald-300 flex items-center space-x-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                V°B° UNALM: {solicitud.firma_digital_estado} •{' '}
                {solicitud.firma_digital_metadata?.cryptographicallyVerified
                  ? 'Firma Criptográfica Verificada'
                  : 'Sello Electrónico Institucional OTIC'}
              </span>
            </p>
            <p className="text-[11px] text-emerald-800 dark:text-emerald-200">
              Firmante: <strong>{solicitud.firma_digital_metadata?.firmanteNombre || solicitud.firmado_por_nombre}</strong>
              {solicitud.firma_digital_metadata?.numeroSerieCertificado
                ? ` • Serie Cert.: ${solicitud.firma_digital_metadata.numeroSerieCertificado}`
                : ''}
            </p>
            <p className="font-mono text-[10px] text-slate-600 dark:text-slate-300 break-all">
              SHA-256: {solicitud.firma_digital_sha256}
            </p>
          </div>
        </div>
      )}

      {/* Selector de 2 Modos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSignChannel('BROWSER')}
          className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
            signChannel === 'BROWSER'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
          }`}
        >
          <div className="flex items-center space-x-2 font-extrabold">
            <KeyRound className="w-4 h-4" />
            <span>Modo 1: Firmar desde el Navegador</span>
          </div>
          <p className={`text-[10.5px] mt-1 ${signChannel === 'BROWSER' ? 'text-indigo-100' : 'text-slate-500'}`}>
            Invoca el certificado instalado en tu PC / Token USB o emite V°B° electrónico directo.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSignChannel('UPLOAD_PDF')}
          className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
            signChannel === 'UPLOAD_PDF'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
          }`}
        >
          <div className="flex items-center space-x-2 font-extrabold">
            <Upload className="w-4 h-4" />
            <span>Modo 2: Subir PDF Firmado en PC / Token</span>
          </div>
          <p className={`text-[10.5px] mt-1 ${signChannel === 'UPLOAD_PDF' ? 'text-emerald-100' : 'text-slate-500'}`}>
            Descarga el PDF oficial, fírmalo con ReFirma / Firma Perú / DNIe y adjunta el archivo.
          </p>
        </button>
      </div>

      {/* CONTENIDO MODO 1: FIRMAR DESDE EL NAVEGADOR */}
      {signChannel === 'BROWSER' && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setBrowserSubMode('LOCAL_AGENT')}
              className={`px-3 py-1.5 rounded-xl font-bold text-[11px] border cursor-pointer inline-flex items-center space-x-1 ${
                browserSubMode === 'LOCAL_AGENT'
                  ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 border-indigo-300'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Laptop className="w-3.5 h-3.5" />
              <span>1A. Certificado en mi PC / Token (Invocador Local)</span>
            </button>
            <button
              type="button"
              onClick={() => setBrowserSubMode('INSTITUTIONAL_VB')}
              className={`px-3 py-1.5 rounded-xl font-bold text-[11px] border cursor-pointer ${
                browserSubMode === 'INSTITUTIONAL_VB'
                  ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 border-indigo-300'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 border-slate-200 dark:border-slate-700'
              }`}
            >
              1B. V°B° Electrónico Directo (1 Clic)
            </button>
          </div>

          {browserSubMode === 'LOCAL_AGENT' && (
            <div className="space-y-2.5">
              <div
                className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                  agentBaseUrl
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                    : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div>
                  <p className="font-extrabold text-[11px]">
                    {agentBaseUrl
                      ? `✓ Conector UNALM Conectado (${pcCerts.length} certificado(s) detectado(s) en tu PC)`
                      : 'Conector Local de Firma PC no detectado en puerto 48596'}
                  </p>
                  <p className="text-[10.5px] opacity-90">
                    {agentBaseUrl
                      ? 'Selecciona tu certificado abajo y pulsa Firmar (Windows pedirá tu PIN si aplica).'
                      : '1) Descarga y ejecuta "UNALM-Agente-Firma-PC.bat" (verás [OK] Escuchando en 48596) • 2) Pulsa Detectar.'}
                  </p>
                </div>

                <div className="flex items-center space-x-1.5">
                  <a
                    href={agentDownloadUrl}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-extrabold text-[11px] inline-flex items-center space-x-1 shadow-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar Conector (.bat)</span>
                  </a>
                  <button
                    type="button"
                    disabled={checkingAgent}
                    onClick={probeLocalAgent}
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-[11px] inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${checkingAgent ? 'animate-spin' : ''}`} />
                    <span>{checkingAgent ? 'Buscando...' : 'Detectar'}</span>
                  </button>
                </div>
              </div>

              {agentBaseUrl && (
                <div>
                  <label className="block font-bold mb-1 text-[11px]">
                    Seleccionar Certificado Instalado en tu PC / Token USB:
                  </label>
                  {pcCerts.length === 0 ? (
                    <p className="text-[11px] text-rose-600 font-semibold">
                      No se detectaron certificados personales válidos en Windows (Cert:\CurrentUser\My). Verifica que tu token o certificado esté instalado.
                    </p>
                  ) : (
                    <select
                      value={selectedThumbprint}
                      onChange={(e) => {
                        setSelectedThumbprint(e.target.value);
                        const found = pcCerts.find((c) => c.thumbprint === e.target.value);
                        if (found?.cn) setSignerName(found.cn);
                      }}
                      className="w-full p-2.5 border border-indigo-300 dark:border-indigo-700 rounded-xl bg-white dark:bg-slate-900 font-semibold"
                    >
                      {pcCerts.map((c) => (
                        <option key={c.thumbprint} value={c.thumbprint}>
                          {c.cn} — Emisor: {c.issuer} (Vence: {c.validTo})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold mb-1 text-[11px]">Nombre del Firmante V°B°</label>
              <input
                type="text"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-[11px]">Nota de Conformidad / V°B°</label>
              <input
                type="text"
                value={signNote}
                onChange={(e) => setSignNote(e.target.value)}
                className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center space-x-2 font-bold text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={autoValidateOtic}
                onChange={(e) => setAutoValidateOtic(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>Aprobar también como VALIDADO_OTIC al firmar</span>
            </label>

            <button
              type="button"
              disabled={submitting || (browserSubMode === 'LOCAL_AGENT' && (!agentBaseUrl || !selectedThumbprint))}
              onClick={handleSignInBrowser}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-extrabold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Firmando...'
                  : browserSubMode === 'LOCAL_AGENT'
                    ? 'Firmar con Certificado de mi PC'
                    : 'Emitir V°B° Electrónico Directo'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* CONTENIDO MODO 2: SUBIR PDF FIRMADO */}
      {signChannel === 'UPLOAD_PDF' && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            <span className="text-[11px] text-slate-600 dark:text-slate-300">
              1) Descarga el archivo PDF oficial • 2) Fírmalo con ReFirma / Token USB / Lectora DNIe • 3) Sube el PDF firmado.
            </span>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadOfficialForSigning}
              className="px-3 py-1.5 bg-slate-800 text-white rounded-xl font-bold text-[11px] inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Generando PDF...' : 'Descargar PDF Oficial'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              placeholder="Nombre del firmante V°B°"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              className="p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900"
            />
            <input
              type="text"
              placeholder="Emisor / Medio (RENIEC, ReFirma, Token)"
              value={certIssuerText}
              onChange={(e) => setCertIssuerText(e.target.value)}
              className="p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900"
            />
            <input
              type="text"
              placeholder="N° Serie Certificado (Opcional)"
              value={certSerialText}
              onChange={(e) => setCertSerialText(e.target.value)}
              className="p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 font-mono"
            />
          </div>

          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => setSignedPdfFile(e.target.files?.[0] || null)}
            className="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-[11px]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center space-x-2 font-bold text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={autoValidateOtic}
                onChange={(e) => setAutoValidateOtic(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>Aprobar también como VALIDADO_OTIC al subir</span>
            </label>

            <button
              type="button"
              disabled={submitting || !signedPdfFile}
              onClick={handleUploadSignedPdf}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-extrabold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
            >
              <Upload className="w-4 h-4" />
              <span>{submitting ? 'Verificando PAdES & SHA-256...' : 'Subir y Custodiar PDF Firmado'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
