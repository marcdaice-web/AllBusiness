// Signature manuscrite — souris ou écran tactile. Le tracé est converti en PNG
// (data URL) et transmis avec la décision d'acceptation de l'ordre de mission.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, RotateCcw } from 'lucide-react';

export function SignaturePad({
  onChange,
  disabled,
}: {
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);

  const prepare = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(240, canvas.parentElement?.clientWidth ?? 320);
    const height = 170;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = '100%';
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#10213b';
    ctx.fillStyle = 'rgba(255,255,255,0)';
  }, []);

  useEffect(() => {
    prepare();
    // Redimensionnement (rotation mobile, ouverture de la barre latérale) : le
    // tracé existant est conservé sous forme d'image avant de réinitialiser le canvas.
    const canvas = canvasRef.current;
    if (!canvas) return;
    const snapshot = canvas.toDataURL('image/png');
    let timer: number | undefined;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        prepare();
        if (hasInk && snapshot) {
          const ctx = canvas.getContext('2d');
          const img = new Image();
          img.onload = () => ctx?.drawImage(img, 0, 0, canvas.clientWidth, 170);
          img.src = snapshot;
        }
      }, 180);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prepare]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    lastPoint.current = point(event);
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || disabled) return;
    const ctx = canvasRef.current?.getContext('2d');
    const last = lastPoint.current;
    if (!ctx || !last) return;
    const next = point(event);
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    lastPoint.current = next;
    if (!hasInk) setHasInk(true);
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    lastPoint.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    onChange(canvas.toDataURL('image/png'));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    onChange(null);
  };

  const retry = () => {
    clear();
    prepare();
  };

  return (
    <div className="sig">
      <div className="sig__frame">
        <canvas
          ref={canvasRef}
          className="sig__canvas"
          aria-label="Zone de signature manuscrite"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          onPointerCancel={end}
        />
        {!hasInk ? <span className="sig__hint">Signez ici avec la souris ou le doigt</span> : null}
      </div>
      <div className="sig__actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={clear} disabled={disabled || !hasInk}>
          <Eraser size={14} /> Effacer
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={retry} disabled={disabled}>
          <RotateCcw size={14} /> Refaire
        </button>
        <span className={`sig__state${hasInk ? ' is-valid' : ''}`}>{hasInk ? 'Signature prête' : 'Signature requise'}</span>
      </div>
    </div>
  );
}
