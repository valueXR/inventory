import { useState } from 'react';
import { Layout } from './components/Layout.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CategoriesPage } from './pages/CategoriesPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { ProductsPage } from './pages/ProductsPage.tsx';
import { PurchasesPage } from './pages/PurchasesPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SalesPosPage } from './pages/SalesPosPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { SuppliersPage } from './pages/SuppliersPage.tsx';
import { UsersAuditPage } from './pages/UsersAuditPage.tsx';
import { canAccessSection } from './shared/rbac.ts';
import type { NavSection } from './shared/types.ts';

function WorkspaceRouter() {
  const { user } = useAuth();
  const [section, setSection] = useState<NavSection>('dashboard');

  if (!user) {
    return <LoginPage />;
  }

  const activeSection = canAccessSection(user.role_name, section) ? section : 'dashboard';

  return (
    <Layout activeSection={activeSection} onNavigate={setSection}>
      {activeSection === 'dashboard' && <DashboardPage onNavigate={setSection} />}
      {activeSection === 'products' && <ProductsPage />}
      {activeSection === 'categories' && <CategoriesPage />}
      {activeSection === 'inventory' && <InventoryPage />}
      {activeSection === 'purchases' && <PurchasesPage />}
      {activeSection === 'sales' && <SalesPosPage />}
      {activeSection === 'suppliers' && <SuppliersPage />}
      {activeSection === 'reports' && <ReportsPage />}
      {activeSection === 'users' && <UsersAuditPage />}
      {activeSection === 'settings' && <SettingsPage />}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceRouter />
    </AuthProvider>
  );
}
