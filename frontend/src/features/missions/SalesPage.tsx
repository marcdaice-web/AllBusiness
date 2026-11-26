import { RequirePermission } from '../../app/guards';

export function SalesPage() {
  return (
    <RequirePermission permission={['sale.view_own', 'sale.view_all']}>
      <div className="page">
        <h1 className="page-title">Ventes</h1>
        <p className="empty-state">Page non finalisée.</p>
      </div>
    </RequirePermission>
  );
}
