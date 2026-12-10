// Administration du catalogue des secteurs (7.1) — présentation en tableau,
// recherche, filtres et actions (consulter, modifier, activer/désactiver, supprimer).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/client';
import { catalogApi, type CatalogNode } from '../../api/endpoints';
import { Alert, Badge, Button, DataTable, Empty, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../../components/ui';
import { Eye, EyeOff, Pencil, Power, Plus, RefreshCcw, Search, Trash2, X } from 'lucide-react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import './catalog.css';
import './admin-space.css';

const STATUS_OPTIONS = [
  { value: 'active', label: 'Actif' },
  { value: 'inactive', label: 'Inactif' },
];

function statusLabel(status: string) {
  return status === 'active' ? 'Actif' : 'Inactif';
}

export function CatalogPage() {
  const [tree, setTree] = useState<CatalogNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '', parentId: '' });
  const [createChildren, setCreateChildren] = useState<{ name: string; status: 'active' | 'inactive' }[]>([]);
  const [childDraft, setChildDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');

  const [detail, setDetail] = useState<CatalogNode | null>(null);
  const [editing, setEditing] = useState<CatalogNode | null>(null);
  const [editForm, setEditForm] = useState({ name: '', description: '', status: 'active' });
  const [editChildren, setEditChildren] = useState<CatalogNode[]>([]);
  const [newChildName, setNewChildName] = useState('');
  const [childError, setChildError] = useState('');
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  useAutoDismiss(info, setInfo);

  const [deleting, setDeleting] = useState<CatalogNode | null>(null);
  const [deletePwd, setDeletePwd] = useState('');
  const [showDeletePwd, setShowDeletePwd] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTree(await catalogApi.sectors());
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Catalogue indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return tree.filter((root) => {
      if (statusFilter && root.status !== statusFilter) return false;
      if (!needle) return true;
      if (root.name.toLowerCase().includes(needle)) return true;
      if ((root.description ?? '').toLowerCase().includes(needle)) return true;
      return (root.children ?? []).some(
        (child) =>
          child.name.toLowerCase().includes(needle)
          || (child.description ?? '').toLowerCase().includes(needle),
      );
    });
  }, [tree, search, statusFilter]);

  const create = async () => {
    setSaving(true);
    setCreateError('');
    setInfo('');
    try {
      const rootId = createForm.parentId ? Number(createForm.parentId) : null;
      const created = await catalogApi.create({
        name: createForm.name.trim(),
        description: createForm.description.trim() || undefined,
        parentId: rootId,
        status: 'active',
      });
      // Chaque sous-secteur saisi est réellement rattaché au secteur créé.
      let childCount = 0;
      for (const child of createChildren) {
        if (!child.name.trim()) continue;
        await catalogApi.create({
          name: child.name.trim(),
          parentId: Number(created.id),
          status: child.status,
        });
        childCount += 1;
      }
      setInfo(
        rootId
          ? `Sous-secteur « ${createForm.name.trim()} » créé.`
          : `Secteur « ${createForm.name.trim()} » créé${childCount ? ` avec ${childCount} sous-secteur(s)` : ''}.`,
      );
      setCreating(false);
      setCreateForm({ name: '', description: '', parentId: '' });
      setCreateChildren([]);
      setChildDraft('');
      void load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Création refusée.');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (node: CatalogNode) => {
    setEditing(node);
    setEditForm({ name: node.name, description: node.description ?? '', status: node.status });
    setEditChildren(node.children ?? []);
    setNewChildName('');
    setChildError('');
    setEditError('');
  };

  const addChild = async () => {
    if (!editing) return;
    if (newChildName.trim().length < 2) {
      setChildError('Le nom du sous-secteur doit contenir au moins 2 caractères.');
      return;
    }
    setChildError('');
    try {
      await catalogApi.create({ name: newChildName.trim(), parentId: editing.id, status: 'active' });
      setNewChildName('');
      const fresh = await catalogApi.sectors();
      setTree(fresh);
      setEditChildren(fresh.find((n) => n.id === editing.id)?.children ?? []);
      setInfo('Sous-secteur ajouté.');
    } catch (err) {
      setChildError(err instanceof ApiError ? err.message : 'Ajout du sous-secteur refusé.');
    }
  };

  const renameChild = async (child: CatalogNode) => {
    const name = window.prompt('Nouveau nom du sous-secteur :', child.name);
    if (!name || name.trim().length < 2) return;
    try {
      await catalogApi.update(child.id, { name: name.trim() });
      setEditChildren((prev) => prev.map((c) => (c.id === child.id ? { ...c, name: name.trim() } : c)));
      setInfo('Sous-secteur renommé.');
    } catch (err) {
      setChildError(err instanceof ApiError ? err.message : 'Modification refusée.');
    }
  };

  const toggleChild = async (child: CatalogNode) => {
    const status = child.status === 'active' ? 'inactive' : 'active';
    try {
      await catalogApi.update(child.id, { status });
      setEditChildren((prev) => prev.map((c) => (c.id === child.id ? { ...c, status } : c)));
      setInfo(`Sous-secteur ${status === 'active' ? 'activé' : 'désactivé'}.`);
    } catch (err) {
      setChildError(err instanceof ApiError ? err.message : 'Modification refusée.');
    }
  };

  const removeChild = async (child: CatalogNode) => {
    if (!window.confirm(`Supprimer le sous-secteur « ${child.name} » ?`)) return;
    const password = window.prompt('Mot de passe administrateur pour confirmer la suppression :');
    if (!password) return;
    try {
      await catalogApi.remove(child.id, password);
      setEditChildren((prev) => prev.filter((c) => c.id !== child.id));
      setInfo('Sous-secteur supprimé.');
    } catch (err) {
      setChildError(err instanceof ApiError ? err.message : 'Suppression refusée.');
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setEditSaving(true);
    setEditError('');
    try {
      await catalogApi.update(editing.id, {
        name: editForm.name.trim(),
        description: editForm.description.trim(),
        status: editForm.status as 'active' | 'inactive',
      });
      setInfo(`Secteur « ${editForm.name.trim()} » modifié.`);
      setEditing(null);
      void load();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Modification refusée.');
    } finally {
      setEditSaving(false);
    }
  };

  const toggleStatus = async (node: CatalogNode) => {
    setError('');
    setInfo('');
    try {
      const status = node.status === 'active' ? 'inactive' : 'active';
      await catalogApi.update(node.id, { status });
      setInfo(`Secteur « ${node.name} » ${status === 'active' ? 'activé' : 'désactivé'}.`);
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Modification refusée.');
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await catalogApi.remove(deleting.id, deletePwd);
      setInfo(`Secteur « ${deleting.name} » supprimé.`);
      setDeleting(null);
      setDeletePwd('');
      setShowDeletePwd(false);
      void load();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Suppression refusée.');
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading) return <Spinner label="Chargement du catalogue…" />;

  return (
    <>
      <PageHeader title="Secteurs et sous-secteurs" subtitle="Catalogue des secteurs et sous-secteurs administrables.">
        <Button onClick={() => { setCreating(true); setCreateError(''); }}>
          <Plus size={16} /> Créer un secteur
        </Button>
      </PageHeader>

      {info ? <Alert kind="success">{info}</Alert> : null}
      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="card catalog-filters" style={{ marginBottom: 16 }}>
        <div className="catalog-filters__search">
          <Input
            label="Recherche"
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Nom du secteur…"
          />
        </div>
        <div className="catalog-filters__actions">
          <Button variant="secondary" onClick={() => setSearch(searchInput.trim())}>
            <Search size={15} /> Rechercher
          </Button>
          <Button variant="secondary" onClick={() => { setSearchInput(''); setSearch(''); setStatusFilter(''); }}>
            <RefreshCcw size={15} /> Réinitialiser
          </Button>
        </div>
        <div className="catalog-filters__status">
          <Select
            label="Statut"
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_OPTIONS}
            allowEmpty
            emptyLabel="Tous les statuts"
          />
        </div>
      </section>

      {filtered.length === 0 ? (
        <Empty>
          {search.trim() || statusFilter
            ? 'Aucun secteur ne correspond à ces critères.'
            : 'Aucun secteur — créez le premier.'}
        </Empty>
      ) : (
        <DataTable
          columns={[
            { key: 'sector', header: 'Secteur' },
            { key: 'children', header: 'Sous-secteurs' },
            { key: 'status', header: 'Statut' },
            { key: 'actions', header: 'Actions' },
          ]}
          rows={filtered.map((root) => [
            <div>
              <strong>{root.name}</strong>
              {root.description ? (
                <div style={{ fontSize: 12, color: 'var(--cl-muted)', marginTop: 2 }}>{root.description}</div>
              ) : null}
            </div>,
            (root.children ?? []).length,
            <Badge status={root.status} label={statusLabel(root.status)} />,
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Button variant="secondary" className="btn--sm" title="Consulter" onClick={() => setDetail(root)}>
                <Eye size={14} />
              </Button>
              <Button variant="secondary" className="btn--sm" title="Modifier" onClick={() => openEdit(root)}>
                <Pencil size={14} />
              </Button>
              <Button variant="secondary" className="btn--sm" title="Activer / Désactiver" onClick={() => void toggleStatus(root)}>
                <Power size={14} />
              </Button>
              <Button
                variant="danger"
                className="btn--sm"
                title="Supprimer"
                onClick={() => { setDeleting(root); setDeleteError(''); }}
              >
                <Trash2 size={14} />
              </Button>
            </div>,
          ])}
        />
      )}

      {/* Création d'un secteur ou sous-secteur */}
      <Modal open={creating} title="Créer un secteur" onClose={() => setCreating(false)}>
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <Input label="Nom du secteur" value={createForm.name} onChange={(v) => setCreateForm({ ...createForm, name: v })} required />
        <Select
          label="Secteur parent (optionnel)"
          value={createForm.parentId}
          onChange={(v) => setCreateForm({ ...createForm, parentId: v })}
          options={tree.map((r) => ({ value: String(r.id), label: r.name }))}
          allowEmpty
          emptyLabel="Aucun — secteur principal"
        />
        <Textarea
          label="Description (optionnelle)"
          value={createForm.description}
          onChange={(v) => setCreateForm({ ...createForm, description: v })}
          rows={2}
        />
        {!createForm.parentId ? (
          <div className="catalog-subsectors">
            <span className="catalog-subsectors__title">Sous-secteurs associés</span>
            {createChildren.length === 0 ? (
              <p className="adm-note">Aucun sous-secteur pour l’instant.</p>
            ) : (
              <ul className="catalog-sublist">
                {createChildren.map((child, index) => (
                  <li key={index}>
                    <span>{child.name}</span>
                    <Badge status={child.status} label={statusLabel(child.status)} />
                    <button
                      type="button"
                      className="catalog-remove"
                      aria-label={`Retirer ${child.name}`}
                      onClick={() => setCreateChildren((prev) => prev.filter((_, i) => i !== index))}
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="catalog-add-child">
              <Input label="Nouveau sous-secteur" value={childDraft} onChange={setChildDraft} placeholder="Ex. : Plomberie" />
              <Button
                variant="secondary"
                disabled={childDraft.trim().length < 2}
                onClick={() => {
                  setCreateChildren((prev) => [...prev, { name: childDraft.trim(), status: 'active' }]);
                  setChildDraft('');
                }}
              >
                <Plus size={14} /> Ajouter
              </Button>
            </div>
          </div>
        ) : null}
        <div style={{ marginTop: 12 }}>
          <Button onClick={() => void create()} disabled={saving || createForm.name.trim().length < 2}>
            {saving ? 'Création…' : 'Créer le secteur'}
          </Button>
        </div>
      </Modal>

      {/* Consultation */}
      <Modal open={detail !== null} title={`Détail — ${detail?.name ?? ''}`} onClose={() => setDetail(null)}>
        {detail ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <p><strong>Nom :</strong> {detail.name}</p>
            <p><strong>Description :</strong> {detail.description ?? '—'}</p>
            <p><strong>Statut :</strong> {statusLabel(detail.status)}</p>
            <p><strong>Sous-secteurs :</strong> {(detail.children ?? []).length}</p>
            {(detail.children ?? []).length > 0 ? (
              <ul className="catalog-sublist">
                {detail.children.map((child) => (
                  <li key={child.id}>
                    <span>{child.name}</span>
                    <Badge status={child.status} label={statusLabel(child.status)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="adm-note">Aucun sous-secteur associé.</p>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Modification */}
      <Modal open={editing !== null} title={`Modifier — ${editing?.name ?? ''}`} onClose={() => setEditing(null)}>
        {editError ? <Alert kind="error">{editError}</Alert> : null}
        <Input label="Nom du secteur" value={editForm.name} onChange={(v) => setEditForm({ ...editForm, name: v })} required />
        <Textarea label="Description" value={editForm.description} onChange={(v) => setEditForm({ ...editForm, description: v })} rows={2} />
        <Select
          label="Statut"
          value={editForm.status}
          onChange={(v) => setEditForm({ ...editForm, status: v })}
          options={STATUS_OPTIONS}
        />

        <div className="catalog-subsectors">
          <span className="catalog-subsectors__title">Sous-secteurs de ce secteur</span>
          {childError ? <Alert kind="error">{childError}</Alert> : null}
          {editChildren.length === 0 ? (
            <p className="adm-note">Aucun sous-secteur — ajoutez le premier ci-dessous.</p>
          ) : (
            <ul className="catalog-sublist">
              {editChildren.map((child) => (
                <li key={child.id}>
                  <span>{child.name}</span>
                  <Badge status={child.status} label={statusLabel(child.status)} />
                  <div className="catalog-child-actions">
                    <Button variant="secondary" className="btn--sm" onClick={() => void renameChild(child)}>
                      Renommer
                    </Button>
                    <Button variant="secondary" className="btn--sm" onClick={() => void toggleChild(child)}>
                      {child.status === 'active' ? 'Désactiver' : 'Activer'}
                    </Button>
                    <Button variant="danger" className="btn--sm" onClick={() => void removeChild(child)}>
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="catalog-add-child">
            <Input label="Ajouter un sous-secteur" value={newChildName} onChange={setNewChildName} placeholder="Nom du sous-secteur" />
            <Button variant="secondary" disabled={newChildName.trim().length < 2} onClick={() => void addChild()}>
              <Plus size={14} /> Ajouter
            </Button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <Button onClick={() => void saveEdit()} disabled={editSaving || editForm.name.trim().length < 2}>
            {editSaving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
          <Button variant="ghost" onClick={() => setEditing(null)}>Annuler</Button>
        </div>
      </Modal>

      {/* Suppression */}
      <Modal open={deleting !== null} title={`Supprimer — ${deleting?.name ?? ''}`} onClose={() => { setDeleting(null); setDeletePwd(''); setShowDeletePwd(false); }}>
        {deleteError ? <Alert kind="error">{deleteError}</Alert> : null}
        <p>Supprimer définitivement ce secteur ?</p>
        <div className="field">
          <label htmlFor="cat-delete-password">Mot de passe administrateur *</label>
          <div className="pw-input-row">
            <input
              id="cat-delete-password"
              type={showDeletePwd ? 'text' : 'password'}
              value={deletePwd}
              required
              autoComplete="current-password"
              onChange={(e) => setDeletePwd(e.target.value)}
            />
            <button type="button" className="pw-visibility" onClick={() => setShowDeletePwd((v) => !v)}>
              {showDeletePwd ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <Button variant="danger" onClick={() => void remove()} disabled={deleteBusy || !deletePwd}>
            {deleteBusy ? 'Suppression…' : 'Supprimer définitivement'}
          </Button>
          <Button variant="ghost" onClick={() => { setDeleting(null); setDeletePwd(''); setShowDeletePwd(false); }}>Annuler</Button>
        </div>
      </Modal>
    </>
  );
}
