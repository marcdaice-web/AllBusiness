// Routes de l'espace responsable financier — une seule interface (FinanceLayout)
// et une page dédiée par fonctionnalité du sidebar. Aucune seconde disposition.
import { Navigate, Route, Routes } from 'react-router-dom';
import { FinanceLayout } from './FinanceLayout';
import { FinanceDashboardPage } from './FinanceDashboardPage';
import { FinanceOperationsPage } from './FinanceOperationsPage';
import { FinancePaymentsReceiptsPage } from './FinancePaymentsReceiptsPage';
import { FinancePayoutsPage } from './FinancePayoutsPage';
import { FinanceTreasuryPage } from './FinanceTreasuryPage';
import { FinanceReconciliationPage } from './FinanceReconciliationPage';
import { FinanceSalesPage } from './FinanceSalesPage';
import { FinanceHistoryPage } from './FinanceHistoryPage';
import { AgentMessageriePage } from '../agent-centre-appel/AgentMessageriePage';
import { AgentProfilePage } from '../agent-centre-appel/AgentProfilePage';
import { AgentSettingsPage } from '../agent-centre-appel/AgentSettingsPage';

export function FinanceRoutes() {
  return (
    <Routes>
      <Route element={<FinanceLayout />}>
        <Route index element={<Navigate to="tableau-de-bord" replace />} />
        <Route path="tableau-de-bord" element={<FinanceDashboardPage />} />
        <Route path="finance" element={<Navigate to="../tableau-de-bord" replace />} />
        <Route path="operations-a-valider" element={<FinanceOperationsPage />} />
        <Route path="paiements-recus" element={<FinancePaymentsReceiptsPage />} />
        <Route path="reversements" element={<FinancePayoutsPage />} />
        <Route path="tresorerie" element={<FinanceTreasuryPage />} />
        <Route path="soldes-rapprochement" element={<FinanceReconciliationPage />} />
        <Route path="ventes-commissions" element={<FinanceSalesPage />} />
        <Route path="historique-operations" element={<FinanceHistoryPage />} />
        <Route path="messages" element={<AgentMessageriePage />} />
        <Route path="profil" element={<AgentProfilePage />} />
        <Route path="parametres" element={<AgentSettingsPage />} />
        <Route path="*" element={<Navigate to="tableau-de-bord" replace />} />
      </Route>
    </Routes>
  );
}
