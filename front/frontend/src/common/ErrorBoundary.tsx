// Filet de sécurité : toute erreur de rendu (données API inattendues, bug, script
// externe) tait jusqu'ici un cran BLANC -- un composant plante, toute l'app
// disparat. Ce boundary affiche un message lisible + bouton 'Recharger',
// l'utilisateur reprend la main au lieu d'un cran vide (cause de l'affichage
// intermittent signalé le 31/10).
import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error): void {
    // Journal minimal en console (détectable aussi via l'écran de débogage Vite).
    console.error('[ALL BUSINESS] Erreur de rendu interceptée :', error);
  }

  private reload = (): void => {
    window.location.reload();
  };

  private reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#ffffff',
          fontFamily: "'Segoe UI', system-ui, sans-serif",
          padding: 24,
        }}
      >
        <div
          style={{
            maxWidth: 480,
            width: '100%',
            background: '#ffffff',
            border: '1px solid #e2e8f1',
            borderRadius: 20,
            boxShadow: '0 24px 60px rgba(16, 29, 44, 0.16)',
            padding: '28px 30px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 40 }}></div>
          <h1 style={{ color: '#101d2c', fontSize: '1.25rem', margin: '10px 0 6px' }}>
            Une erreur est survenue
          </h1>
          <p style={{ color: '#5d6b7e', fontSize: '0.94rem', margin: '0 0 4px' }}>
            L'écran a été interrompu par un problème technique. Vos données restent enregistrées.
          </p>
          <p style={{ color: '#8595ab', fontSize: '0.8rem', margin: '0 0 18px', wordBreak: 'break-word' }}>
            {error.message?.slice(0, 240)}
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={this.reset}
              style={{
                padding: '11px 24px', borderRadius: 12, border: '1.5px solid rgba(18,122,79,0.45)',
                background: '#fff', color: '#0d5c3c', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer',
              }}
            >
              Ressayer
            </button>
            <button
              type="button"
              onClick={this.reload}
              style={{
                padding: '11px 24px', borderRadius: 12, border: '1px solid #127a4f',
                background: '#127a4f', color: '#fff', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer',
              }}
            >
              Recharger l'application
            </button>
          </div>
        </div>
      </div>
    );
  }
}
