// Signature de l'agent lors de la préparation / transmission d'un dossier.
// Deux méthodes : signature par nom (nom et prénom inscrits) ou signature
// électronique dessinée dans une zone dédiée, modifiable puis validée.
// Un simple clic ne vaut jamais signature : la zone doit contenir un tracé.
import { useEffect, useRef, useState } from 'react';
import { Check, Eraser, FileSignature, PenLine, X } from 'lucide-react';

export interface AgentSignature {
  signatureName: string;
  signatureImage?: string;
}

type Method = 'name' | 'draw';

export function SignatureDialog({
  defaultName,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  defaultName: string;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (signature: AgentSignature) => void;
}) {
  const [method, setMethod] = useState<Method>('name');
  const [name, setName] = useState(defaultName);
  const [nameSigned, setNameSigned] = useState(false);
  const [drawn, setDrawn] = useState('');
  const [drawnValidated, setDrawnValidated] = useState(false);
  const [localError, setLocalError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const hasStroke = useRef(false);

  const setupCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 480;
    const height = 170;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    hasStroke.current = false;
  };

  useEffect(() => {
    if (method !== 'draw' || drawnValidated) return;
    // Le canvas vient d'être monté : on prépare la zone après le rendu.
    const frame = window.requestAnimationFrame(setupCanvas);
    return () => window.cancelAnimationFrame(frame);
  }, [method, drawnValidated]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawnValidated) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    const { x, y } = point(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || drawnValidated) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = point(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    hasStroke.current = true;
  };

  const end = () => {
    drawing.current = false;
  };

  const clearCanvas = () => {
    setDrawn('');
    setDrawnValidated(false);
    setLocalError('');
    setupCanvas();
  };

  const validateDrawing = () => {
    if (!hasStroke.current) {
      setLocalError('Dessinez votre signature dans la zone avant de la valider.');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    setDrawn(canvas.toDataURL('image/png'));
    setDrawnValidated(true);
    setLocalError('');
  };

  const confirm = () => {
    if (method === 'name') {
      if (!nameSigned || !name.trim()) {
        setLocalError('Cliquez sur « Signer » pour inscrire votre nom avant de transmettre.');
        return;
      }
      onConfirm({ signatureName: name.trim() });
      return;
    }
    if (!drawnValidated || !drawn) {
      setLocalError('Validez votre signature électronique avant de transmettre.');
      return;
    }
    onConfirm({ signatureName: name.trim() || defaultName, signatureImage: drawn });
  };

  return (
    <div className="cp-modal-backdrop" role="presentation" onClick={onCancel}>
      <div className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Signature de l’agent" onClick={(e) => e.stopPropagation()}>
        <div className="cp-modal__head">
          <div>
            <h2><FileSignature size={17} /> Signature de l’agent</h2>
            <small>La signature engage la conformité du dossier et reste associée à votre compte.</small>
          </div>
          <button type="button" className="cp-modal__close" onClick={onCancel} aria-label="Fermer"><X size={16} /></button>
        </div>
        <div className="cp-modal__body">
          {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
          {localError ? <div className="cp-alert cp-alert--error">{localError}</div> : null}

          <div className="signature-tabs" role="tablist" aria-label="Méthode de signature">
            <button type="button" role="tab" aria-selected={method === 'name'} className={method === 'name' ? 'is-active' : ''} onClick={() => { setMethod('name'); setLocalError(''); }}>
              <PenLine size={14} /> Signature par nom
            </button>
            <button type="button" role="tab" aria-selected={method === 'draw'} className={method === 'draw' ? 'is-active' : ''} onClick={() => { setMethod('draw'); setLocalError(''); }}>
              <FileSignature size={14} /> Signature électronique
            </button>
          </div>

          {method === 'name' ? (
            <div className="signature-panel">
              <p className="cp-hint">Votre nom et prénom sont inscrits automatiquement dans la zone de signature.</p>
              <label className="cp-field">
                <span>Nom et prénom</span>
                <input className="cp-input" value={name} onChange={(e) => { setName(e.target.value); setNameSigned(false); }} />
              </label>
              <div className={`signature-zone${nameSigned ? ' is-signed' : ''}`}>
                {nameSigned ? <span className="signature-zone__name">{name}</span> : <span className="signature-zone__empty">Zone de signature</span>}
              </div>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => {
                if (!name.trim()) { setLocalError('Renseignez votre nom.'); return; }
                setNameSigned(true);
                setLocalError('');
              }}>
                <PenLine size={14} /> {nameSigned ? 'Signer à nouveau' : 'Signer'}
              </button>
            </div>
          ) : (
            <div className="signature-panel">
              <p className="cp-hint">Dessinez votre signature à la souris, au doigt ou au stylet, puis validez-la.</p>
              {drawnValidated && drawn ? (
                <div className="signature-zone is-signed">
                  <img src={drawn} alt="Signature électronique validée" className="signature-zone__image" />
                </div>
              ) : (
                <canvas
                  ref={canvasRef}
                  className="signature-canvas"
                  onPointerDown={start}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerLeave={end}
                  aria-label="Zone de dessin de la signature"
                />
              )}
              <div className="signature-actions">
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={clearCanvas}>
                  <Eraser size={14} /> Effacer / modifier
                </button>
                {!drawnValidated ? (
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={validateDrawing}>
                    <Check size={14} /> Valider la signature
                  </button>
                ) : (
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={clearCanvas}>
                    <PenLine size={14} /> Refaire la signature
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="cp-modal__foot">
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={onCancel}>Annuler</button>
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy} onClick={confirm}>
            <FileSignature size={14} /> {busy ? 'Transmission…' : 'Signer et transmettre au responsable'}
          </button>
        </div>
      </div>
    </div>
  );
}
