// Router applicatif -- layout dashboard pour les pages privés, routes publiques ouvertes.
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth, RequireClientParticulier, RequirePermission } from './guards';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { HomePage } from '../features/public/HomePage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { RequestsPage } from '../features/requests/RequestsPage';
import { RequestDetailPage } from '../features/requests/RequestDetailPage';
import { MissionsPage } from '../features/missions/MissionsPage';
import { ProviderMissionsHistoryPage } from '../features/missions/ProviderMissionsHistoryPage';
import { MissionDetailPage } from '../features/missions/MissionDetailPage';
import { MissionOrdersPage } from '../features/missions/MissionOrdersPage';
import { MissionTemplatePage } from '../features/missions/MissionTemplatePage';
import { OperationsHistoryPage } from '../features/operations/OperationsHistoryPage';
import { PaymentsPage } from '../features/payments/PaymentsPage';
import { PayoutsPage } from '../features/payments/PayoutsPage';
import { KycPage } from '../features/kyc/KycPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { ReceiptsPage } from '../features/receipts/ReceiptsPage';
import { ReceiptVerifyPage } from '../features/receipts/ReceiptVerifyPage';
import { ConditionsPage, PrivacyPage, LegalNoticePage } from '../features/public/LegalPages';
import { PublicSupportPage } from '../features/public/PublicSupportPage';
import { FinancePage } from '../features/finance/FinancePage';
import { SupportPage } from '../features/dashboard/SupportPage';
import { UsersPage } from '../features/admin/UsersPage';
import { SettingsPage } from '../features/admin/SettingsPage';
import { AccountSettingsPage } from '../features/settings/AccountSettingsPage';
import { CatalogPage } from '../features/admin/CatalogPage';
import { SystemPage } from '../features/admin/SystemPage';
import { ProvidersListPage } from '../features/providers/ProvidersListPage';
import { ProductsCatalogPage } from '../features/products/ProductsCatalogPage';
import { MyProductsPage } from '../features/products/MyProductsPage';
import { PublicationsReviewPage } from '../features/products/PublicationsReviewPage';
import { AuditPage } from '../features/audit/AuditPage';
import { MessagingPage } from '../features/messaging/MessagingPage';
import { PublicitePage } from '../features/vendeur/PublicitePage';
import { VendeurRoutes } from '../features/vendeur/vendeur.routes';
import { ServicesPage } from '../features/services/ServicesPage';
import { MessagesPage } from '../features/messages/MessagesPage';
import { SimulationsPage } from '../features/admin/SimulationsPage';
import { ClientParticulierRoutes } from '../features/client-particulier/ClientParticulierRoutes';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { OrdersPage } from '../features/vendeur/OrdersPage';

export function AppRouter() {
  return (
    <Routes>
      {/* Public (§ visiteur) */}
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/verification-recu" element={<ReceiptVerifyPage />} />
      <Route path="/conditions" element={<ConditionsPage />} />
      <Route path="/confidentialite" element={<PrivacyPage />} />
      <Route path="/mentions-legales" element={<LegalNoticePage />} />
      <Route path="/support-public" element={<PublicSupportPage />} />

      {/* Espace Client particulier — interface et layout dédiés (refonte complète) */}
      <Route
        path="/espace-client/*"
        element={
          <RequireAuth>
            <RequireClientParticulier>
              <ClientParticulierRoutes />
            </RequireClientParticulier>
          </RequireAuth>
        }
      />

      {/* Privé — layout avec barre latérale */}
      <Route element={<RequireAuth><DashboardLayout /></RequireAuth>}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/demandes" element={<RequestsPage />} />
        <Route path="/demandes/:publicId" element={<RequestDetailPage />} />
        <Route path="/missions" element={<MissionsPage />} />
        <Route
          path="/historique-missions"
          element={
            <RequirePermission permission={['mission.view_own', 'mission.view_all']}>
              <ProviderMissionsHistoryPage />
            </RequirePermission>
          }
        />
        <Route path="/missions/:publicId" element={<MissionDetailPage />} />
        <Route
          path="/ordres-mission"
          element={
            <RequirePermission permission={['mission.view_own', 'mission.view_all']}>
              <MissionOrdersPage />
            </RequirePermission>
          }
        />
        <Route
          path="/modele-ordre-mission"
          element={
            <RequirePermission permission="mission.manage_template">
              <MissionTemplatePage />
            </RequirePermission>
          }
        />
        {/* Historique personnel des opérations (4 espaces internes, consigne du 09/11) */}
        <Route path="/historique-operations" element={<OperationsHistoryPage />} />
        <Route
          path="/paiements"
          element={
            <RequirePermission permission={['payment.register', 'payment.view_all', 'payment.view_own']}>
              <PaymentsPage />
            </RequirePermission>
          }
        />
        <Route
          path="/reversements"
          element={<RequirePermission permission={['payout.prepare', 'payout.view_all', 'payout.view_own', 'payout.validate']}><PayoutsPage /></RequirePermission>}
        />
        <Route path="/kyc" element={<RequirePermission permission={['kyc.submit', 'kyc.view_queue', 'kyc.review']}><KycPage /></RequirePermission>} />
        <Route path="/profil" element={<ProfilePage />} />
        {/* Paramètres du compte : tous les acteurs authentifiés (5.2) */}
        <Route path="/parametres-compte" element={<AccountSettingsPage />} />
        <Route
          path="/catalogue"
          element={<RequirePermission permission="catalog.admin"><CatalogPage /></RequirePermission>}
        />
        <Route path="/recus" element={<ReceiptsPage />} />
        <Route
          path="/finance"
          element={<RequirePermission permission="finance.balances"><FinancePage /></RequirePermission>}
        />
        <Route
          path="/prestataires"
          element={<RequirePermission permission={['provider.view_all', 'provider.search']}><ProvidersListPage /></RequirePermission>}
        />
        {/* Secteurs & services (4.2) : parcours du besoin avant la demande */}
        <Route path="/services" element={<ServicesPage />} />
        {/* Messagerie des dossiers (4.2/4.6) : client ↔ agent, notes internes */}
        <Route path="/messages" element={<MessagesPage />} />
        {/* Publications produits (5.1) : catalogue consulté par les clients */}
        <Route path="/produits" element={<ProductsCatalogPage />} />
        <Route
          path="/mes-produits"
          element={<RequirePermission permission="product.manage_own"><MyProductsPage /></RequirePermission>}
        />
        {/* Validation des publications vendeurs (7/consigne du 29/10) : administrateur principal */}
        <Route
          path="/publications"
          element={<RequirePermission permission="product.review"><PublicationsReviewPage /></RequirePermission>}
        />
        {/* PUBLICITÉ / Espace promotion (module du 03/11) : annonceurs + administrateur */}
        <Route
          path="/publicites"
          element={
            <RequirePermission permission={['ad.manage_own', 'ad.view_all', 'ad.review']}>
              <PublicitePage />
            </RequirePermission>
          }
        />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/commandes" element={<OrdersPage />} />
        <Route
          path="/audit"
          element={<RequirePermission permission="audit.view"><AuditPage /></RequirePermission>}
        />
        <Route
          path="/utilisateur"
          element={<RequirePermission permission="users.manage"><UsersPage /></RequirePermission>}
        />
        <Route
          path="/parametres"
          element={<RequirePermission permission="settings.manage"><SettingsPage /></RequirePermission>}
        />
        {/* état technique (4.14) : administrateur principal et administrateur informatique */}
        <Route
          path="/technique"
          element={<RequirePermission permission="settings.manage"><SystemPage /></RequirePermission>}
        />
        {/* Supervision des cinq scénarios de démonstration (08/11) */}
        <Route
          path="/simulations"
          element={<RequirePermission permission="users.manage"><SimulationsPage /></RequirePermission>}
        />
        {/* Messagerie SentDM (14) : SMS, WhatsApp et RCS -- permission notification.manage */}
        <Route
          path="/messagerie"
          element={<RequirePermission permission="notification.manage"><MessagingPage /></RequirePermission>}
        />

        {/* space Vendeur (2, 3, 4, 5.1) -- inclus dans le MÊME layout */}
        <Route path="/vendeur/*" element={<VendeurRoutes />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
