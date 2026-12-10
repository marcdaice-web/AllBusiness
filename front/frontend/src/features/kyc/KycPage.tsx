import { useAuth } from '../../auth/AuthContext';
import { ClientKycPage } from '../client-particulier/ClientKycPage';

export function KycPage() {
  const { roles } = useAuth();
  const isProvider = roles.includes('provider');
  const dashboardPath = isProvider ? '/dashboard' : '/espace-client/tableau-de-bord';
  const messagesPath = isProvider ? '/messages' : '/espace-client/messages';
  return <ClientKycPage dashboardPath={dashboardPath} messagesPath={messagesPath} />;
}
