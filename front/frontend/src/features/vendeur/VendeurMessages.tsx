// Messagerie de l'espace vendeur — liste des conversations clients et fenêtre
// de discussion (pièces jointes, sondages, réponses, modification et suppression).
// Seules les données réelles de la plateforme sont affichées : les accusés de
// lecture proviennent de la lecture enregistrée par l'interlocuteur.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ChangeEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  BarChart3,
  Check,
  CheckCheck,
  FileText,
  Info,
  Loader2,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { apiBlobUrl } from '../../api/client';
import {
  supportApi,
  type ConversationItem,
  type ConversationMessage,
  type ConversationParticipant,
} from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { Modal } from '../../components/ui';
import { MessageAttachments, MessagePollCard } from '../../components/messaging/MessagingExtras';
import { formatDateTime } from '../../common/format';
import './vendeur-messaging.css';

const EMOJIS = [
  '😀', '😄', '😊', '🙂', '😉', '😍', '🤩', '😎', '🤝', '👍',
  '👌', '👏', '🙏', '💪', '🔥', '✅', '❌', '⭐', '🎉', '💡',
  '📦', '🚚', '📅', '⏰', '📍', '📞', '📎', '📄', '💰', '❤️',
  '😅', '😮', '😢', '😡', '🤔', '🙌', '🔔', '⚠️', '❓', '💬',
];

type PendingFile = {
  filePublicId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'pdf' | 'audio' | 'document';
  /** Aperçu local de l'image avant envoi (révoqué après envoi ou retrait). */
  previewUrl?: string;
};

type Filter = 'all' | 'unread' | 'read';

const MAX_LENGTH = 5000;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

function initials(value: string): string {
  const parts = value.replace(/[^\p{L}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AB';
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase();
}

function shortTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

function dayLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (date.toDateString() === yesterday.toDateString()) return 'Hier';
  return date.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

function minutesLeft(createdAt: string): number {
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.ceil((created + 15 * 60 * 1000 - Date.now()) / 60000));
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function attachmentKind(mime: string): PendingFile['kind'] {
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
}

function conversationPreview(item: ConversationItem): string {
  if (item.lastMessage === 'Message supprimé.') return 'Message supprimé.';
  if (item.lastMessageKind === 'poll') return `Sondage · ${item.lastMessage ?? ''}`;
  if (item.lastAttachmentName) {
    return item.lastMessage?.trim() ? item.lastMessage : item.lastAttachmentName;
  }
  return item.lastMessage?.trim() || 'Aucun message pour le moment.';
}

function accountLabel(accountType?: string | null): string {
  if (accountType === 'company') return 'Client entreprise';
  if (accountType === 'vendeur') return 'Vendeur';
  return 'Client particulier';
}

/** Photo d'un participant chargée par la route privée de la conversation. */
function ParticipantAvatar({
  participant,
  size = 42,
}: {
  participant: ConversationParticipant | null;
  size?: number;
}) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    let objectUrl = '';
    let cancelled = false;
    if (participant?.avatarUrl) {
      void apiBlobUrl(participant.avatarUrl)
        .then((value) => {
          if (cancelled) URL.revokeObjectURL(value);
          else {
            objectUrl = value;
            setUrl(value);
          }
        })
        .catch(() => setUrl(''));
    } else {
      setUrl('');
    }
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [participant?.avatarUrl]);

  if (url) {
    return <img className="vm-avatar" src={url} alt={participant?.name ?? 'Client'} width={size} height={size} />;
  }
  return (
    <span className="vm-avatar vm-avatar--initials" style={{ width: size, height: size }} aria-hidden="true">
      {initials(participant?.name ?? 'Client')}
    </span>
  );
}

export function VendeurMessages() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sendError, setSendError] = useState('');
  useAutoDismiss(notice, setNotice, 2600);

  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ message: ConversationMessage; scope: 'me' | 'all' } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollBusy, setPollBusy] = useState(false);
  const [pollError, setPollError] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const attemptKey = useRef<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const markedRef = useRef<Record<string, number>>({});
  const isMobileRef = useRef(
    typeof window !== 'undefined' && window.matchMedia('(max-width: 980px)').matches,
  );

  const [mobileThread, setMobileThread] = useState(false);

  const active = useMemo(
    () => conversations.find((item) => item.publicId === selected) ?? null,
    [conversations, selected],
  );
  const peer = active?.peer ?? null;
  const totalUnread = conversations.reduce((sum, item) => sum + (item.unreadCount ?? 0), 0);

  const loadConversations = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await supportApi.conversations({
          ...(appliedSearch ? { q: appliedSearch } : {}),
          ...(filter !== 'all' ? { filter } : {}),
        });
        setConversations(Array.isArray(list) ? list : []);
        setError('');
        setSelected((current) => {
          if (current && list.some((item) => item.publicId === current)) return current;
          if (isMobileRef.current) return null;
          return list[0]?.publicId ?? null;
        });
      } catch {
        if (!silent) setError('La messagerie est momentanément indisponible. Réessayez dans un instant.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [appliedSearch, filter],
  );

  const loadThread = useCallback(async (publicId: string, silent = false) => {
    if (!silent) setThreadLoading(true);
    try {
      const list = await supportApi.messages(publicId);
      const items = Array.isArray(list) ? list : [];
      setMessages(items);
      const last = [...items].reverse().find((message) => !message.deletedAt && !message.isInternal);
      if (last && last.id > (markedRef.current[publicId] ?? 0)) {
        markedRef.current[publicId] = last.id;
        void supportApi
          .markRead(publicId, last.id)
          .then(() => {
            // Le compteur local se met à jour immédiatement : les messages
            // affichés ne restent pas marqués « non lus ».
            setConversations((current) =>
              current.map((conversation) =>
                conversation.publicId === publicId ? { ...conversation, unreadCount: 0 } : conversation,
              ),
            );
          })
          .catch(() => {
            markedRef.current[publicId] = 0;
          });
      }
    } catch {
      if (!silent) setError('Cette conversation n’a pas pu être chargée.');
    } finally {
      if (!silent) setThreadLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!selected) {
      setMessages([]);
      return;
    }
    setEditingId(null);
    setEditDraft('');
    setEmojiOpen(false);
    setMenuFor(null);
    setSendError('');
    void loadThread(selected);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadThread(selected, true);
        void loadConversations(true);
      }
    }, 9000);
    return () => window.clearInterval(timer);
  }, [selected, loadThread, loadConversations]);

  useEffect(() => {
    if (!selected) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadConversations(true);
    }, 15000);
    const onFocus = () => {
      void loadConversations(true);
      if (selected) void loadThread(selected, true);
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [selected, loadConversations, loadThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, pendingFiles.length]);

  useEffect(() => {
    if (!emojiOpen && menuFor === null) return;
    const close = () => {
      setEmojiOpen(false);
      setMenuFor(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [emojiOpen, menuFor]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 168)}px`;
  }, [draft]);

  useEffect(() => {
    if (!recording) {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
      return;
    }
    recordTimerRef.current = window.setInterval(() => setRecordSeconds((value) => value + 1), 1000);
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    };
  }, [recording]);

  const selectConversation = (publicId: string) => {
    setSelected(publicId);
    setMobileThread(true);
    setDraft('');
    setPendingFiles((current) => {
      for (const file of current) if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
      return [];
    });
    setSendError('');
    setNotice('');
    setError('');
    attemptKey.current = null;
  };

  const uploadFiles = async (files: FileList | File[] | null) => {
    if (!files) return;
    const list = Array.from(files);
    if (list.length === 0 || !active) return;
    setUploading(true);
    setError('');
    try {
      for (const file of list) {
        if (file.size > MAX_FILE_BYTES) {
          setError(`« ${file.name} » dépasse la taille maximale de 15 Mo.`);
          continue;
        }
        const uploaded = await supportApi.uploadAttachment(active.publicId, file);
        setPendingFiles((current) => [
          ...current,
          {
            filePublicId: uploaded.filePublicId,
            name: uploaded.originalName,
            mimeType: uploaded.mimeType,
            sizeBytes: uploaded.sizeBytes,
            kind: attachmentKind(uploaded.mimeType),
            ...(file.type.startsWith('image/') ? { previewUrl: URL.createObjectURL(file) } : {}),
          },
        ]);
        attemptKey.current = null;
      }
    } catch {
      setError('Le fichier n’a pas pu être préparé. Vérifiez son format (image, PDF ou audio).');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void uploadFiles(event.target.files);
  };

  const removePending = (filePublicId: string) => {
    setPendingFiles((current) => {
      const target = current.find((file) => file.filePublicId === filePublicId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return current.filter((file) => file.filePublicId !== filePublicId);
    });
    attemptKey.current = null;
  };

  const send = async () => {
    if (!active) return;
    const text = draft.trim();
    if (!text && pendingFiles.length === 0) return;
    const key = attemptKey.current ?? `vm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    attemptKey.current = key;
    setSending(true);
    setSendError('');
    setError('');
    try {
      await supportApi.postMessage(active.publicId, {
        body: text,
        ...(pendingFiles.length ? { attachmentPublicIds: pendingFiles.map((file) => file.filePublicId) } : {}),
        clientKey: key,
      });
      setDraft('');
      setPendingFiles((current) => {
        for (const file of current) if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
        return [];
      });
      setEmojiOpen(false);
      setNotice('Message envoyé.');
      attemptKey.current = null;
      await loadThread(active.publicId, true);
      await loadConversations(true);
      textareaRef.current?.focus();
    } catch {
      setSendError('Le message n’a pas pu être envoyé. Vérifiez votre connexion puis réessayez.');
    } finally {
      setSending(false);
    }
  };

  const onComposerKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  };

  const startRecording = async () => {
    if (recording) return;
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('L’enregistrement vocal n’est pas pris en charge par ce navigateur.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const type = recorder.mimeType || mimeType || 'audio/webm';
        const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size > 0) {
          const file = new File([blob], `message-vocal-${Date.now()}.${extension}`, { type });
          void uploadFiles([file]).then(() => setNotice('Message vocal prêt à être envoyé.'));
        }
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecordSeconds(0);
      setRecording(true);
      setError('');
    } catch {
      setError('L’accès au microphone est refusé. Autorisez-le pour enregistrer un message vocal.');
    }
  };

  const stopRecording = (cancel = false) => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (cancel) recorder.onstop = null;
    if (recorder.state !== 'inactive') recorder.stop();
    recorder.stream.getTracks().forEach((track) => track.stop());
    recorderRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
  };

  const startEdit = (message: ConversationMessage) => {
    setEditingId(message.id);
    setEditDraft(message.body);
    setMenuFor(null);
    setSendError('');
  };

  const saveEdit = async () => {
    if (!active || editingId === null) return;
    const value = editDraft.trim();
    if (!value) return;
    setEditBusy(true);
    try {
      await supportApi.editMessage(active.publicId, editingId, value);
      setEditingId(null);
      setEditDraft('');
      setNotice('Message modifié.');
      await loadThread(active.publicId, true);
      await loadConversations(true);
    } catch {
      setError('Modification impossible. Le délai de 15 minutes est peut-être dépassé.');
    } finally {
      setEditBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!active || !deleteTarget) return;
    setDeleteBusy(true);
    try {
      await supportApi.deleteMessage(active.publicId, deleteTarget.message.id, deleteTarget.scope);
      setNotice(
        deleteTarget.scope === 'me'
          ? 'Message supprimé pour vous uniquement.'
          : 'Message supprimé pour tous les participants.',
      );
      setDeleteTarget(null);
      setMenuFor(null);
      await loadThread(active.publicId, true);
      await loadConversations(true);
    } catch {
      setError('La suppression a échoué. Réessayez.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const submitPoll = async () => {
    if (!active) return;
    const question = pollQuestion.trim();
    const options = pollOptions.map((option) => option.trim()).filter(Boolean);
    if (question.length < 4) {
      setPollError('Écrivez une question de 4 caractères minimum.');
      return;
    }
    if (options.length < 2) {
      setPollError('Ajoutez au moins deux propositions.');
      return;
    }
    setPollBusy(true);
    setPollError('');
    try {
      await supportApi.createPoll(active.publicId, { question, options });
      setPollOpen(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setNotice('Sondage envoyé au client.');
      await loadThread(active.publicId, true);
      await loadConversations(true);
    } catch {
      setPollError('Le sondage n’a pas pu être créé. Réessayez.');
    } finally {
      setPollBusy(false);
    }
  };

  const groups = useMemo(() => {
    const result: { key: string; label: string; items: ConversationMessage[] }[] = [];
    for (const message of messages) {
      const key = (message.createdAt ?? '').slice(0, 10);
      const last = result[result.length - 1];
      if (last && last.key === key) last.items.push(message);
      else result.push({ key, label: dayLabel(message.createdAt), items: [message] });
    }
    return result;
  }, [messages]);

  const resetFilters = () => {
    setSearch('');
    setAppliedSearch('');
    setFilter('all');
  };

  const orderUrl = active?.requestPublicId
    ? `/vendeur/orders?commande=${encodeURIComponent(active.requestReference ?? active.requestPublicId)}`
    : '/vendeur/orders';
  const displayName = peer?.name ?? active?.subject ?? 'Conversation';

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Messagerie</h1>
          <p className="page-header__subtitle">
            Échangez avec vos clients : questions, commandes, pièces jointes et sondages, conservés dans l’historique.
          </p>
        </div>
        <div className="page-header__actions">
          <span className="vm-head-count">
            {totalUnread > 0 ? `${totalUnread} non lu${totalUnread > 1 ? 's' : ''}` : 'Tout est à jour'}
          </span>
        </div>
      </header>

      {error ? <div className="alert alert--error">{error}</div> : null}
      {notice ? <div className="alert alert--success">{notice}</div> : null}

      <div className={`vm-shell${mobileThread && selected ? ' is-thread-open' : ''}`}>
        {/* -------- Liste des conversations -------- */}
        <aside className="vm-list" aria-label="Conversations">
          <div className="vm-list__head">
            <div className="vm-search">
              <Search size={15} aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Rechercher…"
                aria-label="Rechercher une conversation"
              />
              {search ? (
                <button type="button" className="vm-search__clear" onClick={() => setSearch('')} aria-label="Effacer la recherche">
                  <X size={13} />
                </button>
              ) : null}
            </div>
            <div className="vm-filters" role="group" aria-label="Filtrer les conversations">
              {([
                ['all', 'Toutes'],
                ['unread', 'Non lues'],
                ['read', 'Lues'],
              ] as [Filter, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`vm-filter${filter === value ? ' is-active' : ''}`}
                  onClick={() => setFilter(value)}
                  aria-pressed={filter === value}
                >
                  {label}
                </button>
              ))}
              <button type="button" className="vm-filter vm-filter--reset" onClick={resetFilters} title="Réinitialiser la recherche et les filtres">
                <RotateCcw size={12} /> Réinitialiser
              </button>
            </div>
          </div>

          <div className="vm-list__items">
            {loading ? (
              <div className="vm-state"><Loader2 size={18} className="vm-spin" /> Chargement des conversations…</div>
            ) : null}
            {!loading && conversations.length === 0 ? (
              <div className="vm-empty">
                <MessageSquare size={26} aria-hidden="true" />
                <strong>{appliedSearch || filter !== 'all' ? 'Aucun résultat' : 'Aucune conversation'}</strong>
                <p>
                  {appliedSearch || filter !== 'all'
                    ? 'Modifiez votre recherche ou réinitialisez les filtres.'
                    : 'Les échanges avec vos clients apparaîtront ici dès la première commande.'}
                </p>
                {appliedSearch || filter !== 'all' ? (
                  <button type="button" className="vm-link-btn" onClick={resetFilters}>Réinitialiser</button>
                ) : null}
              </div>
            ) : null}
            {conversations.map((conversation) => {
              const unread = conversation.unreadCount ?? 0;
              return (
                <button
                  key={conversation.publicId}
                  type="button"
                  className={`vm-conv${conversation.publicId === selected ? ' is-active' : ''}${unread > 0 ? ' is-unread' : ''}`}
                  onClick={() => selectConversation(conversation.publicId)}
                  aria-current={conversation.publicId === selected}
                >
                  <ParticipantAvatar participant={conversation.peer ?? null} />
                  <span className="vm-conv__body">
                    <span className="vm-conv__top">
                      <strong>{conversation.peerName ?? conversation.subject}</strong>
                      <time>{shortTime(conversation.lastMessageAt ?? conversation.createdAt)}</time>
                    </span>
                    <span className="vm-conv__preview">
                      {conversation.lastAttachmentName ? <Paperclip size={12} aria-hidden="true" /> : null}
                      <span>{conversationPreview(conversation)}</span>
                    </span>
                    <span className="vm-conv__meta">
                      {conversation.requestReference ? (
                        <span className="vm-order-chip">Cmd {conversation.requestReference}</span>
                      ) : null}
                      <span>{conversation.messageCount} message{conversation.messageCount > 1 ? 's' : ''}</span>
                    </span>
                  </span>
                  {unread > 0 ? <span className="vm-unread" aria-label={`${unread} message(s) non lu(s)`}>{unread > 99 ? '99+' : unread}</span> : null}
                </button>
              );
            })}
          </div>
        </aside>

        {/* -------- Fenêtre de discussion -------- */}
        <section className="vm-thread" aria-label="Conversation">
          {!active ? (
            <div className="vm-empty vm-empty--thread">
              <MessageSquare size={30} aria-hidden="true" />
              <strong>Sélectionnez une conversation</strong>
              <p>Choisissez un client à gauche pour consulter les échanges et lui répondre.</p>
            </div>
          ) : (
            <>
              <header className="vm-thread__head">
                <button
                  type="button"
                  className="vm-icon-btn vm-back"
                  onClick={() => setMobileThread(false)}
                  aria-label="Retour à la liste des conversations"
                >
                  <ArrowLeft size={18} />
                </button>
                <ParticipantAvatar participant={peer} size={44} />
                <div className="vm-thread__identity">
                  <strong>{displayName}</strong>
                  <span>
                    {peer ? accountLabel(peer.accountType) : 'Client'}
                    {peer?.businessName && peer.businessName !== displayName ? ` · ${peer.businessName}` : ''}
                    {active.requestReference ? ` · Commande ${active.requestReference}` : ''}
                  </span>
                </div>
                <div className="vm-thread__actions">
                  <button type="button" className="vm-icon-btn" onClick={() => setInfoOpen(true)} title="Informations sur le client" aria-label="Informations sur le client">
                    <UserRound size={17} />
                  </button>
                  {active.requestPublicId ? (
                    <Link className="vm-head-btn" to={orderUrl} title="Ouvrir la commande associée">
                      <FileText size={15} /> <span>Commande</span>
                    </Link>
                  ) : null}
                </div>
              </header>

              <div className="vm-thread__intro">
                <span className="vm-lock">Échange privé entre vous et votre client</span>
                <span>Conversation ouverte le {formatDateTime(active.createdAt)}</span>
              </div>

              <div className="vm-messages" aria-live="polite">
                {threadLoading && messages.length === 0 ? (
                  <div className="vm-state"><Loader2 size={18} className="vm-spin" /> Chargement des messages…</div>
                ) : null}
                {!threadLoading && messages.length === 0 ? (
                  <div className="vm-empty vm-empty--thread">
                    <MessageSquare size={26} aria-hidden="true" />
                    <strong>Aucun message</strong>
                    <p>Écrivez le premier message à votre client.</p>
                  </div>
                ) : null}

                {groups.map((group) => (
                  <div key={group.key || group.label} className="vm-day">
                    <div className="vm-day__label"><span>{group.label}</span></div>
                    {group.items.map((message) => {
                      const mine = Boolean(user?.publicId) && message.senderPublicId === user?.publicId;
                      const deleted = Boolean(message.deletedAt || message.deleted);
                      const editing = editingId === message.id;
                      const left = minutesLeft(message.createdAt);
                      const canEdit = mine && !deleted && message.kind !== 'poll' && Number(message.isEditable ?? 0) > 0 && left > 0;
                      const authorName = mine
                        ? 'Vous'
                        : message.senderBusinessName
                          || `${message.senderFirstName ?? ''} ${message.senderLastName ?? ''}`.trim()
                          || 'Client';
                      return (
                        <article
                          key={message.id}
                          className={`vm-msg${mine ? ' is-mine' : ''}${deleted ? ' is-deleted' : ''}${editing ? ' is-editing' : ''}`}
                        >
                          {!mine ? (
                            <span className="vm-msg__avatar" aria-hidden="true">
                              {initials(authorName)}
                            </span>
                          ) : null}
                          <div className="vm-msg__content">
                            {!mine ? <span className="vm-msg__author">{authorName}</span> : null}
                            <div className="vm-bubble">
                              {editing ? (
                                <div className="vm-edit">
                                  <textarea
                                    className="vm-edit__input"
                                    rows={3}
                                    maxLength={MAX_LENGTH}
                                    value={editDraft}
                                    autoFocus
                                    onChange={(event) => setEditDraft(event.target.value)}
                                    onKeyDown={(event) => {
                                      if (event.key === 'Escape') setEditingId(null);
                                      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void saveEdit();
                                    }}
                                    aria-label="Modifier le message"
                                  />
                                  <div className="vm-edit__actions">
                                    <span>Encore {left} min</span>
                                    <button type="button" className="vm-btn vm-btn--ghost vm-btn--sm" onClick={() => setEditingId(null)} disabled={editBusy}>
                                      Annuler
                                    </button>
                                    <button type="button" className="vm-btn vm-btn--primary vm-btn--sm" onClick={() => void saveEdit()} disabled={editBusy || !editDraft.trim()}>
                                      <Check size={13} /> {editBusy ? 'Enregistrement…' : 'Enregistrer'}
                                    </button>
                                  </div>
                                </div>
                              ) : deleted ? (
                                <span className="vm-deleted"><Ban size={13} /> Message supprimé</span>
                              ) : (
                                <>
                                  {message.kind === 'poll' && message.poll ? (
                                    <MessagePollCard
                                      conversationPublicId={active.publicId}
                                      poll={message.poll}
                                      onVoted={() => {
                                        void loadThread(active.publicId, true);
                                        void loadConversations(true);
                                      }}
                                    />
                                  ) : (
                                    <>
                                      {message.body?.trim() ? <p className="vm-bubble__text">{message.body}</p> : null}
                                      <MessageAttachments
                                        conversationPublicId={active.publicId}
                                        attachments={message.attachments}
                                      />
                                    </>
                                  )}
                                </>
                              )}

                              <div className="vm-bubble__foot">
                                {message.editedAt && !deleted ? <span className="vm-edited">Modifié</span> : null}
                                <time>{shortTime(message.createdAt)}</time>
                                {mine && !deleted ? (
                                  <span className={`vm-ack${message.readByPeer ? ' is-read' : ''}`} title={message.readByPeer ? 'Lu par le client' : 'Envoyé'}>
                                    {message.readByPeer ? <CheckCheck size={13} /> : <Check size={13} />}
                                    <span>{message.readByPeer ? 'Lu' : 'Envoyé'}</span>
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            {!deleted && !editing ? (
                              <div className="vm-msg__tools">
                                <button
                                  type="button"
                                  className="vm-msg__more"
                                  aria-label="Actions sur le message"
                                  aria-expanded={menuFor === message.id}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setMenuFor((current) => (current === message.id ? null : message.id));
                                  }}
                                >
                                  <MoreHorizontal size={14} />
                                </button>
                                {menuFor === message.id ? (
                                  <div className="vm-menu" role="menu" onMouseDown={(event) => event.stopPropagation()}>
                                    {canEdit ? (
                                      <button type="button" role="menuitem" onClick={() => startEdit(message)}>
                                        <Pencil size={13} /> Modifier
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setDeleteTarget({ message, scope: 'me' });
                                        setMenuFor(null);
                                      }}
                                    >
                                      <Trash2 size={13} /> Supprimer pour moi
                                    </button>
                                    {mine ? (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="is-danger"
                                        onClick={() => {
                                          setDeleteTarget({ message, scope: 'all' });
                                          setMenuFor(null);
                                        }}
                                      >
                                        <Trash2 size={13} /> Supprimer pour tous
                                      </button>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>

              <div className="vm-composer-wrap">
                {sendError ? (
                  <div className="vm-send-error" role="alert">
                    <AlertCircle size={15} />
                    <span>{sendError}</span>
                    <button type="button" className="vm-btn vm-btn--danger vm-btn--sm" onClick={() => void send()} disabled={sending}>
                      Réessayer
                    </button>
                  </div>
                ) : null}

                {pendingFiles.length > 0 ? (
                  <div className="vm-pending" aria-label="Pièces jointes prêtes à envoyer">
                    {pendingFiles.map((file) => (
                      <span key={file.filePublicId} className="vm-pending__item">
                        {file.previewUrl ? (
                          <img className="vm-pending__thumb" src={file.previewUrl} alt="" />
                        ) : file.kind === 'audio' ? (
                          <Mic size={13} />
                        ) : (
                          <FileText size={13} />
                        )}
                        <span className="vm-pending__name">{file.name}</span>
                        <small>{formatBytes(file.sizeBytes)}</small>
                        <button type="button" onClick={() => removePending(file.filePublicId)} aria-label={`Retirer ${file.name}`}>
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}

                <form
                  className="vm-composer"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                  }}
                >
                  <div className="vm-composer__tools">
                    <button
                      type="button"
                      className="vm-tool-btn"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading || recording}
                      title="Joindre une image, un PDF ou un audio"
                      aria-label="Joindre un fichier"
                    >
                      {uploading ? <Loader2 size={17} className="vm-spin" /> : <Paperclip size={17} />}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      hidden
                      multiple
                      accept="image/png,image/jpeg,image/webp,application/pdf,audio/*"
                      onChange={onFileChange}
                    />
                    <button
                      type="button"
                      className={`vm-tool-btn${emojiOpen ? ' is-active' : ''}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setEmojiOpen((value) => !value);
                        setMenuFor(null);
                      }}
                      title="Insérer une émoticône"
                      aria-label="Insérer une émoticône"
                      aria-expanded={emojiOpen}
                    >
                      <Smile size={17} />
                    </button>
                    {recording ? (
                      <span className="vm-recording" role="status">
                        <span className="vm-recording__dot" />
                        {Math.floor(recordSeconds / 60).toString().padStart(2, '0')}:{(recordSeconds % 60).toString().padStart(2, '0')}
                        <button type="button" className="vm-tool-btn vm-tool-btn--stop" onClick={() => stopRecording(true)} title="Annuler l’enregistrement" aria-label="Annuler l’enregistrement">
                          <X size={14} />
                        </button>
                        <button type="button" className="vm-btn vm-btn--primary vm-btn--sm" onClick={() => stopRecording(false)}>
                          <Square size={11} /> Terminer
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="vm-tool-btn"
                        onClick={() => void startRecording()}
                        title="Enregistrer un message vocal"
                        aria-label="Enregistrer un message vocal"
                        disabled={uploading}
                      >
                        <Mic size={17} />
                      </button>
                    )}
                  </div>

                  {emojiOpen ? (
                    <div className="vm-emoji" role="dialog" aria-label="Choisir une émoticône" onMouseDown={(event) => event.stopPropagation()}>
                      {EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => {
                            setDraft((value) => `${value}${emoji}`);
                            setEmojiOpen(false);
                            textareaRef.current?.focus();
                          }}
                          aria-label={`Insérer ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <textarea
                    ref={textareaRef}
                    className="vm-composer__input"
                    rows={1}
                    maxLength={MAX_LENGTH}
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      attemptKey.current = null;
                      setSendError('');
                    }}
                    onKeyDown={onComposerKeyDown}
                    placeholder="Écrivez votre message…"
                    aria-label="Votre message"
                  />

                  <div className="vm-composer__actions">
                    <button type="button" className="vm-tool-btn" onClick={() => setPollOpen(true)} title="Créer un sondage" aria-label="Créer un sondage">
                      <BarChart3 size={17} />
                    </button>
                    <span className="vm-counter">{draft.length > 0 ? `${draft.length} / ${MAX_LENGTH}` : ''}</span>
                    <button
                      type="submit"
                      className="vm-send"
                      disabled={sending || (!draft.trim() && pendingFiles.length === 0)}
                      aria-label="Envoyer le message"
                    >
                      {sending ? <Loader2 size={17} className="vm-spin" /> : <Send size={17} />}
                    </button>
                  </div>
                </form>
                <p className="vm-composer__hint">Les messages sont horodatés et conservés. Modifiable pendant 15 minutes après l’envoi.</p>
              </div>
            </>
          )}
        </section>
      </div>

      {/* -------- Confirmation de suppression -------- */}
      <Modal open={Boolean(deleteTarget)} title="Supprimer ce message" onClose={() => { if (!deleteBusy) setDeleteTarget(null); }}>
        {deleteTarget ? (
          <div className="vm-dialog">
            <p>
              {deleteTarget.scope === 'me'
                ? 'Ce message sera masqué pour vous uniquement. Votre client continuera de le voir.'
                : 'Ce message sera supprimé pour tous les participants. La trace de l’opération reste conservée dans l’audit de la plateforme.'}
            </p>
            <blockquote>
              {deleteTarget.message.poll
                ? `Sondage : ${deleteTarget.message.poll.question}`
                : deleteTarget.message.body || deleteTarget.message.attachments?.[0]?.name || '(pièce jointe)'}
            </blockquote>
            {deleteTarget.scope === 'all' && deleteTarget.message.senderPublicId !== user?.publicId ? (
              <p className="vm-dialog__warning">Vous ne pouvez supprimer pour tous que vos propres messages.</p>
            ) : null}
            <div className="vm-dialog__actions">
              <button type="button" className="vm-btn vm-btn--ghost" onClick={() => setDeleteTarget(null)} disabled={deleteBusy}>
                Annuler
              </button>
              <button
                type="button"
                className="vm-btn vm-btn--danger"
                onClick={() => void confirmDelete()}
                disabled={deleteBusy || (deleteTarget.scope === 'all' && deleteTarget.message.senderPublicId !== user?.publicId)}
              >
                <Trash2 size={14} /> {deleteBusy ? 'Suppression…' : deleteTarget.scope === 'me' ? 'Supprimer pour moi' : 'Supprimer pour tous'}
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* -------- Sondage -------- */}
      <Modal open={pollOpen} title="Créer un sondage" onClose={() => { if (!pollBusy) setPollOpen(false); }}>
        <div className="vm-dialog">
          <label className="vm-field">
            <span>Question</span>
            <input
              className="vm-input"
              value={pollQuestion}
              maxLength={300}
              onChange={(event) => setPollQuestion(event.target.value)}
              placeholder="Ex. : Quel créneau de livraison vous convient ?"
            />
          </label>
          <div className="vm-field">
            <span>Propositions</span>
            {pollOptions.map((option, index) => (
              <div key={index} className="vm-poll-option-row">
                <input
                  className="vm-input"
                  value={option}
                  maxLength={160}
                  onChange={(event) =>
                    setPollOptions((current) => current.map((value, position) => (position === index ? event.target.value : value)))
                  }
                  placeholder={`Proposition ${index + 1}`}
                  aria-label={`Proposition ${index + 1}`}
                />
                {pollOptions.length > 2 ? (
                  <button
                    type="button"
                    className="vm-icon-btn"
                    onClick={() => setPollOptions((current) => current.filter((_, position) => position !== index))}
                    aria-label={`Retirer la proposition ${index + 1}`}
                  >
                    <X size={15} />
                  </button>
                ) : null}
              </div>
            ))}
            {pollOptions.length < 8 ? (
              <button type="button" className="vm-link-btn" onClick={() => setPollOptions((current) => [...current, ''])}>
                <Plus size={13} /> Ajouter une proposition
              </button>
            ) : null}
          </div>
          {pollError ? <div className="alert alert--error">{pollError}</div> : null}
          <div className="vm-dialog__actions">
            <button type="button" className="vm-btn vm-btn--ghost" onClick={() => setPollOpen(false)} disabled={pollBusy}>Annuler</button>
            <button type="button" className="vm-btn vm-btn--primary" onClick={() => void submitPoll()} disabled={pollBusy}>
              <BarChart3 size={14} /> {pollBusy ? 'Envoi…' : 'Envoyer le sondage'}
            </button>
          </div>
        </div>
      </Modal>

      {/* -------- Informations client -------- */}
      <Modal open={infoOpen} title="Informations sur le client" onClose={() => setInfoOpen(false)}>
        {peer ? (
          <div className="vm-info">
            <div className="vm-info__head">
              <ParticipantAvatar participant={peer} size={52} />
              <div>
                <strong>{peer.name}</strong>
                <span>{accountLabel(peer.accountType)}</span>
              </div>
            </div>
            <dl>
              {peer.businessName ? <><dt>Entreprise</dt><dd>{peer.businessName}</dd></> : null}
              {peer.phone ? <><dt>Téléphone</dt><dd>{peer.phone}</dd></> : null}
              {peer.email ? <><dt>E-mail</dt><dd>{peer.email}</dd></> : null}
              {peer.city ? <><dt>Ville</dt><dd>{peer.city}</dd></> : null}
              {active?.requestReference ? <><dt>Commande</dt><dd>{active.requestReference}</dd></> : null}
              <dt>Conversation</dt><dd>{active?.subject}</dd>
            </dl>
            <p className="vm-info__note">
              <Info size={13} /> Coordonnées visibles uniquement par les participants de cette conversation.
            </p>
            {active?.requestPublicId ? (
              <Link className="vm-btn vm-btn--primary" to={orderUrl} onClick={() => setInfoOpen(false)}>
                <FileText size={14} /> Ouvrir la commande
              </Link>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
