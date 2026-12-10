import { Link, NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { ReactNode } from "react";
import { Role } from "../shared/lib/types";
import { useCurrentUser, useDb } from "../shared/lib/mock/hooks";
import { logout, resetDemo } from "../shared/lib/mock/api";
import { Button } from "../shared/ui";

type NavItem = { to: string; label: string };

export const roleLabel: Record<Role, string> = {
  CLIENT: "Client", PRESTATAIRE: "Prestataire", AGENT: "Agent call center",
  SUPERVISEUR: "Superviseur", OPS: "Resp. des opérations", ADMIN: "Administrateur principal",
  IT: "Admin informatique", VENDEUR: "Vendeur",
};

function Menu({ role }: { role: Role }) {
  const menu: Record<Role, NavItem[]> = {
    CLIENT: [
      { to: "/client", label: "Accueil" },
      { to: "/client/demandes", label: "Mes demandes" },
      { to: "/client/kyc", label: "Mon dossier KYC" },
      { to: "/client/recus", label: "Mes reçus" },
      { to: "/client/profil", label: "Mon profil" },
    ],
    PRESTATAIRE: [
      { to: "/prestataire", label: "Accueil" },
      { to: "/prestataire/missions", label: "Mes missions" },
      { to: "/prestataire/kyc", label: "Mon dossier KYC" },
      { to: "/prestataire/paiements", label: "Mes paiements" },
      { to: "/prestataire/recus", label: "Mes reçus" },
      { to: "/prestataire/profil", label: "Profil et spécialités" },
    ],
    AGENT: [
      { to: "/centre", label: "File des demandes" },
      { to: "/centre/kyc", label: "Dossiers KYC" },
      { to: "/centre/missions", label: "Missions" },
      { to: "/centre/paiements", label: "Paiements" },
      { to: "/centre/recus", label: "Registre des reçus" },
    ],
    SUPERVISEUR: [
      { to: "/centre", label: "File des demandes" },
      { to: "/centre/kyc", label: "Dossiers KYC" },
      { to: "/centre/missions", label: "Missions" },
      { to: "/centre/paiements", label: "Paiements" },
      { to: "/centre/recus", label: "Registre des reçus" },
      { to: "/dashboard", label: "Tableau de bord" },
    ],
    OPS: [
      { to: "/dashboard", label: "Tableau de bord" },
      { to: "/centre/missions", label: "Missions" },
      { to: "/centre/paiements", label: "Paiements" },
      { to: "/admin/ecritures", label: "Journal des écritures" },
      { to: "/centre/recus", label: "Registre des reçus" },
      { to: "/admin/kyc", label: "Dossiers KYC" },
    ],
    ADMIN: [
      { to: "/dashboard", label: "Tableau de bord" },
      { to: "/admin/utilisateurs", label: "Utilisateurs" },
      { to: "/admin/kyc", label: "Dossiers KYC" },
      { to: "/centre/missions", label: "Missions" },
      { to: "/centre/paiements", label: "Paiements" },
      { to: "/admin/ecritures", label: "Journal des écritures" },
      { to: "/centre/recus", label: "Registre des reçus" },
      { to: "/admin/parametres", label: "Paramètres" },
      { to: "/admin/audit", label: "Audit" },
    ],
    IT: [
      { to: "/admin/utilisateurs", label: "Utilisateurs" },
      { to: "/admin/audit", label: "Journaux" },
    ],
    VENDEUR: [
      { to: "/vendeur", label: "Démarrer" },
      { to: "/vendeur/products", label: "Mes produits" },
      { to: "/vendeur/zones", label: "Zones de vente" },
      { to: "/vendeur/profile", label: "Mon profil" },
    ],
  };
  return (
    <nav>
      {menu[role].map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          end={i.label === "Accueil" || i.label === "Démarrer" || i.label === "File des demandes" || i.label === "Tableau de bord"}
        >
          {i.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function AppLayout() {
  const user = useCurrentUser();
  const db = useDb();
  const navigate = useNavigate();
  if (!user) return <Navigate to="/connexion" replace />;

  const home = user.role === "CLIENT" ? "/client" :
    user.role === "PRESTATAIRE" ? "/prestataire" :
    user.role === "AGENT" || user.role === "SUPERVISEUR" ? "/centre" :
    user.role === "VENDEUR" ? "/vendeur" : "/dashboard";

  return (
    <div className="app">
      <aside className="sidebar">
        <div>
          <div className="brand">ALL BUSINESS</div>
          <div className="sub">Relations — V1 (données simulées)</div>
        </div>
        <Menu role={user.role} />
        <div className="who">
          <div>{user.fullName}</div>
          <div>{roleLabel[user.role]}</div>
          <div className="row" style={{ gap: 6, marginTop: 8 }}>
            <Button small variant="secondary" onClick={async () => { await logout(); navigate("/connexion"); }}>Se déconnecter</Button>
            <Button small variant="ghost" onClick={() => { if (confirm("Réinitialiser toutes les données de démonstration ?")) { resetDemo(); navigate("/connexion"); } }}>Réinitialiser les données</Button>
          </div>
        </div>
      </aside>
      <main className="main">
        {!db.session && <Navigate to="/connexion" replace />}
        <Outlet context={{ user, home }} />
      </main>
    </div>
  );
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = useCurrentUser();
  if (!user) return <Navigate to="/connexion" replace />;
  if (!roles.includes(user.role)) {
    const home = user.role === "CLIENT" ? "/client" :
      user.role === "PRESTATAIRE" ? "/prestataire" :
      user.role === "AGENT" || user.role === "SUPERVISEUR" ? "/centre" :
      user.role === "VENDEUR" ? "/vendeur" : "/dashboard";
    return <Navigate to={home} replace />;
  }
  return <>{children}</>;
}

export function profileLink(): string {
  return "/client/profil";
}

export default AppLayout;
