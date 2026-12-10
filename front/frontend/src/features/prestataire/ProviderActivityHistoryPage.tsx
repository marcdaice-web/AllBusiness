// Historique du prestataire : même tableau, même CSS et même mode sombre que
// le responsable des opérations.
import { HistoriqueAgentPage } from '../agent-centre-appel/HistoriqueAgentPage';
import '../client-particulier/client-particulier.css';

export function ProviderActivityHistoryPage() {
  return (
    <div className="cp-app provider-history-embed">
      <HistoriqueAgentPage />
    </div>
  );
}
