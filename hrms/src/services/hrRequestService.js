import authService from './authService';

const API_BASE_URL = import.meta.env.VITE_API_URL;

class HrRequestService {
  getHeaders(companyId) {
    const token = authService.getToken();
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token || ''}`,
      'x-company-id': companyId || ''
    };
  }

  async getSummary(companyId) {
    const query = new URLSearchParams();
    if (companyId) query.append('companyId', companyId);

    const res = await fetch(`${API_BASE_URL}/hr-requests/summary?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId)
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch HR requests summary');
    }
    return data.counts || {};
  }

  async getRequests(companyId, params = {}) {
    const query = new URLSearchParams();
    if (companyId) query.append('companyId', companyId);
    if (params.categoryId) query.append('categoryId', params.categoryId);

    const res = await fetch(`${API_BASE_URL}/hr-requests?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId)
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch HR requests');
    }
    return data.requests || [];
  }

  async createRequest(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/hr-requests`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        ...payload
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to submit HR request');
    }
    return data.request;
  }

  async actionRequest(companyId, id, payload) {
    const res = await fetch(`${API_BASE_URL}/hr-requests/${encodeURIComponent(id)}/action`, {
      method: 'PUT',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        ...payload
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to update HR request');
    }
    return data.request;
  }

  async deleteRequest(companyId, id, params = {}) {
    const query = new URLSearchParams();
    if (companyId) query.append('companyId', companyId);
    if (params.sourceModel) query.append('sourceModel', params.sourceModel);
    if (params.categoryId) query.append('categoryId', params.categoryId);

    const res = await fetch(`${API_BASE_URL}/hr-requests/${encodeURIComponent(id)}?${query.toString()}`, {
      method: 'DELETE',
      headers: this.getHeaders(companyId)
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to delete HR request');
    }
    return data;
  }
}

export const hrRequestService = new HrRequestService();
export default hrRequestService;
