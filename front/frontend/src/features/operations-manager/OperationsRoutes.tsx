import { Navigate, Route, Routes } from 'react-router-dom';
import { OperationsLayout } from './OperationsLayout';
import { OpsDashboardPage } from './OpsDashboardPage';
import { OpsDossiersPage } from './OpsDossiersPage';
import { OpsProvidersPage } from './OpsProvidersPage';
import { OpsOrdersPage } from './OpsOrdersPage';
import { OpsSupervisionPage } from './OpsSupervisionPage';
import { OpsClaimsPage } from './OpsClaimsPage';
import { OpsAssistantPage } from './OpsAssistantPage';
import { OpsIncidentsPage } from './OpsIncidentsPage';
import { OpsNotificationsPage } from './OpsNotificationsPage';
import { AgentMessageriePage } from '../agent-centre-appel/AgentMessageriePage';
import { HistoriqueAgentPage } from '../agent-centre-appel/HistoriqueAgentPage';
import { AgentProfilePage } from '../agent-centre-appel/AgentProfilePage';
import { AgentSettingsPage } from '../agent-centre-appel/AgentSettingsPage';

export function OperationsRoutes() {
  return (
    <Routes>
      <Route element={<OperationsLayout />}>
        <Route index element={<Navigate to="tableau-de-bord" replace />} />
        <Route path="tableau-de-bord" element={<OpsDashboardPage />} />
        <Route path="dossiers" element={<OpsDossiersPage />} />
        <Route path="verification-kyc" element={<Navigate to="dossiers" replace />} />
        <Route path="prestataires" element={<OpsProvidersPage />} />
        <Route path="assistant-intelligent" element={<OpsAssistantPage />} />
        <Route path="ordres" element={<OpsOrdersPage />} />
        <Route path="suivi-missions" element={<OpsSupervisionPage />} />
        <Route path="supervision" element={<Navigate to="/espace-operations/suivi-missions" replace />} />
        <Route path="incidents" element={<OpsIncidentsPage />} />
        <Route path="reclamations" element={<OpsClaimsPage />} />
        <Route path="messages" element={<AgentMessageriePage />} />
        <Route path="notifications" element={<OpsNotificationsPage />} />
        <Route path="historique-operations" element={<HistoriqueAgentPage />} />
        <Route path="profil" element={<AgentProfilePage />} />
        <Route path="parametres" element={<AgentSettingsPage />} />
        <Route path="*" element={<Navigate to="tableau-de-bord" replace />} />
      </Route>
    </Routes>
  );
}
