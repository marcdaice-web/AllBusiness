// Navigation horizontale de l'espace Vendeur (5.1) -- active par le rôle `vendeur`.
import { NavLink } from 'react-router-dom';

interface Item { to: string; label: string; icon: string }

const NAV_ITEMS: Item[] = [
  { to: '/vendeur', label: 'Tableau de bord', icon: '' },
  { to: '/vendeur/products', label: 'Mes produits', icon: '' },
  { to: '/vendeur/zones', label: 'Zones de vente', icon: '' },
  { to: '/vendeur/profile', label: 'Mon profil', icon: '' },
];

export function VendeurNav() {
  return (
    <nav className="vendeur-nav" aria-label="Espace vendeur">
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) => `vendeur-nav__item${isActive ? ' is-active' : ''}`}
          end={item.to === '/vendeur'}
        >
          <span className="vendeur-nav__item__icon" aria-hidden="true">{item.icon}</span>
          <span className="vendeur-nav__item__label">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
