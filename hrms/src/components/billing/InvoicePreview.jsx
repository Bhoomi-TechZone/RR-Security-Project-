import React, { useState, useMemo, useEffect, useRef } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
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
import { useCompany } from '../../context/CompanyContext';
import { resolveFileUrl } from '../../services/storageService';
import invoiceService from '../../services/invoiceService';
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
  companyId = '',
  banks = [],
  canCreate = true,
  canEdit = true,
  canDelete = true,
  canExport = true,
  onSelectInvoice,
  onCreateNew,
  onEditInvoice,
  onRecordPayment,
  onMarkStatus,
  onVoidInvoice,
  onDownloadPdf,
  onInvoicePdfUploaded,
  onClose
}) {
  const { activeCompany, brandLogo } = useCompany();
  const [printCopyLabel, setPrintCopyLabel] = useState('ORIGINAL');
  const uploadedPdfAttemptRef = useRef(new Set());

  const activeInv = selectedInvoice || invoices[0];

  const sellerProfile = useMemo(() => {
    const comp = activeCompany || {};
    return {
      name: comp.name || COMPANY_PROFILE.name,
      addressLine1: comp.address || comp.registeredAddress || COMPANY_PROFILE.addressLine1,
      cityStatePin: comp.cityStatePin || [comp.city, comp.state, comp.pincode].filter(Boolean).join(', ') || COMPANY_PROFILE.cityStatePin,
      gstin: comp.gstin || COMPANY_PROFILE.gstin,
      pan: comp.pan || (comp.gstin && comp.gstin.length >= 12 ? comp.gstin.slice(2, 12) : COMPANY_PROFILE.pan),
      phone: comp.phone || comp.contactNumber || comp.mobile || COMPANY_PROFILE.phone,
      email: comp.email || comp.officialEmail || COMPANY_PROFILE.email,
      website: comp.website || COMPANY_PROFILE.website,
      stateCode: comp.stateCode || (comp.gstin && comp.gstin.length >= 2 ? comp.gstin.slice(0, 2) : COMPANY_PROFILE.stateCode),
      stateName: comp.stateName || comp.state || COMPANY_PROFILE.stateName,
      logo: resolveFileUrl(brandLogo || comp.logo || '') || rrLogo
    };
  }, [activeCompany, brandLogo]);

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
      activeInv.bankDetails ||
      (banks || []).find((b) => (b._id || b.id) === activeInv.bankId) ||
      BANK_ACCOUNTS.find((b) => b.id === activeInv.bankId) ||
      BANK_ACCOUNTS[0];
    return { items: lineItems, totals: computedTotals, bank: matchedBank };
  }, [activeInv, banks]);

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
    code: sellerProfile.stateCode || '09',
    name: sellerProfile.stateName || 'Uttar Pradesh'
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

    const clonedNode = printNode.cloneNode(true);
    const copyTagEl = clonedNode.querySelector('[data-copy-tag="true"]');
    if (copyTagEl) {
      copyTagEl.textContent = copyType;
    }

    const allStyleNodes = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'));
    const invoiceStyleNodes = allStyleNodes.filter((node) => {
      if (node.tagName === 'LINK') return true;
      const text = node.textContent || '';
      return text.includes('a4Sheet') || text.includes('tallyOuterBox') || text.includes('--font-sans');
    });
    const styleNodes = (invoiceStyleNodes.length > 0 ? invoiceStyleNodes : allStyleNodes)
      .map((node) => node.outerHTML)
      .join('\n');

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = '733px';
    iframe.style.height = '1120px';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`
      <!doctype html>
      <html>
        <head>
          <base href="${window.location.origin}/" />
          <title>Tax Invoice - ${activeInv.invoiceNo}</title>
          ${styleNodes}
          <style>
            @page { size: A4 portrait; margin: 8mm; }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              width: 100% !important;
              height: auto !important;
              visibility: visible !important;
              display: block !important;
              opacity: 1 !important;
            }
            #printable-tax-invoice {
              visibility: visible !important;
              display: flex !important;
              flex-direction: column !important;
              border: none !important;
              box-shadow: none !important;
              max-width: 100% !important;
              width: 100% !important;
              min-height: auto !important;
              height: auto !important;
              margin: 0 !important;
              padding: 2px !important;
            }
            #printable-tax-invoice * {
              visibility: visible !important;
            }
            #printable-tax-invoice table thead tr:first-child th {
              border-top: 1px solid #334155 !important;
            }
          </style>
        </head>
        <body>
          ${clonedNode.outerHTML}
        </body>
      </html>
    `);
    doc.close();

    const cleanup = () => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    };

    const fitSpacerToA4 = () => {
      const sheetInFrame = doc.getElementById('printable-tax-invoice');
      const spacerRow = doc.querySelector('[data-spacer-row="true"]');
      if (!sheetInFrame || !spacerRow) return;

      spacerRow.style.height = '0px';
      Array.from(spacerRow.children).forEach((td) => {
        td.style.height = '0px';
      });

      const naturalHeight = sheetInFrame.getBoundingClientRect().height;
      const targetA4Height = 1045; // ~276.5mm at 96dpi (fits cleanly on 1 A4 page with 8mm margins)
      const extra = Math.max(0, Math.floor(targetA4Height - naturalHeight));
      if (extra > 0) {
        spacerRow.style.height = `${extra}px`;
        Array.from(spacerRow.children).forEach((td) => {
          td.style.height = `${extra}px`;
        });
      }
    };

    const triggerPrint = () => {
      try {
        fitSpacerToA4();
        iframe.contentWindow.onafterprint = cleanup;
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (err) {
        console.error('Print failed:', err);
      }
      setTimeout(cleanup, 60000);
    };

    const imgs = Array.from(doc.images || []);
    if (imgs.length === 0) {
      setTimeout(triggerPrint, 150);
      return;
    }

    let printed = false;
    const printOnce = () => {
      if (printed) return;
      printed = true;
      setTimeout(triggerPrint, 100);
    };

    Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
            })
      )
    ).then(printOnce);

    // Fallback in case an image load event never fires
    setTimeout(printOnce, 1200);
  };

  const buildInvoicePdfDocument = async () => {
    const sheetEl = document.getElementById('printable-tax-invoice');
    if (!sheetEl) return null;

    const sheetWidth = sheetEl.offsetWidth || 820;
    const canvas = await html2canvas(sheetEl, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: '#ffffff',
      scrollX: 0,
      scrollY: 0,
      width: sheetWidth,
      windowWidth: sheetWidth + 40,
      onclone: (_doc, clonedEl) => {
        clonedEl.style.border = 'none';
        clonedEl.style.boxShadow = 'none';
        clonedEl.style.margin = '0';
        clonedEl.style.width = `${sheetWidth}px`;
        clonedEl.style.maxWidth = 'none';
        clonedEl.style.background = '#ffffff';
        const copyEl = clonedEl.querySelector('[data-copy-tag="true"]');
        if (copyEl) copyEl.textContent = printCopyLabel;
      }
    });

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 16;
    const maxW = pageWidth - margin * 2;
    const maxH = pageHeight - margin * 2;

    const imgData = canvas.toDataURL('image/png');
    const renderW = maxW;
    const renderH = (canvas.height * renderW) / canvas.width;

    if (renderH <= maxH) {
      doc.addImage(imgData, 'PNG', margin, margin, renderW, renderH, undefined, 'FAST');
    } else {
      let remainingHeight = canvas.height;
      let sourceY = 0;
      const pageSlicePx = Math.floor((maxH * canvas.width) / maxW);

      while (remainingHeight > 0) {
        const sliceHeight = Math.min(pageSlicePx, remainingHeight);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeight;
        const ctx = sliceCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          sourceY,
          canvas.width,
          sliceHeight,
          0,
          0,
          canvas.width,
          sliceHeight
        );
        const sliceImg = sliceCanvas.toDataURL('image/png');
        const sliceRenderH = (sliceHeight * maxW) / canvas.width;
        if (sourceY > 0) doc.addPage();
        doc.addImage(sliceImg, 'PNG', margin, margin, maxW, sliceRenderH, undefined, 'FAST');
        sourceY += sliceHeight;
        remainingHeight -= sliceHeight;
      }
    }

    return doc;
  };

  // Automatically archive the rendered Tax Invoice PDF to R2 when missing
  useEffect(() => {
    const invKey = activeInv?.id || activeInv?.invoiceId || activeInv?._id;
    const effCompanyId = companyId || activeInv?.companyId || activeCompany?.companyId || activeCompany?._id || '';
    if (!invKey || !effCompanyId || activeInv?.pdfUrl) return;
    if (uploadedPdfAttemptRef.current.has(invKey)) return;

    uploadedPdfAttemptRef.current.add(invKey);
    const timer = setTimeout(async () => {
      try {
        const doc = await buildInvoicePdfDocument();
        if (!doc) return;
        const pdfBlob = doc.output('blob');
        const res = await invoiceService.uploadInvoicePdf(
          effCompanyId,
          invKey,
          pdfBlob,
          `${activeInv.invoiceNo || invKey}_Tax_Invoice.pdf`
        );
        if (res?.invoice && onInvoicePdfUploaded) {
          onInvoicePdfUploaded(res.invoice);
        }
      } catch (err) {
        console.warn('Invoice PDF archive notice:', err?.message);
      }
    }, 350);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeInv?.id, activeInv?.pdfUrl, companyId]);

  const handleDownloadPdf = async () => {
    try {
      const doc = await buildInvoicePdfDocument();
      if (!doc) return;
      doc.save(`${activeInv.invoiceNo}_Tax_Invoice.pdf`);

      const invKey = activeInv?.id || activeInv?.invoiceId || activeInv?._id;
      const effCompanyId = companyId || activeInv?.companyId || activeCompany?.companyId || activeCompany?._id || '';
      if (invKey && effCompanyId && !activeInv?.pdfUrl) {
        try {
          const pdfBlob = doc.output('blob');
          const res = await invoiceService.uploadInvoicePdf(
            effCompanyId,
            invKey,
            pdfBlob,
            `${activeInv.invoiceNo}_Tax_Invoice.pdf`
          );
          if (res?.invoice && onInvoicePdfUploaded) {
            onInvoicePdfUploaded(res.invoice);
          }
        } catch (upErr) {
          console.warn('Invoice PDF archive upload warning:', upErr?.message);
        }
      }

      if (onDownloadPdf) onDownloadPdf(activeInv);
    } catch (err) {
      console.error('Failed to generate invoice PDF:', err);
      triggerStandalonePrint(printCopyLabel);
    }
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
          {canCreate && (
            <button
              type="button"
              className={styles.sidebarAddBtn}
              onClick={onCreateNew}
              title="New Invoice"
            >
              <Plus size={14} />
            </button>
          )}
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
            {canExport && (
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
            )}

            {!isPaid && canEdit && (
              <button
                type="button"
                className={styles.editGreenBtn}
                onClick={() => onEditInvoice(activeInv)}
              >
                <Edit3 size={13} />
                <span>Edit</span>
              </button>
            )}

            {(canEdit || canExport || canDelete) && (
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
                  {isDraft && canEdit && (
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
                  {!isPaid && !isDraft && canEdit && (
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
                  {canExport && (
                    <li>
                      <button
                        type="button"
                        className={styles.menuItem}
                        onClick={() => handleDownloadPdf()}
                      >
                        <Download size={13} />
                        <span>Download PDF</span>
                      </button>
                    </li>
                  )}
                  {canDelete && (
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
                  )}
                </ul>
              </Dropdown>
            )}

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
            <span className={styles.copyTagRight} data-copy-tag="true">{printCopyLabel}</span>
          </div>

          <div className={styles.tallyOuterBox}>
            {/* Header Grid */}
            <div className={styles.tallyHeaderGrid}>
              <div className={styles.tallyHeaderLeft}>
                <div className={styles.sellerBox}>
                  <div className={styles.brandLogoCircle}>
                    <img
                      src={sellerProfile.logo}
                      alt={sellerProfile.name}
                      className={styles.brandLogoImg}
                    />
                  </div>
                  <div>
                    <h2 className={styles.companyName}>{sellerProfile.name}</h2>
                    <p className={styles.infoLine}>{sellerProfile.addressLine1}</p>
                    <p className={styles.infoLine}>{sellerProfile.cityStatePin}</p>
                    <p className={styles.infoLine}>GSTIN/UIN: {sellerProfile.gstin}</p>
                    <p className={styles.infoLine}>
                      State Name : {sellerState.name}, Code : {sellerState.code}
                    </p>
                    <p className={styles.infoLine}>Contact : {sellerProfile.phone}</p>
                    <p className={styles.infoLine}>E-Mail : {sellerProfile.email}</p>
                    {sellerProfile.website && (
                      <p className={styles.infoLine}>{sellerProfile.website}</p>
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

                  <tr className={styles.spacerRow} data-spacer-row="true">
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
                    : <strong>{sellerProfile.pan}</strong>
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
                  <div className={styles.signForCompany}>for {sellerProfile.name}</div>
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
