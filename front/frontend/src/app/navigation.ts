// Navigation par acteur -- PDF « ALL BUSINESS Conception », §4.
// Huit acteurs retenus : client particulier (4.2), client entreprise (4.3),
// prestataire (4.5), vendeur, administrateur principal (4.13), agent du centre
// d'appels (4.6), responsable des opérations (4.9), responsable financier (4.11).
// Chaque sidebar ne reprend QUE les fonctionnalités attribuées à l'acteur dans
// le PDF : aucune entrée « générique » (recherche de prestataire, catalogue,
// messagerie interne...) n'est ajoutée à un acteur qui ne la possède pas.
// Les entrées sont filtrées par permissions (5.3) ; le backend reste la
// référence (R8).
export interface NavItem {
  to: string;
  label: string;
  icon: string;
  /** Au moins une permission requise pour afficher l'entre (absent = tous les authentifiés). */
  permissions?: string[];
  /** Pastille « nouveauté » affichée à droite du libellé (module récentement ajouté). */
  badge?: string;
  /** Correspondance exacte de la route : empêche la ligne active de rester sur la racine. */
  end?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/* Entrées communes  tous les acteurs (5.2 : son compte, ses Réglages). */
const ACCOUNT_GROUP: NavGroup = {
  label: 'Mon compte',
  items: [
    { to: '/profil', label: 'Mon profil', icon: '' },
    { to: '/parametres-compte', label: 'Paramètres du compte', icon: '' },
  ],
};

const DASHBOARD: NavItem = {
  to: '/dashboard',
  label: 'Tableau de bord',
  icon: '',
  permissions: ['dashboard.operational', 'dashboard.financial'],
};

/** Navigation complète par rôle -- la liste des Fonctionnalités de chaque acteur (4). */
export const ACTOR_NAV: Record<string, NavGroup[]> = {
  /* 4.2 Client particulier — ordre imposé par la refonte */
  client: [
    {
      label: '',
      items: [
        { to: '/espace-client/tableau-de-bord', label: 'Tableau de bord', icon: '' },
        { to: '/espace-client/prestataires', label: 'Trouver un prestataire', icon: '', permissions: ['provider.search'] },
        { to: '/espace-client/produits', label: 'Produits et services', icon: '' },
        { to: '/espace-client/demandes', label: 'Mes demandes', icon: '', permissions: ['request.create', 'request.view_own', 'request.view_all'] },
        { to: '/espace-client/missions', label: 'Mes missions', icon: '', permissions: ['mission.view_own', 'mission.view_all'] },
        { to: '/espace-client/kyc', label: 'Mon identification (KYC)', icon: '', permissions: ['kyc.submit', 'kyc.view_own'] },
        { to: '/espace-client/paiements', label: 'Paiements et finances', icon: '', permissions: ['payment.view_own', 'payment.view_all'] },
        { to: '/espace-client/messages', label: 'Messages', icon: '', permissions: ['message.participate'] },
        { to: '/espace-client/reclamations', label: 'Réclamations', icon: '', permissions: ['ticket.create', 'ticket.handle'] },
        { to: '/espace-client/historique', label: 'Historique', icon: '' },
        { to: '/espace-client/profil', label: 'Mon profil', icon: '' },
        { to: '/espace-client/parametres', label: 'Paramètres', icon: '' },
      ],
    },
  ],

  /* 4.3 Client entreprise : sidebar unique dans l'ordre impos� par la consigne. */
  client_company: [
    {
      label: '',
      items: [
        { to: '/espace-entreprise/tableau-de-bord', label: 'Tableau de bord', icon: '', permissions: ['dashboard.operational', 'dashboard.financial'] },
        { to: '/espace-entreprise/prestataires', label: 'Trouver un prestataire', icon: '', permissions: ['provider.search'] },
        { to: '/espace-entreprise/demandes', label: 'Demandes de service', icon: '', permissions: ['request.create', 'request.view_own', 'request.view_all'] },
        { to: '/espace-entreprise/missions', label: 'Mes missions', icon: '', permissions: ['mission.view_own', 'mission.view_all'] },
        { to: '/espace-entreprise/paiements', label: 'Paiements et conditions', icon: '', permissions: ['payment.view_own', 'payment.view_all'] },
        { to: '/espace-entreprise/recus', label: 'Mes reçus', icon: '', permissions: ['receipt.view_own', 'receipt.view_all'] },
        { to: '/espace-entreprise/messages', label: 'Messagerie', icon: '', permissions: ['message.participate'] },
        { to: '/espace-entreprise/reclamations', label: 'Réclamations', icon: '', permissions: ['ticket.create', 'ticket.handle'] },
        { to: '/espace-entreprise/historique', label: 'Historique', icon: '' },
        { to: '/espace-entreprise/profil', label: 'Profil de l’entreprise', icon: '' },
        { to: '/espace-entreprise/kyc', label: 'Identification KYC', icon: '', permissions: ['kyc.submit', 'kyc.view_own'] },
        { to: '/espace-entreprise/parametres', label: 'Paramètres', icon: '' },
      ],
    },
  ],

  /* 4.5 Prestataire — navigation imposée (8 rubriques, sans recherche ni
     candidature : les missions sont attribuées par le responsable des opérations). */
  provider: [
    {
      label: '',
      items: [
        { to: '/dashboard', label: 'Tableau de bord', icon: '', permissions: ['dashboard.operational', 'dashboard.financial'] },
        { to: '/missions', label: 'Mes missions', icon: '', permissions: ['mission.view_own', 'mission.view_all'] },
        { to: '/reversements', label: 'Rémunérations et reversements', icon: '', permissions: ['payout.view_own', 'payout.view_all'] },
        { to: '/support', label: 'Incidents et assistance', icon: '', permissions: ['ticket.create', 'ticket.handle'] },
        { to: '/messages', label: 'Messagerie', icon: '', permissions: ['message.participate'] },
        { to: '/historique-missions', label: 'Historique', icon: '' },
        { to: '/profil', label: 'Mon profil', icon: '' },
        { to: '/kyc', label: 'Mon identification (KYC)', icon: '', permissions: ['kyc.submit', 'kyc.view_own'] },
        { to: '/parametres-compte', label: 'Paramètres', icon: '' },
      ],
    },
  ],

  /* Vendeur -- espace dédié /vendeur. */
  vendeur: [
    {
      label: '',
      items: [
        { to: '/vendeur', label: 'Tableau de bord', icon: '', end: true },
        { to: '/vendeur/products', label: 'Mes produits', icon: '', permissions: ['product.manage_own'] },
        { to: '/vendeur/orders', label: 'Mes commandes', icon: '' },
        { to: '/vendeur/sales', label: 'Mes ventes', icon: '', permissions: ['sale.view_own'] },
        { to: '/vendeur/commissions', label: 'Commissions et ventes', icon: '', permissions: ['sale.view_own'] },
        { to: '/vendeur/revenue', label: 'Revenus et reversements', icon: '' },
        { to: '/vendeur/messages', label: 'Messagerie', icon: '', permissions: ['message.participate'] },
        { to: '/vendeur/reviews', label: 'Avis clients', icon: '' },
        { to: '/vendeur/history', label: 'Historique', icon: '' },
      ],
    },
    {
      label: 'Mon compte',
      items: [
        { to: '/vendeur/profile', label: 'Mon profil', icon: '' },
        { to: '/vendeur/settings', label: 'Paramètres', icon: '' },
      ],
    },
  ],

  /* 4.6 Agent du centre d'appels -- UNIQUEMENT les Fonctionnalités du point 4.6 :
     demandes en charge + messagerie du dossier (+ tableau de bord d'exploitation). */
  agent_call: [
    { label: 'Tableau de bord', items: [DASHBOARD] },
    {
      label: 'Dossiers clients',
      items: [
        { to: '/demandes', label: 'Demandes à qualifier', icon: '', permissions: ['request.view_all', 'request.update'] },
        { to: '/missions', label: 'Préparer l’ordre de mission', icon: '', permissions: ['mission.create_order', 'mission.view_all'] },
        { to: '/ordres-mission', label: 'Ordres de mission', icon: '', permissions: ['mission.view_all'] },
      ],
    },
    {
      label: 'Assistance',
      items: [
        { to: '/messages', label: 'Messagerie des dossiers', icon: '', permissions: ['message.participate'] },
        { to: '/support', label: 'Réclamations & escalades', icon: '', permissions: ['ticket.create', 'ticket.handle'] },
        { to: '/historique-operations', label: 'Historique des opérations', icon: '' },
      ],
    },
  ],

  /* 4.7 Superviseur du centre d'appels */
  supervisor_call: [
    { label: 'Tableau de bord', items: [DASHBOARD] },
    {
      label: 'Équipe',
      items: [
        { to: '/demandes', label: "Demandes de l'équipe", icon: '', permissions: ['request.view_all', 'request.assign'] },
        { to: '/missions', label: 'Suivi des missions', icon: '', permissions: ['mission.view_all', 'mission.hold'] },
      ],
    },
    {
      label: 'Qualité & escalades',
      items: [{ to: '/support', label: 'Réclamations & escalades', icon: '', permissions: ['ticket.handle', 'message.participate'] }],
    },
    {
      label: 'Contrôle',
      items: [{ to: '/audit', label: 'Journal des actions', icon: '', permissions: ['audit.view'] }],
    },
  ],

  /* 4.8 Agent charg de la Vérification KYC */
  agent_kyc: [
    { label: 'Tableau de bord', items: [DASHBOARD] },
    {
      label: 'Vérification',
      items: [
        { to: '/kyc', label: 'File des dossiers', icon: '', permissions: ['kyc.view_queue', 'kyc.review'] },
        { to: '/demandes', label: 'Dossiers liés', icon: '', permissions: ['request.view_all'] },
      ],
    },
    {
      label: 'Assistance',
      items: [{ to: '/support', label: 'Messagerie', icon: '', permissions: ['message.participate', 'ticket.handle'] }],
    },
  ],

  /* 4.10 Agent financier / caissier */
  agent_finance: [
    { label: 'Tableau de bord', items: [DASHBOARD] },
    {
      label: 'Encaissements',
      items: [
        { to: '/paiements', label: 'Paiements', icon: '', permissions: ['payment.view_all', 'payment.register'] },
        { to: '/missions', label: 'Missions concernes', icon: '', permissions: ['mission.view_all'] },
        { to: '/recus', label: 'Reçus', icon: '', permissions: ['receipt.view_all'] },
      ],
    },
    {
      label: 'Trésorerie',
      items: [
        { to: '/finance', label: 'Comptes & dépôts', icon: '', permissions: ['finance.balances', 'finance.transfer'] },
        { to: '/reversements', label: 'Reversements', icon: '', permissions: ['payout.prepare', 'payout.view_all'] },
      ],
    },
    {
      label: 'Relation client',
      items: [{ to: '/support', label: 'Messagerie', icon: '', permissions: ['message.participate'] }],
    },
  ],

  /* 4.9 Responsable des opérations : demandes à traiter, affectation, ordre de
     mission, suivi des retards et clôtures. Aucun droit financier. */
  ops_manager: [
    { label: 'Tableau de bord', items: [DASHBOARD] },
    {
      label: 'Dossiers & missions',
      items: [
        { to: '/demandes', label: 'Demandes à traiter', icon: '', permissions: ['request.view_all', 'request.assign'] },
        { to: '/missions', label: 'Missions & ordres de mission', icon: '', permissions: ['mission.view_all', 'mission.create_order'] },
        { to: '/ordres-mission', label: 'Registre des ordres', icon: '', permissions: ['mission.view_all'] },
        { to: '/modele-ordre-mission', label: 'Modèle d’ordre de mission', icon: '', permissions: ['mission.manage_template'] },
        { to: '/prestataires', label: 'Prestataires & éligibilité', icon: '', permissions: ['provider.search', 'provider.view_all'] },
        { to: '/messages', label: 'Messagerie des dossiers', icon: '', permissions: ['message.participate'] },
        { to: '/historique-operations', label: 'Historique des opérations', icon: '' },
      ],
    },
  ],

  /* 4.11 Responsable financier / second valideur : examine et valide (ou rejette
     avec motif) les opérations au-dessus du seuil (R4), jamais créateur. */
  finance_validator: [
    { label: 'Tableau de bord', items: [{ to: '/espace-finance/tableau-de-bord', label: 'Tableau de bord', icon: '', permissions: ['dashboard.financial'] }] },
    {
      label: 'Validations',
      items: [
        { to: '/espace-finance/operations-a-valider', label: 'Opérations à valider', icon: '', permissions: ['payment.validate'] },
        { to: '/espace-finance/reversements', label: 'Reversements à valider', icon: '', permissions: ['payout.validate'] },
      ],
    },
    {
      label: 'Trésorerie',
      items: [
        { to: '/espace-finance/tresorerie', label: 'Trésorerie globale', icon: '', permissions: ['finance.balances'] },
        { to: '/espace-finance/soldes-rapprochement', label: 'Soldes et rapprochement', icon: '', permissions: ['finance.reconcile'] },
        { to: '/espace-finance/ventes-commissions', label: 'Ventes et commissions vendeurs', icon: '', permissions: ['sale.view_all'] },
        { to: '/espace-finance/messages', label: 'Messagerie', icon: '', permissions: ['message.participate'] },
        { to: '/espace-finance/historique-operations', label: 'Historique', icon: '' },
        { to: '/espace-finance/profil', label: 'Mon profil', icon: '' },
        { to: '/espace-finance/parametres', label: 'Paramètres', icon: '' },
      ],
    },
  ],

  /* 4.13 Administrateur principal — dix rubriques, dans l'ordre imposé (consigne). */
  admin: [
    {
      label: '',
      items: [
        { to: '/dashboard', label: 'Tableau de bord', icon: '', permissions: ['dashboard.operational'] },
        { to: '/utilisateur', label: 'Gestion des comptes', icon: '', permissions: ['users.manage'] },
        { to: '/catalogue', label: 'Secteurs et sous-secteurs', icon: '', permissions: ['catalog.admin'] },
        { to: '/kyc-administrateur', label: 'Vérification KYC', icon: '', permissions: ['kyc.review', 'users.manage'] },
        { to: '/publications', label: 'Publications et publicités', icon: '', permissions: ['product.review', 'ad.review'] },
        { to: '/sanctions', label: 'Gestion des sanctions', icon: '', permissions: ['users.manage'] },
        { to: '/messages', label: 'Messagerie', icon: '', permissions: ['message.participate'] },
        { to: '/historique-administrateur', label: 'Historique', icon: '', permissions: ['audit.view', 'users.manage'] },
        { to: '/profil', label: 'Mon profil', icon: '' },
        { to: '/parametres-compte', label: 'Paramètres', icon: '' },
      ],
    },
  ],
};

/** Ordre de priorit : plus le rôle est  fort , plus ses groupes apparaissent en premier. */
const ROLE_ORDER = [
  'admin',
  'finance_validator',
  'ops_manager',
  'supervisor_call',
  'agent_kyc',
  'agent_finance',
  'agent_call',
  'provider',
  'vendeur',
  'client_company',
  'client',
];

/**
 * Sidebar d'un acteur : union des navigations de ses rôles (un cumul de rôles
 * n'enrichit que la barre, il ne retirée jamais une entre), groupes fusionns
 * par libellé, entrées ddupliques, puis filtres par permissions.
 */
export function navForRoles(roles: string[], permissions: string[]): NavGroup[] {
  const ordered = [...roles].sort(
    (a, b) => (ROLE_ORDER.indexOf(a) + 1 || 99) - (ROLE_ORDER.indexOf(b) + 1 || 99),
  );

  const groups: NavGroup[] = [];
  const byLabel = new Map<string, NavGroup>();
  const seenPaths = new Set<string>();

  for (const role of ordered) {
    for (const group of ACTOR_NAV[role] ?? []) {
      let target = byLabel.get(group.label);
      if (!target) {
        target = { label: group.label, items: [] };
        byLabel.set(group.label, target);
        groups.push(target);
      }
      for (const item of group.items) {
        if (seenPaths.has(item.to)) continue;
        seenPaths.add(item.to);
        target.items.push(item);
      }
    }
  }

  const visible = groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.permissions || item.permissions.some((p) => permissions.includes(p)),
      ),
    }))
    .filter((group) => group.items.length > 0);

  // « Mon compte » (profil + paramètres, 5.2) : un SEUL groupe, toujours en dernier,
  // et jamais dupliqué avec les entrées propres à un acteur.
  const hasAccountGroup = visible.some((g) => g.label === 'Mon compte');
  if (!hasAccountGroup) {
    const accountItems = ACCOUNT_GROUP.items.filter((item) => !seenPaths.has(item.to));
    if (accountItems.length > 0) visible.push({ ...ACCOUNT_GROUP, items: accountItems });
  }
  return visible;
}
