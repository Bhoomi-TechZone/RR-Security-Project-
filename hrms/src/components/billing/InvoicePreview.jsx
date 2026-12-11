import React, { useState, useMemo } from 'react';
import {
  Plus,
  Printer,
  ChevronDown,
  Edit3,
  X,
  CreditCard,
  Send,
  Trash2,
  Download
} from 'lucide-react';
import styles from './InvoicePreview.module.css';
import rrLogo from '../../assets/rrlogo.png';
import Dropdown from '../common/Dropdown';
import {
  COMPANY_PROFILE,
  BANK_ACCOUNTS,
  MONTHLY_PRORATA_UNITS,
  formatDateDMY,
  formatINR,
  normalizeInvoiceToItems,
  computeLineAmounts,
  computeInvoiceTotals,
  numberToIndianWords,
  numberToIndianWordsWithPaise
} from './billingConstants';

function InvoicePreview({
  invoices = [],
  selectedInvoice,
  onSelectInvoice,
  onCreateNew,
  onEditInvoice,
  onRecordPayment,
  onMarkStatus,
  onVoidInvoice,
  onDownloadPdf,
  onClose
}) {
  const [printCopyLabel, setPrintCopyLabel] = useState('ORIGINAL');

  const activeInv = selectedInvoice || invoices[0];

  const { items, totals, bank } = useMemo(() => {
    if (!activeInv) {
      return { items: [], totals: null, bank: BANK_ACCOUNTS[0] };
    }
    const lineItems = normalizeInvoiceToItems(activeInv);
    const computedTotals = computeInvoiceTotals({
      items: lineItems,
      taxMode: activeInv.taxMode || 'exclusive',
      discountType: activeInv.discountType || 'percent',
      placeOfSupply: activeInv.placeOfSupply || '09 - Uttar Pradesh',
      roundOff: activeInv.roundOff || 0,
      invoiceType: activeInv.invoiceType || 'Regular'
    });
    const matchedBank =
      BANK_ACCOUNTS.find((b) => b.id === activeInv.bankId) || BANK_ACCOUNTS[0];
    return { items: lineItems, totals: computedTotals, bank: matchedBank };
  }, [activeInv]);

  if (!activeInv) return null;

  const statusLower = (activeInv.status || 'pending').toLowerCase();
  const isDraft = statusLower === 'draft';
  const isPaid = statusLower === 'paid';
  const isIntraState = totals?.isIntraState !== false;

  const parseStateParts = (posStr) => {
    const raw = String(posStr || '09 - Uttar Pradesh').trim();
    const parts = raw.split(' - ');
    if (parts.length >= 2) {
      return { code: parts[0].trim(), name: parts.slice(1).join(' - ').trim() };
    }
    return { code: '09', name: raw };
  };

  const sellerState = {
    code: COMPANY_PROFILE.stateCode || '09',
    name: COMPANY_PROFILE.stateName || 'Uttar Pradesh'
  };
  const buyerState = parseStateParts(activeInv.placeOfSupply);

  const subTotalVal = Number(totals?.subTotal ?? activeInv.baseAmount) || 0;
  const totalTaxVal = Number(totals?.totalTax ?? activeInv.gstAmount) || 0;
  const roundOffVal = Number(totals?.roundOff) || 0;
  const grandTotalVal = Number(totals?.grandTotal ?? activeInv.grossAmount) || 0;

  const effectiveGstRate =
    items.length > 0 &&
    items.every((i) => Number(i.taxRate ?? 18) === Number(items[0].taxRate ?? 18))
      ? Number(items[0].taxRate ?? 18)
      : subTotalVal > 0
      ? Number(((totalTaxVal / subTotalVal) * 100).toFixed(2))
      : 18;
  const halfGstRate = Number((effectiveGstRate / 2).toFixed(2));

  // Group items by HSN/SAC for the HSN Tax Summary Table
  const hsnSummaryRows = (() => {
    const map = new Map();
    items.forEach((item) => {
      const hsn = item.hsnSac || '998521';
      const rate = Number(item.taxRate ?? 18);
      const key = `${hsn}__${rate}`;
      const { taxableAmount, taxAmount } = computeLineAmounts(
        item,
        activeInv.taxMode || 'exclusive',
        activeInv.discountType || 'percent'
      );
      if (!map.has(key)) {
        map.set(key, {
          hsn,
          taxRate: rate,
          taxableValue: 0,
          totalTax: 0
        });
      }
      const entry = map.get(key);
      entry.taxableValue += taxableAmount;
      entry.totalTax += taxAmount;
    });
    return Array.from(map.values()).map((row) => ({
      ...row,
      halfRate: Number((row.taxRate / 2).toFixed(2)),
      cgstAmt: isIntraState ? row.totalTax / 2 : 0,
      sgstAmt: isIntraState ? row.totalTax / 2 : 0,
      igstAmt: isIntraState ? 0 : row.totalTax
    }));
  })();

  const triggerStandalonePrint = (copyType) => {
    const printNode = document.getElementById('printable-tax-invoice');
    if (!printNode) return;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    const itemRowsHtml = items
      .map((item, idx) => {
        const { lineTotal } = computeLineAmounts(
          item,
          activeInv.taxMode || 'exclusive',
          activeInv.discountType || 'percent'
        );
        const unit = item.unit || 'Nos';
        const isMonthly = MONTHLY_PRORATA_UNITS.includes(unit);
        const showDays =
          isMonthly &&
          item.workedDays !== undefined &&
          item.monthDays !== undefined &&
          Number(item.workedDays) !== Number(item.monthDays);
        return `
          <tr>
            <td class="c-center">${idx + 1}</td>
            <td>
              <div class="desc-bold">${item.description || ''}</div>
              ${showDays ? `<div class="desc-sub">(${item.workedDays}/${item.monthDays} Days)</div>` : ''}
            </td>
            <td class="c-center">${item.hsnSac || '-'}</td>
            <td class="c-right"></td>
            <td class="c-right">${item.qty || ''} ${unit}</td>
            <td class="c-right">${formatINR(item.rate)}</td>
            <td class="c-center">${unit}</td>
            <td class="c-right"><strong>${formatINR(lineTotal)}</strong></td>
          </tr>
        `;
      })
      .join('');

    const taxInsideParticularsHtml = isIntraState
      ? `
        <tr>
          <td></td>
          <td class="tax-lbl">CGST@ ${halfGstRate}%</td>
          <td></td><td></td><td></td>
          <td class="c-right">${halfGstRate}</td>
          <td class="c-center">%</td>
          <td class="c-right"><strong>${formatINR(totals?.cgst ?? totalTaxVal / 2)}</strong></td>
        </tr>
        <tr>
          <td></td>
          <td class="tax-lbl">SGST@ ${halfGstRate}%</td>
          <td></td><td></td><td></td>
          <td class="c-right">${halfGstRate}</td>
          <td class="c-center">%</td>
          <td class="c-right"><strong>${formatINR(totals?.sgst ?? totalTaxVal / 2)}</strong></td>
        </tr>
      `
      : `
        <tr>
          <td></td>
          <td class="tax-lbl">IGST@${effectiveGstRate}%</td>
          <td></td><td></td><td></td>
          <td class="c-right">${effectiveGstRate}</td>
          <td class="c-center">%</td>
          <td class="c-right"><strong>${formatINR(totals?.igst ?? totalTaxVal)}</strong></td>
        </tr>
      `;

    const roundOffRowHtml =
      roundOffVal !== 0
        ? `
          <tr>
            <td></td>
            <td><span class="round-lbl">${roundOffVal < 0 ? 'Less : &nbsp; ' : ''}Round Off</span></td>
            <td></td><td></td><td></td><td></td><td></td>
            <td class="c-right"><strong>${roundOffVal < 0 ? `(-)${formatINR(Math.abs(roundOffVal))}` : formatINR(roundOffVal)}</strong></td>
          </tr>
        `
        : '';

    const hsnHeadHtml = isIntraState
      ? `
        <tr>
          <th rowspan="2">HSN/SAC</th>
          <th rowspan="2">Taxable<br/>Value</th>
          <th colspan="2">CGST</th>
          <th colspan="2">SGST/UTGST</th>
          <th rowspan="2">Total<br/>Tax Amount</th>
        </tr>
        <tr>
          <th>Rate</th><th>Amount</th>
          <th>Rate</th><th>Amount</th>
        </tr>
      `
      : `
        <tr>
          <th rowspan="2">HSN/SAC</th>
          <th rowspan="2">Taxable<br/>Value</th>
          <th colspan="2">IGST</th>
          <th rowspan="2">Total<br/>Tax Amount</th>
        </tr>
        <tr>
          <th>Rate</th><th>Amount</th>
        </tr>
      `;

    const hsnBodyHtml = hsnSummaryRows
      .map((r) =>
        isIntraState
          ? `
            <tr>
              <td>${r.hsn}</td>
              <td class="c-right">${formatINR(r.taxableValue)}</td>
              <td class="c-right">${r.halfRate}%</td>
              <td class="c-right">${formatINR(r.cgstAmt)}</td>
              <td class="c-right">${r.halfRate}%</td>
              <td class="c-right">${formatINR(r.sgstAmt)}</td>
              <td class="c-right">${formatINR(r.totalTax)}</td>
            </tr>
          `
          : `
            <tr>
              <td>${r.hsn}</td>
              <td class="c-right">${formatINR(r.taxableValue)}</td>
              <td class="c-right">${r.taxRate}%</td>
              <td class="c-right">${formatINR(r.igstAmt)}</td>
              <td class="c-right">${formatINR(r.totalTax)}</td>
            </tr>
          `
      )
      .join('');

    const hsnTotalHtml = isIntraState
      ? `
        <tr class="hsn-tot">
          <td class="c-right">Total</td>
          <td class="c-right">${formatINR(subTotalVal)}</td>
          <td></td>
          <td class="c-right">${formatINR(totals?.cgst ?? totalTaxVal / 2)}</td>
          <td></td>
          <td class="c-right">${formatINR(totals?.sgst ?? totalTaxVal / 2)}</td>
          <td class="c-right">${formatINR(totalTaxVal)}</td>
        </tr>
      `
      : `
        <tr class="hsn-tot">
          <td class="c-right">Total</td>
          <td class="c-right">${formatINR(subTotalVal)}</td>
          <td></td>
          <td class="c-right">${formatINR(totals?.igst ?? totalTaxVal)}</td>
          <td class="c-right">${formatINR(totalTaxVal)}</td>
        </tr>
      `;

    doc.open();
    doc.write(`
      <!doctype html>
      <html>
        <head>
          <title>Tax Invoice - ${activeInv.invoiceNo}</title>
          <style>
            @page { size: A4; margin: 8mm; }
            * { box-sizing: border-box; }
            html, body { height: 100%; margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 10.5px; line-height: 1.32; }
            .sheet { position: relative; width: 100%; min-height: 277mm; display: flex; flex-direction: column; }
            .watermark { position: absolute; top: 44%; left: 50%; transform: translate(-50%, -50%) rotate(-24deg); font-size: 72px; font-weight: 800; color: rgba(148,163,184,0.18); letter-spacing: 0.18em; pointer-events: none; }
            .title-row { position: relative; text-align: center; margin-bottom: 5px; }
            .title-row h1 { font-size: 14px; margin: 0; font-weight: 700; }
            .copy-tag { position: absolute; right: 0; top: 1px; font-size: 9.5px; font-weight: 600; color: #475569; }
            .outer-box { border: 1px solid #1e293b; flex: 1; display: flex; flex-direction: column; }
            .hdr-grid { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #1e293b; }
            .hdr-left { border-right: 1px solid #1e293b; display: flex; flex-direction: column; }
            .seller-box { display: flex; gap: 9px; padding: 6px 8px; border-bottom: 1px solid #1e293b; align-items: flex-start; }
            .logo-circle { width: 64px; height: 64px; border-radius: 50%; border: 1.5px solid #475569; display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0; padding: 4px; }
            .logo-circle img { width: 100%; height: 100%; object-fit: contain; }
            .c-name { font-size: 11.5px; font-weight: 700; margin-bottom: 2px; }
            .p-box { padding: 5px 8px; border-bottom: 1px solid #1e293b; }
            .p-box-last { padding: 5px 8px; }
            .p-lbl { font-size: 9.5px; color: #334155; margin-bottom: 1px; }
            .p-nm { font-size: 11px; font-weight: 700; margin-bottom: 2px; }
            .kv-tbl { border-collapse: collapse; font-size: 10px; }
            .kv-tbl td { padding: 0.5px 6px 0.5px 0; vertical-align: top; }
            .kv-tbl td:first-child { min-width: 80px; }
            .hdr-right { display: flex; flex-direction: column; }
            .meta-grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
            .meta-grid td { border-bottom: 1px solid #1e293b; border-right: 1px solid #1e293b; padding: 3px 6px; vertical-align: top; height: 30px; }
            .meta-grid td:last-child { border-right: none; }
            .m-lbl { font-size: 9px; color: #334155; margin-bottom: 2px; }
            .m-val { font-size: 10.5px; font-weight: 700; }
            .terms-del { padding: 4px 6px; flex: 1; min-height: 44px; }
            .part-wrap { flex: 1; display: flex; flex-direction: column; }
            table.part { width: 100%; height: 100%; border-collapse: collapse; }
            table.part th, table.part td { border-right: 1px solid #1e293b; padding: 3px 6px; vertical-align: top; font-size: 10.5px; }
            table.part th:last-child, table.part td:last-child { border-right: none; }
            table.part thead th { border-bottom: 1px solid #1e293b; font-weight: 500; text-align: center; padding: 3px 5px; }
            .sub-th th { border-top: 1px solid #1e293b; font-size: 9px; padding: 2px 4px; }
            .c-center { text-align: center !important; }
            .c-right { text-align: right !important; font-variant-numeric: tabular-nums; }
            .desc-bold { font-weight: 700; }
            .desc-sub { font-size: 9.5px; color: #475569; }
            .tax-lbl { text-align: right; font-weight: 700; padding-right: 10px !important; }
            .round-lbl { font-style: italic; font-weight: 600; }
            .spacer-row td { height: 100%; padding: 0; }
            .tot-row td { border-top: 1px solid #1e293b; border-bottom: 1px solid #1e293b; padding: 4px 6px; font-weight: 700; font-size: 11px; }
            .words-sec { padding: 4px 8px 6px; border-bottom: 1px solid #1e293b; }
            .words-top { display: flex; justify-content: space-between; font-size: 9.5px; }
            .words-val { font-size: 11px; font-weight: 700; margin-top: 2px; }
            table.hsn { width: 100%; border-collapse: collapse; border-bottom: 1px solid #1e293b; }
            table.hsn th, table.hsn td { border-right: 1px solid #1e293b; border-bottom: 1px solid #1e293b; padding: 3px 6px; font-size: 9.5px; }
            table.hsn th:last-child, table.hsn td:last-child { border-right: none; }
            table.hsn tr:last-child td { border-bottom: none; }
            table.hsn th { font-weight: 500; text-align: center; }
            .hsn-tot td { font-weight: 700; }
            .tax-words { padding: 4px 8px 6px; font-size: 10px; }
            .ftr-grid { display: grid; grid-template-columns: 1.05fr 0.95fr; margin-top: auto; }
            .ftr-left { padding: 5px 8px; display: flex; flex-direction: column; justify-content: space-between; gap: 5px; }
            .decl-title { text-decoration: underline; margin-bottom: 2px; }
            .ftr-right { display: flex; flex-direction: column; }
            .bank-box { padding: 4px 8px 6px; border-bottom: 1px solid #1e293b; font-size: 9.5px; }
            .bank-kv { border-collapse: collapse; width: 100%; font-size: 9.5px; }
            .bank-kv td { padding: 0.5px 4px 0.5px 0; }
            .bank-kv td:first-child { width: 98px; }
            .sig-box { border-left: 1px solid #1e293b; padding: 5px 8px; min-height: 52px; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-end; flex: 1; }
            .comp-gen { text-align: center; font-size: 9.5px; color: #334155; padding-top: 5px; }
          </style>
        </head>
        <body>
          <div class="sheet">
            ${isDraft ? '<div class="watermark">DRAFT</div>' : ''}
            <div class="title-row">
              <h1>Tax Invoice</h1>
              <span class="copy-tag">${copyType}</span>
            </div>
            <div class="outer-box">
              <div class="hdr-grid">
                <div class="hdr-left">
                  <div class="seller-box">
                    <div class="logo-circle"><img src="${rrLogo}" alt="Logo" /></div>
                    <div>
                      <div class="c-name">${COMPANY_PROFILE.name}</div>
                      <div>${COMPANY_PROFILE.addressLine1}</div>
                      <div>${COMPANY_PROFILE.cityStatePin}</div>
                      <div>GSTIN/UIN: ${COMPANY_PROFILE.gstin}</div>
                      <div>State Name : ${sellerState.name}, Code : ${sellerState.code}</div>
                      <div>Contact : ${COMPANY_PROFILE.phone}</div>
                      <div>E-Mail : ${COMPANY_PROFILE.email}</div>
                      <div>${COMPANY_PROFILE.website || ''}</div>
                    </div>
                  </div>
                  <div class="p-box">
                    <div class="p-lbl">Consignee (Ship to)</div>
                    <div class="p-nm">${activeInv.clientName}</div>
                    <div>${activeInv.shippingAddress || activeInv.billingAddress || activeInv.address || '-'}</div>
                    <table class="kv-tbl">
                      <tr><td>GSTIN/UIN</td><td>: ${activeInv.gstin || 'Unregistered'}</td></tr>
                      <tr><td>State Name</td><td>: ${buyerState.name}, Code : ${buyerState.code}</td></tr>
                    </table>
                  </div>
                  <div class="p-box-last">
                    <div class="p-lbl">Buyer (Bill to)</div>
                    <div class="p-nm">${activeInv.clientName}</div>
                    <div>${activeInv.billingAddress || activeInv.address || '-'}</div>
                    <table class="kv-tbl">
                      <tr><td>GSTIN/UIN</td><td>: ${activeInv.gstin || 'Unregistered'}</td></tr>
                      <tr><td>State Name</td><td>: ${buyerState.name}, Code : ${buyerState.code}</td></tr>
                      <tr><td>Place of Supply</td><td>: ${buyerState.name}</td></tr>
                    </table>
                  </div>
                </div>
                <div class="hdr-right">
                  <table class="meta-grid">
                    <tr>
                      <td><div class="m-lbl">Invoice No.</div><div class="m-val">${activeInv.invoiceNo}</div></td>
                      <td><div class="m-lbl">Dated</div><div class="m-val">${formatDateDMY(activeInv.issueDate)}</div></td>
                    </tr>
                    <tr>
                      <td><div class="m-lbl">Delivery Note</div><div class="m-val">${activeInv.deliveryNote || ''}</div></td>
                      <td><div class="m-lbl">Mode/Terms of Payment</div><div class="m-val">${activeInv.paymentTerm || ''}</div></td>
                    </tr>
                    <tr>
                      <td><div class="m-lbl">Reference No. &amp; Date.</div><div class="m-val">${activeInv.referenceNo || ''}</div></td>
                      <td><div class="m-lbl">Other References</div><div class="m-val">${activeInv.otherReferences || ''}</div></td>
                    </tr>
                    <tr>
                      <td><div class="m-lbl">Buyer's Order No.</div><div class="m-val">${activeInv.orderNo || ''}</div></td>
                      <td><div class="m-lbl">Dated</div><div class="m-val">${activeInv.orderDate ? formatDateDMY(activeInv.orderDate) : ''}</div></td>
                    </tr>
                    <tr>
                      <td><div class="m-lbl">Dispatch Doc No.</div><div class="m-val"></div></td>
                      <td><div class="m-lbl">Delivery Note Date</div><div class="m-val"></div></td>
                    </tr>
                    <tr>
                      <td><div class="m-lbl">Dispatched through</div><div class="m-val"></div></td>
                      <td><div class="m-lbl">Destination</div><div class="m-val"></div></td>
                    </tr>
                  </table>
                  <div class="terms-del">
                    <div class="m-lbl">Terms of Delivery</div>
                    <div>${activeInv.termsConditions || ''}</div>
                  </div>
                </div>
              </div>

              <div class="part-wrap">
                <table class="part">
                  <thead>
                    <tr>
                      <th rowspan="2" style="width:28px;">Sl<br/>No.</th>
                      <th rowspan="2">Particulars</th>
                      <th rowspan="2" style="width:68px;">HSN/SAC</th>
                      <th colspan="2" style="width:110px;">Quantity</th>
                      <th rowspan="2" style="width:62px;">Rate</th>
                      <th rowspan="2" style="width:40px;">per</th>
                      <th rowspan="2" style="width:88px;">Amount</th>
                    </tr>
                    <tr class="sub-th">
                      <th style="width:55px;">Shipped</th>
                      <th style="width:55px;">Billed</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${itemRowsHtml}
                    ${taxInsideParticularsHtml}
                    ${roundOffRowHtml}
                    <tr class="spacer-row">
                      <td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr class="tot-row">
                      <td></td>
                      <td class="c-right">Total</td>
                      <td></td><td></td><td></td><td></td><td></td>
                      <td class="c-right">₹ ${formatINR(grandTotalVal)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div class="words-sec">
                <div class="words-top">
                  <span>Amount Chargeable (in words)</span>
                  <span style="font-style:italic;">E. &amp; O.E</span>
                </div>
                <div class="words-val">${numberToIndianWords(grandTotalVal)}</div>
              </div>

              <table class="hsn">
                <thead>${hsnHeadHtml}</thead>
                <tbody>
                  ${hsnBodyHtml}
                  ${hsnTotalHtml}
                </tbody>
              </table>

              <div class="tax-words">
                Tax Amount (in words) : <strong>${numberToIndianWordsWithPaise(totalTaxVal)}</strong>
              </div>

              <div class="ftr-grid">
                <div class="ftr-left">
                  <div>
                    <div style="font-style:italic;">Remarks:</div>
                    <div>${activeInv.billingPeriod ? `Bill for the month of ${activeInv.billingPeriod}` : activeInv.notes || ''}</div>
                  </div>
                  <div>
                    <span>Company's PAN</span> &nbsp;&nbsp;&nbsp; : &nbsp; <strong>${COMPANY_PROFILE.pan}</strong>
                  </div>
                  <div style="font-size:9.5px;">
                    <div class="decl-title">Declaration</div>
                    <div>We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
                  </div>
                </div>
                <div class="ftr-right">
                  <div class="bank-box">
                    <div>Company's Bank Details</div>
                    <table class="bank-kv">
                      <tr><td>A/c Holder's Name</td><td>: <strong>${bank.accountName}</strong></td></tr>
                      <tr><td>Bank Name</td><td>: <strong>${bank.bankName}</strong></td></tr>
                      <tr><td>A/c No.</td><td>: <strong>${bank.accountNo}</strong></td></tr>
                      <tr><td>Branch &amp; IFS Code</td><td>: <strong>${bank.branch} &amp; ${bank.ifsc}</strong></td></tr>
                    </table>
                  </div>
                  <div class="sig-box">
                    <div style="font-weight:700;">for ${COMPANY_PROFILE.name}</div>
                    <div>Authorised Signatory</div>
                  </div>
                </div>
              </div>
            </div>
            <div class="comp-gen">This is a Computer Generated Invoice</div>
          </div>
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1000);
    }, 250);
  };

  const handlePrint = (copyType) => {
    setPrintCopyLabel(copyType);
    triggerStandalonePrint(copyType);
  };

  return (
    <div className={styles.splitWrapper}>
      {/* Left Sidebar: All Invoices List (Hidden when printing) */}
      <aside className={styles.leftSidebar}>
        <div className={styles.sidebarHeader}>
          <span className={styles.sidebarTitle}>All Invoices</span>
          <button
            type="button"
            className={styles.sidebarAddBtn}
            onClick={onCreateNew}
            title="New Invoice"
          >
            <Plus size={14} />
          </button>
        </div>

        <div className={styles.sidebarList}>
          {invoices.map((inv) => {
            const isActive = inv.id === activeInv.id;
            const sLower = (inv.status || 'pending').toLowerCase();
            return (
              <button
                key={inv.id}
                type="button"
                className={`${styles.sidebarItem} ${isActive ? styles.sidebarItemActive : ''}`}
                onClick={() => onSelectInvoice(inv)}
              >
                <div className={styles.sidebarItemTop}>
                  <span className={styles.sidebarClient}>{inv.clientName}</span>
                  <span className={styles.sidebarAmount}>₹{formatINR(inv.grossAmount)}</span>
                </div>
                <div className={styles.sidebarItemBottom}>
                  <span className={styles.sidebarMeta}>
                    {formatDateDMY(inv.issueDate)} &nbsp; {inv.invoiceNo}
                  </span>
                  <span
                    className={`${styles.sidebarStatus} ${
                      sLower === 'paid'
                        ? styles.statusPaid
                        : sLower === 'overdue'
                          ? styles.statusOverdue
                          : sLower === 'draft'
                            ? styles.statusDraft
                            : styles.statusOpen
                    }`}
                  >
                    {sLower === 'pending' ? 'Open' : inv.status}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Pane: Toolbar + A4 Tax Invoice Sheet */}
      <div className={styles.rightPane}>
        <div className={styles.detailToolbar}>
          <div className={styles.toolbarLeft}>
            {isDraft && <span className={styles.draftBadge}>DRAFT</span>}
          </div>

          <div className={styles.toolbarActions}>
            {/* Print Split Dropdown */}
            <div className={styles.printSplitGroup}>
              <button
                type="button"
                className={styles.printMainBtn}
                onClick={() => handlePrint('ORIGINAL')}
              >
                <Printer size={13} />
                <span>Print</span>
              </button>
              <Dropdown
                align="right"
                trigger={
                  <button
                    type="button"
                    className={styles.printCaretBtn}
                    aria-label="Print options"
                  >
                    <ChevronDown size={13} />
                  </button>
                }
              >
                <ul className={styles.menuList}>
                  <li>
                    <button
                      type="button"
                      className={styles.menuItem}
                      onClick={() => handlePrint('ORIGINAL')}
                    >
                      Print Original
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className={styles.menuItem}
                      onClick={() => handlePrint('DUPLICATE')}
                    >
                      Print Duplicate
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className={styles.menuItem}
                      onClick={() => handlePrint('TRIPLICATE')}
                    >
                      Print Triplicate
                    </button>
                  </li>
                </ul>
              </Dropdown>
            </div>

            {!isPaid && (
              <button
                type="button"
                className={styles.editGreenBtn}
                onClick={() => onEditInvoice(activeInv)}
              >
                <Edit3 size={13} />
                <span>Edit</span>
              </button>
            )}

            <Dropdown
              align="right"
              trigger={
                <button type="button" className={styles.actionGrayBtn}>
                  <span>Action</span>
                  <ChevronDown size={13} />
                </button>
              }
            >
              <ul className={styles.menuList}>
                {isDraft && (
                  <li>
                    <button
                      type="button"
                      className={styles.menuItem}
                      onClick={() => onMarkStatus(activeInv.id, 'Pending')}
                    >
                      <Send size={13} />
                      <span>Mark as Open</span>
                    </button>
                  </li>
                )}
                {!isPaid && !isDraft && (
                  <li>
                    <button
                      type="button"
                      className={styles.menuItem}
                      onClick={() => onRecordPayment(activeInv)}
                      style={{ color: '#059669' }}
                    >
                      <CreditCard size={13} color="#059669" />
                      <span>Record Payment</span>
                    </button>
                  </li>
                )}
                <li>
                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => {
                      triggerStandalonePrint(printCopyLabel);
                      if (onDownloadPdf) onDownloadPdf(activeInv);
                    }}
                  >
                    <Download size={13} />
                    <span>Download PDF</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className={`${styles.menuItem} ${styles.deleteItem}`}
                    onClick={() => onVoidInvoice(activeInv)}
                  >
                    <Trash2 size={13} />
                    <span>Void Invoice</span>
                  </button>
                </li>
              </ul>
            </Dropdown>

            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              title="Back to All Invoices"
              aria-label="Close Preview"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Printable A4 Tax Invoice Document (Tally-Style Full A4 Page) */}
        <div className={styles.a4Sheet} id="printable-tax-invoice">
          {isDraft && <div className={styles.watermark}>DRAFT</div>}

          <div className={styles.tallyTitleRow}>
            <h1 className={styles.taxInvoiceHeading}>Tax Invoice</h1>
            <span className={styles.copyTagRight}>{printCopyLabel}</span>
          </div>

          <div className={styles.tallyOuterBox}>
            {/* Header Grid */}
            <div className={styles.tallyHeaderGrid}>
              <div className={styles.tallyHeaderLeft}>
                <div className={styles.sellerBox}>
                  <div className={styles.brandLogoCircle}>
                    <img
                      src={rrLogo}
                      alt="RR Security & Facilities"
                      className={styles.brandLogoImg}
                    />
                  </div>
                  <div>
                    <h2 className={styles.companyName}>{COMPANY_PROFILE.name}</h2>
                    <p className={styles.infoLine}>{COMPANY_PROFILE.addressLine1}</p>
                    <p className={styles.infoLine}>{COMPANY_PROFILE.cityStatePin}</p>
                    <p className={styles.infoLine}>GSTIN/UIN: {COMPANY_PROFILE.gstin}</p>
                    <p className={styles.infoLine}>
                      State Name : {sellerState.name}, Code : {sellerState.code}
                    </p>
                    <p className={styles.infoLine}>Contact : {COMPANY_PROFILE.phone}</p>
                    <p className={styles.infoLine}>E-Mail : {COMPANY_PROFILE.email}</p>
                    {COMPANY_PROFILE.website && (
                      <p className={styles.infoLine}>{COMPANY_PROFILE.website}</p>
                    )}
                  </div>
                </div>

                <div className={styles.partyBox}>
                  <div className={styles.partyLabel}>Consignee (Ship to)</div>
                  <div className={styles.partyName}>{activeInv.clientName}</div>
                  <div className={styles.infoLine}>
                    {activeInv.shippingAddress || activeInv.billingAddress || activeInv.address || '-'}
                  </div>
                  <table className={styles.partyKvTable}>
                    <tbody>
                      <tr>
                        <td>GSTIN/UIN</td>
                        <td>: {activeInv.gstin || 'Unregistered'}</td>
                      </tr>
                      <tr>
                        <td>State Name</td>
                        <td>
                          : {buyerState.name}, Code : {buyerState.code}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className={styles.partyBoxLast}>
                  <div className={styles.partyLabel}>Buyer (Bill to)</div>
                  <div className={styles.partyName}>{activeInv.clientName}</div>
                  <div className={styles.infoLine}>
                    {activeInv.billingAddress || activeInv.address || '-'}
                  </div>
                  <table className={styles.partyKvTable}>
                    <tbody>
                      <tr>
                        <td>GSTIN/UIN</td>
                        <td>: {activeInv.gstin || 'Unregistered'}</td>
                      </tr>
                      <tr>
                        <td>State Name</td>
                        <td>
                          : {buyerState.name}, Code : {buyerState.code}
                        </td>
                      </tr>
                      <tr>
                        <td>Place of Supply</td>
                        <td>: {buyerState.name}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className={styles.tallyHeaderRight}>
                <table className={styles.metaGridTable}>
                  <tbody>
                    <tr>
                      <td>
                        <div className={styles.metaCellLabel}>Invoice No.</div>
                        <div className={styles.metaCellValue}>{activeInv.invoiceNo}</div>
                      </td>
                      <td>
                        <div className={styles.metaCellLabel}>Dated</div>
                        <div className={styles.metaCellValue}>
                          {formatDateDMY(activeInv.issueDate)}
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <div className={styles.metaCellLabel}>Delivery Note</div>
                        <div className={styles.metaCellValue}>
                          {activeInv.deliveryNote || ''}
                        </div>
                      </td>
                      <td>
                        <div className={styles.metaCellLabel}>Mode/Terms of Payment</div>
                        <div className={styles.metaCellValue}>
                          {activeInv.paymentTerm || ''}
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <div className={styles.metaCellLabel}>Reference No. &amp; Date.</div>
                        <div className={styles.metaCellValue}>
                          {activeInv.referenceNo || ''}
                        </div>
                      </td>
                      <td>
                        <div className={styles.metaCellLabel}>Other References</div>
                        <div className={styles.metaCellValue}>
                          {activeInv.otherReferences || ''}
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <div className={styles.metaCellLabel}>Buyer&apos;s Order No.</div>
                        <div className={styles.metaCellValue}>{activeInv.orderNo || ''}</div>
                      </td>
                      <td>
                        <div className={styles.metaCellLabel}>Dated</div>
                        <div className={styles.metaCellValue}>
                          {activeInv.orderDate ? formatDateDMY(activeInv.orderDate) : ''}
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <div className={styles.metaCellLabel}>Dispatch Doc No.</div>
                        <div className={styles.metaCellValue}></div>
                      </td>
                      <td>
                        <div className={styles.metaCellLabel}>Delivery Note Date</div>
                        <div className={styles.metaCellValue}></div>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <div className={styles.metaCellLabel}>Dispatched through</div>
                        <div className={styles.metaCellValue}></div>
                      </td>
                      <td>
                        <div className={styles.metaCellLabel}>Destination</div>
                        <div className={styles.metaCellValue}></div>
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div className={styles.termsOfDeliveryBox}>
                  <div className={styles.metaCellLabel}>Terms of Delivery</div>
                  <div className={styles.infoLine}>{activeInv.termsConditions || ''}</div>
                </div>
              </div>
            </div>

            {/* Particulars Table (Stretches to fill full A4 page) */}
            <div className={styles.particularsWrap}>
              <table className={styles.particularsTable}>
                <thead>
                  <tr>
                    <th rowSpan="2" className={styles.colSno}>
                      Sl
                      <br />
                      No.
                    </th>
                    <th rowSpan="2">Particulars</th>
                    <th rowSpan="2" className={styles.colHsn}>
                      HSN/SAC
                    </th>
                    <th colSpan="2" style={{ width: '116px' }}>
                      Quantity
                    </th>
                    <th rowSpan="2" className={styles.colRate}>
                      Rate
                    </th>
                    <th rowSpan="2" className={styles.colPer}>
                      per
                    </th>
                    <th rowSpan="2" className={styles.colAmt}>
                      Amount
                    </th>
                  </tr>
                  <tr className={styles.subThRow}>
                    <th className={styles.colQty}>Shipped</th>
                    <th className={styles.colQty}>Billed</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const { lineTotal } = computeLineAmounts(
                      item,
                      activeInv.taxMode || 'exclusive',
                      activeInv.discountType || 'percent'
                    );
                    const unit = item.unit || 'Nos';
                    const isMonthly = MONTHLY_PRORATA_UNITS.includes(unit);
                    const showDays =
                      isMonthly &&
                      item.workedDays !== undefined &&
                      item.monthDays !== undefined &&
                      Number(item.workedDays) !== Number(item.monthDays);
                    return (
                      <tr key={item.id || idx}>
                        <td className={styles.colSno}>{idx + 1}</td>
                        <td>
                          <div className={styles.itemDescBold}>{item.description}</div>
                          {showDays && (
                            <div className={styles.itemSubNote}>
                              ({item.workedDays}/{item.monthDays} Days)
                            </div>
                          )}
                        </td>
                        <td className={styles.colHsn}>{item.hsnSac || '998521'}</td>
                        <td className={styles.colQty}></td>
                        <td className={styles.colQty}>
                          {item.qty || ''} {unit}
                        </td>
                        <td className={styles.colRate}>{formatINR(item.rate)}</td>
                        <td className={styles.colPer}>{unit}</td>
                        <td className={styles.colAmt}>
                          <strong>{formatINR(lineTotal)}</strong>
                        </td>
                      </tr>
                    );
                  })}

                  {isIntraState ? (
                    <>
                      <tr>
                        <td></td>
                        <td className={styles.taxLineLabel}>CGST@ {halfGstRate}%</td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td className={styles.colRate}>{halfGstRate}</td>
                        <td className={styles.colPer}>%</td>
                        <td className={styles.colAmt}>
                          <strong>{formatINR(totals?.cgst ?? totalTaxVal / 2)}</strong>
                        </td>
                      </tr>
                      <tr>
                        <td></td>
                        <td className={styles.taxLineLabel}>SGST@ {halfGstRate}%</td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td className={styles.colRate}>{halfGstRate}</td>
                        <td className={styles.colPer}>%</td>
                        <td className={styles.colAmt}>
                          <strong>{formatINR(totals?.sgst ?? totalTaxVal / 2)}</strong>
                        </td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td></td>
                      <td className={styles.taxLineLabel}>IGST@{effectiveGstRate}%</td>
                      <td></td>
                      <td></td>
                      <td></td>
                      <td className={styles.colRate}>{effectiveGstRate}</td>
                      <td className={styles.colPer}>%</td>
                      <td className={styles.colAmt}>
                        <strong>{formatINR(totals?.igst ?? totalTaxVal)}</strong>
                      </td>
                    </tr>
                  )}

                  {roundOffVal !== 0 && (
                    <tr>
                      <td></td>
                      <td>
                        <span className={styles.roundOffLabel}>
                          {roundOffVal < 0 ? 'Less :  ' : ''}Round Off
                        </span>
                      </td>
                      <td></td>
                      <td></td>
                      <td></td>
                      <td></td>
                      <td></td>
                      <td className={styles.colAmt}>
                        <strong>
                          {roundOffVal < 0
                            ? `(-)${formatINR(Math.abs(roundOffVal))}`
                            : formatINR(roundOffVal)}
                        </strong>
                      </td>
                    </tr>
                  )}

                  <tr className={styles.spacerRow}>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className={styles.totalRow}>
                    <td></td>
                    <td style={{ textAlign: 'right' }}>Total</td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td className={styles.colAmt}>₹ {formatINR(grandTotalVal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Amount Chargeable in Words */}
            <div className={styles.wordsSection}>
              <div className={styles.wordsTopRow}>
                <span>Amount Chargeable (in words)</span>
                <span className={styles.eoeText}>E. &amp; O.E</span>
              </div>
              <div className={styles.wordsValue}>{numberToIndianWords(grandTotalVal)}</div>
            </div>

            {/* HSN/SAC Summary Table */}
            <table className={styles.hsnTable}>
              <thead>
                {isIntraState ? (
                  <>
                    <tr>
                      <th rowSpan="2">HSN/SAC</th>
                      <th rowSpan="2">
                        Taxable
                        <br />
                        Value
                      </th>
                      <th colSpan="2">CGST</th>
                      <th colSpan="2">SGST/UTGST</th>
                      <th rowSpan="2">
                        Total
                        <br />
                        Tax Amount
                      </th>
                    </tr>
                    <tr>
                      <th>Rate</th>
                      <th>Amount</th>
                      <th>Rate</th>
                      <th>Amount</th>
                    </tr>
                  </>
                ) : (
                  <>
                    <tr>
                      <th rowSpan="2">HSN/SAC</th>
                      <th rowSpan="2">
                        Taxable
                        <br />
                        Value
                      </th>
                      <th colSpan="2">IGST</th>
                      <th rowSpan="2">
                        Total
                        <br />
                        Tax Amount
                      </th>
                    </tr>
                    <tr>
                      <th>Rate</th>
                      <th>Amount</th>
                    </tr>
                  </>
                )}
              </thead>
              <tbody>
                {hsnSummaryRows.map((r) =>
                  isIntraState ? (
                    <tr key={`${r.hsn}-${r.taxRate}`}>
                      <td>{r.hsn}</td>
                      <td className={styles.hsnNum}>{formatINR(r.taxableValue)}</td>
                      <td className={styles.hsnNum}>{r.halfRate}%</td>
                      <td className={styles.hsnNum}>{formatINR(r.cgstAmt)}</td>
                      <td className={styles.hsnNum}>{r.halfRate}%</td>
                      <td className={styles.hsnNum}>{formatINR(r.sgstAmt)}</td>
                      <td className={styles.hsnNum}>{formatINR(r.totalTax)}</td>
                    </tr>
                  ) : (
                    <tr key={`${r.hsn}-${r.taxRate}`}>
                      <td>{r.hsn}</td>
                      <td className={styles.hsnNum}>{formatINR(r.taxableValue)}</td>
                      <td className={styles.hsnNum}>{r.taxRate}%</td>
                      <td className={styles.hsnNum}>{formatINR(r.igstAmt)}</td>
                      <td className={styles.hsnNum}>{formatINR(r.totalTax)}</td>
                    </tr>
                  )
                )}
                {isIntraState ? (
                  <tr className={styles.hsnTotalRow}>
                    <td style={{ textAlign: 'right' }}>Total</td>
                    <td className={styles.hsnNum}>{formatINR(subTotalVal)}</td>
                    <td></td>
                    <td className={styles.hsnNum}>
                      {formatINR(totals?.cgst ?? totalTaxVal / 2)}
                    </td>
                    <td></td>
                    <td className={styles.hsnNum}>
                      {formatINR(totals?.sgst ?? totalTaxVal / 2)}
                    </td>
                    <td className={styles.hsnNum}>{formatINR(totalTaxVal)}</td>
                  </tr>
                ) : (
                  <tr className={styles.hsnTotalRow}>
                    <td style={{ textAlign: 'right' }}>Total</td>
                    <td className={styles.hsnNum}>{formatINR(subTotalVal)}</td>
                    <td></td>
                    <td className={styles.hsnNum}>{formatINR(totals?.igst ?? totalTaxVal)}</td>
                    <td className={styles.hsnNum}>{formatINR(totalTaxVal)}</td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Tax Amount in Words */}
            <div className={styles.taxWordsRow}>
              Tax Amount (in words) :{' '}
              <strong>{numberToIndianWordsWithPaise(totalTaxVal)}</strong>
            </div>

            {/* Bottom Footer: Remarks, PAN, Declaration | Bank Details & Signatory */}
            <div className={styles.bottomFooterGrid}>
              <div className={styles.footerLeft}>
                <div className={styles.remarksBlock}>
                  <div className={styles.remarksLabel}>Remarks:</div>
                  <div>
                    {activeInv.billingPeriod
                      ? `Bill for the month of ${activeInv.billingPeriod}`
                      : activeInv.notes || ''}
                  </div>
                </div>

                <div className={styles.panRow}>
                  <span>Company&apos;s PAN</span>
                  <span>
                    : <strong>{COMPANY_PROFILE.pan}</strong>
                  </span>
                </div>

                <div className={styles.declarationBlock}>
                  <div className={styles.declarationTitle}>Declaration</div>
                  <div>
                    We declare that this invoice shows the actual price of the goods described
                    and that all particulars are true and correct.
                  </div>
                </div>
              </div>

              <div className={styles.footerRight}>
                <div className={styles.bankDetailsBox}>
                  <div className={styles.bankDetailsTitle}>Company&apos;s Bank Details</div>
                  <table className={styles.bankKvTable}>
                    <tbody>
                      <tr>
                        <td>A/c Holder&apos;s Name</td>
                        <td>
                          : <strong>{bank.accountName}</strong>
                        </td>
                      </tr>
                      <tr>
                        <td>Bank Name</td>
                        <td>
                          : <strong>{bank.bankName}</strong>
                        </td>
                      </tr>
                      <tr>
                        <td>A/c No.</td>
                        <td>
                          : <strong>{bank.accountNo}</strong>
                        </td>
                      </tr>
                      <tr>
                        <td>Branch &amp; IFS Code</td>
                        <td>
                          : <strong>{bank.branch} &amp; {bank.ifsc}</strong>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className={styles.signatoryBox}>
                  <div className={styles.signForCompany}>for {COMPANY_PROFILE.name}</div>
                  <div className={styles.signAuthLabel}>Authorised Signatory</div>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.computerGenFooter}>This is a Computer Generated Invoice</div>
        </div>
      </div>
    </div>
  );
}

export default InvoicePreview;
