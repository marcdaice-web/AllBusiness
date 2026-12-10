// Espace Promotion — recherche visuelle intelligente.
// L'image importée est comparée LOCALEMENT (dans le navigateur) aux visuels des
// annonces vendeurs à l'aide d'une empreinte perceptuelle (dHash 64 bits) et
// d'une signature couleur. Seules les correspondances ≥ 70 % sont affichées.
// Le score mesure une ressemblance visuelle : il ne prouve pas une identité et
// ne doit jamais être présenté comme une garantie.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImageOff, ImageUp, Loader2, ScanSearch, ShieldAlert, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { adsApi, productsApi, type AdItem, type ProductItem } from '../../api/endpoints';
import { Alert, Empty, PageHeader, Spinner } from '../../components/ui';
import { formatFcfa } from '../../common/format';
import './promotion.css';

const THRESHOLD = 70;

interface Signature {
  hash: bigint;
  color: [number, number, number];
}

interface Match {
  product: ProductItem;
  score: number;
  distance: number;
}

function distanceBits(a: bigint, b: bigint): number {
  let x = a ^ b;
  let count = 0;
  while (x) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

async function loadBitmap(source: Blob | string): Promise<ImageBitmap> {
  if (typeof source === 'string') {
    const res = await fetch(source, { credentials: 'include' });
    if (!res.ok) throw new Error('Image inaccessible');
    return createImageBitmap(await res.blob());
  }
  return createImageBitmap(source);
}

/** Empreinte perceptuelle : niveaux de gris 9×8, comparaison des voisins. */
async function signatureOf(source: Blob | string): Promise<Signature> {
  const bitmap = await loadBitmap(source);
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible');
  ctx.drawImage(bitmap, 0, 0, 9, 8);
  const data = ctx.getImageData(0, 0, 9, 8).data;

  const gray: number[] = [];
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < data.length; i += 4) {
    gray.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  let hash = 0n;
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const left = gray[y * 9 + x];
      const right = gray[y * 9 + x + 1];
      hash = (hash << 1n) | (left > right ? 1n : 0n);
    }
  }
  const pixels = data.length / 4;
  bitmap.close?.();
  return {
    hash,
    color: [Math.round(r / pixels), Math.round(g / pixels), Math.round(b / pixels)],
  };
}

function similarity(a: Signature, b: Signature): { score: number; distance: number } {
  const distance = distanceBits(a.hash, b.hash);
  const structural = (1 - distance / 64) * 100;
  const colorDistance = Math.sqrt(
    (a.color[0] - b.color[0]) ** 2 + (a.color[1] - b.color[1]) ** 2 + (a.color[2] - b.color[2]) ** 2,
  );
  const colorScore = Math.max(0, 1 - colorDistance / 441) * 100;
  return {
    score: Math.round((structural * 0.78 + colorScore * 0.22) * 10) / 10,
    distance,
  };
}

export function PromotionSearchPage() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [queryPreview, setQueryPreview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzed, setAnalyzed] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [compared, setCompared] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const candidates = useMemo(
    () =>
      products
        .filter((p) => Boolean(p.imageUrl))
        .map((p) => ({ product: p, imageUrl: p.imageUrl as string })),
    [products],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [productRes, adRes] = await Promise.all([
        productsApi.listLive().catch(() => [] as ProductItem[]),
        adsApi.published().catch(() => [] as AdItem[]),
      ]);
      if (cancelled) return;
      setProducts(Array.isArray(productRes) ? productRes : []);
      setAds(Array.isArray(adRes) ? adRes : []);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const reset = useCallback(() => {
    setQueryPreview(null);
    setMatches([]);
    setCompared(0);
    setAnalyzed(false);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  }, []);

  const analyze = async (file: File) => {
    setAnalyzing(true);
    setError('');
    setAnalyzed(false);
    setMatches([]);
    setQueryPreview(URL.createObjectURL(file));
    try {
      const query = await signatureOf(file);
      const results: Match[] = [];
      let count = 0;
      for (const candidate of candidates) {
        try {
          const target = await signatureOf(candidate.imageUrl);
          const { score, distance } = similarity(query, target);
          count += 1;
          if (score >= THRESHOLD) results.push({ product: candidate.product, score, distance });
        } catch {
          /* un visuel inaccessible ne bloque pas la recherche */
        }
      }
      results.sort((a, b) => b.score - a.score);
      setMatches(results);
      setCompared(count);
      setAnalyzed(true);
      if (count === 0) {
        setError(
          'Aucun visuel vendeur n’a pu être comparé (images indisponibles). Réessayez plus tard.',
        );
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Analyse de l’image impossible.');
    } finally {
      setAnalyzing(false);
    }
  };

  if (loading) return <Spinner label="Chargement de l’espace promotion…" />;

  return (
    <>
      <PageHeader
        title="Espace Promotion"
        subtitle="Promotions et publicités en cours, et recherche visuelle parmi les annonces des vendeurs."
      >
        <Link className="btn btn--secondary" to="/publicites">Gérer mes publicités</Link>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}

      <section className="promo-search">
        <div className="promo-search__intro">
          <h2><ScanSearch size={18} /> Recherche visuelle</h2>
          <p>
            Importez une image : elle est comparée aux visuels des annonces vendeurs. Les
            correspondances dont la similarité atteint au moins <strong>{THRESHOLD} %</strong> sont
            affichées.
          </p>
          <label className={`promo-drop${analyzing ? ' is-busy' : ''}`}>
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={analyzing}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void analyze(file);
              }}
            />
            {analyzing ? <Loader2 className="promo-spin" size={26} /> : <ImageUp size={26} />}
            <strong>{analyzing ? 'Comparaison en cours…' : 'Importer une image'}</strong>
            <small>PNG, JPEG ou WebP — l’image reste traitée dans votre navigateur.</small>
          </label>
          {queryPreview ? (
            <div className="promo-query">
              <img src={queryPreview} alt="Image importée" />
              <button type="button" className="btn btn--ghost btn--sm" onClick={reset}>
                Retirer
              </button>
            </div>
          ) : null}
        </div>

        <div className="promo-results">
          {analyzed && matches.length === 0 ? (
            <div className="promo-notfound">
              <ImageOff size={30} />
              <strong>Image introuvable</strong>
              <p>Aucune annonce vendeur n’atteint le seuil de similarité de {THRESHOLD} %.</p>
            </div>
          ) : null}

          {!analyzed ? (
            <Empty>
              <Sparkles size={16} /> Importez une image pour lancer la recherche visuelle.
            </Empty>
          ) : null}

          {matches.length > 0 ? (
            <>
              <div className="promo-results__head">
                <h2>{matches.length} correspondance{matches.length > 1 ? 's' : ''}</h2>
                <span>{compared} visuel(s) comparé(s)</span>
              </div>
              <div className="promo-grid">
                {matches.map((match) => (
                  <article key={match.product.publicId} className="promo-match">
                    <div className="promo-match__image">
                      <img src={match.product.imageUrl ?? ''} alt={match.product.name} />
                      <span className="promo-match__score">{match.score.toFixed(1)} %</span>
                    </div>
                    <div className="promo-match__body">
                      <strong>{match.product.name}</strong>
                      <small>
                        {match.product.seller?.name ?? 'Vendeur ALL BUSINESS'}
                        {match.product.seller?.city ? ` · ${match.product.seller.city}` : ''}
                      </small>
                      <span className="promo-match__price">
                        {formatFcfa(match.product.promoPriceFcfa ?? match.product.priceFcfa)}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
              <p className="promo-disclaimer">
                <ShieldAlert size={14} /> La similarité visuelle est un indice de ressemblance, pas
                une preuve d’identité ni une garantie sur le produit ou le vendeur.
              </p>
            </>
          ) : null}
        </div>
      </section>

      <section className="promo-current">
        <h2>Promotions et publicités en cours</h2>
        {ads.length === 0 ? (
          <Empty>Aucune publicité publiée pour le moment.</Empty>
        ) : (
          <div className="promo-ads">
            {ads.map((ad) => (
              <article key={ad.publicId} className="promo-ad">
                <span className="badge badge--active">En cours</span>
                <strong>{ad.title}</strong>
                <p>{ad.message}</p>
                <small>
                  {ad.advertiser}
                  {ad.endsAt ? ` · jusqu’au ${new Date(ad.endsAt).toLocaleDateString('fr-FR')}` : ''}
                </small>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
