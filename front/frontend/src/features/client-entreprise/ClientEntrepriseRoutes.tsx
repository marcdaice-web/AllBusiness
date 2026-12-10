// Routes de l'espace Client particulier (isolées des autres acteurs).
import { Navigate, Route, Routes } from 'react-router-dom';
import { ClientEntrepriseLayout } from './ClientEntrepriseLayout';
import { ClientDashboardPage } from './ClientDashboardPage';
import { ClientProvidersPage } from './ClientProvidersPage';
import { ClientProductsPage } from './ClientProductsPage';
import { ClientReviewsPage } from './ClientReviewsPage';
import { ClientRequestsPage } from './ClientRequestsPage';
import { ClientRequestDetailPage } from './ClientRequestDetailPage';
import { ClientMissionsPage } from './ClientMissionsPage';
import { ClientMissionDetailPage } from './ClientMissionDetailPage';
import { ClientKycPage } from './ClientKycPage';
import { ClientPaymentsPage } from './ClientPaymentsPage';
import { ClientMessagesPage } from './ClientMessagesPage';
import { ClientClaimsPage } from './ClientClaimsPage';
import { ClientHistoryPage } from './ClientHistoryPage';
import { ClientProfilePage } from './ClientProfilePage';
import { ClientSettingsPage } from './ClientSettingsPage';
import { ClientReceiptsPage } from './ClientReceiptsPage';

export function ClientEntrepriseRoutes() {
  return (
    <Routes>
      <Route element={<ClientEntrepriseLayout />}>
        <Route index element={<Navigate to="tableau-de-bord" replace />} />
        <Route path="tableau-de-bord" element={<ClientDashboardPage />} />
        <Route path="prestataires" element={<ClientProvidersPage />} />
        <Route path="produits" element={<ClientProductsPage />} />
        <Route path="avis" element={<ClientReviewsPage />} />
        <Route path="demandes" element={<ClientRequestsPage />} />
        <Route path="demandes/:publicId" element={<ClientRequestDetailPage />} />
        <Route path="missions" element={<ClientMissionsPage />} />
        <Route path="missions/:publicId" element={<ClientMissionDetailPage />} />
        <Route path="kyc" element={<ClientKycPage />} />
        <Route path="paiements" element={<ClientPaymentsPage />} />
        <Route path="messages" element={<ClientMessagesPage />} />
        <Route path="reclamations" element={<ClientClaimsPage />} />
        <Route path="recus" element={<ClientReceiptsPage />} />
        <Route path="historique" element={<ClientHistoryPage />} />
        <Route path="profil" element={<ClientProfilePage />} />
        <Route path="parametres" element={<ClientSettingsPage />} />
        <Route path="*" element={<Navigate to="tableau-de-bord" replace />} />
      </Route>
    </Routes>
  );
}
