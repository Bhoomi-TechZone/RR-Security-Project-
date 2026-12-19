import authService from './authService';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

export const invoiceService = {
  async getInvoices(companyId, params = {}) {
    const token = authService.getToken();
    const qs = new URLSearchParams();
    if (companyId) qs.append('companyId', companyId);
    if (params.clientId) qs.append('clientId', params.clientId);
    if (params.status) qs.append('status', params.status);
    if (params.search) qs.append('search', params.search);

    const response = await fetch(`${API_BASE_URL}/invoices?${qs.toString()}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token || ''}`,
        'x-company-id': companyId || ''
      }
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to fetch invoices');
    }
    return data.invoices || [];
  },

  async getNextInvoiceNumber(companyId) {
    const token = authService.getToken();
    const response = await fetch(
      `${API_BASE_URL}/invoices/next-number?companyId=${encodeURIComponent(companyId || '')}`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token || ''}`,
          'x-company-id': companyId || ''
        }
      }
    );
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to fetch next invoice number');
    }
    return data.invoiceNo;
  },

  async createInvoice(companyId, payload) {
    const token = authService.getToken();
    const response = await fetch(`${API_BASE_URL}/invoices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token || ''}`,
        'x-company-id': companyId || ''
      },
      body: JSON.stringify({ ...payload, companyId })
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to create invoice');
    }
    return data.invoice;
  },

  async updateInvoice(companyId, id, payload) {
    const token = authService.getToken();
    const response = await fetch(`${API_BASE_URL}/invoices/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token || ''}`,
        'x-company-id': companyId || ''
      },
      body: JSON.stringify({ ...payload, companyId })
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to update invoice');
    }
    return data.invoice;
  },

  async updateStatus(companyId, id, status) {
    const token = authService.getToken();
    const response = await fetch(`${API_BASE_URL}/invoices/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token || ''}`,
        'x-company-id': companyId || ''
      },
      body: JSON.stringify({ status, companyId })
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to update invoice status');
    }
    return data.invoice;
  },

  async recordPayment(companyId, id, paymentData) {
    const token = authService.getToken();
    const response = await fetch(`${API_BASE_URL}/invoices/${encodeURIComponent(id)}/payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token || ''}`,
        'x-company-id': companyId || ''
      },
      body: JSON.stringify({ ...paymentData, companyId })
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to record payment');
    }
    return data.invoice;
  },

  async uploadInvoicePdf(companyId, id, pdfBlobOrFile, fileName = 'Tax_Invoice.pdf') {
    const token = authService.getToken();
    const formData = new FormData();
    const file = pdfBlobOrFile instanceof File
      ? pdfBlobOrFile
      : new File([pdfBlobOrFile], fileName, { type: 'application/pdf' });
    formData.append('file', file);
    if (companyId) formData.append('companyId', companyId);

    const response = await fetch(`${API_BASE_URL}/invoices/${encodeURIComponent(id)}/pdf`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token || ''}`,
        'x-company-id': companyId || ''
      },
      body: formData
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to store invoice PDF');
    }
    return data;
  },

  async deleteInvoice(companyId, id) {
    const token = authService.getToken();
    const response = await fetch(
      `${API_BASE_URL}/invoices/${encodeURIComponent(id)}?companyId=${encodeURIComponent(companyId || '')}`,
      {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token || ''}`,
          'x-company-id': companyId || ''
        }
      }
    );

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to delete invoice');
    }
    return data;
  }
};

export default invoiceService;
