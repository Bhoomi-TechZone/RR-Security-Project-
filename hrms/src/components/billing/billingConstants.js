export const COMPANY_PROFILE = {
  name: 'RR Security & Facility Management Pvt. Ltd.',
  shortName: 'RR Security',
  addressLine1: 'Civil Lines, Station Road',
  cityStatePin: 'Bareilly - 243001, Uttar Pradesh, India',
  phone: '+91 98370 11223',
  email: 'billing@rrsecurity.in',
  gstin: '09RRSEC9999F1Z1',
  pan: 'RRSEC9999F',
  stateName: 'Uttar Pradesh',
  stateCode: '09',
  website: 'www.rrsecurity.in',
  placeOfSupply: '09 - Uttar Pradesh'
};

export const INDIAN_STATES = [
  '01 - Jammu and Kashmir',
  '02 - Himachal Pradesh',
  '03 - Punjab',
  '04 - Chandigarh',
  '05 - Uttarakhand',
  '06 - Haryana',
  '07 - Delhi',
  '08 - Rajasthan',
  '09 - Uttar Pradesh',
  '10 - Bihar',
  '11 - Sikkim',
  '12 - Arunachal Pradesh',
  '13 - Nagaland',
  '14 - Manipur',
  '15 - Mizoram',
  '16 - Tripura',
  '17 - Meghalaya',
  '18 - Assam',
  '19 - West Bengal',
  '20 - Jharkhand',
  '21 - Odisha',
  '22 - Chhattisgarh',
  '23 - Madhya Pradesh',
  '24 - Gujarat',
  '26 - Dadra and Nagar Haveli and Daman and Diu',
  '27 - Maharashtra',
  '29 - Karnataka',
  '30 - Goa',
  '31 - Lakshadweep',
  '32 - Kerala',
  '33 - Tamil Nadu',
  '34 - Puducherry',
  '35 - Andaman and Nicobar Islands',
  '36 - Telangana',
  '37 - Andhra Pradesh',
  '38 - Ladakh',
  '97 - Other Territory'
];

export const INVOICE_TYPES = [
  'Regular',
  'Export with Tax Payment',
  'Export without Tax Payment (bond/LUT)',
  'SEZ supplies with Tax payment',
  'SEZ supplies without Tax payment',
  'Deemed Export'
];

export const PAYMENT_TERMS = [
  { label: 'None', days: null },
  { label: 'On Receipt', days: 0 },
  { label: '7 Days', days: 7 },
  { label: '15 Days', days: 15 },
  { label: '30 Days', days: 30 },
  { label: '45 Days', days: 45 },
  { label: '60 Days', days: 60 },
  { label: 'Custom', days: null }
];

export const TAX_OPTIONS = [
  { label: 'Exempt (0%)', rate: 0 },
  { label: 'GST 5%', rate: 5 },
  { label: 'GST 12%', rate: 12 },
  { label: 'GST 18%', rate: 18 },
  { label: 'GST 28%', rate: 28 }
];

export const UNIT_OPTIONS = [
  'Nos',
  'Pcs',
  'Box',
  'Set',
  'Pair',
  'Kg',
  'Gram',
  'Litre',
  'Meter',
  'Guards',
  'Months',
  'Days',
  'Shifts',
  'Hours',
  'Contract'
];

export const MONTHLY_PRORATA_UNITS = ['Guards', 'Months'];

export const RATE_TIERS = [
  { key: 'baserate', label: 'Baserate' },
  { key: 'corporate', label: 'Corporate SLA' },
  { key: 'night', label: 'Night Shift' },
  { key: 'custom', label: 'Custom' }
];

export const CLIENT_PRESETS = [
  {
    id: 'CL-NEXUS-01',
    name: 'Nexus Corporate Towers',
    gstin: '07AAACN1234D1Z5',
    placeOfSupply: '07 - Delhi',
    billingAddress: 'Plot 45, Sector 18, Commercial Belt, Cyber City, New Delhi - 110075',
    shippingAddress: 'Plot 45, Sector 18, Commercial Belt, Cyber City, New Delhi - 110075',
    phone: '011-45678900',
    email: 'accounts@nexustowers.in'
  },
  {
    id: 'CL-ALPHA-02',
    name: 'Alpha Logistics Hub',
    gstin: '09AABCA9876E1Z2',
    placeOfSupply: '09 - Uttar Pradesh',
    billingAddress: 'Warehouse Complex 12, Transport Nagar, Bareilly, UP - 243001',
    shippingAddress: 'Warehouse Complex 12, Transport Nagar, Bareilly, UP - 243001',
    phone: '0581-2445566',
    email: 'finance@alphalogistics.co.in'
  },
  {
    id: 'CL-APEX-03',
    name: 'Apex Healthcare & Multi-Specialty',
    gstin: '07AAACA4455F1Z9',
    placeOfSupply: '07 - Delhi',
    billingAddress: 'Medical Enclave, Civil Lines, New Delhi - 110054',
    shippingAddress: 'Medical Enclave, Civil Lines, New Delhi - 110054',
    phone: '011-23987654',
    email: 'billing@apexhealthcare.org'
  },
  {
    id: 'CL-METRO-04',
    name: 'Metro Smart City Infrastructure',
    gstin: '09AAACM7788K1Z3',
    placeOfSupply: '09 - Uttar Pradesh',
    billingAddress: 'Smart City Administrative Block, Phase 2, Bareilly, UP - 243005',
    shippingAddress: 'Smart City Administrative Block, Phase 2, Bareilly, UP - 243005',
    phone: '0581-2510900',
    email: 'procure@metrosmartcity.gov.in'
  },
  {
    id: 'CL-HORIZON-05',
    name: 'Horizon Industrial Estate',
    gstin: '09AAACH5566L1Z4',
    placeOfSupply: '09 - Uttar Pradesh',
    billingAddress: 'Parsakhera Industrial Zone, Bareilly, Uttar Pradesh - 243502',
    shippingAddress: 'Parsakhera Industrial Zone, Bareilly, Uttar Pradesh - 243502',
    phone: '0581-2601122',
    email: 'accounts@horizonestate.in'
  }
];

export const SERVICE_ITEM_PRESETS = [
  {
    id: 'srv-guard',
    description: '24x7 Security Guard Deployment',
    sku: 'SEC-GD-01',
    hsnSac: '998521',
    taxRate: 18,
    unit: 'Guards',
    account: 'Manpower Services',
    rates: { baserate: 25000, corporate: 26500, night: 27500, custom: 25000 }
  },
  {
    id: 'srv-armed',
    description: 'Armed Security / Gunman Unit',
    sku: 'SEC-AR-02',
    hsnSac: '998521',
    taxRate: 18,
    unit: 'Guards',
    account: 'Manpower Services',
    rates: { baserate: 32000, corporate: 34000, night: 35500, custom: 32000 }
  },
  {
    id: 'srv-supervisor',
    description: 'Site Security Supervisor',
    sku: 'SEC-SV-03',
    hsnSac: '998521',
    taxRate: 18,
    unit: 'Nos',
    account: 'Supervisory Services',
    rates: { baserate: 30000, corporate: 32000, night: 33000, custom: 30000 }
  },
  {
    id: 'srv-sla',
    description: 'Night Patrol & Surveillance Compliance SLA',
    sku: 'SLA-PT-04',
    hsnSac: '998529',
    taxRate: 18,
    unit: 'Contract',
    account: 'SLA & Patrol',
    rates: { baserate: 10000, corporate: 15000, night: 12000, custom: 10000 }
  },
  {
    id: 'srv-housekeeping',
    description: 'Facility Housekeeping & Sanitization Staff',
    sku: 'FAC-HK-05',
    hsnSac: '998533',
    taxRate: 18,
    unit: 'Nos',
    account: 'Facility Services',
    rates: { baserate: 18000, corporate: 19500, night: 20500, custom: 18000 }
  }
];

export const BANK_ACCOUNTS = [
  {
    id: 'sbi',
    label: 'SBI Bank',
    accountNo: '30981234567890',
    accountName: 'RR Security & Facility Management Pvt. Ltd.',
    bankName: 'STATE BANK OF INDIA',
    branch: 'Civil Lines, Bareilly',
    ifsc: 'SBIN0001234'
  },
  {
    id: 'axis',
    label: 'Axis Bank',
    accountNo: '919020045671234',
    accountName: 'RR Security & Facility Management Pvt. Ltd.',
    bankName: 'AXIS BANK',
    branch: 'Station Road, Bareilly',
    ifsc: 'UTIB0000456'
  },
  {
    id: 'hdfc',
    label: 'HDFC Bank',
    accountNo: '50200034567891',
    accountName: 'RR Security & Facility Management Pvt. Ltd.',
    bankName: 'HDFC BANK',
    branch: 'Rampur Garden, Bareilly',
    ifsc: 'HDFC0000789'
  },
  {
    id: 'icici',
    label: 'ICICI Bank',
    accountNo: '018205001234',
    accountName: 'RR Security & Facility Management Pvt. Ltd.',
    bankName: 'ICICI BANK',
    branch: 'Civil Lines, Bareilly',
    ifsc: 'ICIC0000182'
  },
  {
    id: 'cash',
    label: 'Cash',
    accountNo: '-',
    accountName: 'Cash Counter Settlement',
    bankName: 'CASH',
    branch: 'Head Office',
    ifsc: '-'
  }
];

export const formatDateDMY = (dateStr) => {
  if (!dateStr) return '-';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateStr;
};

export const formatINR = (amount) => {
  const num = Number(amount) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
};

export const computeLineAmounts = (
  item,
  taxMode = 'exclusive',
  discountType = 'percent'
) => {
  const qty = parseFloat(item.qty) || 0;
  const rate = parseFloat(item.rate) || 0;
  const rawDiscount = Math.max(0, parseFloat(item.discount) || 0);
  const taxRate = parseFloat(item.taxRate) || 0;

  const unit = item.unit || 'Nos';
  const isMonthlyProrata = MONTHLY_PRORATA_UNITS.includes(unit);
  const monthDays = Math.max(1, parseFloat(item.monthDays) || 30);
  const workedDays =
    item.workedDays !== undefined && item.workedDays !== ''
      ? Math.max(0, parseFloat(item.workedDays) || 0)
      : monthDays;

  const effectiveUnits = isMonthlyProrata
    ? Math.max(0, workedDays / monthDays)
    : qty;
  const grossBeforeDiscount = effectiveUnits * rate;
  const discountedAmount =
    discountType === 'flat'
      ? Math.max(0, grossBeforeDiscount - rawDiscount)
      : grossBeforeDiscount * (1 - Math.min(100, rawDiscount) / 100);

  if (taxMode === 'inclusive') {
    const taxable = taxRate > 0 ? discountedAmount / (1 + taxRate / 100) : discountedAmount;
    const taxAmount = discountedAmount - taxable;
    return {
      taxableAmount: taxable,
      taxAmount,
      lineTotal: discountedAmount
    };
  }

  const taxAmount = taxableAmountWithPct(discountedAmount, taxRate);
  return {
    taxableAmount: discountedAmount,
    taxAmount,
    lineTotal: discountedAmount
  };
};

function taxableAmountWithPct(base, pct) {
  return (base * pct) / 100;
}

export const computeInvoiceTotals = ({
  items = [],
  taxMode = 'exclusive',
  discountType = 'percent',
  placeOfSupply = '09 - Uttar Pradesh',
  roundOff = 0,
  invoiceType = 'Regular'
}) => {
  const isZeroTaxType =
    invoiceType === 'Export without Tax Payment (bond/LUT)' ||
    invoiceType === 'SEZ supplies without Tax payment';

  let subTotal = 0;
  let totalTax = 0;

  items.forEach((item) => {
    const effectiveItem = isZeroTaxType ? { ...item, taxRate: 0 } : item;
    const { taxableAmount, taxAmount } = computeLineAmounts(
      effectiveItem,
      taxMode,
      discountType
    );
    subTotal += taxableAmount;
    totalTax += taxAmount;
  });

  const isIntraState =
    !placeOfSupply || placeOfSupply.startsWith(COMPANY_PROFILE.stateCode);

  const cgst = isIntraState ? totalTax / 2 : 0;
  const sgst = isIntraState ? totalTax / 2 : 0;
  const igst = isIntraState ? 0 : totalTax;
  const roundVal = parseFloat(roundOff) || 0;
  const grandTotal = Math.max(0, subTotal + totalTax + roundVal);

  return {
    subTotal,
    totalTax,
    cgst,
    sgst,
    igst,
    isIntraState,
    roundOff: roundVal,
    grandTotal
  };
};

export const normalizeInvoiceToItems = (inv) => {
  if (Array.isArray(inv.items) && inv.items.length > 0) {
    return inv.items;
  }
  const items = [
    {
      id: `item-${inv.id}-1`,
      description: '24x7 Security Guard Deployment',
      sku: 'SEC-GD-01',
      hsnSac: '998521',
      taxRate: 18,
      qty: inv.guardCount || 1,
      unit: 'Guards',
      rate: inv.ratePerGuard || 25000,
      discount: 0,
      account: 'Manpower Services'
    }
  ];
  if (inv.slaCharges && inv.slaCharges > 0) {
    items.push({
      id: `item-${inv.id}-2`,
      description: 'Night Patrol & Surveillance Compliance SLA',
      sku: 'SLA-PT-04',
      hsnSac: '998529',
      taxRate: 18,
      qty: 1,
      unit: 'Contract',
      rate: inv.slaCharges,
      discount: 0,
      account: 'SLA & Patrol'
    });
  }
  return items;
};

export const numberToIndianWords = (num) => {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return 'INR Zero Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (val) => {
    if (val === 0) return '';
    if (val < 20) return ones[val];
    return `${tens[Math.floor(val / 10)]}${val % 10 ? ' ' + ones[val % 10] : ''}`;
  };

  const threeDigits = (val) => {
    if (val === 0) return '';
    const h = Math.floor(val / 100);
    const rem = val % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && rem ? ' ' : ''}${twoDigits(rem)}`;
  };

  let remaining = n;
  const crore = Math.floor(remaining / 10000000);
  remaining %= 10000000;
  const lakh = Math.floor(remaining / 100000);
  remaining %= 100000;
  const thousand = Math.floor(remaining / 1000);
  remaining %= 1000;

  const parts = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (remaining) parts.push(threeDigits(remaining));

  return `INR ${parts.join(' ')} Only`;
};

export const numberToIndianWordsWithPaise = (num) => {
  const val = Number(num) || 0;
  const rupees = Math.floor(val);
  const paise = Math.round((val - rupees) * 100);
  if (rupees === 0 && paise === 0) return 'INR Zero Only';
  const rupeeText = rupees > 0 ? numberToIndianWords(rupees).replace(/ Only$/, '') : 'INR Zero';
  if (paise > 0) {
    const paiseText = numberToIndianWords(paise).replace(/^INR /, '').replace(/ Only$/, '');
    return `${rupeeText} and ${paiseText} paise Only`;
  }
  return `${rupeeText} Only`;
};
