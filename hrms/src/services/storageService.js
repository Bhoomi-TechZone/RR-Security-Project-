import authService from './authService';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api$/, '');

/**
 * Resolve any stored R2/file URL (relative `/api/storage/file/...`, raw key, or full URL)
 * to a directly loadable URL on the active backend origin or public R2 CDN.
 */
export const resolveFileUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const url = rawUrl.trim();
  if (!url || url === 'Choose File' || url === 'null' || url === 'undefined') return '';

  if (url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }

  // Handle full URLs — rewrite same-origin Vite dev `/api/storage/` links if pointing to frontend origin
  if (url.startsWith('http://') || url.startsWith('https://')) {
    if (typeof window !== 'undefined' && BACKEND_ORIGIN && BACKEND_ORIGIN !== window.location.origin) {
      const idx = url.indexOf('/api/storage/');
      if (idx !== -1 && url.startsWith(window.location.origin)) {
        return `${BACKEND_ORIGIN}${url.slice(idx)}`;
      }
    }
    return url;
  }

  if (url.startsWith('/api/')) {
    return BACKEND_ORIGIN ? `${BACKEND_ORIGIN}${url}` : url;
  }

  if (url.startsWith('api/')) {
    return BACKEND_ORIGIN ? `${BACKEND_ORIGIN}/${url}` : `/${url}`;
  }

  if (url.startsWith('/uploads/')) {
    return BACKEND_ORIGIN ? `${BACKEND_ORIGIN}${url}` : url;
  }

  // Fallback for raw R2 object keys like `companies/...` or `documents/...`
  if (/^(companies|documents|images|salaryslips|letters)\//i.test(url.replace(/^\/+/, ''))) {
    const cleanKey = url.replace(/^\/+/, '');
    return `${API_BASE_URL}/storage/file/${cleanKey}`;
  }

  return url;
};

export const storageService = {
  resolveFileUrl,
  /**
   * Upload a File object directly to Cloudflare R2 storage
   * @param {File} file - Native browser File instance
   * @param {string} folder - 'documents' | 'images' | 'salaryslips' | 'letters'
   * @param {string} companyId - Active company identifier
   * @returns {Promise<{ key: string, url: string, fileName: string, size: number, contentType: string }>}
   */
  async uploadFile(file, folder = 'documents', companyId = '') {
    try {
      const token = authService.getToken();
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', folder);
      if (companyId) formData.append('companyId', companyId);

      const response = await fetch(`${API_BASE_URL}/storage/upload`, {
        method: 'POST',
        headers: {
          'Authorization': token ? `Bearer ${token}` : '',
          'x-company-id': companyId || ''
        },
        body: formData
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to upload file');
      }

      return data.file;
    } catch (error) {
      console.error('storageService.uploadFile error:', error);
      throw error;
    }
  },

  /**
   * Upload Base64 Data URI directly to Cloudflare R2 storage
   * @param {string} base64Data - Raw or data: URI base64 string
   * @param {string} filename - Target filename e.g. 'avatar.png'
   * @param {string} folder - 'images' | 'documents' | 'salaryslips'
   * @param {string} companyId - Active company identifier
   * @returns {Promise<{ key: string, url: string, fileName: string, size: number, contentType: string }>}
   */
  async uploadBase64(base64Data, filename = 'file.png', folder = 'images', companyId = '') {
    try {
      const token = authService.getToken();
      const response = await fetch(`${API_BASE_URL}/storage/upload-base64`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : '',
          'x-company-id': companyId || ''
        },
        body: JSON.stringify({ base64Data, filename, folder, companyId })
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to upload file');
      }

      return data.file;
    } catch (error) {
      console.error('storageService.uploadBase64 error:', error);
      throw error;
    }
  },

  /**
   * Delete an object from Cloudflare R2 storage
   * @param {string} key - R2 object key
   */
  async deleteFile(key) {
    try {
      const token = authService.getToken();
      const cleanKey = String(key || '').replace(/^\/?api\/storage\/file\//, '').replace(/^\/+/, '');
      const encodedKey = cleanKey.split('/').map(encodeURIComponent).join('/');
      const response = await fetch(`${API_BASE_URL}/storage/file/${encodedKey}`, {
        method: 'DELETE',
        headers: {
          'Authorization': token ? `Bearer ${token}` : ''
        }
      });
      return await response.json();
    } catch (error) {
      console.error('storageService.deleteFile error:', error);
      throw error;
    }
  }
};

export default storageService;
