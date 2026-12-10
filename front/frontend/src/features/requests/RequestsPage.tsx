// Demandes — liste filtrée et création client.
// Le formulaire demande explicitement le secteur, le sous-secteur, l'objet et la
// description ; la cohérence est vérifiée avant l'envoi. Une demande envoyée
// n'est plus annulable depuis l'espace client (consigne du 09/11).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, Empty, PageHeader, Spinner, DataTable, Modal, Input, Textarea } from '../../components/ui';
import { ExportActions } from '../../components/ui/ExportActions';
import { ApiError } from '../../api/client';
import { requestsApi, catalogApi, type CatalogNode, type RequestItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { statusLabel, formatDate } from '../../common/format';
import './requests.css';

const MIN_DESCRIPTION = 10;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function significantWords(value: string): string[] {
  return normalize(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4);
}

export function RequestsPage() {
  const { permissions } = useAuth();
  const mayCreate = permissions.includes('request.create');
  const [items, setItems] = useState<RequestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [subsectorId, setSubsectorId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budget, setBudget] = useState('');
  const [sectors, setSectors] = useState<CatalogNode[]>([]);
  const [coherenceConfirmed, setCoherenceConfirmed] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await requestsApi.list();
      const list = Array.isArray(res) ? res : res.items;
      setItems(list);
      setTotal(Array.isArray(res) ? list.length : res.total);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void catalogApi.sectors()
      .then((tree) => setSectors(Array.isArray(tree) ? tree.filter((sector) => sector.status === 'active') : []))
      .catch(() => undefined);
  }, []);

  const selectedSector = useMemo(
    () => sectors.find((sector) => String(sector.id) === sectorId) ?? null,
    [sectors, sectorId],
  );
  const selectedSubsector = useMemo(
    () => selectedSector?.children?.find((child) => String(child.id) === subsectorId) ?? null,
    [selectedSector, subsectorId],
  );

  const coherence = useMemo(() => {
    if (!selectedSector) return { checked: false, matched: false, message: '' };
    const text = normalize(`${title} ${description}`);
    const selectedWords = [
      ...significantWords(selectedSector.name),
      ...(selectedSubsector ? significantWords(selectedSubsector.name) : []),
    ];
    const otherSectors = sectors
      .filter((sector) => sector.id !== selectedSector.id)
      .flatMap((sector) => significantWords(sector.name))
      .filter((word) => !selectedWords.includes(word));
    const matched = selectedWords.some((word) => text.includes(word));
    const otherFound = !matched && otherSectors.some((word) => text.includes(word));
    return {
      checked: true,
      matched,
      message: matched
        ? `L’objet et la description mentionnent bien ${selectedSubsector?.name ?? selectedSector.name}.`
        : otherFound
          ? 'Votre texte semble évoquer un autre secteur. Vérifiez le secteur et le sous-secteur choisis.'
          : `Précisez dans l’objet ou la description le service attendu (${selectedSubsector?.name ?? selectedSector.name}).`,
    };
  }, [title, description, selectedSector, selectedSubsector, sectors]);

  const dateError =
    startDate && endDate && endDate < startDate
      ? 'La date de fin doit être postérieure à la date de début.'
      : '';

  const canSubmit =
    title.trim().length >= 4 &&
    description.trim().length >= MIN_DESCRIPTION &&
    location.trim().length >= 2 &&
    budget !== '' &&
    Number(budget) > 0 &&
    Boolean(sectorId) &&
    Boolean(subsectorId) &&
    !dateError &&
    (coherence.matched || coherenceConfirmed) &&
    !uploading;

  const resetCreate = () => {
    setCreating(false);
    setPendingId(null);
    setFiles([]);
    setSectorId('');
    setSubsectorId('');
    setTitle('');
    setDescription('');
    setLocation('');
    setStartDate('');
    setEndDate('');
    setBudget('');
    setCoherenceConfirmed(false);
    setCreateError('');
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    if (!canSubmit) {
      setCreateError('Vérifiez les champs obligatoires et la cohérence avec le secteur choisi.');
      return;
    }
    setUploading(true);
    try {
      let id = pendingId;
      if (!id) {
        const created = await requestsApi.create({
          title: title.trim(),
          description: description.trim(),
          location: location.trim(),
          categoryId: Number(subsectorId || sectorId),
          ...(startDate ? { desiredStartDate: startDate } : {}),
          ...(endDate ? { desiredEndDate: endDate } : {}),
          budgetFcfa: Number(budget),
        });
        id = created.publicId;
        setPendingId(id);
      }
      for (const file of files) {
        await requestsApi.uploadAttachment(id, file);
      }
      resetCreate();
      navigate(`/demandes/${id}`);
    } catch (err) {
      setCreateError(
        err instanceof ApiError
          ? `${err.message}${pendingId ? ' — la demande est créée, réessayez l’envoi des pièces.' : ''}`
          : 'La création a échoué.',
      );
    } finally {
      setUploading(false);
    }
  };

  if (loading) return <Spinner label="Chargement des demandes…" />;

  return (
    <>
      <PageHeader
        title="Mes demandes"
        subtitle={`${total} demande(s) visible(s) selon vos habilitations. Une demande envoyée est traitée par l’équipe ALL BUSINESS et n’est plus annulable.`}
      >
        {mayCreate ? <Button onClick={() => setCreating(true)}>+ Nouvelle demande</Button> : null}
      </PageHeader>
      <ExportActions resource="requests" label="Exporter les demandes" />
      <div style={{ height: 12 }} />
      {error ? <Alert kind="error">{error}</Alert> : null}

      {items.length === 0 ? (
        <Empty>
          Aucune demande — {mayCreate ? 'créez la première avec le bouton ci-dessus.' : 'rien ne vous est accessible pour le moment.'}
        </Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'ref', header: 'Référence' },
            { key: 'title', header: 'Objet' },
            { key: 'location', header: 'Lieu' },
            { key: 'budget', header: 'Budget' },
            { key: 'status', header: 'Statut' },
            { key: 'date', header: 'Créée le' },
            { key: 'a', header: 'Détail' },
          ]}
          rows={items.map((r) => [
            <span className="mono">{r.reference}</span>,
            r.title,
            r.location,
            r.budgetFcfa ? <span className="money">{r.budgetFcfa.toLocaleString('fr-FR')} FCFA</span> : '—',
            <Badge status={r.status} label={statusLabel('request', r.status)} />,
            formatDate(r.createdAt),
            <Link to={`/demandes/${r.publicId}`}><button type="button" className="btn btn--secondary">Ouvrir</button></Link>,
          ])}
        />
      )}

      <Modal open={creating} title="Nouvelle demande de service" onClose={resetCreate}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <form onSubmit={create} className="request-form">
          <section className="request-form__section">
            <h3>1. Secteur et sous-secteur</h3>
            <p className="card-note">Choisissez d’abord le domaine, puis la prestation précise attendue.</p>
            <div className="request-form__grid">
              <label className="field">
                <span>Secteur d’activité *</span>
                <select
                  value={sectorId}
                  onChange={(event) => { setSectorId(event.target.value); setSubsectorId(''); setCoherenceConfirmed(false); }}
                  required
                >
                  <option value="">— Choisir un secteur —</option>
                  {sectors.map((sector) => (
                    <option key={sector.id} value={sector.id}>{sector.name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Sous-secteur / service *</span>
                <select
                  value={subsectorId}
                  onChange={(event) => { setSubsectorId(event.target.value); setCoherenceConfirmed(false); }}
                  disabled={!selectedSector}
                  required
                >
                  <option value="">{selectedSector ? '— Choisir un sous-secteur —' : 'Choisissez d’abord un secteur'}</option>
                  {(selectedSector?.children ?? []).map((child) => (
                    <option key={child.id} value={child.id}>{child.name}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="request-form__section">
            <h3>2. Objet et description du besoin</h3>
            <Input
              label="Objet de la demande"
              value={title}
              onChange={setTitle}
              required
              placeholder="Ex. : Installation électrique d’un local commercial"
            />
            <Textarea
              label="Description précise du besoin"
              value={description}
              onChange={setDescription}
              required
              rows={5}
              placeholder="Décrivez les travaux, le matériel attendu, les contraintes et le résultat souhaité."
            />
            <div className="request-form__meta">
              <span>{title.trim().length}/160 caractères pour l’objet</span>
              <span className={description.trim().length < MIN_DESCRIPTION ? 'is-missing' : ''}>
                {description.trim().length}/5000 caractères (minimum {MIN_DESCRIPTION})
              </span>
            </div>
            {coherence.checked ? (
              <div className={`request-coherence${coherence.matched ? ' is-ok' : ' is-warning'}`}>
                <strong>{coherence.matched ? 'Cohérence vérifiée' : 'Vérification de cohérence'}</strong>
                <p>{coherence.message}</p>
                {!coherence.matched ? (
                  <label className="request-coherence__confirm">
                    <input
                      type="checkbox"
                      checked={coherenceConfirmed}
                      onChange={(event) => setCoherenceConfirmed(event.target.checked)}
                    />
                    Je confirme que ma demande concerne bien {selectedSubsector?.name ?? selectedSector?.name}.
                  </label>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="request-form__section">
            <h3>3. Lieu, dates et budget</h3>
            <div className="request-form__grid">
              <Input label="Lieu d’intervention (quartier, ville)" value={location} onChange={setLocation} required />
              <Input label="Budget indicatif (FCFA)" type="number" value={budget} onChange={setBudget} required placeholder="Ex. : 250000" />
            </div>
            <div className="request-form__grid">
              <Input label="Date souhaitée — début" type="date" value={startDate} onChange={setStartDate} />
              <Input label="Date souhaitée — fin" type="date" value={endDate} onChange={setEndDate} />
            </div>
            {dateError ? <Alert kind="warning">{dateError}</Alert> : null}
            <label className="field">
              <span>Pièces jointes et images (facultatif)</span>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
            </label>
            {files.length > 0 ? (
              <ul className="plain-list">
                {files.map((f) => (
                  <li key={`${f.name}-${f.size}`}>
                    {f.name} <small>({Math.round(f.size / 1024)} Ko)</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="card-note">Photos ou documents utiles : PNG, JPEG, WebP ou PDF (8 Mo max par fichier).</p>
            )}
          </section>

          <div className="request-form__footer">
            <p className="card-note">Après envoi, la demande est enregistrée et ne peut plus être annulée depuis votre espace.</p>
            <Button type="submit" disabled={!canSubmit}>
              {uploading ? 'Envoi…' : pendingId ? 'Réessayer l’envoi des pièces' : 'Soumettre la demande'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
