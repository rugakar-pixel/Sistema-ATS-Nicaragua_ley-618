import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { LogOut, CheckCircle2, AlertCircle, Menu, X } from 'lucide-react';
import { formatAtsDocumentCode } from './lib/documentCode';
import { auth } from './lib/firebase';
import {
  crearPerfilInstitucional,
  subscribeHistorialATS,
  subscribePerfiles,
} from './lib/firestoreService';
import { PERFIL_INICIAL_EJEMPLO } from './lib/sectorPresets';
import { AuthScreen } from './components/AuthScreen';
import { AtsWizardView } from './components/AtsWizardView';
import { AtsPreviewView } from './components/AtsPreviewView';
import { AtsHistoryView } from './components/AtsHistoryView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import type {
  AtsDocumentoStructurado,
  EstadoATS,
  PerfilInstitucional,
  RegistroATS,
  SectorIndustria,
  VistaActiva,
} from './types/ats';

interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error';
}

function WorkspaceApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [perfiles, setPerfiles] = useState<PerfilInstitucional[]>([]);
  const [historial, setHistorial] = useState<RegistroATS[]>([]);
  const [dataReady, setDataReady] = useState(false);
  const seededUidRef = useRef<string | null>(null);

  const [vista, setVista] = useState<VistaActiva>('generar');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [docActual, setDocActual] = useState<AtsDocumentoStructurado | null>(null);
  const [registroActualId, setRegistroActualId] = useState<string | null>(null);
  const [estadoActual, setEstadoActual] = useState<EstadoATS>('borrador');
  const [perfilActualId, setPerfilActualId] = useState<string | null>(null);
  const [sectorActual, setSectorActual] = useState<SectorIndustria>('Construcción Civil');

  function notify(text: string, type: 'success' | 'error' = 'success') {
    const id = Date.now();
    setToast({ id, text, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setPerfiles([]);
        setHistorial([]);
        setDataReady(false);
        seededUidRef.current = null;
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    let perfilesLoaded = false;
    let historialLoaded = false;

    const markReady = () => {
      if (active && perfilesLoaded && historialLoaded) {
        setDataReady(true);
      }
    };

    // Timeout de seguridad para que una demora de Firestore nunca bloquee la app
    const fallbackTimer = window.setTimeout(() => {
      if (active) {
        setDataReady(true);
      }
    }, 2500);

    let unsubPerfiles: () => void = () => {};
    try {
      unsubPerfiles = subscribePerfiles(
        user.uid,
        (list) => {
          if (!active) return;
          setPerfiles(list);
          perfilesLoaded = true;
          markReady();
        },
        (err) => {
          console.warn('Error al cargar perfiles desde Firestore (modo resiliente):', err);
          if (!active) return;
          perfilesLoaded = true;
          markReady();
        }
      );
    } catch (err) {
      console.warn('Fallo al suscribirse a perfiles en Firestore:', err);
      perfilesLoaded = true;
      markReady();
    }

    let unsubHistorial: () => void = () => {};
    try {
      unsubHistorial = subscribeHistorialATS(
        user.uid,
        (list) => {
          if (!active) return;
          setHistorial(list);
          historialLoaded = true;
          markReady();
        },
        (err) => {
          console.warn('Error al cargar historial desde Firestore (modo resiliente):', err);
          if (!active) return;
          historialLoaded = true;
          markReady();
        }
      );
    } catch (err) {
      console.warn('Fallo al suscribirse a historial en Firestore:', err);
      historialLoaded = true;
      markReady();
    }

    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
      try {
        unsubPerfiles();
      } catch {
        // Ignorar al desmontar
      }
      try {
        unsubHistorial();
      } catch {
        // Ignorar al desmontar
      }
    };
  }, [authReady, user]);

  // Precargar perfil inicial de ejemplo con los 4 firmantes cuando el usuario no tiene perfiles guardados
  useEffect(() => {
    if (!dataReady || !user || perfiles.length > 0) return;
    if (seededUidRef.current === user.uid) return;
    seededUidRef.current = user.uid;

    void (async () => {
      try {
        await crearPerfilInstitucional(user.uid, PERFIL_INICIAL_EJEMPLO, []);
      } catch (err) {
        console.warn('No se pudo precargar el perfil inicial en Firestore:', err);
      }
    })();
  }, [dataReady, user, perfiles.length]);

  const perfilesDisponibles = useMemo<PerfilInstitucional[]>(() => {
    if (perfiles.length > 0) return perfiles;
    if (!user) return [];
    // Respaldo en memoria si Firestore aún no responde o está vacío, para no interrumpir Gemini
    return [
      {
        id: 'perfil_temporal_local',
        ownerId: user.uid,
        ...PERFIL_INICIAL_EJEMPLO,
        esActivo: true,
      },
    ];
  }, [perfiles, user]);

  const perfilActivo = useMemo(
    () => perfilesDisponibles.find((p) => p.esActivo) ?? perfilesDisponibles[0] ?? null,
    [perfilesDisponibles]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600">Verificando sesión...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  function handleGenerated(doc: AtsDocumentoStructurado, perfil: PerfilInstitucional) {
    setDocActual(doc);
    setRegistroActualId(null);
    setEstadoActual('borrador');
    setPerfilActualId(perfil.id);
    setSectorActual(perfil.sectorIndustria);
    setVista('preview');
  }

  function handleOpenRecord(registro: RegistroATS) {
    setDocActual({
      configuracion_institucional: {
        ...registro.configuracion_institucional,
        codigo_formato: formatAtsDocumentCode(
          registro.configuracion_institucional.codigo_formato,
          registro.estado,
          registro.updatedAt
        ),
      },
      datos_generales: registro.datos_generales,
      firmantes: registro.firmantes,
      epp_requerido: registro.epp_requerido,
      controles_especificos_entorno: registro.controles_especificos_entorno,
      matriz_ats: registro.matriz_ats,
      resumen_recursos: registro.resumen_recursos,
    });
    setRegistroActualId(registro.id);
    setEstadoActual(registro.estado);
    setPerfilActualId(registro.perfilId);
    setSectorActual(registro.sectorIndustria);
    setVista('preview');
  }

  function handleDuplicateRecord(registro: RegistroATS) {
    const esNuevaRevision = registro.estado === 'aprobado' ? true : Boolean(registro.datos_generales.es_revision);
    setDocActual({
      configuracion_institucional: {
        ...registro.configuracion_institucional,
        codigo_formato: formatAtsDocumentCode(
          registro.configuracion_institucional.codigo_formato,
          'borrador'
        ),
      },
      datos_generales: {
        ...registro.datos_generales,
        es_revision: esNuevaRevision,
      },
      firmantes: registro.firmantes,
      epp_requerido: registro.epp_requerido,
      controles_especificos_entorno: registro.controles_especificos_entorno,
      matriz_ats: registro.matriz_ats,
      resumen_recursos: registro.resumen_recursos,
    });
    setRegistroActualId(null);
    setEstadoActual('borrador');
    setPerfilActualId(perfilActivo?.id ?? registro.perfilId);
    setSectorActual(registro.sectorIndustria);
    setVista('preview');
    notify(
      esNuevaRevision
        ? 'Nueva revisión creada en modo borrador (☑ Revisado).'
        : 'Documento duplicado como nuevo borrador editable.',
      'success'
    );
  }

  const navItems: { id: VistaActiva; label: string }[] = [
    { id: 'generar', label: 'Generar ATS' },
    { id: 'preview', label: 'Vista Previa' },
    { id: 'historial', label: 'Historial ATS' },
    { id: 'ajustes', label: 'Ajustes' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: 3 zonas exactas */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setVista('generar')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            ATS Ley 618
          </button>

          <nav className="hidden md:flex items-center gap-6" aria-label="Navegación principal">
            {navItems.map((item) => {
              const active = vista === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setVista(item.id)}
                  className={`text-sm font-medium py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-emerald-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-600 truncate max-w-[180px]">
              {user.displayName || user.email}
            </span>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menú"
              className="md:hidden p-2 text-slate-700 rounded-lg hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-wrap gap-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setVista(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap ${
                  vista === item.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm no-print">
          <div
            role="status"
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-md text-xs font-medium ${
              toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-white border-emerald-200 text-slate-900'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {!dataReady ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
            Cargando perfiles e historial desde Firestore...
          </div>
        ) : (
          <>
            {vista === 'generar' && (
              <AtsWizardView
                perfiles={perfilesDisponibles}
                perfilActivo={perfilActivo}
                historial={historial}
                onGoToSettings={() => setVista('ajustes')}
                onGenerated={handleGenerated}
                onNotify={notify}
              />
            )}

            {vista === 'preview' && (
              <AtsPreviewView
                uid={user.uid}
                documento={docActual}
                registroId={registroActualId}
                estado={estadoActual}
                perfilId={perfilActualId}
                sectorIndustria={sectorActual}
                perfiles={perfiles}
                onChangeDocumento={setDocActual}
                onSavedRecord={(id, nextEstado) => {
                  setRegistroActualId(id);
                  setEstadoActual(nextEstado);
                }}
                onDuplicateAsDraft={() => {
                  if (!docActual) return;
                  setDocActual({
                    ...docActual,
                    configuracion_institucional: {
                      ...docActual.configuracion_institucional,
                      codigo_formato: formatAtsDocumentCode(
                        docActual.configuracion_institucional.codigo_formato,
                        'borrador'
                      ),
                    },
                    datos_generales: {
                      ...docActual.datos_generales,
                      es_revision: true,
                    },
                  });
                  setRegistroActualId(null);
                  setEstadoActual('borrador');
                  notify('Nueva revisión creada en modo borrador (☑ Revisado). Ya puedes editar.', 'success');
                }}
                onGoToGenerate={() => setVista('generar')}
                onNotify={notify}
              />
            )}

            {vista === 'historial' && (
              <AtsHistoryView
                historial={historial}
                perfiles={perfiles}
                onOpenRecord={handleOpenRecord}
                onDuplicateRecord={handleDuplicateRecord}
                onGoToGenerate={() => setVista('generar')}
                onNotify={notify}
              />
            )}

            {vista === 'ajustes' && (
              <ProfileSettingsView
                uid={user.uid}
                perfiles={perfiles}
                onNotify={notify}
                onIrAGenerar={() => setVista('generar')}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
