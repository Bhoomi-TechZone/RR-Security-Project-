import express from 'express';
import multer from 'multer';
import {
  getInvoices,
  getNextInvoiceNumber,
  createInvoice,
  updateInvoice,
  uploadInvoicePdf,
  updateInvoiceStatus,
  recordInvoicePayment,
  deleteInvoice
} from '../controllers/invoiceController.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

router.use(protect);
router.use(adminOnly);

router.get('/next-number', getNextInvoiceNumber);

router.route('/')
  .get(getInvoices)
  .post(createInvoice);

router.post('/:id/pdf', upload.single('file'), uploadInvoicePdf);
router.patch('/:id/status', updateInvoiceStatus);
router.post('/:id/payment', recordInvoicePayment);

router.route('/:id')
  .put(updateInvoice)
  .delete(deleteInvoice);

export default router;
