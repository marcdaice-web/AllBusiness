// Routes de l'espace vendeur (§2, §3, §4, §5.1).
import { Routes, Route, Navigate } from 'react-router-dom';
import { VendeurDashboard } from './VendeurDashboard';
import { VendeurProfile } from './VendeurProfile';
import { VendeurZones } from './VendeurZones';
import { VendeurProducts } from './VendeurProducts';

export function VendeurRoutes() {
  return (
    <Routes>
      <Route path="/" element={<VendeurDashboard />} />
      <Route path="/products" element={<VendeurProducts />} />
      <Route path="/zones" element={<VendeurZones />} />
      <Route path="/profile" element={<VendeurProfile />} />
      <Route path="*" element={<Navigate to="/vendeur" replace />} />
    </Routes>
  );
}
