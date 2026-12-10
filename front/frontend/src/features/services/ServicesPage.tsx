// « Secteurs & services » (4.2) — parcours du catalogue avant de déposer une
// demande. Les secteurs et sous-catégories viennent du catalogue administré ;
// la recherche permet de retrouver un service précis.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search, Sparkles } from 'lucide-react';
import { catalogApi, type CatalogNode } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { Alert, Empty, PageHeader, Spinner } from '../../components/ui';

export function ServicesPage() {
  const [sectors, setSectors] = useState<CatalogNode[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const tree = await catalogApi.sectors();
        setSectors(Array.isArray(tree) ? tree.filter((sector) => sector.status === 'active') : []);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Le catalogue est indisponible.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return sectors;
    return sectors
      .map((sector) => {
        const children = (sector.children ?? []).filter((child) =>
          child.name.toLowerCase().includes(needle),
        );
        const matches = sector.name.toLowerCase().includes(needle) || sector.description?.toLowerCase().includes(needle);
        return matches ? sector : children.length > 0 ? { ...sector, children } : null;
      })
      .filter((sector): sector is CatalogNode => Boolean(sector));
  }, [query, sectors]);

  if (loading) return <Spinner label="Chargement des secteurs et services…" />;

  return (
    <>
      <PageHeader
        title="Secteurs & services"
        subtitle="Parcourez les domaines couverts par ALL BUSINESS, puis décrivez votre besoin : un agent qualifie la demande et vous accompagne."
      />
      {error ? <Alert kind="error">{error}</Alert> : null}

      <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 280px' }}>
          <Search size={16} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--muted)' }} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un secteur ou un service (électricité, ménage, informatique…)"
            style={{
              width: '100%', height: 44, borderRadius: 12, border: '1px solid var(--line)',
              background: 'var(--surface)', color: 'var(--text)', padding: '0 14px 0 40px',
            }}
          />
        </div>
        <Link to="/demandes" className="btn btn--primary" style={{ textDecoration: 'none' }}>
          Faire une demande <ArrowRight size={15} />
        </Link>
        <Link to="/prestataires" className="btn btn--secondary" style={{ textDecoration: 'none' }}>
          Voir les prestataires
        </Link>
      </div>

      {filtered.length === 0 ? (
        <Empty>Aucun secteur ne correspond à cette recherche.</Empty>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 16 }}>
          {filtered.map((sector) => (
            <article key={sector.id} className="card" style={{ margin: 0 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <span style={{
                  width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center',
                  background: 'var(--primary-soft)', color: 'var(--primary)', flex: 'none',
                }}>
                  <Sparkles size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 15.5 }}>{sector.name}</h2>
                  {sector.description ? (
                    <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: 12.5 }}>{sector.description}</p>
                  ) : null}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
                {(sector.children ?? []).map((child) => (
                  <span key={child.id} style={{
                    padding: '5px 9px', borderRadius: 999, border: '1px solid var(--line)',
                    background: 'var(--surface2)', fontSize: 12, color: 'var(--text)',
                  }}>
                    {child.name}
                  </span>
                ))}
                {(sector.children ?? []).length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Service transversal</span>
                ) : null}
              </div>
              <Link
                to="/demandes"
                style={{
                  display: 'inline-flex', marginTop: 16, alignItems: 'center', gap: 6,
                  color: 'var(--primary)', fontWeight: 650, fontSize: 13, textDecoration: 'none',
                }}
              >
                Demander ce service <ArrowRight size={14} />
              </Link>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
