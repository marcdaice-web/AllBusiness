// Panneau « Assistant IA » du dossier — aide à la décision à validation humaine.
// L'analyse est déclenchée explicitement (« Démarrer l'analyse ») dans l'espace
// agent ; aucune proposition n'est appliquée automatiquement.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  FileText,
  Info,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { assistantApi, type AssistantAction, type AssistantAnalysis } from '../../api/endpoints';
import { Alert, Button, Modal, Textarea } from '../../components/ui';

export function AssistantPanel({
  requestPublicId,
  requireStart = false,
  onDecision,
}: {
  requestPublicId: string;
  /** Affiche « Démarrer l'analyse » au lieu de lancer l'analyse automatiquement. */
  requireStart?: boolean;
  /** Signale la décision enregistrée (permet de fermer les informations du dossier). */
  onDecision?: (action: AssistantAction) => void;
}) {
  const [analysis, setAnalysis] = useState<AssistantAnalysis | null>(null);
  const [loading, setLoading] = useState(!requireStart);
  const [started, setStarted] = useState(!requireStart);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<AssistantAction | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);

  const load = useCallback(async () => {
    setStarted(true);
    setLoading(true);
    setError('');
    try {
      setAnalysis(await assistantApi.analyze(requestPublicId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Assistant momentanément indisponible.');
    } finally {
      setLoading(false);
    }
  }, [requestPublicId]);

  useEffect(() => {
    setAnalysis(null);
    setNotice('');
    setLocked(false);
    if (requireStart) {
      setStarted(false);
      setLoading(false);
    } else {
      void load();
    }
  }, [requestPublicId, requireStart, load]);

  const grouped = useMemo(() => {
    const findings = analysis?.findings ?? [];
    return {
      verified: findings.filter((f) => f.level === 'info'),
      missing: findings.filter((f) => f.level === 'warning'),
      inconsistencies: findings.filter((f) => f.level === 'error'),
      corrections: findings.filter((f) => f.suggestion),
    };
  }, [analysis]);

  const decide = async (action: AssistantAction, withNote?: string) => {
    setBusy(true);
    setError('');
    try {
      const res = await assistantApi.decide(requestPublicId, {
        action,
        ...(withNote?.trim() ? { note: withNote.trim() } : {}),
        ...(action === 'accept' && analysis
          ? { appliedSuggestions: analysis.findings.map((f) => f.id) }
          : {}),
      });
      setNotice(`${res.label}. La décision humaine a été enregistrée.`);
      setPending(null);
      setNote('');
      // Une proposition acceptée, rejetée ou annulée est définitivement traitée :
      // les actions de décision ne sont plus proposées.
      if (['accept', 'reject', 'cancel'].includes(action)) setLocked(true);
      if (res.reanalyze) await load();
      onDecision?.(action);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision non enregistrée.');
    } finally {
      setBusy(false);
    }
  };

  const requiresNote = pending === 'reject' || pending === 'cancel';
  const decisionLocked = locked || Boolean(analysis?.decision?.locked);

  return (
    <section className="assistant-card" aria-label="Assistant d'analyse IA">
      <header className="assistant-card__head">
        <div>
          <h2><Bot size={17} /> Assistant d’analyse</h2>
          <p>
            Aide à la qualification et au choix des prestataires. Chaque proposition doit être
            validée par un utilisateur habilité — aucune décision automatique.
          </p>
        </div>
        {!loading && analysis ? (
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => void load()}>
            <RotateCcw size={14} /> Relancer l’analyse
          </button>
        ) : null}
      </header>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {notice ? <Alert kind="success">{notice}</Alert> : null}

      {!started && !loading ? (
        <div className="assistant-start">
          <p>
            L’IA vérifie les informations du dossier, détecte les éléments manquants et les
            incohérences, puis propose des corrections et des prestataires. L’analyse ne valide
            jamais le dossier.
          </p>
          <button type="button" className="btn btn--primary" onClick={() => void load()}>
            <Play size={15} /> Démarrer l’analyse
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="assistant-progress" role="status" aria-live="polite">
          <div className="assistant-progress__bar"><i /></div>
          <span>Analyse du dossier en cours…</span>
        </div>
      ) : null}

      {!loading && analysis ? (
        <>
          <div className="assistant-summary">
            <div className="assistant-score">
              <span className="assistant-score__value">{analysis.completeness}%</span>
              <span className="assistant-score__label">complétude estimée</span>
            </div>
            <p className="assistant-summary__text">{analysis.summary}</p>
          </div>

          <div className="assistant-sections">
            <section className="assistant-section">
              <h3><CheckCircle2 size={15} /> Informations vérifiées</h3>
              {grouped.verified.length === 0 ? <p className="assistant-section__empty">Aucun point vérifié.</p> : (
                <ul>{grouped.verified.map((f) => <li key={f.id}><strong>{f.message}</strong></li>)}</ul>
              )}
            </section>

            <section className="assistant-section assistant-section--warning">
              <h3><Info size={15} /> Éléments manquants</h3>
              {grouped.missing.length === 0 ? <p className="assistant-section__empty">Aucun élément manquant.</p> : (
                <ul>{grouped.missing.map((f) => <li key={f.id}><strong>{f.message}</strong>{f.suggestion ? <small>{f.suggestion}</small> : null}</li>)}</ul>
              )}
            </section>

            <section className="assistant-section assistant-section--error">
              <h3><AlertTriangle size={15} /> Incohérences détectées</h3>
              {grouped.inconsistencies.length === 0 ? <p className="assistant-section__empty">Aucune incohérence détectée.</p> : (
                <ul>{grouped.inconsistencies.map((f) => <li key={f.id}><strong>{f.message}</strong></li>)}</ul>
              )}
            </section>

            <section className="assistant-section">
              <h3><FileText size={15} /> Corrections proposées</h3>
              {grouped.corrections.length === 0 ? <p className="assistant-section__empty">Aucune correction proposée.</p> : (
                <ul>{grouped.corrections.map((f) => <li key={f.id}><strong>{f.suggestion}</strong><small>{f.message}</small></li>)}</ul>
              )}
            </section>
          </div>

          {analysis.providers.length > 0 ? (
            <div className="assistant-providers">
              <h3><Sparkles size={15} /> Prestataires suggérés</h3>
              <div className="assistant-providers__grid">
                {analysis.providers.map((p) => (
                  <article key={p.publicId} className="assistant-provider">
                    <div className="assistant-provider__top">
                      <strong>{p.name}</strong>
                      <span title="Indice de correspondance, non garantie d'identité">{p.matchScore}%</span>
                    </div>
                    <small>
                      {p.yearsExperience ? `${p.yearsExperience} an(s) d’expérience` : 'Expérience non renseignée'}
                      {p.areas.length ? ` · ${p.areas.slice(0, 3).join(', ')}` : ''}
                    </small>
                    <ul>
                      {p.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                  </article>
                ))}
              </div>
            </div>
          ) : null}

          {decisionLocked ? (
            <div className="assistant-locked" role="status">
              <CheckCircle2 size={16} />
              <span>
                Cette proposition a déjà été traitée. Les actions Accepter, Modifier, Refaire,
                Rejeter et Annuler ne sont plus disponibles.
              </span>
            </div>
          ) : (
            <div className="assistant-actions">
              <Button variant="primary" onClick={() => void decide('accept')} disabled={busy}>
                <Check size={15} /> Accepter
              </Button>
              <Button variant="secondary" onClick={() => { setPending('modify'); setNote(analysis?.summary ?? ''); }} disabled={busy}>
                <Pencil size={15} /> Modifier
              </Button>
              <Button variant="secondary" onClick={() => void decide('redo')} disabled={busy}>
                <RotateCcw size={15} /> Refaire
              </Button>
              <Button variant="danger" onClick={() => { setPending('reject'); setNote(''); }} disabled={busy}>
                <X size={15} /> Rejeter
              </Button>
              <Button variant="ghost" onClick={() => { setPending('cancel'); setNote(''); }} disabled={busy}>
                Annuler
              </Button>
            </div>
          )}

          <p className="assistant-disclaimer">{analysis.disclaimer}</p>
        </>
      ) : null}

      <Modal
        open={pending !== null}
        title={
          pending === 'modify'
            ? 'Modifier puis valider la proposition'
            : pending === 'reject'
              ? 'Rejeter la proposition'
              : 'Annuler la proposition'
        }
        onClose={() => { setPending(null); setNote(''); }}
      >
        <Textarea
          label={requiresNote ? 'Motif (obligatoire)' : 'Précisions (optionnel)'}
          value={note}
          onChange={setNote}
          required={requiresNote}
        />
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={() => { setPending(null); setNote(''); }}>Fermer</Button>
          <Button
            variant={requiresNote ? 'danger' : 'primary'}
            disabled={busy || (requiresNote && note.trim().length < 5)}
            onClick={() => pending && void decide(pending, note)}
          >
            <CheckCircle2 size={15} /> Enregistrer la décision
          </Button>
        </div>
      </Modal>
    </section>
  );
}
