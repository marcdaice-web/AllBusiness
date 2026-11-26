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

  /* 4.3 Client entreprise : demandes, missions, KYC, finances, reçus, échanges */
  client_company: [
    {
      label: '',
      items: [
        DASHBOARD,
        { to: '/profil', label: 'Informations de l\u2019entreprise', icon: '' },
        { to: '/kyc', label: 'Vérification KYC & documents', icon: '', permissions: ['kyc.submit', 'kyc.view_own'] },
      ],
    },
    {
      label: 'Activité',
      items: [
        { to: '/prestataires', label: 'Trouver un prestataire', icon: '', permissions: ['provider.search'] },
        { to: '/demandes', label: 'Demandes de services', icon: '', permissions: ['request.create', 'request.view_own', 'request.view_all'] },
        { to: '/missions', label: 'Missions', icon: '', permissions: ['mission.view_own', 'mission.view_all'] },
        { to: '/ordres-mission', label: 'Ordres de mission', icon: '', permissions: ['mission.view_own', 'mission.view_all'] },
      ],
    },
    {
      label: 'Finances',
      items: [
        { to: '/paiements', label: 'Paiements & conditions', icon: '', permissions: ['payment.view_own', 'payment.view_all'] },
        { to: '/recus', label: 'Documents & reçus', icon: '', permissions: ['receipt.view_own', 'receipt.view_all'] },
        { to: '/historique-operations', label: 'Soldes & historique financier', icon: '' },
      ],
    },
    {
      label: 'Suivi',
      items: [
        { to: '/messages', label: 'Messagerie', icon: '', permissions: ['message.participate'] },
        { to: '/support', label: 'Réclamations', icon: '', permissions: ['ticket.create', 'ticket.handle'] },
        { to: '/notifications', label: 'Notifications', icon: '' },
        { to: '/parametres-compte', label: 'Paramètres', icon: '' },
      ],
    },
  ],

  /* 4.5 Prestataire : profil, missions (ordre, acceptation, exécution, preuves),
     KYC, paiements reçus / commissions, reçus, échanges. Aucune demande client. */
  provider: [
    { label: '', items: [DASHBOARD] },
    {
      label: 'Mon activité',
      items: [
        { to: '/profil', label: 'Profil professionnel', icon: '' },
        { to: '/kyc', label: 'Vérification KYC', icon: '', permissions: ['kyc.submit', 'kyc.view_own'] },
        { to: '/missions', label: 'Missions reçues', icon: '', permissions: ['mission.view_own', 'mission.view_all'] },
        { to: '/ordres-mission', label: 'Ordres de mission', icon: '', permissions: ['mission.view_own', 'mission.view_all'] },
      ],
    },
    {
      label: 'Finances',
      items: [
        { to: '/paiements', label: 'Paiements reçus', icon: '', permissions: ['payment.view_own', 'payment.view_all'] },
        { to: '/reversements', label: 'Commissions & reversements', icon: '', permissions: ['payout.view_own', 'payout.view_all'] },
        { to: '/recus', label: 'Reçus', icon: '', permissions: ['receipt.view_own', 'receipt.view_all'] },
      ],
    },
    {
      label: 'Suivi',
      items: [
        { to: '/messages', label: 'Messagerie', icon: '', permissions: ['message.participate'] },
        { to: '/historique-missions', label: 'Historique des missions', icon: '' },
        { to: '/support', label: 'Réclamations', icon: '', permissions: ['ticket.create', 'ticket.handle'] },
        { to: '/notifications', label: 'Notifications', icon: '' },
        { to: '/parametres-compte', label: 'Paramètres', icon: '' },
      ],
    },
  ],

  /* Vendeur -- publication et promotion de SES produits, encaissements, reçus. */
  vendeur: [
    { label: '', items: [DASHBOARD] },
    {
      label: 'Mon commerce',
      items: [
        { to: '/mes-produits', label: 'Produits & services', icon: '', permissions: ['product.manage_own'] },
        { to: '/mes-produits?nouveau=1', label: 'Publier une offre', icon: '', permissions: ['product.manage_own'] },
        { to: '/commandes', label: 'Commandes clients', icon: '', permissions: ['message.participate'] },
        { to: '/ventes', label: 'Ventes & commissions', icon: '', permissions: ['sale.view_own'] },
        { to: '/publicites', label: 'Publicités & promos', icon: '', permissions: ['ad.manage_own'], badge: 'Nouveau' },
        { to: '/commandes?historique=1', label: 'Historique des commandes', icon: '', permissions: ['message.participate'] },
      ],
    },
    {
      label: 'Suivi',
      items: [
        { to: '/paiements', label: 'Revenus & transactions', icon: '', permissions: ['payment.view_own', 'payment.view_all'] },
        { to: '/recus', label: 'Reçus', icon: '', permissions: ['receipt.view_own', 'receipt.view_all'] },
        { to: '/messages', label: 'Messagerie clients', icon: '', permissions: ['message.participate'] },
        { to: '/notifications', label: 'Notifications', icon: '' },
        { to: '/profil', label: 'Profil vendeur', icon: '' },
        { to: '/parametres-compte', label: 'Paramètres', icon: '' },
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
    { label: 'Tableau de bord', items: [DASHBOARD] },
    {
      label: 'Validations',
      items: [
        { to: '/paiements', label: 'Opérations à valider', icon: '', permissions: ['payment.validate'] },
        { to: '/reversements', label: 'Reversements à valider', icon: '', permissions: ['payout.validate'] },
      ],
    },
    {
      label: 'Trésorerie',
      items: [
        { to: '/finance', label: 'Trésorerie, soldes & rapprochements', icon: '', permissions: ['finance.balances'] },
        { to: '/ventes', label: 'Ventes & commissions vendeurs', icon: '', permissions: ['sale.view_all'] },
        { to: '/messages', label: 'Messagerie', icon: '', permissions: ['message.participate'] },
        { to: '/historique-operations', label: 'Historique des opérations', icon: '' },
      ],
    },
  ],

  /* 4.13 Administrateur principal : comptes internes, rôles et permissions,
     journaux d'activité, paramètres fonctionnels, secteurs, statistiques globales
     et supervision des modules. Aucune fonctionnalité de client (recherche de
     prestataire, demandes personnelles, catalogue public, finances courantes). */
  admin: [
    {
      label: '',
      items: [
        DASHBOARD,
        { to: '/simulations', label: 'Scénarios de simulation', icon: '', permissions: ['users.manage'], badge: 'Nouveau' },
      ],
    },
    {
      label: 'Administration',
      items: [
        { to: '/utilisateur', label: 'Comptes internes & rôles', icon: '', permissions: ['users.manage'] },
        { to: '/catalogue', label: 'Secteurs & sous-secteurs', icon: '', permissions: ['catalog.admin'] },
        { to: '/parametres', label: 'Paramètres métier & sécurité', icon: '', permissions: ['settings.manage'] },
        { to: '/audit', label: "Journaux d'activité", icon: '', permissions: ['audit.view'] },
        { to: '/historique-operations', label: 'Historique des opérations', icon: '' },
      ],
    },
    {
      label: 'Supervision des modules',
      items: [
        { to: '/kyc', label: 'Vérification KYC', icon: '', permissions: ['kyc.view_queue', 'kyc.review'] },
        { to: '/publications', label: 'Publications à valider', icon: '', permissions: ['product.review'] },
        { to: '/ventes', label: 'Ventes & commissions vendeurs', icon: '', permissions: ['sale.view_all'] },
        { to: '/modele-ordre-mission', label: 'Modèle d’ordre de mission', icon: '', permissions: ['mission.manage_template'] },
        { to: '/publicites', label: 'Publicités', icon: '', permissions: ['ad.review'], badge: 'Nouveau' },
        { to: '/prestataires', label: 'Annuaire des prestataires', icon: '', permissions: ['provider.search', 'provider.view_all'] },
        { to: '/messages', label: 'Messagerie des dossiers', icon: '', permissions: ['message.participate'] },
        { to: '/messagerie', label: 'Console SMS / WhatsApp', icon: '', permissions: ['notification.manage'] },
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
  const accountItems = ACCOUNT_GROUP.items.filter((item) => !seenPaths.has(item.to));
  if (accountItems.length > 0) visible.push({ ...ACCOUNT_GROUP, items: accountItems });
  return visible;
}
