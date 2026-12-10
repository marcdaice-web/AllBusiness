// Navigation de l'espace Vendeur (§5.1) — activée par le rôle `vendeur`.
import { NavLink } from 'react-router-dom';

const ITEM_CLASSES = ({ isActive }: { isActive: boolean }) =>
  `nav-item ${isActive ? 'is-active' : ''}`;

export function VendeurNav() {
  const items: { to: string; label: string }[] = [
    { to: '/vendeur', label: 'Tableau de bord' },
    { to: '/vendeur/products', label: 'Mes produits' },
    { to: '/vendeur/zones', label: 'Zones de vente' },
    { to: '/vendeur/profile', label: 'Mon profil' },
  ];

  return (
    <nav className="vendeur-nav" aria-label="Espace vendeur">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={ITEM_CLASSES}
          end={item.to === '/vendeur'}
        >
          <span className="nav-item__icon" aria-hidden="true">📊</span>
          <span className="nav-item__label">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
