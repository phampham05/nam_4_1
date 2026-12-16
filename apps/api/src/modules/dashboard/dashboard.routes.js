import { Router } from 'express';
import { z } from 'zod';
import { ok } from '../../common/api-response.js';
import { Permission } from '../../common/permissions.js';
import { authenticate, authorize } from '../../middlewares/auth.js';
import { getDashboard } from './dashboard.service.js';

const querySchema = z.object({ range: z.enum(['7d', '30d', '12m']).catch('30d') });

/** Dashboard quản trị (ADMIN, STAFF có quyền DASHBOARD_VIEW) */
export const dashboardRouter = Router();
dashboardRouter.use(authenticate, authorize(Permission.DASHBOARD_VIEW));

dashboardRouter.get('/', async (req, res) => {
  res.json(ok(await getDashboard(querySchema.parse(req.query).range)));
});
