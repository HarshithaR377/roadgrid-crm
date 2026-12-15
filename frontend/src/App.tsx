import React from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { CrmDataProvider } from '@/context/CrmDataContext';
import { ToastProvider } from '@/context/ToastContext';
import { RaiseTicketProvider } from '@/context/RaiseTicketContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { CustomerDetailPage } from '@/pages/CustomerDetailPage';
import { ChargersPage } from '@/pages/ChargersPage';
import { TicketsPage } from '@/pages/TicketsPage';
import { TicketDetailPage } from '@/pages/TicketDetailPage';
import { EngineersPage } from '@/pages/EngineersPage';
import { WarrantyPage } from '@/pages/WarrantyPage';
import { ChargerManagementPage } from '@/pages/ChargerManagementPage';
import { ServiceHistoryPage } from '@/pages/ServiceHistoryPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { RaiseComplaintPage } from '@/pages/RaiseComplaintPage';
import { ForgotPasswordPage, ResetPasswordPage } from '@/pages/PasswordResetPages';

/** A new visit to Raise Complaint (e.g. "Raise Another") starts the flow from a clean form. */
function FreshRaiseComplaintPage() {
  const location = useLocation();
  return <RaiseComplaintPage key={location.key} />;
}

function AuthenticatedApp() {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) {
    // Signed-out screens: the reset link in the email opens #/reset-password?token=…
    return (
      <Routes>
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  return (
    <CrmDataProvider>
      <ToastProvider>
        <RaiseTicketProvider>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/raise-complaint" element={<FreshRaiseComplaintPage />} />
              <Route path="/customers" element={<CustomersPage />} />
              <Route path="/customers/:customerId" element={<CustomerDetailPage />} />
              <Route path="/chargers" element={<ChargersPage />} />
              <Route path="/tickets" element={<TicketsPage />} />
              <Route path="/tickets/:ticketId" element={<TicketDetailPage />} />
              <Route path="/engineers" element={<EngineersPage />} />
              <Route path="/warranty" element={<WarrantyPage />} />
              <Route path="/charger-management" element={<ChargerManagementPage />} />
              <Route path="/history" element={<ServiceHistoryPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/audit-log" element={<AuditLogPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Routes>
        </RaiseTicketProvider>
      </ToastProvider>
    </CrmDataProvider>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <AuthenticatedApp />
      </AuthProvider>
    </HashRouter>
  );
}
