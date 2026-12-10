// Mise en guarde d'erreur côté interface : une image (URL image du vendeur,
// image téléversée, etc.) qui ne se charge pas ne fait pas planter l'interface
// de la page, contrairement à une image normale qui déclenche l'erreur React
// « ModuleNotFoundError / Target Closed » et masque tout le calepin (5.1/7).
import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}
