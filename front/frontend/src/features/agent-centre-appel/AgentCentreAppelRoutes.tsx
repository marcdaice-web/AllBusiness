import { Navigate, Route, Routes } from 'react-router-dom';
import { AgentCentreAppelLayout } from './AgentCentreAppelLayout';
import { AgentDashboardPage } from './AgentDashboardPage';
import { ClientsPage } from './ClientsPage';
import { DemandesRecuesPage } from './DemandesRecuesPage';
import { DemandeDetailAgentPage } from './DemandeDetailAgentPage';
import { DossierAgentPage } from './DossierAgentPage';
import { AgentProfilePage } from './AgentProfilePage';
import { AgentMessageriePage } from './AgentMessageriePage';
import { QualificationPage } from './QualificationPage';
import { DossiersClientsPage } from './DossiersClientsPage';
import { KycAgentPage } from './KycAgentPage';
import { SuiviDossiersPage } from './SuiviDossiersPage';
import { AssistantIAPage } from './AssistantIAPage';
import { HistoriqueAgentPage } from './HistoriqueAgentPage';
import { AssistancePage, EscaladePage } from './AssistancePages';
import { SupportPage } from '../dashboard/SupportPage';

import { MissionOrdersPage } from '../missions/MissionOrdersPage';
import { AgentSettingsPage } from './AgentSettingsPage';

export function AgentCentreAppelRoutes() {
  return (
    <Routes>
      <Route element={<AgentCentreAppelLayout />}>
        <Route index element={<Navigate to="tableau-de-bord" replace />} />
        <Route path="tableau-de-bord" element={<AgentDashboardPage />} />
        <Route path="demandes" element={<DemandesRecuesPage />} />
        <Route path="demandes/:publicId" element={<DemandeDetailAgentPage />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="qualification" element={<QualificationPage />} />
        <Route path="dossiers-clients" element={<DossiersClientsPage />} />
        <Route path="dossiers-clients/:publicId" element={<DossierAgentPage />} />
        <Route path="messages" element={<AgentMessageriePage />} />
        <Route path="kyc" element={<KycAgentPage />} />
        <Route path="suivi-dossiers" element={<SuiviDossiersPage />} />
        <Route path="reclamations" element={<SupportPage />} />
        <Route path="escalade" element={<EscaladePage />} />
        <Route path="assistance" element={<AssistancePage />} />
        <Route path="assistance-ia" element={<AssistantIAPage />} />
        <Route path="ordres-mission" element={<MissionOrdersPage />} />
        <Route path="historique-operations" element={<HistoriqueAgentPage />} />
        <Route path="profil" element={<AgentProfilePage />} />
        <Route path="parametres" element={<AgentSettingsPage />} />
        <Route path="*" element={<Navigate to="tableau-de-bord" replace />} />
      </Route>
    </Routes>
  );
}
