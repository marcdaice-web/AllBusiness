import '../common/async-route.js'; // DOIT être le premier import : wrappe les handlers async
import { Router } from 'express';
import { healthRouter } from './health.routes.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { usersRouter, rolesRouter } from '../modules/users/users.routes.js';
import { catalogRouter } from '../modules/catalog/catalog.routes.js';
import { providersRouter } from '../modules/providers/providers.routes.js';
import { kycRouter } from '../modules/kyc/kyc.routes.js';
import { requestsRouter } from '../modules/requests/requests.routes.js';
import { missionsRouter } from '../modules/missions/missions.routes.js';
import { paymentsRouter } from '../modules/payments/payments.routes.js';
import { payoutsRouter } from '../modules/payments/payouts.routes.js';
import { financeRouter } from '../modules/finance/finance.routes.js';
import { receiptsRouter } from '../modules/receipts/receipts.routes.js';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes.js';
import { supportRouter, notificationsRouter } from '../modules/support/support.routes.js';
import { settingsRouter } from '../modules/settings/settings.routes.js';
import { auditRouter } from '../modules/audit/audit.routes.js';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/roles', rolesRouter);
apiRouter.use('/categories', catalogRouter);
apiRouter.use('/providers', providersRouter);
apiRouter.use('/kyc', kycRouter);
apiRouter.use('/requests', requestsRouter);
apiRouter.use('/missions', missionsRouter);
apiRouter.use('/payments', paymentsRouter);
apiRouter.use('/payouts', payoutsRouter);
apiRouter.use('/finance', financeRouter);
apiRouter.use('/receipts', receiptsRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/support', supportRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/settings', settingsRouter);
apiRouter.use('/audit', auditRouter);
