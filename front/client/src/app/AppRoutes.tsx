import { BrowserRouter, Route, Routes } from "react-router-dom";
import { RequireRole } from "./Layout";
import LoginPage from "../features/auth/LoginPage";
import InscriptionPage from "../features/auth/InscriptionPage";
import PasswordForgotPage from "../features/auth/PasswordForgotPage";
import ReceiptVerifyPage from "../features/auth/ReceiptVerifyPage";
import ClientHome from "../features/client/ClientHome";
import NewMissionForm from "../features/missions/NewMissionForm";
import MissionsList from "../features/missions/MissionsList";
import MissionDetail from "../features/missions/MissionDetail";
import KycSelf from "../features/kyc/KycSelf";
import KycQueue from "../features/kyc/KycQueue";
import PrestaHome from "../features/prestataire/PrestaHome";
import ProfilPrestataire from "../features/prestataire/ProfilPrestataire";
import PaymentsPage from "../features/payments/PaymentsPage";
import ReceiptsPage, { ReceiptView } from "../features/receipts/ReceiptsPage";
import DashboardPage from "../features/dashboard/DashboardPage";
import { UsersPage, LedgerPage, SettingsPage, AuditPage } from "../features/admin/AdminPages";
import { AppLayout } from "./Layout";
import { VendeurDashboard } from "../features/vendeur/VendeurDashboard";
import { VendeurProfile } from "../features/vendeur/VendeurProfile";
import { VendeurZones } from "../features/vendeur/VendeurZones";
import { VendeurProducts } from "../features/vendeur/VendeurProducts";
import type { Role } from "../shared/lib/types";

function ProfilPage() {
  const ProfilPrestataireForm = ProfilPrestataire;
  return <ProfilPrestataireForm />;
}

export default function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public */}
        <Route path="/connexion" element={<LoginPage />} />
        <Route path="/inscription" element={<InscriptionPage />} />
        <Route path="/mot-de-passe-oublie" element={<PasswordForgotPage />} />
        <Route path="/verifier/:token" element={<ReceiptVerifyPage />} />

        {/* Espaces connectés (mise en page unique, menus selon rôle) */}
        <Route element={<AppLayout />}>
          {/* Client */}
          <Route path="/client" element={<RequireRole roles={["CLIENT"]}><ClientHome /></RequireRole>} />
          <Route path="/client/demandes/nouvelle" element={<RequireRole roles={["CLIENT"]}><NewMissionForm /></RequireRole>} />
          <Route path="/client/demandes" element={<RequireRole roles={["CLIENT"]}><MissionsList clientColumn={false} /></RequireRole>} />
          <Route path="/client/kyc" element={<RequireRole roles={["CLIENT", "PRESTATAIRE"]}><KycSelf /></RequireRole>} />
          <Route path="/client/recus" element={<RequireRole roles={["CLIENT"]}><ReceiptsPage /></RequireRole>} />
          <Route path="/client/profil" element={<RequireRole roles={["CLIENT", "PRESTATAIRE"]}><ProfilPage /></RequireRole>} />

          {/* Prestataire */}
          <Route path="/prestataire" element={<RequireRole roles={["PRESTATAIRE"]}><PrestaHome /></RequireRole>} />
          <Route path="/prestataire/missions" element={<RequireRole roles={["PRESTATAIRE"]}><MissionsList clientColumn={false} /></RequireRole>} />
          <Route path="/prestataire/kyc" element={<RequireRole roles={["PRESTATAIRE"]}><KycSelf /></RequireRole>} />
          <Route path="/prestataire/paiements" element={<RequireRole roles={["PRESTATAIRE"]}><PaymentsPage /></RequireRole>} />
          <Route path="/prestataire/recus" element={<RequireRole roles={["PRESTATAIRE"]}><ReceiptsPage /></RequireRole>} />
          <Route path="/prestataire/profil" element={<RequireRole roles={["PRESTATAIRE"]}><ProfilPrestataire /></RequireRole>} />

          {/* Call center */}
          <Route path="/centre" element={<RequireRole roles={["AGENT", "SUPERVISEUR"] as Role[]}>
            <>
              <h1>File des demandes (CAL-01)</h1>
              <p className="muted">Demandes à prendre en charge, missions en cours et dossiers à instruire — en une vue, filtrable plus tard.</p>
              <MissionsList />
            </>
          </RequireRole>} />
          <Route path="/centre/missions" element={<RequireRole roles={["AGENT", "SUPERVISEUR", "OPS", "ADMIN"] as Role[]}><MissionsList /></RequireRole>} />
          <Route path="/centre/kyc" element={<RequireRole roles={["AGENT", "SUPERVISEUR", "ADMIN"] as Role[]}><KycQueue /></RequireRole>} />
          <Route path="/admin/kyc" element={<RequireRole roles={["AGENT", "SUPERVISEUR", "ADMIN"] as Role[]}><KycQueue /></RequireRole>} />
          <Route path="/centre/paiements" element={<RequireRole roles={["AGENT", "SUPERVISEUR", "OPS", "ADMIN"] as Role[]}><PaymentsPage /></RequireRole>} />
          <Route path="/centre/recus" element={<RequireRole roles={["AGENT", "SUPERVISEUR", "OPS", "ADMIN"] as Role[]}><ReceiptsPage internal /></RequireRole>} />

          {/* Administration */}
          <Route path="/dashboard" element={<RequireRole roles={["SUPERVISEUR", "OPS", "ADMIN"] as Role[]}><DashboardPage /></RequireRole>} />
          <Route path="/admin/utilisateurs" element={<RequireRole roles={["ADMIN", "IT"] as Role[]}><UsersPage /></RequireRole>} />
          <Route path="/admin/ecritures" element={<RequireRole roles={["OPS", "ADMIN"] as Role[]}><LedgerPage /></RequireRole>} />
          <Route path="/admin/parametres" element={<RequireRole roles={["ADMIN"] as Role[]}><SettingsPage /></RequireRole>} />
          <Route path="/admin/audit" element={<RequireRole roles={["ADMIN", "IT"] as Role[]}><AuditPage /></RequireRole>} />

          {/* Vendeur — nouvel espace (§2, §3, §4, §5.1) */}
          <Route path="/vendeur" element={<RequireRole roles={["VENDEUR"]}><VendeurDashboard /></RequireRole>} />
          <Route path="/vendeur/products" element={<RequireRole roles={["VENDEUR"]}><VendeurProducts /></RequireRole>} />
          <Route path="/vendeur/zones" element={<RequireRole roles={["VENDEUR"]}><VendeurZones /></RequireRole>} />
          <Route path="/vendeur/profile" element={<RequireRole roles={["VENDEUR"]}><VendeurProfile /></RequireRole>} />

          {/* Détail de mission partagé (propriété vérifiée par l'API simulée) */}
          <Route path="/mission/:id" element={<RequireRole
            roles={["CLIENT", "PRESTATAIRE", "AGENT", "SUPERVISEUR", "OPS", "ADMIN"] as Role[]}>
            <MissionDetail />
          </RequireRole>} />
          <Route path="/receipt/:id" element={<RequireRole
            roles={["CLIENT", "PRESTATAIRE", "AGENT", "SUPERVISEUR", "OPS", "ADMIN"] as Role[]}>
            <ReceiptViewRoute />
          </RequireRole>} />
        </Route>

        <Route path="*" element={<LoginPage />} />
      </Routes>
    </BrowserRouter>
  );
}

function ReceiptViewRoute() {
  // Détail par id de reçu, lu dans l'URL.
  const params = new URLSearchParams(window.location.search);
  const id = Number(window.location.pathname.split("/").pop() ?? params.get("id"));
  return <ReceiptView receiptId={id} />;
}
