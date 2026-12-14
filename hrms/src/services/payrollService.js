import authService from './authService';

const API_BASE_URL = import.meta.env.VITE_API_URL;

class PayrollService {
  getHeaders(companyId) {
    const token = authService.getToken();
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token || ''}`,
      'x-company-id': companyId || '',
    };
  }

  /**
   * Get dynamic payroll records from MongoDB for a given month
   */
  async getPayrollRecords(companyId, month) {
    const res = await fetch(`${API_BASE_URL}/payroll?month=${month}&companyId=${companyId || ''}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch payroll records');
    }
    return data;
  }

  /**
   * Save / update employee salary structure in MongoDB
   */
  async saveSalaryStructure(companyId, structureData) {
    const res = await fetch(`${API_BASE_URL}/payroll/structure`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        ...structureData,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to save salary structure to database');
    }
    return data;
  }

  /**
   * Run / calculate and persist payroll in MongoDB (supports all or filtered batch processing)
   */
  async runPayroll(companyId, month, records = [], options = {}) {
    const res = await fetch(`${API_BASE_URL}/payroll/run`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        month,
        records,
        ...options,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to run payroll calculation');
    }
    return data;
  }

  /**
   * Approve payroll run in MongoDB
   */
  async approvePayroll(companyId, month, action = 'approve', remarks = '') {
    const res = await fetch(`${API_BASE_URL}/payroll/approve`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        month,
        action,
        remarks,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to approve payroll');
    }
    return data;
  }

  /**
   * Generate Salary Slips in MongoDB
   */
  async generateSalarySlips(companyId, month, options = {}) {
    const res = await fetch(`${API_BASE_URL}/payroll/generate-slips`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        month,
        ...options,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to generate salary slips');
    }
    return data;
  }

  /**
   * Get Salary Slips from MongoDB
   */
  async getSalarySlips(companyId, params = {}) {
    const query = new URLSearchParams();
    if (params.month) query.append('month', params.month);
    if (params.employeeId) query.append('employeeId', params.employeeId);
    if (params.search) query.append('search', params.search);
    if (companyId) query.append('companyId', companyId);

    const res = await fetch(`${API_BASE_URL}/payroll/salary-slips?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch salary slips');
    }
    return data.slips || [];
  }

  /**
   * Get Rate Revisions from MongoDB
   */
  async getRateRevisions(companyId) {
    const res = await fetch(`${API_BASE_URL}/payroll/rate-revisions?companyId=${companyId || ''}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch rate revisions');
    }
    return data.revisions || [];
  }

  /**
   * Save / Create Rate Revision in MongoDB
   */
  async saveRateRevision(companyId, revisionData) {
    const res = await fetch(`${API_BASE_URL}/payroll/rate-revisions`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        ...revisionData,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to save rate revision');
    }
    return data;
  }

  /**
   * Delete Rate Revision from MongoDB
   */
  async deleteRateRevision(companyId, id) {
    const res = await fetch(`${API_BASE_URL}/payroll/rate-revisions/${id}?companyId=${companyId || ''}`, {
      method: 'DELETE',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to delete rate revision');
    }
    return data;
  }

  /**
   * Get Arrears from MongoDB
   */
  async getArrears(companyId) {
    const res = await fetch(`${API_BASE_URL}/payroll/arrears?companyId=${companyId || ''}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch arrears');
    }
    return data.arrears || [];
  }

  /**
   * Save Arrear Record in MongoDB
   */
  async saveArrear(companyId, arrearData) {
    const res = await fetch(`${API_BASE_URL}/payroll/arrears`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({
        companyId,
        ...arrearData,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to save arrear record');
    }
    return data;
  }

  /**
   * Delete Arrear from MongoDB
   */
  async deleteArrear(companyId, id) {
    const res = await fetch(`${API_BASE_URL}/payroll/arrears/${id}?companyId=${companyId || ''}`, {
      method: 'DELETE',
      headers: this.getHeaders(companyId),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to delete arrear record');
    }
    return data;
  }

  /**
   * Get Payroll Periods ("New Month Create") from MongoDB scoped by companyId
   */
  async getPayrollPeriods(companyId, year) {
    const query = new URLSearchParams();
    if (companyId) query.append('companyId', companyId);
    if (year) query.append('year', year);

    const res = await fetch(`${API_BASE_URL}/payroll/periods?${query.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch payroll periods');
    }
    return data.periods || [];
  }

  async createPayrollPeriod(companyId, periodData) {
    const res = await fetch(`${API_BASE_URL}/payroll/periods`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...periodData }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to create payroll period');
    }
    return data.period;
  }

  async updatePayrollPeriod(companyId, id, periodData) {
    const res = await fetch(`${API_BASE_URL}/payroll/periods/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...periodData }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to update payroll period');
    }
    return data.period;
  }

  async togglePayrollPeriodStatus(companyId, idOrMonthCode, status) {
    const res = await fetch(`${API_BASE_URL}/payroll/periods/${encodeURIComponent(idOrMonthCode)}/status`, {
      method: 'PATCH',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...(status ? { status } : {}) }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to update period status');
    }
    return data.period;
  }

  async togglePayrollPeriodReporting(companyId, idOrMonthCode, reporting) {
    const res = await fetch(`${API_BASE_URL}/payroll/periods/${encodeURIComponent(idOrMonthCode)}/reporting`, {
      method: 'PATCH',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...(reporting !== undefined ? { reporting } : {}) }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to update reporting visibility');
    }
    return data.period;
  }

  async resetPayrollPeriod(companyId, idOrMonthCode, items = []) {
    const res = await fetch(`${API_BASE_URL}/payroll/periods/${encodeURIComponent(idOrMonthCode)}/reset`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, items }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to reset payroll period');
    }
    return data;
  }

  async deletePayrollPeriod(companyId, idOrMonthCode) {
    const res = await fetch(`${API_BASE_URL}/payroll/periods/${encodeURIComponent(idOrMonthCode)}?companyId=${companyId || ''}`, {
      method: 'DELETE',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to delete payroll period');
    }
    return data;
  }

  /**
   * Payroll Execution Logs ("Recent Payroll Runs")
   */
  async getPayrollExecutionLogs(companyId) {
    const res = await fetch(`${API_BASE_URL}/payroll/runs?companyId=${companyId || ''}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch payroll execution logs');
    }
    return data.runs || [];
  }

  async createPayrollExecutionLog(companyId, logData) {
    const res = await fetch(`${API_BASE_URL}/payroll/runs`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...logData }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to save payroll execution log');
    }
    return data.run;
  }

  /**
   * Salary Holds ("Hold Salary")
   */
  async getSalaryHolds(companyId) {
    const res = await fetch(`${API_BASE_URL}/payroll/holds?companyId=${companyId || ''}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to fetch salary holds');
    }
    return data.holds || [];
  }

  async createSalaryHold(companyId, holdData) {
    const res = await fetch(`${API_BASE_URL}/payroll/holds`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...holdData }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to save salary hold');
    }
    return data.hold;
  }

  async updateSalaryHold(companyId, id, holdData) {
    const res = await fetch(`${API_BASE_URL}/payroll/holds/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...holdData }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to update salary hold');
    }
    return data.hold;
  }

  async deleteSalaryHold(companyId, id) {
    const res = await fetch(`${API_BASE_URL}/payroll/holds/${encodeURIComponent(id)}?companyId=${companyId || ''}`, {
      method: 'DELETE',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to remove salary hold');
    }
    return data;
  }

  /**
   * Bonus & Gratuity Batches
   */
  async getBonusBatches(companyId) {
    const res = await fetch(`${API_BASE_URL}/payroll/bonus-batches?companyId=${companyId || ''}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to fetch bonus batches');
    return data.batches || [];
  }

  async saveBonusBatch(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/payroll/bonus-batches`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to save bonus batch');
    return data.batch;
  }

  async generateGratuitySummary(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/payroll/gratuity-summary`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to generate gratuity summary');
    return data;
  }

  async getGratuityBatches(companyId, monthCode = '') {
    const q = monthCode ? `&monthCode=${encodeURIComponent(monthCode)}` : '';
    const res = await fetch(`${API_BASE_URL}/payroll/gratuity-batches?companyId=${companyId || ''}${q}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to fetch gratuity batches');
    return data.batches || [];
  }

  async saveGratuityBatch(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/payroll/gratuity-batches`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to save gratuity batch');
    return data;
  }

  async deleteGratuityBatch(companyId, batchId) {
    const res = await fetch(
      `${API_BASE_URL}/payroll/gratuity-batches/${encodeURIComponent(batchId)}?companyId=${companyId || ''}`,
      {
        method: 'DELETE',
        headers: this.getHeaders(companyId),
      }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to delete gratuity batch');
    return data;
  }

  /**
   * Recalculation Quota Status & Trigger (100% Backend + Company Isolated)
   */
  async getRecalculationStatus(companyId) {
    const res = await fetch(`${API_BASE_URL}/payroll/recalculate/status?companyId=${companyId || ''}`, {
      method: 'GET',
      headers: this.getHeaders(companyId),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to fetch recalculation status');
    return data;
  }

  async recalculateAttendancePayroll(companyId, payload) {
    const res = await fetch(`${API_BASE_URL}/payroll/recalculate`, {
      method: 'POST',
      headers: this.getHeaders(companyId),
      body: JSON.stringify({ companyId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to recalculate attendance and payroll');
    return data;
  }
}

export const payrollService = new PayrollService();
export default payrollService;
