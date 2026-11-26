// Administration du catalogue des secteurs (7.1) : création, activation,
// désactivation SANS modification du code. Réservé  la permission
// `catalog.admin` ; chaque écriture est journalisée ct backend (audit).
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { catalogApi, type CatalogNode } from '../../api/endpoints';
import { Alert, Badge, Button, Empty, Input, PageHeader, Select, Spinner, Textarea } from '../../components/ui';
import './catalog.css';

function flatten(nodes: CatalogNode[], depth = 0): { node: CatalogNode; depth: number }[] {
  const out: { node: CatalogNode; depth: number }[] = [];
  for (const n of nodes) {
    out.push({ node: n, depth });
    if (n.children?.length) out.push(...flatten(n.children, depth + 1));
  }
  return out;
}
export function CatalogPage() {
  const [tree, setTree] = useState<CatalogNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [parentId, setParentId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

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

  const filtered = search.trim() === ''
    ? tree
    : tree.filter((root) =>
        root.name.toLowerCase().includes(search.trim().toLowerCase())
        || root.children?.some((child) =>
          child.name.toLowerCase().includes(search.trim().toLowerCase())
        )
      );

  const flat = flatten(filtered);

  const create = async () => {
    setSaving(true);
    setError('');
    setInfo('');
    try {
      const rootId = parentId ? Number(parentId) : null;
      await catalogApi.create({
        name: name.trim(),
        description: description.trim() || undefined,
        parentId: rootId,
        status: 'active',
      });
      setInfo(`Secteur « ${name.trim()} » créé et activé.`);
      setName('');
      setDescription('');
      setParentId('');
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Création refusée.');
    } finally {
      setSaving(false);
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

  if (loading) return <Spinner label="Chargement du catalogue…" />;

  const roots = filtered;

  return (
    <>
      <PageHeader
        title="Catalogue des secteurs"
        subtitle="Arborescence publique des services (7.1) — administrable ici, sans modification du code ni redéploiement."
      />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <Input
          label="Rechercher un secteur ou un sous-secteur"
          value={search}
          onChange={(v) => setSearch(v)}
        />
        <span style={{ fontSize: 12.5, color: 'var(--c-text-muted)' }}>
          {flat.length} entrée{flat.length > 1 ? 's' : ''} affichée{flat.length > 1 ? 's' : ''}
        </span>
      </div>
      {info ? <Alert kind="success">{info}</Alert> : null}
      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="card">
        <h2>`
          <span
            className="catalog-root"
            style={{ background: 'transparent', border: 'none', padding: 0, width: '100%' }}
          >
            <h3
              style={{ color: 'var(--c-text-muted)', fontSize: '0.85rem', fontWeight: 600,
                letterSpacing: '0.12em', textTransform: 'uppercase', margin: '0 0 8px', padding: 0 }}
            >
              Arborescence (`
              {flat.length}
              ` secteur{flat.length > 1 ? 's' : ''}
              )
            </h3>
          </span>
        </h2>
        {filtered.length === 0 ? (
          <Empty>
            {search.trim()
              ? `Aucun secteur ne correspond à « ${search.trim()} ».`
              : 'Aucun secteur — créez le premier ci-dessous.'}
          </Empty>
        ) : (
          <ul className="catalog-tree">
            {filtered.map((root) => (
              <li key={root.id} className="catalog-root">
                <div className="catalog-node">
                  <span className="catalog-node__title">
                    <strong>{root.name}</strong>
                    <Badge status={root.status} label={root.status === 'active' ? 'Actif' : 'Inactif'} />
                  </span>
                  {root.description ? <small className="catalog-node__desc">{root.description}</small> : null}
                  <div className="catalog-node__actions">                      <Button
                        className="catalog-toggle"
                        variant="ghost"
                        onClick={() => void toggleStatus(root)}
                      >
                        {root.status === 'active' ? 'Désactiver' : 'Activer'}
                      </Button>
                  </div>
                </div>
                {(root.children ?? []).length === 0 ? null : (
                  <ul className="catalog-children">
                    {root.children.map((child) => (
                      <li key={child.id} className="catalog-node">
                        <span>
                          <strong>{child.name}</strong>
                          <Badge status={child.status} label={child.status === 'active' ? 'Actif' : 'Inactif'} />
                        </span>
                        {child.description ? <small className="catalog-node__desc">{child.description}</small> : null}
                        <div className="catalog-node__actions">
                          <Button
                            className="catalog-toggle"
                            variant="ghost"
                            onClick={() => void toggleStatus(child)}
                          >
                            {child.status === 'active' ? 'Désactiver' : 'Activer'}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Créer un secteur</h2>
        <Input label="Nom du secteur" value={name} onChange={setName} required />
        <Select
          label="Secteur parent (optionnel)"
          value={parentId}
          onChange={(v) => setParentId(v)}
          options={roots.map((r) => ({ value: String(r.id), label: r.name }))}
        />
        <Textarea label="Description (optionnelle)" value={description} onChange={setDescription} rows={2} />
        <div style={{ marginTop: 12 }}>
          <Button onClick={() => void create()} disabled={saving || name.trim().length < 2}>
            {saving ? 'Création…' : 'Créer le secteur'}
          </Button>
        </div>
      </section>
    </>
  );
}
