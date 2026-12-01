import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ShieldCheck, Building2, FileSpreadsheet, ArrowRight, AlertCircle } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

export function AuthScreen() {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión.';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Cerraste la ventana de Google antes de finalizar el acceso.');
      } else if (msg.includes('popup-blocked')) {
        setErrorMsg('El navegador bloqueó la ventana emergente de Google. Permite ventanas emergentes e intenta nuevamente.');
      } else {
        setErrorMsg(`Error de autenticación: ${msg}`);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            ATS Ley 618
          </span>
          <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            Nicaragua · Decreto No. 96-2007 · MITRAB
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <section className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium tracking-wide text-emerald-700">
            Higiene y Seguridad Laboral · Multi-Industria
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 text-balance leading-[1.15]">
            Generador guiado de Análisis de Tarea Segura
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
            Elabora matrices ATS estructuradas bajo la jerarquía de controles de la Ley No. 618 y el Decreto No. 96-2007 de Nicaragua. Configura perfiles para cualquier institución o sector, reutiliza tu historial técnico y exporta directo a JSON o Word.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-slate-200">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Perfiles Flexibles</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Alterna entre empresas, instituciones contratantes, sectores y listas de firmantes sin datos fijos.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Criterio Ley 618</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Controles de ingeniería (entibados, acopio a 0.80 m, LOTO), administrativos y EPP específico.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Tablas Editables</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Edita cada paso en vista previa, guarda en la nube y exporta en formato JSON o Word (.docx).
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
            <div className="space-y-2">
              <h2 className="text-xl font-semibold text-slate-900">
                Acceder al espacio de trabajo
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Inicia sesión con tu cuenta de Google para sincronizar tus perfiles institucionales y tu base de conocimiento ATS en Cloud Firestore.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12s4.3 9.7 9.7 9.7c5.6 0 9.3-3.9 9.3-9.5 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              <span>{loading ? 'Conectando con Google...' : 'Continuar con Google'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <p className="text-xs text-slate-500 leading-relaxed">
              Cada usuario administra sus propios perfiles institucionales y registros ATS de forma privada y aislada.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
