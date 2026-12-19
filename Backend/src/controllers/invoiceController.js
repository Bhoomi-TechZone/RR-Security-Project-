import mongoose from 'mongoose';
import Invoice from '../models/invoiceModel.js';
import Company from '../models/companyModel.js';
import {
  uploadBufferToR2,
  uploadBase64ToR2,
  deleteFileFromR2
} from '../services/r2StorageService.js';

const isMasterRRUser = (user) => {
  if (!user || !user.email) return false;
  const email = String(user.email).toLowerCase();
  return (
    email === 'rrsecurity@gmail.com' ||
    email === 'admin@rrsecurity.com' ||
    email.includes('rrsecurity')
  );
};

/**
 * Strictly resolve tenant companyId for company-isolated invoice operations.
 */
const resolveScopedCompanyId = async (req, candidate = null) => {
  const user = req.user;
  const requested = req.headers['x-company-id'] || req.query?.companyId || candidate || '';
  const effectiveId = isMasterRRUser(user)
    ? (requested || user?.companyId || 'RRS8392014SEC')
    : (user?.companyId || requested || 'RRS8392014SEC');

  let companyIds = [effectiveId];
  let primaryCompanyId = effectiveId;

  if (effectiveId) {
    try {
      const comp = await Company.findOne({
        $or: [
          { companyId: effectiveId },
          ...(mongoose.Types.ObjectId.isValid(effectiveId) ? [{ _id: effectiveId }] : [])
        ]
      })
        .select('companyId _id')
        .lean();
      if (comp) {
        primaryCompanyId = comp.companyId || comp._id.toString();
        companyIds = Array.from(new Set([comp.companyId, comp._id?.toString(), effectiveId])).filter(Boolean);
      }
    } catch {
      // ignore lookup error
    }
  }

  return { primaryCompanyId, companyIds };
};

const buildInvoiceLookupFilter = (companyIds, id) => {
  const or = [{ invoiceId: id }, { invoiceNo: id }];
  if (mongoose.Types.ObjectId.isValid(id)) {
    or.unshift({ _id: id });
  }
  return {
    companyId: { $in: companyIds },
    $or: or
  };
};

const isBase64DataUri = (val) =>
  typeof val === 'string' && /^data:[^;]+;base64,/i.test(val.trim());

/**
 * Upload any base64 attachments to Cloudflare R2 under <companyId>/invoices/
 */
const ensureInvoiceAttachmentsInR2 = async (attachments, companyId, req) => {
  if (!Array.isArray(attachments)) return [];
  const clean = [];
  for (let i = 0; i < attachments.length; i++) {
    const att = attachments[i];
    if (!att || typeof att !== 'object') continue;
    const next = { ...att };
    delete next._pendingFile;
    if (isBase64DataUri(next.url || next.data)) {
      const uploaded = await uploadBase64ToR2({
        base64Data: next.url || next.data,
        filename: next.name || `attachment_${i + 1}.pdf`,
        folder: 'invoices',
        companyId,
        req
      });
      next.url = uploaded.url;
      next.key = uploaded.key;
      next.contentType = uploaded.contentType;
      delete next.data;
    }
    clean.push(next);
  }
  return clean;
};

/**
 * Auto-promote Open/Pending past-due invoices to Overdue on read
 */
const applyLiveOverdueStatus = (inv) => {
  const statusLower = String(inv.status || '').toLowerCase();
  if (
    (statusLower === 'pending' || statusLower === 'partially paid') &&
    inv.dueDate &&
    Number(inv.pendingAmount || 0) > 0
  ) {
    const due = new Date(inv.dueDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (!Number.isNaN(due.getTime()) && due < today && statusLower === 'pending') {
      return { ...inv, status: 'Overdue' };
    }
  }
  return inv;
};

/**
 * @desc    Get all invoices strictly isolated to active company
 * @route   GET /api/invoices
 */
export const getInvoices = async (req, res) => {
  try {
    const { companyIds } = await resolveScopedCompanyId(req);
    const filter = { companyId: { $in: companyIds } };

    if (req.query.clientId && req.query.clientId !== 'all') {
      filter.clientId = req.query.clientId;
    }
    if (req.query.status && req.query.status !== 'all') {
      filter.status = new RegExp(`^${String(req.query.status).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (req.query.search) {
      const q = String(req.query.search).trim();
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { invoiceNo: rx },
        { clientName: rx },
        { gstin: rx },
        { referenceNo: rx }
      ];
    }

    const docs = await Invoice.find(filter).sort({ issueDate: -1, createdAt: -1 });
    const invoices = docs.map((d) => applyLiveOverdueStatus(d.toJSON()));

    return res.status(200).json({
      success: true,
      count: invoices.length,
      invoices
    });
  } catch (error) {
    console.error('Error fetching invoices:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve invoices.'
    });
  }
};

/**
 * @desc    Compute next sequential invoice number isolated to active company
 * @route   GET /api/invoices/next-number
 */
export const getNextInvoiceNumber = async (req, res) => {
  try {
    const { companyIds } = await resolveScopedCompanyId(req);
    const year = new Date().getFullYear();
    const existing = await Invoice.find({ companyId: { $in: companyIds } })
      .select('invoiceNo')
      .lean();

    let maxSeq = 1000;
    const rx = new RegExp(`INV-${year}-(\\d+)`, 'i');
    existing.forEach((doc) => {
      const match = String(doc.invoiceNo || '').match(rx);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
      }
    });

    return res.status(200).json({
      success: true,
      invoiceNo: `INV-${year}-${maxSeq + 1}`
    });
  } catch (error) {
    console.error('Error generating next invoice number:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to compute next invoice number.'
    });
  }
};

/**
 * @desc    Create a new company-isolated invoice
 * @route   POST /api/invoices
 */
export const createInvoice = async (req, res) => {
  try {
    const { primaryCompanyId, companyIds } = await resolveScopedCompanyId(req, req.body.companyId);
    const adminEmail = (req.user?.adminEmail || req.user?.email || 'admin@rrsecurity.com').toLowerCase();

    const rawNo = String(req.body.invoiceNo || '').trim();
    if (!rawNo || !req.body.clientName) {
      return res.status(400).json({
        success: false,
        message: 'Invoice number and client name are required.'
      });
    }

    const dup = await Invoice.findOne({ companyId: { $in: companyIds }, invoiceNo: rawNo }).lean();
    if (dup) {
      return res.status(409).json({
        success: false,
        message: `Invoice number "${rawNo}" already exists for this company.`
      });
    }

    const cleanAttachments = await ensureInvoiceAttachmentsInR2(req.body.attachments, primaryCompanyId, req);

    const grossAmount = Number(req.body.grossAmount) || 0;
    const paidAmount = Number(req.body.paidAmount) || 0;
    const pendingAmount =
      req.body.pendingAmount !== undefined
        ? Number(req.body.pendingAmount)
        : Math.max(0, grossAmount - paidAmount);

    const invoiceId = req.body.invoiceId || req.body.id || `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const payload = {
      ...req.body,
      invoiceId,
      invoiceNo: rawNo,
      companyId: primaryCompanyId,
      adminEmail,
      grossAmount,
      paidAmount,
      pendingAmount,
      attachments: cleanAttachments
    };
    delete payload._id;
    delete payload.id;

    const created = await Invoice.create(payload);

    return res.status(201).json({
      success: true,
      message: `Invoice ${created.invoiceNo} saved successfully.`,
      invoice: created.toJSON()
    });
  } catch (error) {
    console.error('Error creating invoice:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to create invoice.'
    });
  }
};

/**
 * @desc    Update an existing invoice (isolated by companyId)
 * @route   PUT /api/invoices/:id
 */
export const updateInvoice = async (req, res) => {
  try {
    const { id } = req.params;
    const { primaryCompanyId, companyIds } = await resolveScopedCompanyId(req, req.body.companyId);

    const invoice = await Invoice.findOne(buildInvoiceLookupFilter(companyIds, id));
    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found for this company.'
      });
    }

    const updateData = { ...req.body };
    delete updateData._id;
    delete updateData.id;
    delete updateData.companyId;
    delete updateData.adminEmail;

    if (Array.isArray(updateData.attachments)) {
      updateData.attachments = await ensureInvoiceAttachmentsInR2(updateData.attachments, primaryCompanyId, req);
    }

    Object.assign(invoice, updateData);
    invoice.markModified('items');
    invoice.markModified('attachments');
    invoice.markModified('bankDetails');

    await invoice.save();

    return res.status(200).json({
      success: true,
      message: `Invoice ${invoice.invoiceNo} updated successfully.`,
      invoice: invoice.toJSON()
    });
  } catch (error) {
    console.error('Error updating invoice:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to update invoice.'
    });
  }
};

/**
 * @desc    Upload generated Invoice PDF to Cloudflare R2 and store URL on the Invoice document
 * @route   POST /api/invoices/:id/pdf
 */
export const uploadInvoicePdf = async (req, res) => {
  try {
    const { id } = req.params;
    const { primaryCompanyId, companyIds } = await resolveScopedCompanyId(req, req.body?.companyId);

    const invoice = await Invoice.findOne(buildInvoiceLookupFilter(companyIds, id));
    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found for this company.'
      });
    }

    let uploaded = null;
    const safeFileName = `${String(invoice.invoiceNo || id).replace(/[^a-zA-Z0-9_-]/g, '_')}_Tax_Invoice.pdf`;

    if (req.file?.buffer) {
      uploaded = await uploadBufferToR2({
        buffer: req.file.buffer,
        originalName: req.file.originalname || safeFileName,
        mimeType: req.file.mimetype || 'application/pdf',
        folder: 'invoices',
        companyId: primaryCompanyId,
        req
      });
    } else if (req.body?.pdfBase64) {
      uploaded = await uploadBase64ToR2({
        base64Data: req.body.pdfBase64,
        filename: req.body.fileName || safeFileName,
        folder: 'invoices',
        companyId: primaryCompanyId,
        req
      });
    } else {
      return res.status(400).json({
        success: false,
        message: 'Invoice PDF file or base64 payload is required.'
      });
    }

    // Delete previous PDF in R2 if replaced
    if (invoice.pdfKey && invoice.pdfKey !== uploaded.key) {
      deleteFileFromR2(invoice.pdfKey).catch(() => {});
    }

    invoice.pdfUrl = uploaded.url;
    invoice.pdfKey = uploaded.key;
    await invoice.save();

    return res.status(200).json({
      success: true,
      pdfUrl: uploaded.url,
      pdfKey: uploaded.key,
      invoice: invoice.toJSON()
    });
  } catch (error) {
    console.error('Error uploading invoice PDF to Cloudflare R2:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to upload invoice PDF.'
    });
  }
};

/**
 * @desc    Update invoice status (Draft, Pending, Paid, Overdue, Cancelled)
 * @route   PATCH /api/invoices/:id/status
 */
export const updateInvoiceStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const { companyIds } = await resolveScopedCompanyId(req, req.body.companyId);

    const invoice = await Invoice.findOne(buildInvoiceLookupFilter(companyIds, id));
    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found.'
      });
    }

    if (status === 'Paid') {
      invoice.status = 'Paid';
      invoice.paidAmount = invoice.grossAmount;
      invoice.pendingAmount = 0;
      invoice.paymentMode = 'Marked Paid by Admin';
    } else if (status === 'Cancelled') {
      invoice.status = 'Cancelled';
      invoice.pendingAmount = 0;
      invoice.paymentMode = 'Cancelled by Admin';
    } else {
      invoice.status = status || 'Pending';
      invoice.pendingAmount = Math.max(0, Number(invoice.grossAmount || 0) - Number(invoice.paidAmount || 0));
      invoice.paymentMode = status === 'Draft' ? 'Draft - Not Issued' : 'Pending Client Settlement';
    }

    await invoice.save();

    return res.status(200).json({
      success: true,
      message: `Invoice ${invoice.invoiceNo} status updated.`,
      invoice: invoice.toJSON()
    });
  } catch (error) {
    console.error('Error updating invoice status:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update invoice status.'
    });
  }
};

/**
 * @desc    Record partial/full receipt & TDS for an invoice
 * @route   POST /api/invoices/:id/payment
 */
export const recordInvoicePayment = async (req, res) => {
  try {
    const { id } = req.params;
    const { companyIds } = await resolveScopedCompanyId(req, req.body.companyId);

    const invoice = await Invoice.findOne(buildInvoiceLookupFilter(companyIds, id));
    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found.'
      });
    }

    const receivedVal = parseFloat(req.body.receivedAmount) || 0;
    const tdsVal = parseFloat(req.body.tdsAmount) || 0;
    const totalSettled = receivedVal + tdsVal;

    if (receivedVal < 0 || tdsVal < 0 || totalSettled <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid positive Received or TDS amount.'
      });
    }

    const pendingDue = Number(invoice.pendingAmount || 0);
    if (totalSettled > pendingDue + 0.01) {
      return res.status(400).json({
        success: false,
        message: 'Received Amount + TDS Amount cannot exceed the remaining balance due.'
      });
    }

    const newPaid = Math.min(Number(invoice.grossAmount || 0), Number(invoice.paidAmount || 0) + totalSettled);
    const newPending = Math.max(0, Number(invoice.grossAmount || 0) - newPaid);
    const newStatus = newPending <= 0.01 ? 'Paid' : 'Partially Paid';

    const mode = req.body.paymentMode || 'NEFT / RTGS';
    const ref = String(req.body.paymentRef || '').trim();
    const bank = String(req.body.receiverBank || '').trim();
    const modeSummary = `${mode}${ref ? ` (Ref: ${ref})` : ''}${bank ? ` • ${bank}` : ''}`;

    invoice.paidAmount = Math.round(newPaid);
    invoice.receivedAmount = Math.round((Number(invoice.receivedAmount) || 0) + receivedVal);
    invoice.tdsAmount = Math.round((Number(invoice.tdsAmount) || 0) + tdsVal);
    invoice.pendingAmount = Math.round(newPending);
    invoice.status = newStatus;
    if (ref) invoice.paymentRef = ref;
    if (bank) invoice.receiverBank = bank;
    invoice.paymentMode = modeSummary;

    const history = Array.isArray(invoice.paymentHistory) ? [...invoice.paymentHistory] : [];
    history.unshift({
      id: `PAY-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      receivedAmount: receivedVal,
      tdsAmount: tdsVal,
      totalSettled,
      paymentMode: mode,
      paymentRef: ref,
      receiverBank: bank
    });
    invoice.paymentHistory = history;
    invoice.markModified('paymentHistory');

    await invoice.save();

    return res.status(200).json({
      success: true,
      message: `Payment recorded for ${invoice.invoiceNo}.`,
      invoice: invoice.toJSON()
    });
  } catch (error) {
    console.error('Error recording invoice payment:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to record payment.'
    });
  }
};

/**
 * @desc    Delete an invoice (and its R2 PDF/attachments)
 * @route   DELETE /api/invoices/:id
 */
export const deleteInvoice = async (req, res) => {
  try {
    const { id } = req.params;
    const { companyIds } = await resolveScopedCompanyId(req);

    const invoice = await Invoice.findOneAndDelete(buildInvoiceLookupFilter(companyIds, id));
    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found.'
      });
    }

    if (invoice.pdfKey) {
      deleteFileFromR2(invoice.pdfKey).catch(() => {});
    }
    if (Array.isArray(invoice.attachments)) {
      invoice.attachments.forEach((att) => {
        if (att?.key) deleteFileFromR2(att.key).catch(() => {});
      });
    }

    return res.status(200).json({
      success: true,
      message: `Invoice ${invoice.invoiceNo} deleted successfully.`
    });
  } catch (error) {
    console.error('Error deleting invoice:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete invoice.'
    });
  }
};
