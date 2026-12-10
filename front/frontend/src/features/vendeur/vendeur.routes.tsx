// Routes de l'espace vendeur (2, 3, 4, 5.1).
import { Routes, Route, Navigate } from 'react-router-dom';
import { VendeurDashboard } from './VendeurDashboard';
import { VendeurProfile } from './VendeurProfile';
import { VendeurZones } from './VendeurZones';
import { VendeurProducts } from './VendeurProducts';
import { VendeurProductForm } from './VendeurProductForm';
import { VendeurProductDetail } from './VendeurProductDetail';
import { OrdersPage } from './OrdersPage';
import { VendeurCommissions } from './VendeurCommissions';
import { VendeurRevenue } from './VendeurRevenue';
import { VendeurMessages as MessagesPage } from './VendeurMessages';
import { VendeurReviews } from './VendeurReviews';
import { VendeurHistory } from './VendeurHistory';
import { VendeurSettings } from './VendeurSettings';

export function VendeurRoutes() {
  return (
    <Routes>
      <Route index element={<VendeurDashboard />} />
      <Route path="products" element={<VendeurProducts />} />
      <Route path="products/nouveau" element={<VendeurProductForm />} />
      <Route path="products/:publicId/modifier" element={<VendeurProductForm />} />
      <Route path="products/:publicId" element={<VendeurProductDetail />} />
      <Route path="orders" element={<OrdersPage />} />
      <Route path="sales" element={<Navigate to="/vendeur/orders" replace />} />
      <Route path="commissions" element={<VendeurCommissions />} />
      <Route path="revenue" element={<VendeurRevenue />} />
      <Route path="messages" element={<MessagesPage />} />
      <Route path="reviews" element={<VendeurReviews />} />
      <Route path="history" element={<VendeurHistory />} />
      <Route path="profile" element={<VendeurProfile />} />
      <Route path="settings" element={<VendeurSettings />} />
      <Route path="zones" element={<VendeurZones />} />
      <Route path="*" element={<Navigate to="/vendeur" replace />} />
    </Routes>
  );
}
