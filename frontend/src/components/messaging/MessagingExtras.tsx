// Pièces jointes et sondages d'une conversation — composants partagés entre
// l'espace vendeur et les autres messageries (client, agent).
// Aucune donnée n'est simulée : les fichiers sont chargés via la route protégée
// de la conversation et les résultats de sondage proviennent des votes réels.
import { useEffect, useState } from 'react';
import { BarChart3, Check, Download, FileText, ImageOff, Loader2, Music4 } from 'lucide-react';
import { apiBlobUrl, apiDownload } from '../../api/client';
import { supportApi, type ConversationAttachment, type ConversationMessage, type ConversationPoll } from '../../api/endpoints';
import './messaging-extras.css';

function formatSize(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function errorText(): string {
  return 'Pièce jointe indisponible.';
}

/** Aperçu image, lecteur audio et téléchargement PDF — fichiers privés. */
export function MessageAttachments({
  conversationPublicId,
  attachments,
}: {
  conversationPublicId: string;
  attachments?: ConversationAttachment[];
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const list = attachments ?? [];

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    const load = async () => {
      for (const attachment of list) {
        if (attachment.kind !== 'image' && attachment.kind !== 'audio') continue;
        try {
          const url = await apiBlobUrl(
            supportApi.attachmentUrl(conversationPublicId, attachment.publicId),
            attachment.mimeType,
          );
          if (cancelled) {
            URL.revokeObjectURL(url);
            continue;
          }
          created.push(url);
          setUrls((prev) => ({ ...prev, [attachment.publicId]: url }));
        } catch {
          if (!cancelled) setFailed((prev) => ({ ...prev, [attachment.publicId]: true }));
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [conversationPublicId, list]);

  if (list.length === 0) return null;

  return (
    <div className="mx-attachments">
      {list.map((attachment) => {
        if (attachment.kind === 'image') {
          const url = urls[attachment.publicId];
          return (
            <figure key={attachment.publicId} className="mx-image">
              {url ? (
                <button
                  type="button"
                  className="mx-image__button"
                  onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
                  title="Ouvrir l’image en grand"
                >
                  <img src={url} alt={attachment.name} loading="lazy" />
                </button>
              ) : (
                <span className="mx-image__pending">
                  {failed[attachment.publicId] ? <ImageOff size={18} /> : <Loader2 size={18} className="mx-spin" />}
                  {failed[attachment.publicId] ? errorText() : 'Chargement de l’image…'}
                </span>
              )}
              <figcaption>{attachment.name}</figcaption>
            </figure>
          );
        }

        if (attachment.kind === 'audio') {
          return (
            <div key={attachment.publicId} className="mx-audio">
              <span className="mx-audio__icon" aria-hidden="true"><Music4 size={16} /></span>
              <div className="mx-audio__body">
                <strong>{attachment.kind === 'audio' ? 'Message vocal' : attachment.name}</strong>
                {urls[attachment.publicId] ? (
                  <audio controls preload="metadata" src={urls[attachment.publicId]} />
                ) : (
                  <small>{failed[attachment.publicId] ? errorText() : 'Chargement de l’audio…'}</small>
                )}
              </div>
            </div>
          );
        }

        return (
          <button
            key={attachment.publicId}
            type="button"
            className="mx-file"
            onClick={() =>
              void apiDownload(
                supportApi.attachmentUrl(conversationPublicId, attachment.publicId),
                attachment.name,
              ).catch(() => setFailed((prev) => ({ ...prev, [attachment.publicId]: true })))
            }
            title="Télécharger le document"
          >
            <span className="mx-file__icon" aria-hidden="true"><FileText size={18} /></span>
            <span className="mx-file__body">
              <strong>{attachment.name}</strong>
              <small>{formatSize(attachment.sizeBytes)}{failed[attachment.publicId] ? ' · indisponible' : ''}</small>
            </span>
            <Download size={15} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

/** Sondage : résultats actualisés, vote unique modifiable, réponses nominatives. */
export function MessagePollCard({
  conversationPublicId,
  poll,
  onVoted,
  disabled = false,
}: {
  conversationPublicId: string;
  poll: ConversationPoll;
  onVoted?: () => void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState('');

  const vote = async (optionId: number) => {
    if (disabled || busy !== null) return;
    setBusy(optionId);
    setError('');
    try {
      await supportApi.votePoll(conversationPublicId, poll.publicId, optionId);
      onVoted?.();
    } catch {
      setError('Votre vote n’a pas pu être enregistré. Réessayez.');
    } finally {
      setBusy(null);
    }
  };

  const total = Math.max(poll.totalVotes, 0);
  const leading = poll.options.reduce((max, option) => Math.max(max, option.votes), 0);

  return (
    <section className="mx-poll" aria-label={`Sondage : ${poll.question}`}>
      <header className="mx-poll__head">
        <BarChart3 size={16} aria-hidden="true" />
        <div>
          <strong>{poll.question}</strong>
          <small>
            {total === 0
              ? 'Aucun vote pour le moment'
              : `${total} participant${total > 1 ? 's ont voté' : ' a voté'}`}
          </small>
        </div>
      </header>

      <div className="mx-poll__options">
        {poll.options.map((option) => {
          const share = total > 0 ? Math.round((option.votes / total) * 100) : 0;
          const winner = total > 0 && option.votes === leading && leading > 0;
          return (
            <button
              key={option.id}
              type="button"
              className={`mx-poll__option${option.myVote ? ' is-mine' : ''}${winner ? ' is-leading' : ''}`}
              onClick={() => void vote(option.id)}
              disabled={disabled || busy !== null}
              aria-pressed={option.myVote}
            >
              <span className="mx-poll__bar" style={{ width: `${share}%` }} aria-hidden="true" />
              <span className="mx-poll__label">
                {option.myVote ? <Check size={14} aria-hidden="true" /> : null}
                {option.label}
              </span>
              <span className="mx-poll__score">
                {busy === option.id ? <Loader2 size={13} className="mx-spin" /> : `${option.votes} · ${share}%`}
              </span>
            </button>
          );
        })}
      </div>

      {poll.options.some((option) => option.voters.length > 0) ? (
        <details className="mx-poll__voters">
          <summary>Voir les réponses</summary>
          <ul>
            {poll.options.map((option) =>
              option.voters.length ? (
                <li key={option.id}>
                  <strong>{option.label}</strong> : {option.voters.map((voter) => voter.name).join(', ')}
                </li>
              ) : null,
            )}
          </ul>
        </details>
      ) : null}

      {error ? <p className="mx-poll__error">{error}</p> : null}
      {!poll.mine ? <p className="mx-poll__hint">Cliquez sur une proposition pour voter ou changer votre vote.</p> : null}
    </section>
  );
}

/** État lisible d'un message pour les autres interfaces (client / agent). */
export function messagePreview(message: ConversationMessage): string {
  if (message.deletedAt) return 'Message supprimé.';
  if (message.kind === 'poll' && message.poll) return `Sondage : ${message.poll.question}`;
  if (message.attachments?.length) {
    const first = message.attachments[0];
    return message.body?.trim() ? `${message.body} · ${first.name}` : first.name;
  }
  return message.body;
}
