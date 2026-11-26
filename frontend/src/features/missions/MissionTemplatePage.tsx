// Modèle d'ordre de mission — édition par le responsable des opérations.
import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { missionsApi, type MissionOrderTemplate } from '../../api/endpoints';
import { Alert, Button, PageHeader, Spinner, Textarea } from '../../components/ui';

const FIELDS: { key: keyof MissionOrderTemplate; label: string }[] = [
  { key: 'intro', label: 'Introduction' },
  { key: 'paymentTerms', label: 'Conditions de paiement' },
  { key: 'obligations', label: 'Obligations du prestataire' },
  { key: 'startConditions', label: 'Conditions de démarrage' },
  { key: 'closureConditions', label: 'Conditions de clôture' },
  { key: 'incidentTerms', label: 'Traitement des incidents' },
  { key: 'footerNote', label: 'Mention de pied de page' },
  { key: 'agentBlockTitle', label: 'Titre du bloc agent' },
  { key: 'agentSignatureLabel', label: 'Libellé de signature agent' },
  { key: 'providerBlockTitle', label: 'Titre du bloc prestataire' },
  { key: 'providerSignatureLabel', label: 'Libellé de signature prestataire' },
];

export function MissionTemplatePage() {
  const [template, setTemplate] = useState<MissionOrderTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        setTemplate(await missionsApi.orderTemplate());
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Modèle indisponible.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    if (!template) return;
    setSaving(true);
    setError('');
    setInfo('');
    try {
      await missionsApi.updateOrderTemplate(template);
      setInfo('Modèle enregistré. Les prochains ordres de mission utiliseront ces textes.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner label="Chargement du modèle…" />;

  return (
    <>
      <PageHeader
        title="Modèle d’ordre de mission"
        subtitle="Textes communs utilisés lors de la préparation des ordres de mission. Aucune donnée de dossier n’est modifiée ici."
      >
        <Button variant="secondary" onClick={() => void missionsApi.downloadOrderTemplateWord()}>
          Télécharger le modèle Word
        </Button>
      </PageHeader>
      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}
      {template ? (
        <section className="card">
          <div className="template-grid">
            {FIELDS.map((field) => (
              <Textarea
                key={field.key}
                label={field.label}
                value={template[field.key]}
                onChange={(value) => setTemplate((current) => (current ? { ...current, [field.key]: value } : current))}
                rows={field.key.includes('Title') || field.key.includes('Label') ? 2 : 4}
              />
            ))}
          </div>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer le modèle'}
          </Button>
        </section>
      ) : null}
    </>
  );
}
