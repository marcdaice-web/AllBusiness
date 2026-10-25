// Router applicatif — layout dashboard pour les pages privées, routes publiques ouvertes.
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth, RequirePermission } from './guards';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { HomePage } from '../features/public/HomePage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { RequestsPage } from '../features/requests/RequestsPage';
import { RequestDetailPage } from '../features/requests/RequestDetailPage';
import { MissionsPage } from '../features/missions/MissionsPage';
import { MissionDetailPage } from '../features/missions/MissionDetailPage';
import { PaymentsPage } from '../features/payments/PaymentsPage';
import { PayoutsPage } from '../features/payments/PayoutsPage';
import { KycPage } from '../features/kyc/KycPage';
import { ReceiptsPage } from '../features/receipts/ReceiptsPage';
import { ReceiptVerifyPage } from '../features/receipts/ReceiptVerifyPage';
import { FinancePage } from '../features/finance/FinancePage';
import { SupportPage } from '../features/dashboard/SupportPage';
import { UsersPage } from '../features/admin/UsersPage';
import { SettingsPage } from '../features/admin/SettingsPage';

export function AppRouter() {
  return (
    <Routes>
      {/* Public (§ visiteur) */}
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/verification-recu" element={<ReceiptVerifyPage />} />

      {/* Privé — layout avec barre latérale */}
      <Route element={<RequireAuth><DashboardLayout /></RequireAuth>}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/demandes" element={<RequestsPage />} />
        <Route path="/demandes/:publicId" element={<RequestDetailPage />} />
        <Route path="/missions" element={<MissionsPage />} />
        <Route path="/missions/:publicId" element={<MissionDetailPage />} />
        <Route
          path="/paiements"
          element={<RequirePermission permission="payment.register"><PaymentsPage /></RequirePermission>}
        />
        <Route
          path="/reversements"
          element={<RequirePermission permission={['payout.prepare', 'payout.view_all', 'payout.validate']}><PayoutsPage /></RequirePermission>}
        />
        <Route path="/kyc" element={<RequirePermission permission={['kyc.submit', 'kyc.view_queue', 'kyc.review']}><KycPage /></RequirePermission>} />
        <Route path="/recus" element={<ReceiptsPage />} />
        <Route
          path="/finance"
          element={<RequirePermission permission="finance.balances"><FinancePage /></RequirePermission>}
        />
        <Route path="/support" element={<SupportPage />} />
        <Route
          path="/utilisateur"
          element={<RequirePermission permission="users.manage"><UsersPage /></RequirePermission>}
        />
        <Route
          path="/parametres"
          element={<RequirePermission permission="settings.manage"><SettingsPage /></RequirePermission>}
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
