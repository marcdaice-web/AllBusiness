// Aperçu visuel du modèle de reçu — véritable mise en page, présentée
// directement au client (particulier et entreprise) au clic sur « Modèle ».
import { CheckCircle2, ShieldCheck } from 'lucide-react';

const SAMPLE = {
  reference: 'REC-2026-000000',
  date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }),
  client: 'Nom du client',
  operation: 'Prestation réalisée — référence de la mission',
  amount: 150000,
  commission: 7500,
  net: 142500,
  method: 'MTN Mobile Money',
  status: 'Payé',
};

function fcfa(value: number): string {
  return `${value.toLocaleString('fr-FR')} FCFA`;
}

export function ReceiptModel() {
  return (
    <div className="receipt-model">
      <div className="receipt-model__head">
        <div>
          <strong className="receipt-model__brand">ALL<span>BUSINESS</span></strong>
          <small>Plateforme économique — Congo-Brazzaville</small>
        </div>
        <div className="receipt-model__stamp">
          <ShieldCheck size={16} /> Reçu vérifiable
        </div>
      </div>

      <div className="receipt-model__title">
        <h3>REÇU DE PAIEMENT</h3>
        <span>{SAMPLE.reference}</span>
      </div>

      <dl className="receipt-model__grid">
        <div><dt>Date d’émission</dt><dd>{SAMPLE.date}</dd></div>
        <div><dt>Client</dt><dd>{SAMPLE.client}</dd></div>
        <div className="receipt-model__wide"><dt>Opération / mission</dt><dd>{SAMPLE.operation}</dd></div>
        <div><dt>Mode de paiement</dt><dd>{SAMPLE.method}</dd></div>
        <div><dt>Statut</dt><dd className="receipt-model__paid"><CheckCircle2 size={14} /> {SAMPLE.status}</dd></div>
      </dl>

      <table className="receipt-model__table">
        <tbody>
          <tr><th>Montant réglé</th><td>{fcfa(SAMPLE.amount)}</td></tr>
          <tr><th>Commission ALL BUSINESS</th><td>{fcfa(SAMPLE.commission)}</td></tr>
          <tr className="receipt-model__total"><th>Net prestataire</th><td>{fcfa(SAMPLE.net)}</td></tr>
        </tbody>
      </table>

      <div className="receipt-model__foot">
        <p>
          Ce reçu atteste la confirmation d’un paiement par le responsable financier ALL BUSINESS.
          Il peut être vérifié en ligne à partir de sa référence.
        </p>
        <div className="receipt-model__verify">
          <span className="receipt-model__qr" aria-hidden="true" />
          <small>Vérification : espace « Vérifier un reçu » — référence {SAMPLE.reference}</small>
        </div>
      </div>
    </div>
  );
}
