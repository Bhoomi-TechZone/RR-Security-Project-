import authService from './authService';

const API_BASE_URL = import.meta.env.VITE_API_URL;

class AttendanceService {
  getHeaders(companyId) {
    const token = authService.getToken();
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'x-company-id': companyId,
    };
  }

  /**
   * Get attendance records from MongoDB
   */
  async getAttendanceRecords(companyId, params = {}) {
    const query = new URLSearchParams();
    if (params.date) query.append('date', params.date);
    if (params.month) query.append('month', params.month);
    if (params.year) query.append('year', params.year);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    if (params.clientName) query.append('clientName', params.clientName);
    if (params.companyName) query.append('companyName', params.companyName);
    if (params.site) query.append('site', params.site);
    if (params.department) query.append('department', params.department);
    if (params.status) query.append('status', params.status);
    if (params.search) query.append('search', params.search);
    if (params.employeeId) query.append('employeeId', params.employeeId);
    if (companyId) query.append('companyId', companyId);

    const res = await fetch(`${API_BASE_URL}/attendance?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch attendance records');
    }
    return data;
  }

  /**
   * Get distinct months that have attendance records
   */
  async getAttendanceMonths(companyId) {
    try {
      const res = await fetch(`${API_BASE_URL}/attendance/months?companyId=${companyId || ''}`, {
        method: 'GET',
        headers: this.getHeaders(companyId),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to fetch attendance months');
      }
      return data.months || [];
    } catch {
      return [];
    }
  }

  /**
   * Bulk import attendance records into MongoDB
   */
  async bulkImportAttendance(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/bulk-import`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        records: payload.records,
        defaultDate: payload.date || payload.defaultDate,
        month: payload.month,
        isMonthly: payload.isMonthly,
        year: payload.year,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to import attendance records');
    }
    return data;
  }

  /**
   * Save / update single attendance record
   */
  async saveAttendanceRecord(companyId, recordData) {
    const res = await fetch(`${API_BASE_URL}/attendance`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        ...recordData,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to save attendance record');
    }
    return data.record;
  }

  /**
   * Delete attendance record permanently from MongoDB
   */
  async deleteAttendanceRecord(companyId, recordId, options = {}) {
    const query = new URLSearchParams();
    if (companyId) query.append('companyId', companyId);
    if (options.month) query.append('month', options.month);
    if (options.employeeId) query.append('employeeId', options.employeeId);
    if (options.deleteAllMonth) query.append('deleteAllMonth', 'true');

    const qs = query.toString() ? `?${query.toString()}` : '';
    const res = await fetch(`${API_BASE_URL}/attendance/${recordId}${qs}`, {
      method: 'DELETE',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to delete attendance record');
    }
    return data;
  }


  /**
   * Get correction requests
   */
  async getCorrectionRequests(companyId, params = {}) {
    const query = new URLSearchParams();
    if (params.status) query.append('status', params.status);
    if (params.employeeId) query.append('employeeId', params.employeeId);
    if (companyId) query.append('companyId', companyId);

    const queryString = query.toString() ? `?${query.toString()}` : '';
    const res = await fetch(`${API_BASE_URL}/attendance/corrections${queryString}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch correction requests');
    }
    return data.corrections || [];
  }

  /**
   * Submit correction request
   */
  async submitCorrectionRequest(companyId, correctionData) {
    const res = await fetch(`${API_BASE_URL}/attendance/corrections`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        ...correctionData,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to submit correction request');
    }
    return data.correction;
  }

  /**
   * Review (approve / reject) correction request
   */
  async reviewCorrectionRequest(companyId, correctionId, action, rejectReason = '', adminRemarks = '') {
    const res = await fetch(`${API_BASE_URL}/attendance/corrections/${correctionId}`, {
      method: 'PUT',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        action,
        rejectReason,
        adminRemarks,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to review correction request');
    }
    return data;
  }

  /**
   * Monthly Attendance Dynamic APIs (Company Isolated)
   */
  async getMonthlyAttendanceContext(companyId, month) {
    const query = new URLSearchParams();
    if (month) query.append('month', month);
    if (companyId) query.append('companyId', companyId);
    const res = await fetch(`${API_BASE_URL}/attendance/monthly-context?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to load monthly attendance data');
    return data;
  }

  async saveMonthlyDayAttendance(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/monthly/day`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.message || 'Failed to save attendance details');
      err.code = data.code;
      err.availableBalance = data.availableBalance;
      throw err;
    }
    return data;
  }

  async replaceMonthlyStatus(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/monthly/replace`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to replace attendance status');
    return data;
  }

  async recalculateEmployeeMonth(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/monthly/recalculate`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to recalculate monthly attendance');
    return data;
  }

  async uploadMonthlyAttendanceExcel(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/monthly/bulk-upload`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to upload monthly attendance');
    return data;
  }

  /**
   * Manual Attendance Dynamic APIs (Company Isolated)
   */
  async getManualAttendanceContext(companyId, month) {
    const query = new URLSearchParams();
    if (month) query.append('month', month);
    if (companyId) query.append('companyId', companyId);
    const res = await fetch(`${API_BASE_URL}/attendance/manual-summary?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to load manual attendance data');
    return data;
  }

  async saveManualAttendanceSummary(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/manual-summary`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to save manual attendance');
    return data;
  }

  async deleteManualAttendanceSummary(companyId, employeeId, month) {
    const res = await fetch(
      `${API_BASE_URL}/attendance/manual-summary/${encodeURIComponent(employeeId)}?month=${encodeURIComponent(month)}&companyId=${companyId || ''}`,
      {
        method: 'DELETE',
        headers: this.getHeaders(companyId),
      }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to delete manual attendance');
    return data;
  }

  async bulkUploadManualAttendance(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/manual-summary/bulk-upload`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to bulk upload manual attendance');
    return data;
  }

  /**
   * Weekly Attendance Dynamic API (Company Isolated)
   */
  async getWeeklyAttendanceContext(companyId, startDate, endDate) {
    const query = new URLSearchParams();
    if (startDate) query.append('startDate', startDate);
    if (endDate) query.append('endDate', endDate);
    if (companyId) query.append('companyId', companyId);
    const res = await fetch(`${API_BASE_URL}/attendance/weekly-context?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to load weekly attendance data');
    return data;
  }

  /**
   * Daily Attendance Dynamic APIs (Company Isolated)
   */
  async getDailyAttendanceContext(companyId, date) {
    const query = new URLSearchParams();
    if (date) query.append('date', date);
    if (companyId) query.append('companyId', companyId);
    const res = await fetch(`${API_BASE_URL}/attendance/daily-context?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to load daily attendance data');
    return data;
  }

  async insertDailyPunch(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/daily/punch`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to insert attendance punch');
    return data;
  }

  async deleteDailyPunch(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/daily/punch`, {
      method: 'DELETE',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to delete attendance punch');
    return data;
  }

  async uploadDailyPunchesExcel(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/attendance/daily/bulk-upload`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to upload daily attendance punches');
    return data;
  }
}

export const attendanceService = new AttendanceService();
export default attendanceService;
