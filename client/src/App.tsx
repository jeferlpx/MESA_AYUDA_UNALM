import React, { useState, useEffect, useMemo } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/Toast';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { LoginPage } from './pages/LoginPage';
import { SolicitantPortal } from './pages/SolicitantPortal';
import { SpecialistDashboard } from './pages/SpecialistDashboard';
import { TechnicianAttendedTicketsPage } from './pages/TechnicianAttendedTicketsPage';
import { AdminCatalogPage } from './pages/AdminCatalogPage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { InfrastructureInspectionsPage } from './pages/InfrastructureInspectionsPage';
import { SGWorkOrdersHistoryPage } from './pages/SGWorkOrdersHistoryPage';
import { SGInventoryPage } from './pages/SGInventoryPage';
import { SGDashboardPage } from './pages/SGDashboardPage';
import { AdminEquipmentPage } from './pages/AdminEquipmentPage';
import { AdminADRequestsPage } from './pages/AdminADRequestsPage';
import { AdminDependenciasPage } from './pages/AdminDependenciasPage';
import { AdminFileServerPage } from './pages/AdminFileServerPage';
import { EettGeneratorPage } from './pages/EettGeneratorPage';
import { EettPublicVerifyPage } from './pages/EettPublicVerifyPage';
import { CsatPublicPage } from './pages/CsatPublicPage';
import { TicketDetailPage } from './pages/TicketDetailPage';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { X } from 'lucide-react';
import { TopNavigationBar } from './components/TopNavigationBar';
import { EquipmentLookupModal } from './components/EquipmentLookupModal';

const MainLayout: React.FC = () => {
  const { user, isAuthenticated, loading, updateUser, hasRole } = useAuth();
  const [activeTab, setActiveTab] = useState<string>('catalog');
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [selectedTicketCode, setSelectedTicketCode] = useState<string | null>(null);
  const [selectedTicketStatus, setSelectedTicketStatus] = useState<string | null>(null);
  const [isEquipmentLookupOpen, setIsEquipmentLookupOpen] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [canAccessEett, setCanAccessEett] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('unalm_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('unalm_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  // Inicializar la pestaña y limpiar el estado de ticket al iniciar sesión o cambiar de usuario
  useEffect(() => {
    setSelectedTicketId(null);
    setSelectedTicketCode(null);
    setSelectedTicketStatus(null);
    setIsMobileMenuOpen(false);

    if (user) {
      let defaultTab = 'catalog';
      if (hasRole('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'ESTADISTICA')) {
        defaultTab = 'admin-dashboard';
      } else if (hasRole('MESA_AYUDA_SG')) {
        defaultTab = 'sg-dashboard';
      } else if (hasRole('MESA_AYUDA', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG')) {
        defaultTab = 'specialist';
      } else {
        defaultTab = 'catalog';
      }
      setActiveTab(defaultTab);
      window.history.replaceState({ tab: defaultTab, ticketId: null, ticketCode: null }, '');
      import('./services/api').then(({ api }) => {
        api.getEettConfig()
          .then((res) => {
            if (res.success && res.data) setCanAccessEett(Boolean(res.data.canAccess));
          })
          .catch(() => setCanAccessEett(false));
      });
    } else {
      setCanAccessEett(false);
      setActiveTab('catalog');
      window.history.replaceState({ tab: 'catalog', ticketId: null, ticketCode: null }, '');
    }
  }, [user?.id]);

  // Manejo de historial HTML5 para evitar que el usuario salga del sistema con la flecha Atrás
  useEffect(() => {
    // Estado inicial en el navegador
    window.history.replaceState({ tab: activeTab, ticketId: selectedTicketId, ticketCode: selectedTicketCode }, '');

    const handlePopState = (event: PopStateEvent) => {
      if (event.state) {
        if (event.state.ticketId !== undefined) {
          setSelectedTicketId(event.state.ticketId);
          setSelectedTicketCode(event.state.ticketCode || null);
        } else {
          setSelectedTicketId(null);
          setSelectedTicketCode(null);
          setSelectedTicketStatus(null);
        }
        if (event.state.tab) {
          setActiveTab(event.state.tab);
        }
      } else {
        // Si no hay estado previo en la app, mantener la vista actual y quitar ticket detail
        setSelectedTicketId(null);
        setSelectedTicketCode(null);
        setSelectedTicketStatus(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Guard de pestañas según roles del usuario para evitar 403 Forbidden
  const safeActiveTab = useMemo(() => {
    if (!user) return 'catalog';
    if (activeTab === 'eett-generator') {
      if (hasRole('ADMIN') || canAccessEett) return 'eett-generator';
    }
    if (hasRole('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG')) {
      if ((activeTab === 'admin-dependencias' || activeTab === 'admin-fileserver') && !hasRole('ADMIN')) {
        return 'admin-dashboard';
      }
      if (activeTab === 'eett-generator' && !hasRole('ADMIN') && !canAccessEett) {
        return 'admin-dashboard';
      }
      return activeTab;
    }
    if (hasRole('ESTADISTICA') && !hasRole('ADMIN', 'SUPERVISOR', 'SUPERVISOR_SG', 'MESA_AYUDA', 'MESA_AYUDA_SG', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG')) {
      const allowed = [
        'admin-dashboard',
        'specialist',
        'tech-attended',
        'admin-equipment',
        'admin-dependencias',
        'admin-ad-requests',
        'admin-catalog',
        'sg-inventory',
        'infrastructure-inspections',
      ];
      return allowed.includes(activeTab) ? activeTab : 'admin-dashboard';
    }
    if (hasRole('MESA_AYUDA_SG')) {
      const allowed = ['sg-dashboard', 'specialist', 'tech-attended', 'sg-work-orders', 'sg-inventory', 'infrastructure-inspections', 'admin-equipment', 'catalog', 'my-tickets', 'pending-surveys', ...(canAccessEett ? ['eett-generator'] : [])];
      return allowed.includes(activeTab) ? activeTab : 'sg-dashboard';
    }
    if (hasRole('MESA_AYUDA', 'TECNICO', 'ESPECIALISTA_REDES', 'ESPECIALISTA_DESARROLLO', 'TECNICO_SG')) {
      const allowed = ['specialist', 'tech-attended', 'infrastructure-inspections', 'admin-equipment', 'catalog', 'my-tickets', 'pending-surveys', ...(canAccessEett ? ['eett-generator'] : [])];
      return allowed.includes(activeTab) ? activeTab : 'specialist';
    }
    // SOLICITANTE
    const allowed = ['catalog', 'my-tickets', 'pending-surveys', ...(canAccessEett ? ['eett-generator'] : [])];
    return allowed.includes(activeTab) ? activeTab : 'catalog';
  }, [user, activeTab, hasRole, canAccessEett]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-slate-800 dark:text-white transition-colors duration-150">
        <div className="flex flex-col items-center space-y-4">
          <div className="w-10 h-10 border-4 border-unalm-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">Cargando Mesa de Ayuda OTIC UNALM...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const handleSelectTicketDetail = (ticketId: number, ticketCode?: string, ticketStatus?: string) => {
    setSelectedTicketId(ticketId);
    if (ticketCode) setSelectedTicketCode(ticketCode);
    if (ticketStatus) setSelectedTicketStatus(ticketStatus);
    window.history.pushState({ tab: safeActiveTab, ticketId, ticketCode }, '');
  };

  const handleBackFromDetail = () => {
    setSelectedTicketId(null);
    setSelectedTicketCode(null);
    setSelectedTicketStatus(null);
    if (window.history.state && window.history.state.ticketId) {
      window.history.back();
    } else {
      window.history.pushState({ tab: safeActiveTab, ticketId: null }, '');
    }
  };

  const handleTabChange = (newTab: string) => {
    setSelectedTicketId(null);
    setSelectedTicketCode(null);
    setSelectedTicketStatus(null);
    setActiveTab(newTab);
    setIsMobileMenuOpen(false);
    window.history.pushState({ tab: newTab, ticketId: null }, '');
  };

  const needsInitialSetup =
    Boolean(user && user.debeCambiarPassword === true);

  return (
    <div className="min-h-screen w-full max-w-full bg-slate-50 dark:bg-slate-950 flex flex-col overflow-x-hidden print:min-h-0 print:bg-white transition-colors duration-150">
      <Navbar
        onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        isMobileMenuOpen={isMobileMenuOpen}
      />

      {/* Mobile Slide-Over Drawer with Backdrop */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex animate-in fade-in duration-200">
          {/* Backdrop overlay */}
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs transition-opacity"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-hidden="true"
          />

          {/* Drawer panel */}
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full flex flex-col z-10 shadow-2xl animate-in slide-in-from-left duration-200">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-white escudo-white-bg p-1 flex items-center justify-center shadow-xs">
                  <img src="./escudo-color.png" alt="UNALM" className="w-full h-full object-contain" />
                </div>
                <div>
                  <span className="font-extrabold text-slate-900 dark:text-white text-xs block leading-tight">Mesa de Ayuda UNALM</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Navegación de Módulos</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Cerrar menú"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <Sidebar
                activeTab={selectedTicketId ? 'detail' : safeActiveTab}
                onTabChange={handleTabChange}
                onCloseMobile={() => setIsMobileMenuOpen(false)}
                isMobileDrawer
              />
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-1 print:block overflow-hidden w-full max-w-full">
        {/* Desktop Sidebar (hidden on mobile) */}
        <div className="hidden md:flex shrink-0">
          <Sidebar
            activeTab={selectedTicketId ? 'detail' : safeActiveTab}
            onTabChange={handleTabChange}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={handleToggleSidebarCollapse}
          />
        </div>

        <div className="flex-1 flex flex-col min-w-0 w-full max-w-full overflow-hidden">
          <TopNavigationBar
            userRole={user?.rol}
            activeTab={safeActiveTab}
            selectedTicketId={selectedTicketId}
            selectedTicketCode={selectedTicketCode}
            selectedTicketStatus={selectedTicketStatus}
            onNavigateTab={handleTabChange}
            onBack={handleBackFromDetail}
            onOpenEquipmentLookup={() => setIsEquipmentLookupOpen(true)}
          />

          <main className="flex-1 overflow-y-auto overflow-x-hidden px-3 sm:px-5 lg:px-6 pt-2 sm:pt-2.5 pb-5 print:overflow-visible print:h-auto print:block print:p-0 w-full max-w-full min-w-0">
            {selectedTicketId ? (
              <TicketDetailPage
                ticketId={selectedTicketId}
                onBack={handleBackFromDetail}
                onTicketLoaded={(t) => {
                  setSelectedTicketCode(t.codigo_correlativo);
                  setSelectedTicketStatus(t.estado);
                }}
              />
            ) : safeActiveTab === 'admin-dashboard' ? (
            <AdminDashboardPage />
          ) : safeActiveTab === 'specialist' ? (
            <SpecialistDashboard onSelectTicketDetail={handleSelectTicketDetail} />
          ) : safeActiveTab === 'tech-attended' ? (
            <TechnicianAttendedTicketsPage onSelectTicketDetail={handleSelectTicketDetail} />
          ) : safeActiveTab === 'admin-users' ? (
            <AdminUsersPage />
          ) : safeActiveTab === 'admin-catalog' ? (
            <AdminCatalogPage />
          ) : safeActiveTab === 'admin-equipment' ? (
            <AdminEquipmentPage onSelectTicketDetail={handleSelectTicketDetail} />
          ) : safeActiveTab === 'admin-ad-requests' ? (
            <AdminADRequestsPage />
          ) : safeActiveTab === 'admin-dependencias' ? (
            <AdminDependenciasPage />
          ) : safeActiveTab === 'eett-generator' ? (
            <EettGeneratorPage />
          ) : safeActiveTab === 'admin-fileserver' ? (
            <AdminFileServerPage />
          ) : safeActiveTab === 'infrastructure-inspections' ? (
            <InfrastructureInspectionsPage onSelectTicketDetail={handleSelectTicketDetail} />
          ) : safeActiveTab === 'sg-dashboard' ? (
            <SGDashboardPage
              onSelectTicketDetail={handleSelectTicketDetail}
              onNavigateTab={(tab) => {
                setSelectedTicketId(null);
                setActiveTab(tab);
              }}
            />
          ) : safeActiveTab === 'sg-work-orders' ? (
            <SGWorkOrdersHistoryPage onSelectTicketDetail={handleSelectTicketDetail} />
          ) : safeActiveTab === 'sg-inventory' ? (
            <SGInventoryPage />
          ) : safeActiveTab === 'my-tickets' ? (
            <SolicitantPortal
              viewMode="my-tickets"
              onSelectTicketDetail={handleSelectTicketDetail}
              onNavigateTab={(tab) => {
                setSelectedTicketId(null);
                setActiveTab(tab);
              }}
            />
          ) : safeActiveTab === 'pending-surveys' ? (
            <SolicitantPortal
              viewMode="pending-surveys"
              onSelectTicketDetail={handleSelectTicketDetail}
              onNavigateTab={(tab) => {
                setSelectedTicketId(null);
                setActiveTab(tab);
              }}
            />
          ) : (
            <SolicitantPortal
              viewMode="catalog"
              onSelectTicketDetail={handleSelectTicketDetail}
              onNavigateTab={(tab) => {
                setSelectedTicketId(null);
                setActiveTab(tab);
              }}
            />
          )}
          </main>
        </div>
      </div>

      {isEquipmentLookupOpen && (
        <EquipmentLookupModal
          isOpen={isEquipmentLookupOpen}
          onClose={() => setIsEquipmentLookupOpen(false)}
          onSelectTicketDetail={handleSelectTicketDetail}
        />
      )}

      {user && needsInitialSetup && (
        <ForcePasswordChangeModal
          user={user}
          onSuccess={(updatedUser) => {
            updateUser(updatedUser);
          }}
        />
      )}
    </div>
  );
};

function getPublicVerifyCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const q = params.get('verifyEett');
  if (q) return q.trim();
  const path = window.location.pathname;
  const match = path.match(/\/verificar-eett(?:\/([^/?#]+))?/i);
  if (match) {
    return (match[1] || params.get('code') || '').trim();
  }
  return null;
}

function getPublicCsatTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const t = params.get('csatToken');
  return t ? t.trim() : null;
}

export function App() {
  const publicCsatToken = getPublicCsatTokenFromUrl();
  if (publicCsatToken) {
    return (
      <ThemeProvider>
        <CsatPublicPage token={publicCsatToken} />
      </ThemeProvider>
    );
  }

  const publicVerifyCode = getPublicVerifyCodeFromUrl();

  if (publicVerifyCode !== null) {
    return (
      <ThemeProvider>
        <EettPublicVerifyPage initialCode={publicVerifyCode} />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <MainLayout />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
