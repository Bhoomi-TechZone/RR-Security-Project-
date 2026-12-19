import mongoose from 'mongoose';
import Employee from '../models/employeeModel.js';
import Company from '../models/companyModel.js';
import { sendEmployeeWelcomeEmail } from '../services/emailService.js';
import { resolveClient, buildAssignedEmployeeFilter } from './clientPortalController.js';
import { uploadBase64ToR2 } from '../services/r2StorageService.js';

const isBase64DataUri = (val) =>
  typeof val === 'string' && /^data:[^;]+;base64,/i.test(val.trim());

/**
 * Filter employee documents & licenses so employees only receive entries explicitly marked visible (isHidden === false).
 */
const filterVisibleDocumentsForEmployee = (docData = {}) => {
  const visibleDocumentList = Array.isArray(docData.documentList)
    ? docData.documentList.filter((d) => d && d.isHidden === false)
    : [];

  const visibleLicenseList = Array.isArray(docData.licenseList)
    ? docData.licenseList.filter((l) => l && l.isHidden === false)
    : [];

  const visibleDocumentsMap = {};
  if (docData.documents && typeof docData.documents === 'object' && !Array.isArray(docData.documents)) {
    for (const [key, val] of Object.entries(docData.documents)) {
      if (val && typeof val === 'object' && val.isHidden === false) {
        visibleDocumentsMap[key] = val;
      }
    }
  }

  const hasVisibleLicenseFile = visibleLicenseList.some((l) => l.photo || l.file) ||
    visibleDocumentsMap?.drivingLicense?.isHidden === false;

  return {
    documents: visibleDocumentsMap,
    documentList: visibleDocumentList,
    licenseList: visibleLicenseList,
    drivingLicenseCopy: hasVisibleLicenseFile ? (docData.drivingLicenseCopy || '') : ''
  };
};

/**
 * Automatically upload any raw base64 data URI strings on employee media/document
 * payloads to Cloudflare R2 so MongoDB always stores R2 object URLs instead of blobs.
 */
const ensureR2MediaForPayload = async (body, companyId = '', empHint = 'employee') => {
  if (!body || typeof body !== 'object') return;
  const safeEmp = String(empHint || 'employee').replace(/[^a-zA-Z0-9_-]/g, '_');

  const toR2Url = async (val, filename, folder = 'documents') => {
    if (!isBase64DataUri(val)) return val;
    const uploaded = await uploadBase64ToR2(val.trim(), filename, folder, companyId || 'default');
    return uploaded?.url || val;
  };

  if (body.employeePhoto !== undefined || body.photo !== undefined) {
    let nextPhoto = body.employeePhoto !== undefined ? body.employeePhoto : body.photo;
    if (isBase64DataUri(nextPhoto)) {
      nextPhoto = await toR2Url(nextPhoto, `${safeEmp}_photo.jpg`, 'images');
    }
    const cleanPhoto = nextPhoto || '';
    body.employeePhoto = cleanPhoto;
    body.photo = cleanPhoto;
  }

  if (isBase64DataUri(body.drivingLicenseCopy)) {
    body.drivingLicenseCopy = await toR2Url(body.drivingLicenseCopy, `${safeEmp}_driving_license.jpg`, 'documents');
  }

  if (Array.isArray(body.licenseList)) {
    for (let i = 0; i < body.licenseList.length; i++) {
      const lic = body.licenseList[i];
      if (!lic || typeof lic !== 'object') continue;
      const src = lic.photo || lic.file;
      if (isBase64DataUri(src)) {
        const url = await toR2Url(src, `${safeEmp}_license_${i}.jpg`, 'documents');
        lic.photo = url;
        lic.file = url;
      }
    }
  }

  if (Array.isArray(body.documentList)) {
    for (let i = 0; i < body.documentList.length; i++) {
      const doc = body.documentList[i];
      if (!doc || typeof doc !== 'object') continue;
      const src = doc.photo || doc.file;
      if (isBase64DataUri(src)) {
        const nameHint = doc.fileName || `${safeEmp}_${doc.name || 'document'}_${i}.png`;
        const url = await toR2Url(src, nameHint, 'documents');
        doc.photo = url;
        doc.file = url;
      }
    }
  }

  if (Array.isArray(body.familyMembers)) {
    for (let i = 0; i < body.familyMembers.length; i++) {
      const fam = body.familyMembers[i];
      if (fam && isBase64DataUri(fam.aadhaarPhoto)) {
        fam.aadhaarPhoto = await toR2Url(fam.aadhaarPhoto, `${safeEmp}_family_aadhaar_${i}.jpg`, 'documents');
      }
    }
  }

  if (body.documents && typeof body.documents === 'object' && !Array.isArray(body.documents)) {
    for (const [key, docVal] of Object.entries(body.documents)) {
      if (!docVal || typeof docVal !== 'object') continue;
      for (const field of ['file', 'photo', 'photoFront', 'photoBack']) {
        if (isBase64DataUri(docVal[field])) {
          docVal[field] = await toR2Url(docVal[field], `${safeEmp}_${key}_${field}.jpg`, 'documents');
        }
      }
    }
  }
};

// High-performance in-memory cache for employee listings (30-second TTL)
const employeesCache = new Map();
const EMPLOYEES_CACHE_TTL = 30000;

export const invalidateEmployeesCache = (companyId) => {
  if (companyId) {
    for (const key of employeesCache.keys()) {
      if (key.includes(companyId)) employeesCache.delete(key);
    }
  } else {
    employeesCache.clear();
  }
};

/**
 * Normalizes and formats an employee ID according to the company's employeeCodeSeries rules
 * e.g. "RR005", "5", "RR 5", "RR_005", "rr005" -> "RR-005"
 */
export const formatEmployeeIdBySeries = (rawId, companySeries = {}, fallbackPrefix = 'RR') => {
  if (!rawId || String(rawId).trim().toLowerCase() === 'auto-generate') {
    return '';
  }

  const prefix = (companySeries?.prefix || fallbackPrefix || 'RR').trim().toUpperCase();
  const separator = companySeries?.separator !== undefined ? companySeries.separator : '-';
  const padding = Number(companySeries?.padding) || 3;
  const yearFormat = companySeries?.yearFormat;
  const monthFormat = companySeries?.monthFormat;

  const str = String(rawId).trim();

  // Pattern 1: Pure digits e.g. "5", "05", "005"
  if (/^\d+$/.test(str)) {
    const numPadded = str.padStart(padding, '0');
    const parts = [prefix];
    if (yearFormat === 'YYYY') parts.push(String(new Date().getFullYear()));
    else if (yearFormat === 'YY') parts.push(String(new Date().getFullYear()).slice(-2));
    if (monthFormat === 'MM') parts.push(String(new Date().getMonth() + 1).padStart(2, '0'));
    parts.push(numPadded);
    return parts.join(separator);
  }

  // Pattern 2: Prefix + optional separator(s)/spaces + digits e.g. "RR005", "RR-005", "RR 5", "rr006"
  const match = str.match(/^([A-Za-z]+)?[-_/\s]*(\d+)$/);
  if (match) {
    const matchedPrefix = match[1] ? match[1].toUpperCase() : prefix;
    const matchedDigits = match[2];
    const numPadded = matchedDigits.padStart(padding, '0');
    const finalPrefix = (matchedPrefix === prefix || matchedPrefix === 'EMP' || matchedPrefix === 'RR') ? prefix : matchedPrefix;

    const parts = [finalPrefix];
    if (yearFormat === 'YYYY') parts.push(String(new Date().getFullYear()));
    else if (yearFormat === 'YY') parts.push(String(new Date().getFullYear()).slice(-2));
    if (monthFormat === 'MM') parts.push(String(new Date().getMonth() + 1).padStart(2, '0'));
    parts.push(numPadded);
    return parts.join(separator);
  }

  return str;
};

/**
 * @desc    Get all employees for the active company profile
 * @route   GET /api/employees
 * @access  Private
 */
export const getEmployees = async (req, res) => {
  try {
    if (req.user && req.user.role === 'client') {
      const client = await resolveClient(req);
      if (!client) {
        return res.status(200).json({ success: true, count: 0, employees: [] });
      }
      const filter = buildAssignedEmployeeFilter(client);
      const employees = await Employee.find(filter)
        .select('-documents -documentList -drivingLicenseCopy')
        .sort({ createdAt: -1 })
        .lean();
      return res.status(200).json({
        success: true,
        count: employees.length,
        employees: employees.map(e => ({
          ...e,
          id: e.employeeId || e._id?.toString(),
          photo: e.employeePhoto || e.photo || '',
          employeePhoto: e.employeePhoto || e.photo || '',
          companyName: e.companyName || e.clientName || '',
          clientName: e.clientName || e.companyName || '',
          siteLocation: e.siteLocation || e.site || '',
          site: e.siteLocation || e.site || '',
          contact: e.contact || e.mobile || '',
          mobile: e.mobile || e.contact || '',
          enablePortalAccess: e.enablePortalAccess !== false && e.enablePortalAccess !== 'false',
        }))
      });
    }

    const adminEmail = req.user.email.toLowerCase();
    const companyId = req.headers['x-company-id'] || req.query.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: 'Company ID is required to fetch isolated employees.'
      });
    }

    const clientIdFilter = req.query.clientId || 'all';
    const pageParam = req.query.page ? parseInt(req.query.page, 10) : null;
    const limitParam = req.query.limit ? parseInt(req.query.limit, 10) : (pageParam ? 10 : null);
    const searchParam = (req.query.search || req.query.q || '').trim();
    const locationParam = req.query.location || 'all';
    const departmentParam = req.query.department || 'all';
    const designationParam = req.query.designation || 'all';
    const statusParam = req.query.status || 'all';
    const sortByParam = req.query.sortBy || 'none';
    const sortOrderParam = req.query.sortOrder || 'asc';
    const isMinimal = req.query.minimal === 'true';

    // Disable in-memory cache for parameterized paginated or filtered requests to ensure live accuracy
    const hasDynamicParams = pageParam || searchParam || locationParam !== 'all' || departmentParam !== 'all' || designationParam !== 'all' || statusParam !== 'all' || sortByParam !== 'none' || isMinimal;
    const cacheKey = `${adminEmail}_${companyId}_${clientIdFilter}`;
    if (!hasDynamicParams) {
      const cached = employeesCache.get(cacheKey);
      if (cached && (Date.now() - cached.timestamp < EMPLOYEES_CACHE_TTL)) {
        res.set({
          'Cache-Control': 'public, max-age=15',
          'X-Cache': 'HIT'
        });
        return res.status(200).json(cached.payload);
      }
    }

    let companyIds = [companyId];
    let comp = null;
    try {
      comp = await Company.findOne({
        adminEmail,
        $or: [
          { companyId },
          { _id: mongoose.Types.ObjectId.isValid(companyId) ? companyId : null }
        ]
      }).select('companyId employeeCodeSeries code').lean();
      if (comp) {
        companyIds = Array.from(new Set([comp.companyId, comp._id?.toString(), companyId])).filter(Boolean);
      }
    } catch {}

    const companySeries = comp?.employeeCodeSeries;
    const companyPrefix = (companySeries?.prefix || comp?.code || 'RR').trim().toUpperCase();

    const filter = {
      companyId: { $in: companyIds },
      adminEmail
    };

    if (clientIdFilter && clientIdFilter !== 'all') {
      filter.$or = [
        { clientId: clientIdFilter },
        { companyId: clientIdFilter },
        { clientName: clientIdFilter }
      ];
    }

    // Server-side search filter across name, codes, contact, email
    if (searchParam) {
      const searchRegex = new RegExp(searchParam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const searchOr = [
        { name: searchRegex },
        { employeeId: searchRegex },
        { employeeCode: searchRegex },
        { mobile: searchRegex },
        { contact: searchRegex },
        { email: searchRegex }
      ];
      if (filter.$or) {
        filter.$and = filter.$and || [];
        filter.$and.push({ $or: searchOr });
      } else {
        filter.$or = searchOr;
      }
    }

    // Location / Site filter
    if (locationParam && locationParam !== 'all') {
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { siteLocation: locationParam },
          { site: locationParam },
          { location: locationParam },
          { workLocation: locationParam }
        ]
      });
    }

    // Department filter
    if (departmentParam && departmentParam !== 'all') {
      filter.department = departmentParam;
    }

    // Designation filter
    if (designationParam && designationParam !== 'all') {
      filter.designation = designationParam;
    }

    // Status filter (Active / Inactive)
    if (statusParam && statusParam !== 'all') {
      const statusRegex = new RegExp(`^${statusParam}$`, 'i');
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { status: statusRegex },
          { employeeStatus: statusRegex }
        ]
      });
    }

    // Server-side dynamic sorting
    let sortObj = { createdAt: -1 };
    const sortDir = sortOrderParam === 'desc' ? -1 : 1;
    if (sortByParam === 'name') {
      sortObj = { name: sortDir };
    } else if (sortByParam === 'code') {
      sortObj = { employeeCode: sortDir, employeeId: sortDir };
    } else if (sortByParam === 'doj') {
      sortObj = { joiningDate: sortDir };
    }

    // Table-only Projection: Select strictly the fields needed for table view
    let selectFields = '_id employeeId employeeCode name mobile contact email designation department clientName clientId siteLocation site joiningDate status employeeStatus enablePortalAccess photo employeePhoto createdAt savedPassword';
    if (isMinimal) {
      selectFields = '_id employeeId employeeCode name';
    }

    // Total matching records count for accurate pagination metadata
    const totalCount = await Employee.countDocuments(filter);

    let query = Employee.find(filter)
      .select(selectFields)
      .sort(sortObj);

    // Apply database-level pagination skip & limit
    if (pageParam && limitParam) {
      const skipCount = Math.max(0, (pageParam - 1) * limitParam);
      query = query.skip(skipCount).limit(limitParam);
    }

    const employees = await query.lean();

    // Normalize employeeId formatting in memory and sync non-blocking to DB
    const normalizedEmployees = employees.map((emp) => {
      const doc = {
        ...emp,
        id: emp.employeeId || emp._id?.toString(),
        photo: emp.employeePhoto || emp.photo || '',
        employeePhoto: emp.employeePhoto || emp.photo || '',
        companyName: emp.companyName || emp.clientName || '',
        clientName: emp.clientName || emp.companyName || '',
        siteLocation: emp.siteLocation || emp.site || '',
        site: emp.siteLocation || emp.site || '',
        contact: emp.contact || emp.mobile || '',
        mobile: emp.mobile || emp.contact || '',
        enablePortalAccess: emp.enablePortalAccess !== false && emp.enablePortalAccess !== 'false',
        password: emp.savedPassword || '',
        savedPassword: emp.savedPassword || '',
      };
      const currentId = doc.employeeId || doc.employeeCode || '';
      if (currentId) {
        const formatted = formatEmployeeIdBySeries(currentId, companySeries, companyPrefix);
        if (formatted && formatted !== currentId) {
          doc.employeeId = formatted;
          doc.employeeCode = formatted;
          Employee.updateOne(
            { _id: emp._id },
            { $set: { employeeId: formatted, employeeCode: formatted } }
          ).catch(() => {});
        }
      }
      return doc;
    });

    const payload = {
      success: true,
      count: totalCount,
      employees: normalizedEmployees,
      ...(pageParam && limitParam ? {
        pagination: {
          total: totalCount,
          page: pageParam,
          limit: limitParam,
          totalPages: Math.ceil(totalCount / limitParam) || 1
        }
      } : {})
    };

    if (!hasDynamicParams) {
      employeesCache.set(cacheKey, { timestamp: Date.now(), payload });
    }

    res.set({
      'Cache-Control': 'public, max-age=5',
      'X-Cache': hasDynamicParams ? 'BYPASS' : 'MISS'
    });

    return res.status(200).json(payload);
  } catch (error) {
    console.error('Error fetching employees:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve employees.'
    });
  }
};

export const sanitizeSalaryRevisions = (revisions) => {
  if (!Array.isArray(revisions)) return [];
  return revisions.map((r) => {
    if (!r || typeof r !== 'object') return null;
    return {
      id: r.id || String(r._id || Date.now()),
      effectiveFrom: r.effectiveFrom || r.salaryEffectiveFrom || '',
      salaryEffectiveFrom: r.salaryEffectiveFrom || r.effectiveFrom || '',
      grossSalary: Number(r.grossSalary || r.totalSalary || 0),
      basic: Number(r.basic || 0),
      vda: Number(r.vda || 0),
      hra: Number(r.hra || 0),
      conveyance: Number(r.conveyance || 0),
      specialAllowance: Number(r.specialAllowance || 0),
      otherAllowance: Number(r.otherAllowance || 0),
      netSalary: Number(r.netSalary || 0),
      ctc: Number(r.ctc || r.totalCtc || 0),
      totalCtc: Number(r.totalCtc || r.ctc || 0),
      employerContributions: r.employerContributions || {},
      customEarnings: r.customEarnings || {},
      deductions: r.deductions || {},
      isIncrement: Boolean(r.isIncrement)
    };
  }).filter(Boolean);
};

const EMPLOYEE_SECTION_PROJECTIONS = {
  summary: '_id employeeId employeeCode name firstName middleName lastName photo employeePhoto gender dob contact mobile email alternateMobile emergencyMobile fatherHusbandName fatherHusbandRelation maritalStatus marriageDate marriedDate spouseName bloodGroup religion nationality department designation siteLocation site clientName clientId companyName companyId employeeType employeeStatus status joiningDate confirmationDate noticePeriod reportingSupervisor reportingManager businessUnit grade shift attendanceMethod biometricCode createdAt',
  basic: '_id employeeId employeeCode name firstName middleName lastName photo employeePhoto gender dob contact mobile email alternateMobile emergencyMobile fatherHusbandName fatherHusbandRelation maritalStatus marriageDate marriedDate spouseName bloodGroup religion nationality biometricCode',
  employment: '_id employeeId employeeCode name department designation siteLocation site clientName clientId companyName companyId employeeType employeeStatus status joiningDate confirmationDate noticePeriod reportingSupervisor reportingManager businessUnit grade shift attendanceMethod dutyPost joiningLocation previousExperience language qualification technicalQualification exitDate exitReason exitDateReason attendanceMethods allowMobileAppLogin attendanceHolidayOfficeOff autoPunchOutLocationOff',
  salary: '_id employeeId employeeCode name salaryType salaryStructureType grossSalary basic vda hra conveyance otherAllowance specialAllowance minimumWageCategory overtimeRate bonus gratuity salaryEffectiveFrom pan aadhaar uan pfNo esicNo dispensaryNo pfApplicable esiApplicable ptApplicable lwfApplicable tdsApplicable netSalary totalSalary ctc totalCtc isIncrement salaryRevisions customEarnings deductions employerContributions doNotDeductEsi deductEsi deductEsiAboveCeiling doNotDeductPf deductPf doNotDeductPension deductPfAboveCeilingEmployee deductPfAboveCeilingEmployer deductPfOnGrossSalary deductPfExtraContribution minPfDeduction doNotDeductPt deductPt ptNo ptTaxState doNotDeductTds deductTds metroCityResident doNotDeductLwf deductLwf lwfTaxState lwfNo',
  bank: '_id employeeId employeeCode name bankName branchName accountNumber ifsc accountHolder paymentMode',
  address: '_id employeeId employeeCode name presentAddress permanentAddress sameAsPresentAddress',
  family: '_id employeeId employeeCode name familyMembers familyMemberName relation dobAge address nomineeYesNo nomineeSharePercent residentWith residingWith',
  documents: '_id employeeId employeeCode name documents documentList drivingLicenseCopy licenseList licenseType drivingLicenseType drivingLicenseNo dlExpiryDate armedLicenseNo alExpiryDate',
  assets: '_id employeeId employeeCode name assets assetList',
  letters: '_id employeeId employeeCode name letters letterInbox',
  login: '_id employeeId employeeCode name enablePortalAccess savedPassword allowMobileAppLogin sendMobileLogin sendWebLogin role',
  additional: '_id employeeId employeeCode name notes otherInfo1 otherInfo2 otherInfo3 otherInfo4 otherInfo5 otherInfo6 otherInfo7 otherInfo8 otherInfo9 otherInfo10 additionalInfo remarks',
  activity: '_id employeeId employeeCode name activityLogs',
};

/**
 * @desc    Get a single employee by ID (supports section-wise projection & lean queries)
 * @route   GET /api/employees/:id
 * @access  Private
 */
export const getEmployeeById = async (req, res) => {
  try {
    const { id } = req.params;
    const section = (req.query.section || '').trim().toLowerCase();
    const includeDocuments = req.query.includeDocuments === 'true';

    if (req.user && req.user.role === 'client') {
      const client = await resolveClient(req);
      if (!client) {
        return res.status(404).json({ success: false, message: 'Employee not found.' });
      }
      const clientFilter = buildAssignedEmployeeFilter(client);
      const query = {
        $and: [
          clientFilter,
          mongoose.Types.ObjectId.isValid(id) ? { $or: [{ _id: id }, { employeeId: id }] } : { employeeId: id }
        ]
      };
      let q = Employee.findOne(query);
      if (section && EMPLOYEE_SECTION_PROJECTIONS[section]) {
        q = q.select(EMPLOYEE_SECTION_PROJECTIONS[section]);
      } else if (!includeDocuments) {
        q = q.select('-documents -documentList -drivingLicenseCopy');
      }
      const employee = await q.lean();
      if (!employee) {
        return res.status(404).json({ success: false, message: 'Employee not found or not assigned to your account.' });
      }
      const formattedEmp = {
        ...employee,
        id: employee.employeeId || employee._id.toString(),
        photo: employee.employeePhoto || employee.photo || '',
        employeePhoto: employee.employeePhoto || employee.photo || '',
        companyName: employee.companyName || employee.clientName || '',
        clientName: employee.clientName || employee.companyName || '',
        siteLocation: employee.siteLocation || employee.site || '',
        site: employee.siteLocation || employee.site || '',
        contact: employee.contact || employee.mobile || '',
        mobile: employee.mobile || employee.contact || '',
        enablePortalAccess: employee.enablePortalAccess !== false && employee.enablePortalAccess !== 'false',
        password: employee.savedPassword || '',
        savedPassword: employee.savedPassword || '',
      };
      return res.status(200).json({ success: true, section: section || 'all', employee: formattedEmp });
    }

    const adminEmail = req.user?.email?.toLowerCase();
    const cleanId = String(id || '').trim();
    const isMongoId = mongoose.Types.ObjectId.isValid(cleanId);

    // Employees may only view their own profile and only non-hidden documents
    if (req.user && req.user.role === 'employee') {
      const userObjId = String(req.user._id || '');
      const userEmpId = String(req.user.employeeId || req.user.id || '').trim().toLowerCase();
      if (cleanId !== 'me') {
        const matchesSelf =
          cleanId === userObjId ||
          (userEmpId && cleanId.toLowerCase() === userEmpId);
        if (!matchesSelf) {
          return res.status(403).json({
            success: false,
            message: 'Access denied. You can only view your own employee record.'
          });
        }
      }

      let empQ = Employee.findById(req.user._id);
      if (section && EMPLOYEE_SECTION_PROJECTIONS[section]) {
        empQ = empQ.select(EMPLOYEE_SECTION_PROJECTIONS[section]);
      } else if (!includeDocuments) {
        empQ = empQ.select('-documents -documentList -drivingLicenseCopy');
      }
      const selfEmp = await empQ.lean();
      if (!selfEmp) {
        return res.status(404).json({ success: false, message: 'Employee not found.' });
      }
      if (section === 'documents' || includeDocuments) {
        const filteredDocs = filterVisibleDocumentsForEmployee(selfEmp);
        selfEmp.documents = filteredDocs.documents;
        selfEmp.documentList = filteredDocs.documentList;
        selfEmp.licenseList = filteredDocs.licenseList;
        selfEmp.drivingLicenseCopy = filteredDocs.drivingLicenseCopy;
      }
      const formattedSelf = {
        ...selfEmp,
        id: selfEmp.employeeId || selfEmp._id.toString(),
        photo: selfEmp.employeePhoto || selfEmp.photo || '',
        employeePhoto: selfEmp.employeePhoto || selfEmp.photo || '',
        companyName: selfEmp.companyName || selfEmp.clientName || '',
        clientName: selfEmp.clientName || selfEmp.companyName || '',
        siteLocation: selfEmp.siteLocation || selfEmp.site || '',
        site: selfEmp.siteLocation || selfEmp.site || '',
        contact: selfEmp.contact || selfEmp.mobile || '',
        mobile: selfEmp.mobile || selfEmp.contact || '',
        enablePortalAccess: selfEmp.enablePortalAccess !== false && selfEmp.enablePortalAccess !== 'false',
        password: selfEmp.savedPassword || '',
        savedPassword: selfEmp.savedPassword || ''
      };
      return res.status(200).json({ success: true, section: section || 'all', employee: formattedSelf });
    }

    // High performance query: use exact index keys first without regex
    const orConditions = isMongoId
      ? [{ _id: cleanId }, { employeeId: cleanId }, { employeeCode: cleanId }]
      : [{ employeeId: cleanId }, { employeeCode: cleanId }];

    let query = {
      $or: orConditions
    };

    let q = Employee.findOne(query);
    if (section && EMPLOYEE_SECTION_PROJECTIONS[section]) {
      q = q.select(EMPLOYEE_SECTION_PROJECTIONS[section]);
    } else if (!includeDocuments) {
      q = q.select('-documents -documentList -drivingLicenseCopy');
    }
    let employee = await q.lean();

    // Fallback if not found by exact match
    if (!employee) {
      const idRegex = new RegExp(`^${cleanId}$`, 'i');
      employee = await Employee.findOne({
        $or: [{ employeeId: idRegex }, { employeeCode: idRegex }]
      }).select(section && EMPLOYEE_SECTION_PROJECTIONS[section] ? EMPLOYEE_SECTION_PROJECTIONS[section] : '-documents -documentList -drivingLicenseCopy').lean();
    }

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found.'
      });
    }

    // Always sanitize salaryRevisions so recursive bloated payloads are NEVER sent
    if (Array.isArray(employee.salaryRevisions) && employee.salaryRevisions.length > 0) {
      employee.salaryRevisions = sanitizeSalaryRevisions(employee.salaryRevisions);
    }

    const formattedEmp = {
      ...employee,
      id: employee.employeeId || employee._id.toString(),
      photo: employee.employeePhoto || employee.photo || '',
      employeePhoto: employee.employeePhoto || employee.photo || '',
      companyName: employee.companyName || employee.clientName || '',
      clientName: employee.clientName || employee.companyName || '',
      siteLocation: employee.siteLocation || employee.site || '',
      site: employee.siteLocation || employee.site || '',
      contact: employee.contact || employee.mobile || '',
      mobile: employee.mobile || employee.contact || '',
      enablePortalAccess: employee.enablePortalAccess !== false && employee.enablePortalAccess !== 'false',
      password: employee.savedPassword || '',
      savedPassword: employee.savedPassword || '',
    };

    return res.status(200).json({
      success: true,
      section: section || 'all',
      employee: formattedEmp
    });
  } catch (error) {
    console.error('Error fetching employee by ID:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch employee.'
    });
  }
};

/**
 * @desc    Get employee documents and file attachments on-demand
 * @route   GET /api/employees/:id/documents
 * @access  Private
 */
export const getEmployeeDocuments = async (req, res) => {
  try {
    const { id } = req.params;
    const cleanId = String(id || '').trim();

    // Employee role: restrict to own record & strictly exclude hidden documents
    if (req.user && req.user.role === 'employee') {
      const userObjId = String(req.user._id || '');
      const userEmpId = String(req.user.employeeId || req.user.id || '').trim().toLowerCase();

      const selfEmp = await Employee.findOne({
        $or: [
          ...(mongoose.Types.ObjectId.isValid(userObjId) ? [{ _id: userObjId }] : []),
          ...(req.user.employeeId ? [{ employeeId: req.user.employeeId }, { employeeCode: req.user.employeeId }] : [])
        ]
      })
        .select('employeeId employeeCode name documents documentList drivingLicenseCopy licenseList')
        .lean();

      if (!selfEmp) {
        return res.status(404).json({
          success: false,
          message: 'Employee not found.'
        });
      }

      if (cleanId && cleanId !== 'me') {
        const matchesSelf =
          cleanId === String(selfEmp._id) ||
          cleanId.toLowerCase() === String(selfEmp.employeeId || '').toLowerCase() ||
          cleanId.toLowerCase() === String(selfEmp.employeeCode || '').toLowerCase() ||
          (userEmpId && cleanId.toLowerCase() === userEmpId);
        if (!matchesSelf) {
          return res.status(403).json({
            success: false,
            message: 'Access denied. You can only view your own documents.'
          });
        }
      }

      const visible = filterVisibleDocumentsForEmployee(selfEmp);
      return res.status(200).json({
        success: true,
        employeeId: selfEmp.employeeId || selfEmp.employeeCode || selfEmp._id,
        name: selfEmp.name,
        documents: visible.documents,
        documentList: visible.documentList,
        drivingLicenseCopy: visible.drivingLicenseCopy,
        licenseList: visible.licenseList
      });
    }

    const adminEmail = req.user?.email?.toLowerCase();
    const companyId = req.headers['x-company-id'] || '';

    const idOr = mongoose.Types.ObjectId.isValid(cleanId)
      ? [{ _id: cleanId }, { employeeId: cleanId }, { employeeCode: cleanId }]
      : [{ employeeId: cleanId }, { employeeCode: cleanId }];

    const baseScope = companyId
      ? { $or: [{ adminEmail }, { companyId }] }
      : { adminEmail };

    let employee = await Employee.findOne({ $and: [baseScope, { $or: idOr }] })
      .select('employeeId employeeCode name documents documentList drivingLicenseCopy licenseList')
      .lean();

    if (!employee) {
      const idRegex = new RegExp(`^${cleanId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
      employee = await Employee.findOne({
        $and: [baseScope, { $or: [{ employeeId: idRegex }, { employeeCode: idRegex }] }]
      })
        .select('employeeId employeeCode name documents documentList drivingLicenseCopy licenseList')
        .lean();
    }

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found.'
      });
    }

    return res.status(200).json({
      success: true,
      employeeId: employee.employeeId || employee.employeeCode || employee._id,
      name: employee.name,
      documents: employee.documents || {},
      documentList: employee.documentList || [],
      drivingLicenseCopy: employee.drivingLicenseCopy || '',
      licenseList: employee.licenseList || []
    });
  } catch (error) {
    console.error('Error fetching employee documents:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve employee documents.'
    });
  }
};

/**
 * @desc    Create a new employee associated with company and client
 * @route   POST /api/employees
 * @access  Private (Admin)
 */
export const createEmployee = async (req, res) => {
  try {
    const adminEmail = req.user.email.toLowerCase();
    const companyId = req.headers['x-company-id'] || req.body.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: 'Active Company ID is required to associate new employee.'
      });
    }

    const {
      name,
      employeeId,
      employeeCode,
      clientId,
      clientName,
      companyName,
      department,
      designation,
      contact,
      mobile,
      email,
      gender,
      dob,
      joiningDate,
      employeeType,
      status,
      employeeStatus,
      siteLocation,
      site,
      dutyPost,
      shift,
      salaryType,
      salaryStructureType,
      basic,
      vda,
      hra,
      conveyance,
      otherAllowance,
      specialAllowance,
      grossSalary,
      minimumWageCategory,
      salaryEffectiveFrom,
      pan,
      aadhaar,
      uan,
      pfNo,
      esicNo,
      bankName,
      branchName,
      accountNumber,
      ifsc,
      accountHolder,
      presentAddress,
      permanentAddress,
      familyMembers,
      documents
    } = req.body;

    const candidateName = (name || [req.body.firstName, req.body.middleName, req.body.lastName].filter(Boolean).join(' ') || '').trim();
    if (!candidateName) {
      return res.status(400).json({
        success: false,
        message: 'Employee Name is required.'
      });
    }

    // Fetch company configuration to resolve prefix & numbering series
    const company = await Company.findOne({
      $or: [
        ...(mongoose.isValidObjectId(companyId) ? [{ _id: companyId }] : []),
        { companyId }
      ]
    });

    const companySeries = company?.employeeCodeSeries;
    const companyPrefix = (companySeries?.prefix || company?.code || 'EMP').trim().toUpperCase();
    const separator = companySeries?.separator !== undefined ? companySeries.separator : '-';
    const padding = Number(companySeries?.padding) || 3;
    const startNumber = Number(companySeries?.startingNumber) || 1;

    // Dynamically calculate sequence from actual database employee count for this company
    const existingEmployeeCount = await Employee.countDocuments({ companyId, adminEmail });
    const currentSeq = startNumber + existingEmployeeCount;

    let resolvedEmpId = (employeeId || employeeCode || '').trim();

    if (!resolvedEmpId) {
      // Auto-generate using dynamic database sequence and company rules
      const yearPart = companySeries?.yearFormat === 'YYYY' ? String(new Date().getFullYear()) : companySeries?.yearFormat === 'YY' ? String(new Date().getFullYear()).slice(-2) : '';
      const monthPart = companySeries?.monthFormat === 'MM' ? String(new Date().getMonth() + 1).padStart(2, '0') : '';
      const seqPart = String(currentSeq).padStart(padding, '0');
      const parts = [companyPrefix, yearPart, monthPart, seqPart].filter(Boolean);
      resolvedEmpId = parts.join(separator);

      // Increment sequence for company
      if (company) {
        company.employeeCodeSeries = {
          ...(company.employeeCodeSeries || {}),
          prefix: companyPrefix,
          separator,
          padding,
          startingNumber: startNumber,
          currentNumber: currentSeq + 1,
          lastUsedNumber: currentSeq,
          lastUpdated: new Date().toLocaleString()
        };
        await company.save();
      }
    } else {
      // Format user-entered ID (e.g. 1 -> RR-001, RR005 -> RR-005) according to company series
      resolvedEmpId = formatEmployeeIdBySeries(resolvedEmpId, companySeries, companyPrefix);
    }

    const numBasic = Number(req.body.basic) || 0;
    const numVda = Number(req.body.vda) || 0;
    const numHra = Number(req.body.hra) || 0;
    const numConveyance = Number(req.body.conveyance) || 0;
    const numOtherAllowance = Number(req.body.otherAllowance) || 0;
    const numSpecialAllowance = Number(req.body.specialAllowance) || 0;
    const computedGross = Number(req.body.grossSalary) || (numBasic + numVda + numHra + numConveyance + numOtherAllowance + numSpecialAllowance);

    const clientCompName = (req.body.clientName || req.body.companyName || '').trim();
    await ensureR2MediaForPayload(req.body, companyId, resolvedEmpId);
    const photoUrl = req.body.employeePhoto || req.body.photo || '';
    const resolvedName = (req.body.name || [req.body.firstName, req.body.middleName, req.body.lastName].filter(Boolean).join(' ') || '').trim();
    const initialPassword = (req.body.password || `${resolvedEmpId}@123`).trim();

    const employeeData = {
      ...req.body,
      employeeId: resolvedEmpId,
      employeeCode: resolvedEmpId,
      companyId,
      companyName: clientCompName,
      clientId: req.body.clientId || '',
      clientName: clientCompName,
      adminEmail,
      name: resolvedName,
      firstName: req.body.firstName || '',
      middleName: req.body.middleName || '',
      lastName: req.body.lastName || '',
      biometricCode: req.body.biometricCode || '',
      confirmationDate: req.body.confirmationDate || '',
      businessUnit: req.body.businessUnit || clientCompName,
      costCenter: req.body.costCenter || '',
      grade: req.body.grade || '',
      shiftPolicy: req.body.shiftPolicy || req.body.shift || '',
      weekOffPolicy: req.body.weekOffPolicy || '',
      password: initialPassword,
      savedPassword: initialPassword,
      sendLogin: req.body.sendLogin !== false,
      sendMobileLogin: req.body.sendLogin !== false && req.body.sendMobileLogin !== false,
      sendWebLogin: req.body.sendLogin !== false && req.body.sendWebLogin !== false,
      enablePortalAccess: req.body.sendLogin !== false && req.body.enablePortalAccess !== false,
      allowMobileAppLogin: req.body.sendLogin !== false && req.body.allowMobileAppLogin !== false,
      fatherHusbandName: req.body.fatherHusbandName || req.body.fatherName || '',
      fatherName: req.body.fatherName || req.body.fatherHusbandName || '',
      fatherHusbandRelation: req.body.fatherHusbandRelation || '',
      noticePeriod: req.body.noticePeriod || '30 days',
      gender: req.body.gender || 'Male',
      dob: req.body.dob || '',
      contact: req.body.contact || req.body.mobile || '',
      mobile: req.body.mobile || req.body.contact || '',
      alternateMobile: req.body.alternateMobile || req.body.emergencyMobile || '',
      emergencyMobile: req.body.emergencyMobile || req.body.alternateMobile || '',
      email: req.body.email || '',
      maritalStatus: req.body.maritalStatus || '',
      spouseName: req.body.spouseName || '',
      bloodGroup: req.body.bloodGroup || '',
      religion: req.body.religion || '',
      nationality: req.body.nationality || 'Indian',
      employeePhoto: photoUrl,
      photo: photoUrl,

      // Employment Details
      employeeType: req.body.employeeType || 'Permanent',
      department: req.body.department !== undefined ? String(req.body.department).trim() : '',
      designation: req.body.designation !== undefined ? String(req.body.designation).trim() : '',
      siteLocation: req.body.siteLocation || req.body.site || '',
      site: req.body.siteLocation || req.body.site || '',
      dutyPost: req.body.dutyPost || '',
      shift: req.body.shift || '',
      joiningDate: req.body.joiningDate || '',
      reportingSupervisor: req.body.reportingSupervisor || '',
      reportingManager: req.body.reportingManager || '',
      joiningLocation: req.body.joiningLocation || '',
      previousExperience: req.body.previousExperience || '',
      language: req.body.language || '',
      qualification: req.body.qualification || '',
      technicalQualification: req.body.technicalQualification || '',
      employeeStatus: req.body.employeeStatus || req.body.status || 'Active',
      status: req.body.status || req.body.employeeStatus || 'Active',
      exitDate: req.body.exitDate || '',
      exitReason: req.body.exitReason || '',
      exitDateReason: req.body.exitDateReason || '',

      // Salary & Statutory
      salaryType: req.body.salaryType || 'Monthly',
      salaryStructureType: req.body.salaryStructureType || 'Regular',
      basic: numBasic,
      vda: numVda,
      hra: numHra,
      conveyance: numConveyance,
      otherAllowance: numOtherAllowance,
      specialAllowance: numSpecialAllowance,
      grossSalary: computedGross,
      minimumWageCategory: req.body.minimumWageCategory || '',
      overtimeRate: Number(req.body.overtimeRate) || 0,
      bonus: Number(req.body.bonus) || 0,
      gratuity: Number(req.body.gratuity) || 0,
      salaryEffectiveFrom: req.body.salaryEffectiveFrom || '',
      pan: (req.body.pan || '').toUpperCase(),
      aadhaar: req.body.aadhaar || '',
      uan: req.body.uan || '',
      pfNo: req.body.pfNo || '',
      esicNo: req.body.esicNo || '',
      dispensaryNo: req.body.dispensaryNo || '',
      pfApplicable: req.body.pfApplicable,
      esiApplicable: req.body.esiApplicable,
      lwf: req.body.lwf || '',
      lwfApplicable: req.body.lwfApplicable,
      tdsApplicable: req.body.tdsApplicable,

      // Salary Revisions & Contributions
      netSalary: Number(req.body.netSalary) || 0,
      totalSalary: Number(req.body.totalSalary) || computedGross,
      ctc: Number(req.body.ctc) || Number(req.body.totalCtc) || 0,
      totalCtc: Number(req.body.totalCtc) || Number(req.body.ctc) || 0,
      isIncrement: Boolean(req.body.isIncrement),
      salaryRevisions: sanitizeSalaryRevisions(req.body.salaryRevisions),
      customEarnings: req.body.customEarnings || {},
      deductions: req.body.deductions || {},
      employerContributions: req.body.employerContributions || {},

      // Statutory Rules & Toggles
      doNotDeductEsi: Boolean(req.body.doNotDeductEsi),
      deductEsi: req.body.deductEsi !== undefined ? Boolean(req.body.deductEsi) : !req.body.doNotDeductEsi,
      deductEsiAboveCeiling: req.body.deductEsiAboveCeiling !== false,
      doNotDeductPf: Boolean(req.body.doNotDeductPf),
      deductPf: req.body.deductPf !== undefined ? Boolean(req.body.deductPf) : !req.body.doNotDeductPf,
      doNotDeductPension: Boolean(req.body.doNotDeductPension),
      deductPfAboveCeilingEmployee: Boolean(req.body.deductPfAboveCeilingEmployee),
      deductPfAboveCeilingEmployer: Boolean(req.body.deductPfAboveCeilingEmployer),
      deductPfOnGrossSalary: Boolean(req.body.deductPfOnGrossSalary),
      deductPfExtraContribution: Boolean(req.body.deductPfExtraContribution),
      minPfDeduction: Number(req.body.minPfDeduction) || 0,
      doNotDeductPt: Boolean(req.body.doNotDeductPt),
      deductPt: req.body.deductPt !== undefined ? Boolean(req.body.deductPt) : !req.body.doNotDeductPt,
      ptNo: req.body.ptNo || req.body.ptNumber || '',
      ptTaxState: req.body.ptTaxState || 'Delhi',
      doNotDeductTds: Boolean(req.body.doNotDeductTds),
      deductTds: req.body.deductTds !== undefined ? Boolean(req.body.deductTds) : !req.body.doNotDeductTds,
      metroCityResident: Boolean(req.body.metroCityResident),
      doNotDeductLwf: Boolean(req.body.doNotDeductLwf),
      deductLwf: req.body.deductLwf !== undefined ? Boolean(req.body.deductLwf) : !req.body.doNotDeductLwf,
      lwfTaxState: req.body.lwfTaxState || 'Delhi',
      lwfNo: req.body.lwfNo || '',

      // Licenses
      licenseList: req.body.licenseList || [],
      licenseType: req.body.licenseType || '',
      drivingLicenseType: req.body.drivingLicenseType || '',
      drivingLicenseNo: req.body.drivingLicenseNo || '',
      dlExpiryDate: req.body.dlExpiryDate || '',
      drivingLicenseCopy: req.body.drivingLicenseCopy || '',
      armedLicenseNo: req.body.armedLicenseNo || '',
      alExpiryDate: req.body.alExpiryDate || '',

      // Bank Details
      bankName: req.body.bankName || '',
      branchName: req.body.branchName || '',
      accountNumber: req.body.accountNumber || '',
      ifsc: (req.body.ifsc || '').toUpperCase(),
      accountHolder: req.body.accountHolder || req.body.name || '',
      paymentMode: req.body.paymentMode || '',

      // Address & Family
      presentAddress: req.body.presentAddress || '',
      permanentAddress: req.body.permanentAddress || '',
      sameAsPresentAddress: !!req.body.sameAsPresentAddress,
      familyMembers: req.body.familyMembers || [],
      familyMemberName: req.body.familyMemberName || '',
      relation: req.body.relation || '',
      dobAge: req.body.dobAge || '',
      address: req.body.address || '',
      nomineeYesNo: req.body.nomineeYesNo || '',
      nomineeSharePercent: req.body.nomineeSharePercent || '',
      residentWith: req.body.residentWith || req.body.residingWith || (req.body.familyMembers?.[0]?.residentWith) || 'Yes',
      residingWith: req.body.residingWith || req.body.residentWith || (req.body.familyMembers?.[0]?.residingWith) || 'Yes',

      // Documents & Remarks
      documentList: req.body.documentList || [],
      documents: req.body.documents || {},
      remarks: req.body.remarks || '',

      // Additional Info Fields
      notes: req.body.notes ?? req.body.additionalInfo?.notes ?? '',
      otherInfo1: req.body.otherInfo1 ?? req.body.additionalInfo?.otherInfo1 ?? '',
      otherInfo2: req.body.otherInfo2 ?? req.body.additionalInfo?.otherInfo2 ?? '',
      otherInfo3: req.body.otherInfo3 ?? req.body.additionalInfo?.otherInfo3 ?? '',
      otherInfo4: req.body.otherInfo4 ?? req.body.additionalInfo?.otherInfo4 ?? '',
      otherInfo5: req.body.otherInfo5 ?? req.body.additionalInfo?.otherInfo5 ?? '',
      otherInfo6: req.body.otherInfo6 ?? req.body.additionalInfo?.otherInfo6 ?? '',
      otherInfo7: req.body.otherInfo7 ?? req.body.additionalInfo?.otherInfo7 ?? '',
      otherInfo8: req.body.otherInfo8 ?? req.body.additionalInfo?.otherInfo8 ?? '',
      otherInfo9: req.body.otherInfo9 ?? req.body.additionalInfo?.otherInfo9 ?? '',
      otherInfo10: req.body.otherInfo10 ?? req.body.additionalInfo?.otherInfo10 ?? '',
      additionalInfo: req.body.additionalInfo || {
        notes: req.body.notes ?? '',
        otherInfo1: req.body.otherInfo1 ?? '',
        otherInfo2: req.body.otherInfo2 ?? '',
        otherInfo3: req.body.otherInfo3 ?? '',
        otherInfo4: req.body.otherInfo4 ?? '',
        otherInfo5: req.body.otherInfo5 ?? '',
        otherInfo6: req.body.otherInfo6 ?? '',
        otherInfo7: req.body.otherInfo7 ?? '',
        otherInfo8: req.body.otherInfo8 ?? '',
        otherInfo9: req.body.otherInfo9 ?? '',
        otherInfo10: req.body.otherInfo10 ?? ''
      }
    };

    const newEmployee = await Employee.create(employeeData);

    const shouldSendLogin = Boolean(req.body.sendLogin || req.body.sendWebLogin || req.body.sendMobileLogin);
    let emailSent = false;
    let emailError = null;

    if (shouldSendLogin) {
      if (newEmployee.email) {
        try {
          const welcomeRes = await sendEmployeeWelcomeEmail({
            to: newEmployee.email,
            employeeData: {
              name: newEmployee.name,
              employeeId: newEmployee.employeeId,
              employeeCode: newEmployee.employeeCode,
              email: newEmployee.email,
              companyName: clientCompName || company?.name
            },
            password: initialPassword,
            companyName: clientCompName || company?.name,
            companyId
          });
          emailSent = Boolean(welcomeRes?.success);
          if (!welcomeRes?.success) {
            emailError = welcomeRes?.error || 'Failed to dispatch email via SMTP server.';
            console.warn('Failed to send employee welcome email during create:', emailError);
          }
        } catch (err) {
          emailError = err.message;
          console.warn('Failed to send employee welcome email during create:', err.message);
        }
      } else {
        emailError = 'Official email was not provided for this employee.';
      }
    }

    invalidateEmployeesCache(companyId);

    return res.status(201).json({
      success: true,
      message: emailSent
        ? `Employee "${newEmployee.name}" (${newEmployee.employeeId}) created and login credentials sent to ${newEmployee.email}!`
        : (shouldSendLogin && emailError
            ? `Employee "${newEmployee.name}" created, but login email could not be sent: ${emailError}`
            : `Employee "${newEmployee.name}" (${newEmployee.employeeId}) created successfully.`),
      employee: newEmployee.toJSON(),
      emailSent,
      emailError
    });
  } catch (error) {
    console.error('Error creating employee:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to create employee.'
    });
  }
};

/**
 * @desc    Update an employee
 * @route   PUT /api/employees/:id
 * @access  Private (Admin)
 */
export const updateEmployee = async (req, res) => {
  try {
    const { id } = req.params;
    const adminEmail = req.user.email.toLowerCase();
    const companyId = req.headers['x-company-id'] || req.body.companyId;

    let query = { adminEmail };
    if (mongoose.Types.ObjectId.isValid(id)) {
      query.$or = [{ _id: id }, { employeeId: id }, { employeeCode: id }];
    } else {
      query.$or = [{ employeeId: id }, { employeeCode: id }];
    }
    if (companyId) query.companyId = companyId;

    const employee = await Employee.findOne(query);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found.'
      });
    }

    await ensureR2MediaForPayload(
      req.body,
      companyId || employee.companyId,
      employee.employeeCode || employee.employeeId || id
    );

    if (req.body.clientId !== undefined) {
      employee.clientId = req.body.clientId;
    }
    if (req.body.clientName !== undefined || req.body.companyName !== undefined) {
      const compName = req.body.clientName || req.body.companyName;
      employee.clientName = compName;
      employee.companyName = compName;
    }
    if (req.body.siteLocation !== undefined || req.body.site !== undefined) {
      const siteLoc = req.body.siteLocation || req.body.site;
      employee.siteLocation = siteLoc;
      employee.site = siteLoc;
    }
    if (req.body.licenseList !== undefined) {
      employee.licenseList = Array.isArray(req.body.licenseList) ? req.body.licenseList : [];
      employee.markModified('licenseList');

      // Sync specific license shortcut fields if present in licenseList
      const armLic = employee.licenseList.find(l => l.licenseType === 'Arms / Gun License');
      if (armLic) {
        employee.armedLicenseNo = armLic.licenseNo || employee.armedLicenseNo;
        employee.alExpiryDate = armLic.expiryDate || employee.alExpiryDate;
      }
      const dlLic = employee.licenseList.find(l => l.licenseType !== 'Arms / Gun License');
      if (dlLic) {
        employee.drivingLicenseType = dlLic.licenseType || employee.drivingLicenseType;
        employee.drivingLicenseNo = dlLic.licenseNo || employee.drivingLicenseNo;
        employee.dlExpiryDate = dlLic.expiryDate || employee.dlExpiryDate;
        employee.drivingLicenseCopy = dlLic.photo || employee.drivingLicenseCopy;
      }
    }

    if (req.body.documentList !== undefined) {
      employee.documentList = Array.isArray(req.body.documentList) ? req.body.documentList : [];
      employee.markModified('documentList');
    }

    if (req.body.assets !== undefined) {
      employee.assets = Array.isArray(req.body.assets) ? req.body.assets : [];
      employee.markModified('assets');
    }

    if (req.body.assetList !== undefined) {
      employee.assetList = Array.isArray(req.body.assetList) ? req.body.assetList : [];
      employee.markModified('assetList');
    }

    if (req.body.familyMembers !== undefined) {
      employee.familyMembers = Array.isArray(req.body.familyMembers) ? req.body.familyMembers : [];
      employee.markModified('familyMembers');
      if (employee.familyMembers.length > 0) {
        const first = employee.familyMembers[0] || {};
        const resVal = req.body.residentWith || first.residentWith || first.residingWith || employee.residentWith || 'Yes';
        employee.residentWith = resVal;
        employee.residingWith = resVal;
      }
    }

    if (req.body.fatherName !== undefined || req.body.fatherHusbandName !== undefined) {
      const fName = req.body.fatherName || req.body.fatherHusbandName || '';
      employee.fatherName = fName;
      employee.fatherHusbandName = fName;
    }

    if (req.body.reportingManager !== undefined) {
      employee.reportingManager = req.body.reportingManager;
    }
    if (req.body.reportingSupervisor !== undefined) {
      employee.reportingSupervisor = req.body.reportingSupervisor;
    }

    if (req.body.documents !== undefined) {
      employee.documents = req.body.documents;
      employee.markModified('documents');
    }

    if (req.body.salaryRevisions !== undefined) {
      employee.salaryRevisions = sanitizeSalaryRevisions(req.body.salaryRevisions);
      employee.markModified('salaryRevisions');
    }

    if (req.body.customEarnings !== undefined) {
      employee.customEarnings = req.body.customEarnings;
      employee.markModified('customEarnings');
    }

    if (req.body.deductions !== undefined) {
      employee.deductions = req.body.deductions;
      employee.markModified('deductions');
    }

    if (req.body.employerContributions !== undefined) {
      employee.employerContributions = req.body.employerContributions;
      employee.markModified('employerContributions');
    }

    if (req.body.enablePortalAccess !== undefined) {
      employee.enablePortalAccess = Boolean(req.body.enablePortalAccess === true || req.body.enablePortalAccess === 'true');
    }

    if (req.body.password && typeof req.body.password === 'string' && req.body.password.trim()) {
      employee.password = req.body.password.trim();
      employee.savedPassword = req.body.password.trim();
    } else {
      delete req.body.password;
    }

    if (req.body.status !== undefined || req.body.employeeStatus !== undefined) {
      const incomingStatus = req.body.status || req.body.employeeStatus;
      employee.status = incomingStatus;
      employee.employeeStatus = incomingStatus;
      employee.isActive = incomingStatus !== 'Inactive';
    }

    // Record who edited the employee details in activityLogs
    const editorName = req.body.editorName || req.user?.name || (req.user?.email ? req.user.email.split('@')[0] : 'Ravi Rana');
    
    // Format timestamp: "19-Nov-2026 12:03 PM"
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[now.getMonth()];
    const year = now.getFullYear();
    let hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const formattedTime = `${hours}:${minutes} ${ampm}`;
    const formattedDate = `${day}-${month}-${year}`;
    const displayTimestamp = `${formattedDate} ${formattedTime}`;
    const isoDateOnly = now.toISOString().split('T')[0];

    // Detect dynamic changes across employee sub-sections
    const detectedChanges = [];

    // 1. Family Members
    if (req.body.familyMembers !== undefined) {
      const oldFam = Array.isArray(employee.familyMembers) ? employee.familyMembers : [];
      const newFam = Array.isArray(req.body.familyMembers) ? req.body.familyMembers : [];
      if (JSON.stringify(oldFam) !== JSON.stringify(newFam)) {
        if (newFam.length > oldFam.length) {
          const added = newFam[newFam.length - 1];
          detectedChanges.push(`Family member record added (${added?.relation || added?.name || 'Member'})`);
        } else if (newFam.length < oldFam.length) {
          detectedChanges.push('Family member record removed');
        } else {
          const diffMember = newFam.find((m, i) => JSON.stringify(m) !== JSON.stringify(oldFam[i])) || newFam[0];
          detectedChanges.push(`Family member record updated (${diffMember?.relation || diffMember?.name || 'Son'})`);
        }
      }
    }

    // 2. Personal / Basic Details
    if (req.body.name && req.body.name !== employee.name) {
      detectedChanges.push(`Employee name updated to ${req.body.name}`);
    }
    if ((req.body.mobile || req.body.contact) && (req.body.mobile !== employee.mobile && req.body.contact !== employee.contact)) {
      detectedChanges.push(`Contact phone number updated`);
    }
    if (req.body.email && req.body.email !== employee.email) {
      detectedChanges.push(`Email address updated to ${req.body.email}`);
    }
    if ((req.body.dob && req.body.dob !== employee.dob) ||
        (req.body.maritalStatus && req.body.maritalStatus !== employee.maritalStatus) ||
        (req.body.gender && req.body.gender !== employee.gender)) {
      detectedChanges.push(`Basic personal details updated`);
    }

    // 3. Employment Details
    if (req.body.designation && req.body.designation !== employee.designation) {
      detectedChanges.push(`Designation updated to ${req.body.designation}`);
    }
    if (req.body.department && req.body.department !== employee.department) {
      detectedChanges.push(`Department updated to ${req.body.department}`);
    }
    if (req.body.siteLocation && req.body.siteLocation !== employee.siteLocation) {
      detectedChanges.push(`Site location updated to ${req.body.siteLocation}`);
    }
    if (req.body.shift && req.body.shift !== employee.shift) {
      detectedChanges.push(`Shift schedule updated to ${req.body.shift}`);
    }

    // 4. Salary & Statutory
    if (req.body.grossSalary !== undefined && Number(req.body.grossSalary) !== Number(employee.grossSalary)) {
      detectedChanges.push(`Gross salary revised to ₹${Number(req.body.grossSalary).toLocaleString('en-IN')}`);
    } else if (req.body.basic !== undefined && Number(req.body.basic) !== Number(employee.basic)) {
      detectedChanges.push(`Basic wage revised to ₹${Number(req.body.basic).toLocaleString('en-IN')}`);
    }

    // 5. Bank Details
    if ((req.body.accountNumber && req.body.accountNumber !== employee.accountNumber) ||
        (req.body.ifsc && req.body.ifsc !== employee.ifsc)) {
      detectedChanges.push(`Bank account details updated (${req.body.bankName || employee.bankName || 'Account'})`);
    }

    // 6. Address
    if ((req.body.presentAddress && req.body.presentAddress !== employee.presentAddress) ||
        (req.body.permanentAddress && req.body.permanentAddress !== employee.permanentAddress)) {
      detectedChanges.push(`Residential address details updated`);
    }

    // 7. Documents & Licenses
    if (req.body.documentList && JSON.stringify(req.body.documentList) !== JSON.stringify(employee.documentList)) {
      detectedChanges.push(`Employee documents updated`);
    }
    if (req.body.licenseList && JSON.stringify(req.body.licenseList) !== JSON.stringify(employee.licenseList)) {
      detectedChanges.push(`Employee licenses updated`);
    }

    // 8. Login Access
    if (req.body.enablePortalAccess !== undefined && req.body.enablePortalAccess !== employee.enablePortalAccess) {
      detectedChanges.push(`Portal login access ${req.body.enablePortalAccess ? 'enabled' : 'disabled'}`);
    }
    if (req.body.password) {
      detectedChanges.push(`Portal credentials password updated`);
    }

    // Fallback if update called without specific field diffs
    if (detectedChanges.length === 0) {
      detectedChanges.push(req.body.activityLogAction || 'Employee record details updated');
    }

    // Create a dynamic log entry for each detected change
    const newLogs = detectedChanges.map((changeText, idx) => ({
      id: `log-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
      action: changeText,
      performedBy: editorName,
      date: isoDateOnly,
      timestamp: displayTimestamp,
      createdAt: now.toISOString()
    }));

    // Ensure activityLogs is initialized on employee
    const currentLogs = Array.isArray(employee.activityLogs) ? employee.activityLogs : [];
    employee.activityLogs = [...newLogs, ...currentLogs];
    employee.markModified('activityLogs');

    // Remove activityLogs and helpers from req.body so Object.assign does not overwrite them
    delete req.body.activityLogs;
    delete req.body.editorName;
    delete req.body.activityLogAction;

    Object.assign(employee, req.body);
    await employee.save();

    // If welcome email requested or credentials updated with sendWelcomeEmail flag
    if (req.body.sendWelcomeEmail === true || req.body.sendEmail === true) {
      const recipientEmail = (req.body.recipientEmail || employee.email || '').trim();
      const rawPassword = req.body.password || employee.savedPassword || '••••••';
      if (recipientEmail) {
        let activeCompName = employee.companyName || employee.clientName || '';
        if (companyId) {
          try {
            const compDoc = await Company.findOne({
              $or: [
                ...(mongoose.isValidObjectId(companyId) ? [{ _id: companyId }] : []),
                { companyId }
              ]
            }).lean();
            if (compDoc?.name) activeCompName = compDoc.name;
          } catch {}
        }

        sendEmployeeWelcomeEmail({
          to: recipientEmail,
          employeeData: employee,
          password: rawPassword,
          companyName: activeCompName,
          companyId
        }).catch(err => console.warn('[EmployeeController] Welcome email dispatch error:', err.message));
      }
    }

    invalidateEmployeesCache(companyId || employee.companyId);

    return res.status(200).json({
      success: true,
      message: `Employee "${employee.name}" updated successfully (Client: ${employee.clientName || 'Unassigned'}).`,
      employee: employee.toJSON()
    });
  } catch (error) {
    console.error('Error updating employee:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update employee.'
    });
  }
};

/**
 * @desc    Send Employee Portal Welcome Email with Credentials on Demand
 * @route   POST /api/employees/:id/send-credentials
 * @access  Private (Admin)
 */
export const sendEmployeeCredentials = async (req, res) => {
  try {
    const { id } = req.params;
    const adminEmail = req.user.email.toLowerCase();
    const companyId = req.headers['x-company-id'] || req.body.companyId;

    let query = { adminEmail };
    if (mongoose.Types.ObjectId.isValid(id)) {
      query.$or = [{ _id: id }, { employeeId: id }, { employeeCode: id }];
    } else {
      query.$or = [{ employeeId: id }, { employeeCode: id }];
    }
    if (companyId) query.companyId = companyId;

    const employee = await Employee.findOne(query);

    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const recipientEmail = (req.body.to || req.body.recipientEmail || employee.email || '').trim();
    if (!recipientEmail) {
      return res.status(400).json({
        success: false,
        message: 'No recipient email specified and employee has no email on profile.'
      });
    }

    const rawPassword = req.body.password || employee.savedPassword || employee.password || '••••••';

    let activeCompName = employee.companyName || employee.clientName || '';
    if (companyId) {
      try {
        const compDoc = await Company.findOne({
          $or: [
            ...(mongoose.isValidObjectId(companyId) ? [{ _id: companyId }] : []),
            { companyId }
          ]
        }).lean();
        if (compDoc?.name) activeCompName = compDoc.name;
      } catch {}
    }

    const result = await sendEmployeeWelcomeEmail({
      to: recipientEmail,
      employeeData: employee,
      password: rawPassword,
      companyName: activeCompName,
      companyId
    });

    if (!result.success) {
      return res.status(500).json({
        success: false,
        message: `Failed to send email: ${result.error}`
      });
    }

    return res.status(200).json({
      success: true,
      message: `Welcome email with login credentials successfully sent to ${recipientEmail}!`
    });
  } catch (error) {
    console.error('Error in sendEmployeeCredentials:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to send credentials email.'
    });
  }
};

/**
 * @desc    Send Employee Portal Welcome Email with Credentials Directly (before or after save)
 * @route   POST /api/employees/send-credentials-direct
 * @access  Private (Admin)
 */
export const sendDirectEmployeeCredentials = async (req, res) => {
  try {
    const adminEmail = req.user.email.toLowerCase();
    const companyId = req.headers['x-company-id'] || req.body.companyId;

    const recipientEmail = (req.body.to || req.body.recipientEmail || req.body.email || '').trim();
    if (!recipientEmail) {
      return res.status(400).json({
        success: false,
        message: 'No recipient email specified. Please provide a registered email.'
      });
    }

    const rawPassword = req.body.password || '••••••';
    const empId = req.body.employeeId || req.body.employeeCode || 'EMP';
    const empName = req.body.name || req.body.employeeName || 'Employee';

    let activeCompName = req.body.companyName || '';
    if (companyId) {
      try {
        const compDoc = await Company.findOne({
          $or: [
            ...(mongoose.isValidObjectId(companyId) ? [{ _id: companyId }] : []),
            { companyId }
          ]
        }).lean();
        if (compDoc?.name) activeCompName = compDoc.name;
      } catch {}
    }

    const result = await sendEmployeeWelcomeEmail({
      to: recipientEmail,
      employeeData: {
        name: empName,
        employeeId: empId,
        employeeCode: empId,
        email: recipientEmail,
        companyName: activeCompName
      },
      password: rawPassword,
      companyName: activeCompName,
      companyId
    });

    if (!result.success) {
      return res.status(500).json({
        success: false,
        message: `Failed to send email: ${result.error}`
      });
    }

    return res.status(200).json({
      success: true,
      message: `Login credentials successfully sent to ${recipientEmail}!`
    });
  } catch (error) {
    console.error('Error in sendDirectEmployeeCredentials:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to dispatch credentials email.'
    });
  }
};

/**
 * @desc    Delete an employee
 * @route   DELETE /api/employees/:id
 * @access  Private (Admin)
 */
export const deleteEmployee = async (req, res) => {
  try {
    const { id } = req.params;
    const adminEmail = req.user.email.toLowerCase();

    let query = { adminEmail };
    if (mongoose.Types.ObjectId.isValid(id)) {
      query.$or = [{ _id: id }, { employeeId: id }, { employeeCode: id }];
    } else {
      query.$or = [{ employeeId: id }, { employeeCode: id }];
    }

    const employee = await Employee.findOne(query);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found.'
      });
    }

    // Soft-deactivate instead of hard deletion to preserve statutory reports and historical records
    employee.status = 'Inactive';
    employee.employeeStatus = 'Inactive';
    employee.isActive = false;
    await employee.save();

    invalidateEmployeesCache(employee.companyId || companyId);

    return res.status(200).json({
      success: true,
      message: 'Employee deactivated successfully.'
    });
  } catch (error) {
    console.error('Error deleting employee:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete employee.'
    });
  }
};

/**
 * @desc    Bulk import employees from parsed spreadsheet records
 * @route   POST /api/employees/bulk-import
 * @access  Private (Admin)
 */
export const bulkImportEmployees = async (req, res) => {
  try {
    const adminEmail = req.user.email.toLowerCase();
    const companyId = req.headers['x-company-id'] || req.body.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: 'Active Company ID is required for bulk employee import.'
      });
    }

    const {
      records = [],
      defaultClientId = '',
      defaultClientName = '',
      defaultDepartment = 'Security',
      defaultDesignation = 'Security Guard'
    } = req.body;

    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No employee records provided for import.'
      });
    }

    // Resolve company and series configuration
    let companyIds = [companyId];
    let company = null;
    try {
      company = await Company.findOne({
        adminEmail,
        $or: [
          { companyId },
          { _id: mongoose.Types.ObjectId.isValid(companyId) ? companyId : null }
        ]
      });
      if (company) {
        companyIds = Array.from(new Set([company.companyId, company._id?.toString(), companyId])).filter(Boolean);
      }
    } catch {}

    const companyName = company?.name || company?.companyName || '';
    const companySeries = company?.employeeCodeSeries;
    const companyPrefix = (companySeries?.prefix || company?.code || 'RR').trim().toUpperCase();
    const separator = companySeries?.separator !== undefined ? companySeries.separator : '-';
    const padding = Number(companySeries?.padding) || 3;
    const startNumber = Number(companySeries?.startingNumber) || 1;

    // Build client map for resolving clientId from clientName
    const clientMap = {};
    try {
      const Client = mongoose.models.Client || mongoose.model('Client');
      if (Client) {
        const clientDocs = await Client.find({
          $or: [
            { companyId: { $in: companyIds } },
            { adminEmail }
          ]
        }).lean();
        clientDocs.forEach((c) => {
          const nm = (c.clientName || c.name || '').trim().toLowerCase();
          if (nm) clientMap[nm] = c.clientId || c._id?.toString();
        });
      }
    } catch (_) {}

    // Calculate current sequence count
    let currentEmployeeCount = await Employee.countDocuments({
      companyId: { $in: companyIds },
      adminEmail
    });

    const results = {
      total: records.length,
      created: 0,
      updated: 0,
      failed: 0,
      errors: [],
      importedEmployees: []
    };

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const rawName = (rec.name || rec.employeeName || rec['EMPLOYEE NAME'] || rec['NAME'] || '').trim();

      if (!rawName) {
        results.failed++;
        results.errors.push({ row: i + 1, error: 'Employee Name is required.' });
        continue;
      }

      const inputEmpId = String(
        rec.employeeId || rec.empId || rec['EMPID'] || rec['EMP CODE'] || rec['EMPLOYEE CODE'] || rec.code || ''
      ).trim();
      let rawEmpId = '';

      let existing = null;

      if (inputEmpId && inputEmpId.toLowerCase() !== 'auto-generate') {
        rawEmpId = formatEmployeeIdBySeries(inputEmpId, companySeries, companyPrefix);
        const query = {
          companyId: { $in: companyIds },
          adminEmail,
          $or: [
            { employeeId: rawEmpId },
            { employeeCode: rawEmpId },
            { employeeId: inputEmpId },
            { employeeCode: inputEmpId }
          ]
        };
        existing = await Employee.findOne(query);
      } else {
        // Match existing employee in the company by exact name if EMPID is not provided
        existing = await Employee.findOne({
          companyId: { $in: companyIds },
          adminEmail,
          name: { $regex: new RegExp(`^${rawName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
        });

        if (!existing) {
          currentEmployeeCount++;
          const yearPart =
            companySeries?.yearFormat === 'YYYY'
              ? String(new Date().getFullYear())
              : companySeries?.yearFormat === 'YY'
              ? String(new Date().getFullYear()).slice(-2)
              : '';
          const monthPart =
            companySeries?.monthFormat === 'MM'
              ? String(new Date().getMonth() + 1).padStart(2, '0')
              : '';
          const seqPart = String(startNumber + currentEmployeeCount).padStart(padding, '0');
          const parts = [companyPrefix, yearPart, monthPart, seqPart].filter(Boolean);
          rawEmpId = parts.join(separator);
        }
      }

      // Extract section fields
      // 1. Basic Details
      const fatherHusbandName = (rec.fatherHusbandName || rec['FATHER/HUSBAND NAME'] || rec.fatherName || rec['FATHER NAME'] || '').trim();
      const gender = (rec.gender || rec['GENDER'] || '').trim();
      const dob = String(rec.dob || rec['DOB'] || rec.dateOfBirth || '').trim();
      const mobile = String(rec.mobile || rec.contact || rec['MOBILE'] || rec['PHONE'] || '').trim();
      const email = String(rec.email || rec['EMAIL'] || '').trim().toLowerCase();
      const maritalStatus = (rec.maritalStatus || rec['MARITAL STATUS'] || '').trim();
      const bloodGroup = (rec.bloodGroup || rec['BLOOD GROUP'] || '').trim();
      const aadhaar = String(rec.aadhaar || rec['AADHAAR NO'] || rec['AADHAAR NUMBER'] || rec['AADHAAR'] || '').trim();
      const pan = String(rec.pan || rec['PAN NO'] || rec['PAN NUMBER'] || rec['PAN'] || '').trim().toUpperCase();

      // 2. Employment Details
      const clientName = (rec.clientName || rec['CLIENT NAME'] || defaultClientName || '').trim();
      let clientId = rec.clientId || defaultClientId || '';
      if (!clientId && clientName && clientMap[clientName.toLowerCase()]) {
        clientId = clientMap[clientName.toLowerCase()];
      }
      const siteLocation = (rec.siteLocation || rec['SITE / LOCATION'] || rec.site || rec['LOCATION'] || rec['SITE'] || '').trim();
      const department = (rec.department || rec['DEPARTMENT'] || defaultDepartment || '').trim();
      const designation = (rec.designation || rec['DESIGNATION'] || defaultDesignation || '').trim();
      const employeeType = (rec.employeeType || rec['EMPLOYEE TYPE'] || '').trim();
      const joiningDate = String(rec.joiningDate || rec['JOINING DATE'] || '').trim();
      const dutyPost = (rec.dutyPost || rec['DUTY POST'] || '').trim();
      const shift = (rec.shift || rec['SHIFT'] || '').trim();

      // 3. Statutory Details & Salary
      const salaryType = (rec.salaryType || rec['SALARY TYPE'] || '').trim();
      const basicVal = rec.basic !== undefined ? rec.basic : rec['BASIC SALARY'];
      const vdaVal = rec.vda !== undefined ? rec.vda : (rec.da !== undefined ? rec.da : rec['DA']);
      const hraVal = rec.hra !== undefined ? rec.hra : rec['HRA'];
      const convVal = rec.conveyance !== undefined ? rec.conveyance : rec['CONVEYANCE'];
      const spAllVal = rec.specialAllowance !== undefined ? rec.specialAllowance : rec['SPECIAL ALLOWANCE'];
      const othAllVal = rec.otherAllowance !== undefined ? rec.otherAllowance : rec['OTHER ALLOWANCE'];
      const grossVal = rec.grossSalary !== undefined ? rec.grossSalary : rec['GROSS SALARY'];

      const basic = basicVal !== undefined && basicVal !== '' ? Number(basicVal) : undefined;
      const vda = vdaVal !== undefined && vdaVal !== '' ? Number(vdaVal) : undefined;
      const hra = hraVal !== undefined && hraVal !== '' ? Number(hraVal) : undefined;
      const conveyance = convVal !== undefined && convVal !== '' ? Number(convVal) : undefined;
      const specialAllowance = spAllVal !== undefined && spAllVal !== '' ? Number(spAllVal) : undefined;
      const otherAllowance = othAllVal !== undefined && othAllVal !== '' ? Number(othAllVal) : undefined;
      const grossSalary = grossVal !== undefined && grossVal !== '' ? Number(grossVal) : undefined;

      const uan = String(rec.uan || rec['UAN'] || rec['PF UAN'] || '').trim();
      const pfNo = String(rec.pfNo || rec['PF NUMBER'] || rec['PF NO'] || '').trim();
      const esicNo = String(rec.esicNo || rec['ESIC NUMBER'] || rec['ESIC NO'] || rec['ESI NO'] || '').trim();

      const parseBoolFlag = (val) => {
        if (val === undefined || val === null || val === '') return undefined;
        if (typeof val === 'boolean') return val;
        const str = String(val).trim().toLowerCase();
        return str === 'yes' || str === 'true' || str === '1' || str === 'y';
      };

      const pfApplicable = parseBoolFlag(rec.pfApplicable !== undefined ? rec.pfApplicable : rec['PF APPLICABLE']);
      const esiApplicable = parseBoolFlag(rec.esiApplicable !== undefined ? rec.esiApplicable : rec['ESIC APPLICABLE']);
      const ptApplicable = parseBoolFlag(rec.ptApplicable !== undefined ? rec.ptApplicable : rec['PT APPLICABLE']);
      const lwfApplicable = parseBoolFlag(rec.lwfApplicable !== undefined ? rec.lwfApplicable : rec['LWF APPLICABLE']);

      // 4. Bank Details
      const bankName = (rec.bankName || rec['BANK NAME'] || '').trim();
      const accountNumber = String(rec.accountNumber || rec['ACCOUNT NUMBER'] || rec['ACCOUNT NO'] || '').trim();
      const ifsc = String(rec.ifsc || rec['IFSC CODE'] || rec['IFSC'] || '').trim().toUpperCase();
      const branchName = (rec.branchName || rec['BRANCH NAME'] || '').trim();
      const accountHolder = (rec.accountHolder || rec['ACCOUNT HOLDER NAME'] || '').trim();
      const paymentMode = (rec.paymentMode || rec['PAYMENT MODE'] || '').trim();

      // 5. Address & Family
      const presentAddress = (rec.presentAddress || rec['PRESENT ADDRESS'] || '').trim();
      const permanentAddress = (rec.permanentAddress || rec['PERMANENT ADDRESS'] || '').trim();
      const city = (rec.city || rec['CITY'] || '').trim();
      const state = (rec.state || rec['STATE'] || '').trim();
      const pincode = String(rec.pincode || rec['PINCODE'] || '').trim();
      const familyMemberName = (rec.familyMemberName || rec['FAMILY MEMBER NAME'] || '').trim();
      const relation = (rec.relation || rec['RELATION'] || '').trim();
      const emergencyMobile = String(rec.emergencyMobile || rec['EMERGENCY CONTACT'] || '').trim();
      const nomineeName = (rec.nomineeName || rec['NOMINEE NAME'] || '').trim();
      const nomineeRelation = (rec.nomineeRelation || rec['NOMINEE RELATION'] || '').trim();

      if (existing) {
        existing.name = rawName;
        if (fatherHusbandName) existing.fatherHusbandName = fatherHusbandName;
        if (gender) existing.gender = gender;
        if (dob) existing.dob = dob;
        if (mobile) {
          existing.mobile = mobile;
          existing.contact = mobile;
        }
        if (email) existing.email = email;
        if (maritalStatus) existing.maritalStatus = maritalStatus;
        if (bloodGroup) existing.bloodGroup = bloodGroup;
        if (aadhaar) existing.aadhaar = aadhaar;
        if (pan) existing.pan = pan;

        if (clientName) existing.clientName = clientName;
        if (clientId) existing.clientId = clientId;
        if (siteLocation) {
          existing.siteLocation = siteLocation;
          existing.site = siteLocation;
        }
        if (department) existing.department = department;
        if (designation) existing.designation = designation;
        if (employeeType) existing.employeeType = employeeType;
        if (joiningDate) existing.joiningDate = joiningDate;
        if (dutyPost) existing.dutyPost = dutyPost;
        if (shift) existing.shift = shift;

        if (salaryType) existing.salaryType = salaryType;
        if (basic !== undefined && !isNaN(basic)) existing.basic = basic;
        if (vda !== undefined && !isNaN(vda)) existing.vda = vda;
        if (hra !== undefined && !isNaN(hra)) existing.hra = hra;
        if (conveyance !== undefined && !isNaN(conveyance)) existing.conveyance = conveyance;
        if (specialAllowance !== undefined && !isNaN(specialAllowance)) existing.specialAllowance = specialAllowance;
        if (otherAllowance !== undefined && !isNaN(otherAllowance)) existing.otherAllowance = otherAllowance;
        if (grossSalary !== undefined && !isNaN(grossSalary)) existing.grossSalary = grossSalary;
        if (uan) existing.uan = uan;
        if (pfNo) existing.pfNo = pfNo;
        if (esicNo) existing.esicNo = esicNo;
        if (pfApplicable !== undefined) existing.pfApplicable = pfApplicable;
        if (esiApplicable !== undefined) existing.esiApplicable = esiApplicable;
        if (ptApplicable !== undefined) existing.ptApplicable = ptApplicable;
        if (lwfApplicable !== undefined) existing.lwfApplicable = lwfApplicable;

        if (bankName) existing.bankName = bankName;
        if (accountNumber) existing.accountNumber = accountNumber;
        if (ifsc) existing.ifsc = ifsc;
        if (branchName) existing.branchName = branchName;
        if (accountHolder) existing.accountHolder = accountHolder;
        if (paymentMode) existing.paymentMode = paymentMode;

        if (presentAddress) existing.presentAddress = presentAddress;
        if (permanentAddress) existing.permanentAddress = permanentAddress;
        if (familyMemberName) existing.familyMemberName = familyMemberName;
        if (relation) existing.relation = relation;
        if (emergencyMobile) existing.emergencyMobile = emergencyMobile;
        if (nomineeName) existing.nomineeYesNo = 'Yes';

        await existing.save();
        results.updated++;
        results.importedEmployees.push(existing.toJSON());
      } else {
        const newEmp = new Employee({
          companyId,
          companyName: company?.name || companyName || 'Company Profile',
          adminEmail,
          employeeId: rawEmpId,
          employeeCode: rawEmpId,
          name: rawName,
          fatherHusbandName: fatherHusbandName || '',
          gender: gender || 'Male',
          dob: dob || '',
          contact: mobile || '',
          mobile: mobile || '',
          email: email || '',
          maritalStatus: maritalStatus || '',
          bloodGroup: bloodGroup || '',
          aadhaar: aadhaar || '',
          pan: pan || '',
          status: 'Active',
          employeeStatus: 'Active',
          enablePortalAccess: true,
          role: 'employee',
          employeeType: employeeType || 'Permanent',
          department: department || defaultDepartment || 'Security',
          designation: designation || defaultDesignation || 'Security Guard',
          clientId: clientId || defaultClientId || '',
          clientName: clientName || defaultClientName || '',
          siteLocation: siteLocation || '',
          site: siteLocation || '',
          dutyPost: dutyPost || '',
          shift: shift || '',
          joiningDate: joiningDate || new Date().toISOString().split('T')[0],
          salaryType: salaryType || 'Monthly',
          basic: basic !== undefined && !isNaN(basic) ? basic : 0,
          vda: vda !== undefined && !isNaN(vda) ? vda : 0,
          hra: hra !== undefined && !isNaN(hra) ? hra : 0,
          conveyance: conveyance !== undefined && !isNaN(conveyance) ? conveyance : 0,
          specialAllowance: specialAllowance !== undefined && !isNaN(specialAllowance) ? specialAllowance : 0,
          otherAllowance: otherAllowance !== undefined && !isNaN(otherAllowance) ? otherAllowance : 0,
          grossSalary: grossSalary !== undefined && !isNaN(grossSalary) ? grossSalary : 0,
          uan: uan || '',
          pfNo: pfNo || '',
          esicNo: esicNo || '',
          pfApplicable: pfApplicable !== undefined ? pfApplicable : false,
          esiApplicable: esiApplicable !== undefined ? esiApplicable : false,
          ptApplicable: ptApplicable !== undefined ? ptApplicable : false,
          lwfApplicable: lwfApplicable !== undefined ? lwfApplicable : false,
          bankName: bankName || '',
          accountNumber: accountNumber || '',
          ifsc: ifsc || '',
          branchName: branchName || '',
          accountHolder: accountHolder || rawName,
          paymentMode: paymentMode || 'Bank Transfer',
          presentAddress: presentAddress || '',
          permanentAddress: permanentAddress || '',
          familyMemberName: familyMemberName || '',
          relation: relation || '',
          emergencyMobile: emergencyMobile || '',
          nomineeYesNo: nomineeName ? 'Yes' : ''
        });

        await newEmp.save();
        results.created++;
        results.importedEmployees.push(newEmp.toJSON());
      }
    }

    if (company && results.created > 0) {
      company.employeeCodeSeries = {
        ...(company.employeeCodeSeries || {}),
        prefix: companyPrefix,
        separator,
        padding,
        startingNumber: startNumber,
        currentNumber: startNumber + currentEmployeeCount + 1,
        lastUsedNumber: startNumber + currentEmployeeCount,
        lastUpdated: new Date().toLocaleString()
      };
      await company.save();
    }

    invalidateEmployeesCache(companyId);

    return res.status(200).json({
      success: true,
      message: `Processed ${results.total} records (Created: ${results.created}, Updated: ${results.updated}${results.failed > 0 ? `, Failed: ${results.failed}` : ''}).`,
      results
    });
  } catch (error) {
    console.error('Error in bulkImportEmployees:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to bulk import employees.'
    });
  }
};

/**
 * @desc    Get dynamic activity logs for an employee
 * @route   GET /api/employees/:id/activity-logs
 * @access  Private
 */
export const getEmployeeActivityLogs = async (req, res) => {
  try {
    const { id } = req.params;
    const adminEmail = req.user.email.toLowerCase();
    const idRegex = new RegExp(`^${id}$`, 'i');

    let query = { adminEmail };
    if (mongoose.Types.ObjectId.isValid(id)) {
      query.$or = [
        { _id: id },
        { employeeId: id },
        { employeeCode: id },
        { employeeId: idRegex },
        { employeeCode: idRegex }
      ];
    } else {
      query.$or = [
        { employeeId: id },
        { employeeCode: id },
        { employeeId: idRegex },
        { employeeCode: idRegex }
      ];
    }

    const employee = await Employee.findOne(query)
      .select('activityLogs createdAt name employeeId employeeCode adminEmail')
      .lean();
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    let logs = Array.isArray(employee.activityLogs) ? [...employee.activityLogs] : [];

    // If no edit logs exist yet, generate dynamic creation event
    if (logs.length === 0) {
      const createdDate = employee.createdAt ? new Date(employee.createdAt) : new Date();
      const day = String(createdDate.getDate()).padStart(2, '0');
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const month = months[createdDate.getMonth()];
      const year = createdDate.getFullYear();
      let hours = createdDate.getHours();
      const minutes = String(createdDate.getMinutes()).padStart(2, '0');
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      hours = hours ? hours : 12;
      const formattedTimestamp = `${day}-${month}-${year} ${hours}:${minutes} ${ampm}`;
      const isoDate = createdDate.toISOString().split('T')[0];

      logs.push({
        id: `log-create-${employee._id}`,
        action: `Employee record created (${employee.name || employee.employeeCode})`,
        performedBy: employee.adminEmail ? employee.adminEmail.split('@')[0] : 'Administrator',
        date: isoDate,
        timestamp: formattedTimestamp,
        createdAt: createdDate.toISOString()
      });
    }

    return res.status(200).json({
      success: true,
      count: logs.length,
      activityLogs: logs
    });
  } catch (error) {
    console.error('Error fetching employee activity logs:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch activity logs.' });
  }
};

