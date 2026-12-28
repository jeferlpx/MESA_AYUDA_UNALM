import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { Star, CheckCircle2, MessageSquare, Loader2, AlertTriangle, ArrowRight } from 'lucide-react';

interface CsatPublicPageProps {
  token: string;
}

const SCORE_LABELS: Record<number, string> = {
  1: 'Muy malo',
  2: 'Malo',
  3: 'Regular',
  4: 'Bueno',
  5: 'Excelente',
};

export const CsatPublicPage: React.FC<CsatPublicPageProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<any>(null);
  const [score, setScore] = useState<number>(5);
  const [comentario, setComentario] = useState<string>('');
  const [commentSaved, setCommentSaved] = useState(false);

  useEffect(() => {
    let active = true;
    const submitInitialOneClick = async () => {
      try {
        setLoading(true);
        const res = await api.submitPublicCsat({ token });
        if (active && res.success && res.data) {
          setInfo(res.data);
          setScore(Number(res.data.puntuacion) || 5);
          setComentario(res.data.comentario || '');
        }
      } catch (err: any) {
        if (active) setError(err.message || 'El enlace de calificación es inválido o ha expirado.');
      } finally {
        if (active) setLoading(false);
      }
    };
    submitInitialOneClick();
    return () => {
      active = false;
    };
  }, [token]);

  const handleUpdateRating = async (newScore: number, withComment = false) => {
    try {
      setSaving(true);
      setScore(newScore);
      const res = await api.submitPublicCsat({
        token,
        score: newScore,
        comentario: withComment ? comentario : undefined,
      });
      if (res.success && res.data) {
        setInfo(res.data);
        if (withComment) setCommentSaved(true);
      }
    } catch (err: any) {
      setError(err.message || 'No se pudo actualizar la calificación.');
    } finally {
      setSaving(false);
    }
  };

  const goHome = () => {
    window.location.href = '/';
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-800 to-unalm-700 p-6 text-white flex items-center space-x-3.5">
          <img src="./escudo-color.png" alt="UNALM" className="w-14 h-14 object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]" />
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-200 block">
              OTIC • Universidad Nacional Agraria La Molina
            </span>
            <h1 className="text-lg font-black tracking-tight">Encuesta de Satisfacción (CSAT)</h1>
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {loading ? (
            <div className="py-10 text-center space-y-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" />
              <p className="text-sm font-semibold">Registrando tu calificación...</p>
            </div>
          ) : error ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800 dark:text-white">{error}</p>
              <button
                type="button"
                onClick={goHome}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Ir al Portal Mesa de Ayuda
              </button>
            </div>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start space-x-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-black text-emerald-950 dark:text-emerald-200">
                    ¡Gracias! Calificación registrada ({score}/5 ★ — {SCORE_LABELS[score]})
                  </h2>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                    Ticket <strong className="font-mono">{info?.codigo_correlativo}</strong>: {info?.titulo}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
                    Especialista: <strong>{info?.tecnico_nombre}</strong>
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-center">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block">
                  ¿Deseas ajustar tu calificación?
                </span>
                <div className="flex items-center justify-center space-x-2">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={saving}
                      onClick={() => handleUpdateRating(s, false)}
                      className={`p-2 rounded-2xl border transition-all cursor-pointer ${
                        s <= score
                          ? 'bg-amber-50 border-amber-300 text-amber-500 scale-105 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-300'
                      }`}
                      title={`${s} estrellas - ${SCORE_LABELS[s]}`}
                    >
                      <Star className={`w-6 h-6 ${s <= score ? 'fill-amber-400 text-amber-500' : ''}`} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center space-x-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                  <span>Comentario adicional (opcional)</span>
                </label>
                <textarea
                  rows={3}
                  value={comentario}
                  onChange={(e) => {
                    setComentario(e.target.value);
                    setCommentSaved(false);
                  }}
                  placeholder="Cuéntanos brevemente cómo fue la atención recibida..."
                  className="w-full p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleUpdateRating(score, true)}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Guardando...' : commentSaved ? '✓ Comentario guardado' : 'Guardar Comentario'}
                  </button>

                  <button
                    type="button"
                    onClick={goHome}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <span>Ir al Portal</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
