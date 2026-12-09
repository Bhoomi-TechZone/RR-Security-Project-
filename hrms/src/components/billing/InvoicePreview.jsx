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
  numberToIndianWords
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
        const showAbsent = isMonthly && Number(item.absentDays) > 0;
        return `
          <tr>
            <td class="c-center">${idx + 1}</td>
            <td>${item.description || ''}</td>
            <td>${item.hsnSac || '-'}</td>
            <td class="c-right">${item.qty}<div class="u-sub">${unit}${showDays ? `<br/>(${item.workedDays}/${item.monthDays} Days)` : ''}${showAbsent ? `<br/>(Less ${item.absentDays} Absent)` : ''}</div></td>
            <td class="c-right">${formatINR(item.rate)}</td>
            <td class="c-right">GST ${item.taxRate ?? 18}%</td>
            <td class="c-right">${formatINR(lineTotal)}</td>
          </tr>
        `;
      })
      .join('');

    const taxRowsHtml =
      totals?.isIntraState !== false
        ? `
          <div class="t-row"><span>CGST on ${formatINR(totals?.subTotal ?? activeInv.baseAmount)}</span><span>${formatINR(totals?.cgst ?? (activeInv.gstAmount || 0) / 2)}</span></div>
          <div class="t-row"><span>SGST on ${formatINR(totals?.subTotal ?? activeInv.baseAmount)}</span><span>${formatINR(totals?.sgst ?? (activeInv.gstAmount || 0) / 2)}</span></div>
        `
        : `<div class="t-row"><span>IGST on ${formatINR(totals?.subTotal ?? activeInv.baseAmount)}</span><span>${formatINR(totals?.igst ?? activeInv.gstAmount)}</span></div>`;

    doc.open();
    doc.write(`
      <!doctype html>
      <html>
        <head>
          <title>Tax Invoice - ${activeInv.invoiceNo}</title>
          <style>
            @page { size: A4; margin: 12mm; }
            * { box-sizing: border-box; }
            body { font-family: Arial, Helvetica, sans-serif; color: #1e293b; margin: 0; padding: 0; font-size: 11.5px; }
            .sheet { position: relative; width: 100%; border: 1px solid #cbd5e1; padding: 18px 22px; }
            .watermark { position: absolute; top: 44%; left: 50%; transform: translate(-50%, -50%) rotate(-24deg); font-size: 72px; font-weight: 800; color: rgba(148,163,184,0.18); letter-spacing: 0.18em; pointer-events: none; }
            .hdr { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 10px; border-bottom: 1px solid #cbd5e1; }
            .brand { display: flex; gap: 12px; align-items: flex-start; }
            .brand img { width: 64px; height: 64px; object-fit: contain; }
            .c-name { font-size: 15px; font-weight: 700; color: #0f172a; margin: 0 0 3px; }
            .c-line { margin: 1px 0; color: #475569; font-size: 11px; }
            .inv-blk { text-align: right; }
            .inv-blk h1 { font-size: 20px; margin: 0 0 3px; color: #0f172a; }
            .copy-tag { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; color: #475569; margin-bottom: 6px; }
            .meta-tbl { margin-left: auto; border-collapse: collapse; font-size: 11px; text-align: left; }
            .meta-tbl td { padding: 1.5px 4px; }
            .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; padding: 10px 0; }
            .p-hd { font-size: 11px; color: #64748b; font-weight: 600; margin-bottom: 3px; }
            .p-nm { font-size: 12.5px; font-weight: 700; color: #0f172a; margin-bottom: 2px; }
            .p-ln { font-size: 11px; color: #475569; line-height: 1.4; }
            table.items { width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; margin-top: 4px; }
            table.items th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px 8px; font-size: 11px; text-align: left; }
            table.items td { border: 1px solid #e2e8f0; padding: 6px 8px; font-size: 11.5px; vertical-align: top; }
            .c-center { text-align: center !important; }
            .c-right { text-align: right !important; }
            .u-sub { font-size: 10px; color: #64748b; }
            .sum-split { display: grid; grid-template-columns: 1.2fr 1fr; border: 1px solid #cbd5e1; border-top: none; }
            .sum-left { padding: 10px 12px; border-right: 1px solid #cbd5e1; }
            .w-lbl { font-size: 10.5px; color: #64748b; }
            .w-txt { font-size: 11.5px; font-weight: 600; color: #0f172a; margin-bottom: 8px; }
            .b-hd { font-size: 11px; font-weight: 700; margin-bottom: 3px; }
            .b-tbl { border-collapse: collapse; font-size: 11px; }
            .b-tbl td { padding: 1.5px 6px 1.5px 0; }
            .t-row { display: flex; justify-content: space-between; padding: 5px 12px; border-bottom: 1px solid #e2e8f0; font-size: 11.5px; }
            .tot-box { display: flex; justify-content: space-between; padding: 9px 12px; background: #f8fafc; font-size: 14px; font-weight: 700; }
            .terms { border: 1px solid #cbd5e1; border-top: none; padding: 8px 12px; }
            .terms-top { display: flex; justify-content: space-between; font-size: 11px; color: #475569; margin-bottom: 3px; }
            .sigs { display: flex; justify-content: space-between; padding: 34px 12px 10px; border: 1px solid #cbd5e1; border-top: none; font-size: 11px; font-weight: 600; }
            .ftr { display: flex; justify-content: space-between; padding-top: 8px; font-size: 10px; color: #64748b; }
          </style>
        </head>
        <body>
          <div class="sheet">
            ${isDraft ? '<div class="watermark">DRAFT</div>' : ''}
            <div class="hdr">
              <div class="brand">
                <img src="${rrLogo}" alt="Logo" />
                <div>
                  <div class="c-name">${COMPANY_PROFILE.name}</div>
                  <div class="c-line">${COMPANY_PROFILE.addressLine1}</div>
                  <div class="c-line">${COMPANY_PROFILE.cityStatePin}</div>
                  <div class="c-line">Phone: ${COMPANY_PROFILE.phone}</div>
                  <div class="c-line">Email: ${COMPANY_PROFILE.email}</div>
                  <div class="c-line"><strong>GSTIN:</strong> ${COMPANY_PROFILE.gstin}</div>
                </div>
              </div>
              <div class="inv-blk">
                <h1>Tax Invoice</h1>
                <div class="copy-tag">${copyType}</div>
                <table class="meta-tbl">
                  <tr><td>Invoice Number</td><td>: ${activeInv.invoiceNo}</td></tr>
                  <tr><td>Invoice Date</td><td>: ${formatDateDMY(activeInv.issueDate)}</td></tr>
                  <tr><td>Due Date</td><td>: ${formatDateDMY(activeInv.dueDate)}</td></tr>
                  ${activeInv.referenceNo ? `<tr><td>Reference #</td><td>: ${activeInv.referenceNo}</td></tr>` : ''}
                </table>
              </div>
            </div>
            <div class="parties">
              <div>
                <div class="p-hd">Issued To</div>
                <div class="p-nm">${activeInv.clientName}</div>
                <div class="p-ln">GSTIN : ${activeInv.gstin || 'Unregistered'}</div>
                <div class="p-ln">POS : ${activeInv.placeOfSupply || '09 - Uttar Pradesh'}</div>
              </div>
              <div>
                <div class="p-hd">Billing &amp; Shipping Address :</div>
                <div class="p-nm">${activeInv.clientName}</div>
                <div class="p-ln">${activeInv.billingAddress || activeInv.address || '-'}</div>
              </div>
            </div>
            <table class="items">
              <thead>
                <tr>
                  <th class="c-center">S.No</th>
                  <th>Item Description</th>
                  <th>HSN/SAC</th>
                  <th class="c-right">Qty</th>
                  <th class="c-right">Rate (INR)</th>
                  <th class="c-right">Tax</th>
                  <th class="c-right">Amount (INR)</th>
                </tr>
              </thead>
              <tbody>${itemRowsHtml}</tbody>
            </table>
            <div class="sum-split">
              <div class="sum-left">
                <div class="w-lbl">Amount (in words) :</div>
                <div class="w-txt">${numberToIndianWords(totals?.grandTotal ?? activeInv.grossAmount)}</div>
                <div class="b-hd">Our Bank Details</div>
                <table class="b-tbl">
                  <tr><td>Account No</td><td>: ${bank.accountNo}</td></tr>
                  <tr><td>Account Name</td><td>: ${bank.accountName}</td></tr>
                  <tr><td>Bank</td><td>: ${bank.bankName}</td></tr>
                  <tr><td>Branch</td><td>: ${bank.branch}</td></tr>
                  <tr><td>IFSC Code</td><td>: ${bank.ifsc}</td></tr>
                </table>
                ${activeInv.notes ? `<div style="margin-top:6px;font-size:11px;color:#475569;">${activeInv.notes}</div>` : ''}
              </div>
              <div>
                <div class="t-row"><span>Sub Total</span><strong>${formatINR(totals?.subTotal ?? activeInv.baseAmount)}</strong></div>
                ${taxRowsHtml}
                ${totals?.roundOff ? `<div class="t-row"><span>Round Off</span><span>${formatINR(totals.roundOff)}</span></div>` : ''}
                <div class="tot-box"><span>Total</span><span>Rs. ${formatINR(totals?.grandTotal ?? activeInv.grossAmount)}</span></div>
              </div>
            </div>
            <div class="terms">
              <div class="terms-top"><strong>Terms &amp; conditions :</strong><span>E.&amp;O.E</span></div>
              <div>${activeInv.termsConditions || 'Payment due within agreed SLA terms. Please quote Invoice No on NEFT/RTGS.'}</div>
            </div>
            <div class="sigs">
              <span>Customer Signature</span>
              <span>Authorized Signature</span>
            </div>
            <div class="ftr">
              <span>page 1/1</span>
              <span>This is computer generated document.</span>
            </div>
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

        {/* Printable A4 Tax Invoice Document */}
        <div className={styles.a4Sheet} id="printable-tax-invoice">
          {isDraft && <div className={styles.watermark}>DRAFT</div>}

          {/* Top Company & Tax Invoice Header */}
          <div className={styles.sheetHeader}>
            <div className={styles.companyBrand}>
              <img
                src={rrLogo}
                alt="RR Security & Facilities"
                className={styles.brandLogoImg}
              />
              <div>
                <h2 className={styles.companyName}>{COMPANY_PROFILE.name}</h2>
                <p className={styles.companyLine}>{COMPANY_PROFILE.addressLine1}</p>
                <p className={styles.companyLine}>{COMPANY_PROFILE.cityStatePin}</p>
                <p className={styles.companyLine}>Phone: {COMPANY_PROFILE.phone}</p>
                <p className={styles.companyLine}>Email: {COMPANY_PROFILE.email}</p>
                <p className={styles.companyLine}>
                  <strong>GSTIN:</strong> {COMPANY_PROFILE.gstin}
                </p>
              </div>
            </div>

            <div className={styles.invoiceTitleBlock}>
              <h1 className={styles.taxInvoiceHeading}>Tax Invoice</h1>
              <div className={styles.copyTag}>{printCopyLabel}</div>
              <table className={styles.metaMiniTable}>
                <tbody>
                  <tr>
                    <td>Invoice Number</td>
                    <td>: {activeInv.invoiceNo}</td>
                  </tr>
                  <tr>
                    <td>Invoice Date</td>
                    <td>: {formatDateDMY(activeInv.issueDate)}</td>
                  </tr>
                  <tr>
                    <td>Due Date</td>
                    <td>: {formatDateDMY(activeInv.dueDate)}</td>
                  </tr>
                  {activeInv.referenceNo && (
                    <tr>
                      <td>Reference #</td>
                      <td>: {activeInv.referenceNo}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Issued To & Billing/Shipping Address */}
          <div className={styles.partiesGrid}>
            <div>
              <div className={styles.partyHeading}>Issued To</div>
              <div className={styles.partyName}>{activeInv.clientName}</div>
              <div className={styles.partyLine}>
                GSTIN : {activeInv.gstin || 'Unregistered'}
              </div>
              <div className={styles.partyLine}>
                POS : {activeInv.placeOfSupply || '09 - Uttar Pradesh'}
              </div>
            </div>

            <div>
              <div className={styles.partyHeading}>Billing &amp; Shipping Address :</div>
              <div className={styles.partyName}>{activeInv.clientName}</div>
              <div className={styles.partyLine}>
                {activeInv.billingAddress || activeInv.address || '-'}
              </div>
              {activeInv.shippingAddress &&
                activeInv.shippingAddress !== activeInv.billingAddress && (
                  <div className={styles.partyLine}>
                    <strong>Ship To:</strong> {activeInv.shippingAddress}
                  </div>
                )}
            </div>
          </div>

          {/* Line Items Table */}
          <table className={styles.sheetTable}>
            <thead>
              <tr>
                <th className={styles.colSno}>S.No</th>
                <th>Item Description</th>
                <th className={styles.colHsn}>HSN/SAC</th>
                <th className={styles.colRight}>Qty</th>
                <th className={styles.colRight}>
                  Rate
                  <br />
                  <small>(INR)</small>
                </th>
                <th className={styles.colRight}>Tax</th>
                <th className={styles.colRight}>
                  Amount
                  <br />
                  <small>(INR)</small>
                </th>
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
                const showAbsent = isMonthly && Number(item.absentDays) > 0;
                return (
                  <tr key={item.id || idx}>
                    <td className={styles.colSno}>{idx + 1}</td>
                    <td>{item.description}</td>
                    <td className={styles.colHsn}>{item.hsnSac || '998521'}</td>
                    <td className={styles.colRight}>
                      {item.qty}
                      <div className={styles.unitSub}>
                        {unit}
                        {showDays && (
                          <div>({item.workedDays}/{item.monthDays} Days)</div>
                        )}
                        {showAbsent && (
                          <div>(Less {item.absentDays} Absent)</div>
                        )}
                      </div>
                    </td>
                    <td className={styles.colRight}>{formatINR(item.rate)}</td>
                    <td className={styles.colRight}>GST {item.taxRate ?? 18}%</td>
                    <td className={styles.colRight}>{formatINR(lineTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* SubTotal + Amount in Words + Bank Details + Tax Breakdown */}
          <div className={styles.summarySplit}>
            <div className={styles.summaryLeft}>
              <div className={styles.wordsBlock}>
                <div className={styles.wordsLabel}>Amount (in words) :</div>
                <div className={styles.wordsText}>
                  {numberToIndianWords(totals?.grandTotal ?? activeInv.grossAmount)}
                </div>
              </div>

              <div className={styles.bankBlock}>
                <div className={styles.bankHeading}>Our Bank Details</div>
                <table className={styles.bankTable}>
                  <tbody>
                    <tr>
                      <td>Account No</td>
                      <td>: {bank.accountNo}</td>
                    </tr>
                    <tr>
                      <td>Account Name</td>
                      <td>: {bank.accountName}</td>
                    </tr>
                    <tr>
                      <td>Bank</td>
                      <td>: {bank.bankName}</td>
                    </tr>
                    <tr>
                      <td>Branch</td>
                      <td>: {bank.branch}</td>
                    </tr>
                    <tr>
                      <td>IFSC Code</td>
                      <td>: {bank.ifsc}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {activeInv.notes && (
                <div className={styles.notesBlock}>{activeInv.notes}</div>
              )}
            </div>

            <div className={styles.summaryRight}>
              <div className={styles.taxRow}>
                <span>Sub Total</span>
                <strong>{formatINR(totals?.subTotal ?? activeInv.baseAmount)}</strong>
              </div>

              {totals?.isIntraState !== false ? (
                <>
                  <div className={styles.taxRow}>
                    <span>CGST on {formatINR(totals?.subTotal ?? activeInv.baseAmount)}</span>
                    <span>
                      {formatINR(totals?.cgst ?? (activeInv.gstAmount || 0) / 2)}
                    </span>
                  </div>
                  <div className={styles.taxRow}>
                    <span>SGST on {formatINR(totals?.subTotal ?? activeInv.baseAmount)}</span>
                    <span>
                      {formatINR(totals?.sgst ?? (activeInv.gstAmount || 0) / 2)}
                    </span>
                  </div>
                </>
              ) : (
                <div className={styles.taxRow}>
                  <span>IGST on {formatINR(totals?.subTotal ?? activeInv.baseAmount)}</span>
                  <span>{formatINR(totals?.igst ?? activeInv.gstAmount)}</span>
                </div>
              )}

              {Boolean(totals?.roundOff) && (
                <div className={styles.taxRow}>
                  <span>Round Off</span>
                  <span>{formatINR(totals.roundOff)}</span>
                </div>
              )}

              <div className={styles.totalBox}>
                <span>Total</span>
                <strong>Rs. {formatINR(totals?.grandTotal ?? activeInv.grossAmount)}</strong>
              </div>

              {(activeInv.paidAmount || 0) > 0 && (
                <div className={styles.paidInfoBox}>
                  <div>Paid: ₹{formatINR(activeInv.paidAmount)}</div>
                  <div>Balance Due: ₹{formatINR(activeInv.pendingAmount)}</div>
                </div>
              )}
            </div>
          </div>

          {/* Terms & Signatures */}
          <div className={styles.termsSection}>
            <div className={styles.termsHeaderRow}>
              <span className={styles.termsLabel}>Terms &amp; conditions :</span>
              <span className={styles.eoe}>E.&amp;O.E</span>
            </div>
            <p className={styles.termsText}>
              {activeInv.termsConditions ||
                'Payment due within agreed SLA terms. Please quote Invoice No on NEFT/RTGS.'}
            </p>
          </div>

          <div className={styles.signaturesRow}>
            <span>Customer Signature</span>
            <span>Authorized Signature</span>
          </div>

          <div className={styles.sheetFooter}>
            <span>page 1/1</span>
            <span>This is computer generated document.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default InvoicePreview;
