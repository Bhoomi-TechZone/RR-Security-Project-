import { PayrollPeriod } from '../models/payrollModel.js';

const normalizeYmd = (val) => {
  if (!val) return '';
  const str = String(val).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
};

const normalizeYm = (val) => {
  if (!val) return '';
  const str = String(val).trim();
  if (/^\d{4}-\d{2}/.test(str)) return str.slice(0, 7);
  return '';
};

const getCalendarDaysInMonth = (monthStr) => {
  if (!monthStr || !monthStr.includes('-')) return 30;
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

/**
 * Find any Closed PayrollPeriod for companyId matching a date, month, or date range.
 * Respects custom date ranges (e.g., 16-Jan to 15-Feb) as well as standard monthCode matches.
 */
export const findClosedPeriod = async ({ companyId, date, month, startDate, endDate }) => {
  if (!companyId) return null;

  const closedPeriods = await PayrollPeriod.find({
    companyId,
    status: 'Closed',
    isDeleted: { $ne: true },
  }).lean();

  if (!closedPeriods || closedPeriods.length === 0) return null;

  const targetDate = normalizeYmd(date);
  const targetStart = normalizeYmd(startDate) || targetDate;
  const targetEnd = normalizeYmd(endDate) || targetDate;
  const targetMonth = normalizeYm(month) || normalizeYm(targetDate) || normalizeYm(targetStart);

  for (const p of closedPeriods) {
    // 1. Check custom/explicit date range overlap
    if (p.startDate && p.endDate) {
      if (targetStart && targetEnd) {
        if (targetStart <= p.endDate && targetEnd >= p.startDate) {
          return p;
        }
      } else if (targetDate && targetDate >= p.startDate && targetDate <= p.endDate) {
        return p;
      }
    }
    // 2. Fallback monthCode match if range not passed
    if (targetMonth && p.monthCode === targetMonth && !targetDate && !targetStart) {
      return p;
    }
  }

  return null;
};

/**
 * Resolve Period configuration for a given company & month ("YYYY-MM").
 * Used by Payroll calculation, Salary Slips, Reporting visibility & Provisional status.
 */
export const getPeriodConfigForMonth = async (companyId, month) => {
  const calendarDays = getCalendarDaysInMonth(month);
  const defaultStart = `${month}-01`;
  const defaultEnd = `${month}-${String(calendarDays).padStart(2, '0')}`;

  if (!companyId || !month) {
    return {
      period: null,
      totalDaysInMonth: calendarDays,
      startDate: defaultStart,
      endDate: defaultEnd,
      status: 'Open',
      isClosed: false,
      reporting: false,
      isProvisional: true,
    };
  }

  const period = await PayrollPeriod.findOne({
    companyId,
    monthCode: month,
    isDeleted: { $ne: true },
  }).lean();

  if (!period) {
    return {
      period: null,
      totalDaysInMonth: calendarDays,
      startDate: defaultStart,
      endDate: defaultEnd,
      status: 'Open',
      isClosed: false,
      reporting: false,
      isProvisional: true,
    };
  }

  const isClosed = period.status === 'Closed';
  return {
    period,
    totalDaysInMonth: Number(period.days) || calendarDays,
    startDate: period.startDate || defaultStart,
    endDate: period.endDate || defaultEnd,
    status: period.status || 'Open',
    isClosed,
    reporting: Boolean(period.reporting),
    isProvisional: !isClosed,
  };
};

/**
 * Guard helper: returns true and sends a 400 error if the target period is Closed.
 */
export const rejectIfPeriodClosed = async ({ companyId, date, month, startDate, endDate }, res, actionDesc = 'modify records') => {
  const closed = await findClosedPeriod({ companyId, date, month, startDate, endDate });
  if (!closed) return false;

  res.status(400).json({
    success: false,
    code: 'PERIOD_CLOSED',
    periodLabel: closed.label,
    message: `Payroll period ${closed.label} is Closed. Cannot ${actionDesc}. Open the period under Payroll > Periods first.`,
  });
  return true;
};

export default {
  findClosedPeriod,
  getPeriodConfigForMonth,
  rejectIfPeriodClosed,
};
