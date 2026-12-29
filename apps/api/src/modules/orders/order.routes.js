import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { Permission, Role } from '../../common/permissions.js';
import { authenticate, authorize, currentAuth, customerOnly } from '../../middlewares/auth.js';
import { validateBody } from '../../middlewares/validate.js';
import { revokeInvoiceSchema } from '../invoices/invoice.schemas.js';
import { adminOrderQuerySchema, createOrderSchema, orderIdSchema, updateStatusSchema } from './order.schemas.js';
import * as orderService from './order.service.js';

/**
 * Đơn hàng (= hóa đơn). Giống OrdersController.java, đổi đường dẫn /api/orders -> /orders
 * cho thống nhất với các API khác của bản Node.js.
 */
export const orderRouter = Router();
orderRouter.use(authenticate);

const canManageOrders = authorize(Permission.ORDER_MANAGE);
// Thu hồi hóa đơn blockchain: quyền riêng, chỉ ADMIN (least privilege - migration 008)
const canRevokeInvoices = authorize(Permission.INVOICE_REVOKE);
const mayRevoke = (req) => {
  const auth = currentAuth(req);
  return auth.roles.includes(Role.ADMIN) || auth.permissions.includes(Permission.INVOICE_REVOKE);
};
const idParam = (req) => orderIdSchema.parse(req.params.id);

const sendPdf = (res, { buffer, fileName }, download) => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${fileName}"`);
  res.setHeader('Cache-Control', 'private, no-store'); // hóa đơn có thông tin cá nhân -> không lưu cache
  res.send(buffer);
};

// ===== Quản trị: ADMIN, STAFF (quyền ORDER_MANAGE). Đặt TRƯỚC "/:id". =====

orderRouter.get('/admin', canManageOrders, async (req, res) => {
  res.json(ok(await orderService.listOrders(adminOrderQuerySchema.parse(req.query))));
});

orderRouter.get('/admin/stats', canManageOrders, async (req, res) => {
  res.json(ok(await orderService.getOrderStats()));
});

orderRouter.get('/admin/:id', canManageOrders, async (req, res) => {
  res.json(ok(await orderService.getOrder(idParam(req))));
});

orderRouter.patch('/admin/:id/status', canManageOrders, validateBody(updateStatusSchema), async (req, res) => {
  res.json(ok(await orderService.updateStatus(idParam(req), req.body.status)));
});

orderRouter.post('/admin/:id/confirm-payment', canManageOrders, async (req, res) => {
  res.json(ok(await orderService.confirmBankTransfer(idParam(req), currentAuth(req).email)));
});

orderRouter.get('/admin/:id/invoice', canManageOrders, async (req, res) => {
  sendPdf(res, await orderService.getInvoicePdf(idParam(req)), req.query.download === '1');
});

// Hóa đơn điện tử trên blockchain (Giai đoạn 5B)
orderRouter.get('/admin/:id/blockchain', canManageOrders, async (req, res) => {
  res.json(ok(await orderService.getOrderBlockchain(idParam(req), { canRevoke: mayRevoke(req) })));
});

orderRouter.post('/admin/:id/blockchain/issue', canManageOrders, async (req, res) => {
  res.json(ok(await orderService.issueOrderInvoice(idParam(req), { canRevoke: mayRevoke(req) })));
});

orderRouter.post('/admin/:id/blockchain/revoke', canRevokeInvoices, validateBody(revokeInvoiceSchema), async (req, res) => {
  res.json(ok(await orderService.revokeOrderInvoice(idParam(req), req.body.reason, currentAuth(req).email)));
});

// ===== Khách hàng: chỉ thao tác trên đơn CỦA CHÍNH MÌNH =====

orderRouter.post('/', customerOnly, validateBody(createOrderSchema), async (req, res) => {
  res.json(ok(await orderService.createOrder(currentAuth(req).userId, req.body)));
});

orderRouter.get('/', async (req, res) => {
  res.json(ok(await orderService.getMyOrders(currentAuth(req).userId)));
});

orderRouter.get('/:id', async (req, res) => {
  res.json(ok(await orderService.getMyOrder(currentAuth(req).userId, idParam(req))));
});

orderRouter.get('/:id/payment-session', async (req, res) => {
  res.json(ok(await orderService.getMyPaymentSession(currentAuth(req).userId, idParam(req))));
});

orderRouter.post('/:id/cancel', async (req, res) => {
  res.json(ok(await orderService.cancelMyOrder(currentAuth(req).userId, idParam(req))));
});

orderRouter.get('/:id/invoice', async (req, res) => {
  const file = await orderService.getInvoicePdf(idParam(req), { userId: currentAuth(req).userId });
  sendPdf(res, file, req.query.download === '1');
});
