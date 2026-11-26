import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';

type KycDoc = {
  id: string;
  fileName?: string | null;
  lastPageUrl?: string | null;
  documentType?: string | null;
  status?: string | null;
};

export function KycPage() {
  const { id } = useParams<{ id?: string }>();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(false);
  }, []);

  if (loading) {
    return <div className="kyc-page"><h1 className="page-title">KYC</h1><div className="empty-state">Chargement…</div></div>;
  }

  return (
    <div className="kyc-page">
      <h1 className="page-title">KYC</h1>
      <div className="empty-state">KYC — identifiant {id ?? '(aucun)'}</div>
    </div>
  );
}
