// Router legacy de la copie `client/` — seuls les écrans vendeur y sont encore
// présents. Les autres modules ayant été supprimés de cette copie, ce fichier
// ne doit plus importer de pages inexistantes (source de 30 erreurs TS2307).
// L'application réellement compilée utilise `frontend/src/app/router.tsx`.
import { Navigate, Route, Routes } from 'react-router-dom';
import { VendeurRoutes } from '../features/vendeur/vendeur.routes';

export function AppRouter() {
  return (
    <Routes>
      <Route path="/vendeur/*" element={<VendeurRoutes />} />
      <Route path="*" element={<Navigate to="/vendeur" replace />} />
    </Routes>
  );
}
