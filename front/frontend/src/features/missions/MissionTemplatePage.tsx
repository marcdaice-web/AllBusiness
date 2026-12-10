// Modèle d'ordre de mission — édition, import d'un modèle photo et export
// Word (.docx) ou PDF, par l'administrateur principal / responsable des opérations.
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { missionsApi, type MissionOrderTemplate } from '../../api/endpoints';
import { Alert, Button, PageHeader, Spinner, Textarea } from '../../components/ui';
import { Download, FileImage, FileText, Upload } from 'lucide-react';
import './mission-template.css';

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
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState<'docx' | 'pdf' | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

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

  const importImage = async (file: File) => {
    setImporting(true);
    setError('');
    setInfo('');
    try {
      const res = await missionsApi.importOrderTemplateImage(file);
      setTemplate(res.content);
      setInfo(
        `Nouveau modèle importé depuis « ${res.importedImageName} ». Choisissez maintenant l’export : Word (.docx) ou PDF.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import du modèle impossible.');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeImage = async () => {
    setError('');
    setInfo('');
    try {
      const res = await missionsApi.removeOrderTemplateImage();
      setTemplate(res.content);
      setInfo('Photo retirée du modèle. Les textes restent inchangés.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    }
  };

  const exportTemplate = async (format: 'docx' | 'pdf') => {
    setExporting(format);
    setError('');
    setInfo('');
    try {
      if (format === 'docx') await missionsApi.downloadOrderTemplateDocx();
      else await missionsApi.downloadOrderTemplatePdf();
      setInfo(`Modèle exporté au format ${format === 'docx' ? 'Word (.docx)' : 'PDF'}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Export impossible.');
    } finally {
      setExporting(null);
    }
  };

  if (loading) return <Spinner label="Chargement du modèle…" />;

  return (
    <>
      <PageHeader
        title="Modèle d’ordre de mission"
        subtitle="Textes communs utilisés lors de la préparation des ordres de mission. Importez un modèle photo et exportez-le en Word ou PDF."
      >
        <Button variant="secondary" disabled={exporting !== null} onClick={() => void exportTemplate('docx')}>
          <Download size={15} /> {exporting === 'docx' ? 'Export…' : 'Exporter Word (.docx)'}
        </Button>
        <Button variant="secondary" disabled={exporting !== null} onClick={() => void exportTemplate('pdf')}>
          <Download size={15} /> {exporting === 'pdf' ? 'Export…' : 'Exporter PDF'}
        </Button>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      {/* Nouveau modèle par import d'une photo : transcrite dans le document exportable. */}
      <section className="card" style={{ marginBottom: 16 }}>
        <h2>Ajouter un nouveau modèle (import d’une photo)</h2>
        <p className="card-note">
          Importez la photo ou le scan du modèle : le système l’intègre au modèle d’ordre de mission.
          Exportez ensuite le document au format Word (.docx) ou PDF, selon votre choix.
        </p>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importImage(file);
            }}
          />
          <Button disabled={importing} onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> {importing ? 'Transcription…' : 'Importer une photo de modèle'}
          </Button>
          <span className="card-note" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <FileImage size={14} /> PNG, JPEG ou WebP — 5 Mo maximum
          </span>
        </div>
        {template?.importedImage ? (
          <div className="imported-template">
            <img src={template.importedImage} alt={`Modèle importé — ${template.importedImageName ?? ''}`} />
            <div>
              <strong>{template.importedImageName ?? 'Modèle importé'}</strong>
              <p className="card-note">Photo source transcrite dans les exports Word et PDF.</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button variant="secondary" className="btn--sm" onClick={() => void exportTemplate('docx')}>
                  <FileText size={14} /> Word (.docx)
                </Button>
                <Button variant="secondary" className="btn--sm" onClick={() => void exportTemplate('pdf')}>
                  <FileText size={14} /> PDF
                </Button>
                <Button variant="ghost" className="btn--sm" onClick={() => void removeImage()}>
                  Retirer la photo du modèle
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {template ? (
        <section className="card">
          <h2>Contenu du modèle</h2>
          <div className="template-grid">
            {FIELDS.map((field) => (
              <Textarea
                key={field.key}
                label={field.label}
                value={String(template[field.key] ?? '')}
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
