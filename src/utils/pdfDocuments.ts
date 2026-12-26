import type { jsPDF } from 'jspdf';
import {
  CompanySettings,
  Employee,
  Expense,
  Order,
  OrderItem,
  ProfitShareConfig,
  ProfitShareWithdrawal,
  Receipt,
} from '../types';
import { MONTH_FULL, MONTH_SHORT, formatRp } from './format';
import { terbilangRupiah } from './terbilang';
import { removeWhiteBackground } from './imageTransparency';

const NAVY: [number, number, number] = [4, 36, 79]; // #04244F
const NAVY_DARK: [number, number, number] = [2, 24, 54]; // #021836
const CYAN: [number, number, number] = [0, 184, 212]; // #00B8D4
const CYAN_SOFT: [number, number, number] = [230, 247, 250]; // #E6F7FA
const GOLD_TEXT: [number, number, number] = [125, 232, 245]; // #7DE8F5 (CSC aqua highlight on dark navy)
const SLATE_TEXT: [number, number, number] = [30, 41, 59];
const MUTED: [number, number, number] = [100, 116, 139];
const BORDER: [number, number, number] = [214, 226, 238];
const SURFACE: [number, number, number] = [248, 250, 252];
const GREEN_BG: [number, number, number] = [236, 253, 245];
const GREEN_BORDER: [number, number, number] = [167, 243, 208];
const GREEN_TEXT: [number, number, number] = [4, 120, 87];
const GREEN_STAMP: [number, number, number] = [5, 150, 105];
const AMBER_BG: [number, number, number] = [254, 249, 195];
const AMBER_BORDER: [number, number, number] = [253, 224, 71];
const AMBER_TEXT: [number, number, number] = [133, 77, 14];
const WATERMARK_LOGO_URL = '/assets/aistudio/Glossy_CSC_Shield_Emblem_watermark_d665ed74.png';

interface WatermarkAsset {
  dataUrl: string;
  aspect: number; // height / width
}

let cachedWatermarkPromise: Promise<WatermarkAsset | null> | null = null;

function getTransparentWatermarkAsset(opacity = 0.068): Promise<WatermarkAsset | null> {
  if (cachedWatermarkPromise) return cachedWatermarkPromise;
  cachedWatermarkPromise = (async () => {
    try {
      const resp = await fetch(WATERMARK_LOGO_URL);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement | null>((resolve) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => resolve(null);
          el.src = objUrl;
        });
        if (!img || !img.naturalWidth || !img.naturalHeight) return null;

        const maxDim = 920;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        // Strip white background smoothly and bake subtle professional watermark alpha
        const imageData = ctx.getImageData(0, 0, w, h);
        const d = imageData.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          const a = d[i + 3];
          if (a === 0) continue;
          const brightness = (r + g + b) / 3;
          const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
          let bgFactor = 1;
          if (brightness >= 238 && maxDiff < 24) {
            bgFactor = 0;
          } else if (brightness >= 205 && maxDiff < 24) {
            bgFactor = (238 - brightness) / 33;
          }
          d[i + 3] = Math.round(a * bgFactor * opacity);
        }
        ctx.putImageData(imageData, 0, 0);

        return {
          dataUrl: canvas.toDataURL('image/png'),
          aspect: h / w,
        };
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    } catch {
      return null;
    }
  })();
  return cachedWatermarkPromise;
}

async function drawDocumentWatermark(doc: jsPDF, pageCenterY = 152, widthMm = 132) {
  const wm = await getTransparentWatermarkAsset(0.068);
  if (!wm) return;
  const pageCount = doc.getNumberOfPages();
  const hMm = widthMm * wm.aspect;
  const x = (210 - widthMm) / 2;
  const y = pageCenterY - hMm / 2;
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    try {
      doc.addImage(wm.dataUrl, 'PNG', x, y, widthMm, hMm, 'csc-watermark', 'FAST');
    } catch {
      // Ignore watermark decode failure cleanly so PDF export never aborts
    }
  }
}

function formatIndoLongDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  const mi = parseInt(m, 10) - 1;
  return `${parseInt(d, 10)} ${MONTH_FULL[mi] || m} ${y}`;
}

function getLogoFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

function calcLineTotal(it: OrderItem): number {
  const qty = Number(it.qty || 0);
  const price = Number(it.price || 0);
  const disc = Math.min(100, Math.max(0, Number(it.discountPct || 0)));
  return Math.round(qty * price * (1 - disc / 100));
}

function drawCompanyHeader(
  doc: jsPDF,
  settings: CompanySettings,
  kicker: string,
  title: string,
  docNumber: string
) {
  const pageW = 210;
  const margin = 12;
  const boxW = pageW - margin * 2;
  const topY = 10;
  const h = 33;

  // Rounded dark navy header card
  doc.setFillColor(...NAVY);
  doc.roundedRect(margin, topY, boxW, h, 3, 3, 'F');

  // Sweeping cyan bottom accent strip
  doc.setFillColor(...CYAN);
  doc.rect(margin + 2, topY + h - 1.8, boxW - 4, 1.8, 'F');

  // Larger corporate-standard white logo frame on left
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin + 4.5, topY + 3.6, 24, 24, 2.5, 2.5, 'F');

  if (settings.logo && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(settings.logo)) {
    try {
      doc.addImage(settings.logo, getLogoFormat(settings.logo), margin + 5.5, topY + 4.6, 22, 22, undefined, 'FAST');
    } catch {
      doc.setTextColor(...NAVY);
      doc.setFontSize(9.5);
      doc.setFont('helvetica', 'bold');
      doc.text('CSC', margin + 16.5, topY + 17.2, { align: 'center' });
    }
  } else {
    doc.setTextColor(...NAVY);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text('CSC', margin + 16.5, topY + 17.2, { align: 'center' });
  }

  // Company identity
  const textX = margin + 32.5;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(settings.companyName.toUpperCase(), textX, topY + 10.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(219, 234, 254);
  const addrLines = doc.splitTextToSize(settings.address || '-', 74);
  doc.text(addrLines.slice(0, 2), textX, topY + 15.6);
  const phoneY = addrLines.length > 1 ? topY + 23.2 : topY + 20.2;
  doc.text(`Telp. ${settings.phone || '-'}${settings.npwp ? `  ·  NPWP: ${settings.npwp}` : ''}`, textX, phoneY);

  // Right document title block
  const rightX = margin + boxW - 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(186, 230, 253);
  doc.text(kicker.toUpperCase(), rightX, topY + 9.8, { align: 'right' });

  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(title.toUpperCase(), rightX, topY + 17.2, { align: 'right' });

  doc.setFontSize(8.4);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(docNumber, rightX, topY + 23.6, { align: 'right' });

  return topY + h + 4.5;
}

function drawFieldBox(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  opts?: { bold?: boolean; mono?: boolean; align?: 'left' | 'right'; fill?: [number, number, number] }
) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...MUTED);
  doc.text(label, x, y + 2.8);

  doc.setFillColor(...(opts?.fill || [255, 255, 255]));
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y + 3.8, w, h, 1.4, 1.4, 'FD');

  doc.setTextColor(...SLATE_TEXT);
  doc.setFont(opts?.mono ? 'courier' : 'helvetica', opts?.bold ? 'bold' : 'normal');
  doc.setFontSize(7.8);
  const lines = doc.splitTextToSize(value || '-', w - 4);
  const tx = opts?.align === 'right' ? x + w - 2.2 : x + 2.2;
  doc.text(lines.slice(0, h > 10 ? 3 : 1), tx, y + 8.3, { align: opts?.align || 'left' });
}

async function drawStampAndSignature(
  doc: jsPDF,
  settings: CompanySettings,
  centerX: number,
  lineY: number,
  includeStamp?: boolean,
  includeSignature?: boolean,
  includeMaterai?: boolean,
  materaiImage?: string
) {
  // Layer 1 (BOTTOM): Materai (Khusus Kwitansi — preserve authentic sticker background)
  if (includeMaterai) {
    const rawMaterai = materaiImage || settings.materaiImage || '';
    if (rawMaterai && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(rawMaterai)) {
      try {
        doc.addImage(
          rawMaterai,
          getLogoFormat(rawMaterai),
          centerX - 18,
          lineY - 22,
          19,
          21,
          undefined,
          'FAST'
        );
      } catch {
        // Ignore decode failure gracefully
      }
    }
  }

  // Layer 2 (MIDDLE): Tanda Tangan Direktur Utama (white background stripped to transparent PNG)
  if (includeSignature) {
    const rawSig = settings.signatureImage || '';
    if (rawSig && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(rawSig)) {
      try {
        const cleanSig = await removeWhiteBackground(rawSig, 224);
        doc.addImage(cleanSig, 'PNG', centerX - 17, lineY - 17, 36, 16, undefined, 'FAST');
      } catch {
        // Ignore decode failure gracefully
      }
    }
  }

  // Layer 3 (TOP, ABOVE MATERAI & SIGNATURE): Stempel Perusahaan (standard corporate ~34mm diameter, transparent PNG)
  if (includeStamp) {
    const rawStamp = settings.stampImage || '';
    if (rawStamp && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(rawStamp)) {
      try {
        const cleanStamp = await removeWhiteBackground(rawStamp, 228);
        doc.addImage(cleanStamp, 'PNG', centerX - 31, lineY - 26.5, 34, 34, undefined, 'FAST');
      } catch {
        // Ignore decode failure gracefully
      }
    } else {
      // Clean circular digital company stamp vector when no PNG uploaded yet (standard ~31mm diameter)
      const cx = centerX - 15;
      const cy = lineY - 12;
      doc.saveGraphicsState?.();
      doc.setDrawColor(4, 36, 79);
      doc.setLineWidth(0.7);
      doc.circle(cx, cy, 15.5, 'S');
      doc.setLineWidth(0.32);
      doc.circle(cx, cy, 13.8, 'S');
      doc.setTextColor(4, 36, 79);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.4);
      const shortName = settings.companyName.toUpperCase().replace(/^PT\.?\s*/, '').slice(0, 22);
      doc.text(shortName, cx, cy - 5.2, { align: 'center' });
      doc.setDrawColor(0, 143, 168);
      doc.line(cx - 10.8, cy - 2.6, cx + 10.8, cy - 2.6);
      doc.line(cx - 10.8, cy + 3.2, cx + 10.8, cy + 3.2);
      doc.setTextColor(0, 143, 168);
      doc.setFontSize(6.8);
      doc.text('RESMI', cx, cy + 1.5, { align: 'center' });
      doc.setTextColor(4, 36, 79);
      doc.setFontSize(5.2);
      doc.text((settings.city || 'BEKASI').toUpperCase(), cx, cy + 7.4, { align: 'center' });
      doc.restoreGraphicsState?.();
    }
  }
}

/* =====================================================================
 * 1. INVOICE PDF — Mirrors Document #2 Format (Barang Only) + CSC Theme
 * ===================================================================== */
export async function generateInvoicePDF(settings: CompanySettings, order: Order) {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 12;
  const contentW = 210 - margin * 2;
  const goods = order.items || [];

  const goodsTotal = goods.reduce((s, it) => s + calcLineTotal(it), 0);
  const subtotal = order.goodsSubtotal ?? goodsTotal;
  const extraDiscount = Number(order.extraDiscount || 0);
  const dpp = Math.max(0, subtotal - extraDiscount);
  const taxRate = Number(order.taxRate ?? settings.taxRateDefault ?? 11);
  const tax = Math.round(dpp * (taxRate / 100));
  const grandTotal = dpp + tax;

  // Header
  let y = drawCompanyHeader(doc, settings, 'Dokumen Penagihan Resmi', 'INVOICE', order.invoiceNumber);

  // Two-column top cards: Customer Data & Invoice Detail
  const gap = 4;
  const leftW = 109;
  const rightW = contentW - leftW - gap;
  const cardH = 54;

  // Left card: DATA CUSTOMER
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, leftW, cardH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...NAVY);
  doc.text('DATA CUSTOMER / KEPADA YTH.', margin + 4, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.setTextColor(...MUTED);
  doc.text('Informasi penerima tagihan', margin + leftW - 4, y + 6, { align: 'right' });

  doc.setDrawColor(...BORDER);
  doc.line(margin + 4, y + 8, margin + leftW - 4, y + 8);

  const halfL = (leftW - 11) / 2;
  drawFieldBox(doc, margin + 4, y + 10, halfL, 7.2, 'Nama Customer / Perusahaan', order.customerName, { bold: true });
  drawFieldBox(doc, margin + 7 + halfL, y + 10, halfL, 7.2, 'No. Telepon / WhatsApp', order.customerPhone || '-');
  drawFieldBox(doc, margin + 4, y + 23, halfL, 7.2, 'Email Customer', order.customerEmail || '-');
  drawFieldBox(doc, margin + 7 + halfL, y + 23, halfL, 7.2, 'NPWP Customer (Opsional)', order.customerNpwp || '-');
  drawFieldBox(doc, margin + 4, y + 36, leftW - 8, 12, 'Alamat Lengkap Customer', order.customerAddress || '-');

  // Right card: DETAIL INVOICE & PEMBAYARAN
  const rx = margin + leftW + gap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(rx, y, rightW, cardH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...NAVY);
  doc.text('DETAIL INVOICE', rx + 4, y + 6);
  doc.setTextColor(0, 143, 168);
  doc.setFontSize(6.8);
  doc.text(`PPN ${taxRate}%`, rx + rightW - 4, y + 6, { align: 'right' });
  doc.setDrawColor(...BORDER);
  doc.line(rx + 4, y + 8, rx + rightW - 4, y + 8);

  const rowLabelX = rx + 4;
  const rowBoxX = rx + 26;
  const rowBoxW = rightW - 30;
  const detailRows: Array<[string, string, boolean?]> = [
    ['No. Invoice', order.invoiceNumber, true],
    ['Tgl. Terbit', order.date],
    ['Jatuh Tempo', order.dueDate],
    ['Metode Bayar', order.paymentMethod],
    ['Order / Ref ID', order.workId || order.id],
  ];
  detailRows.forEach(([lbl, val, mono], idx) => {
    const ry = y + 10.5 + idx * 8.4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text(lbl, rowLabelX, ry + 4.4);

    doc.setFillColor(...SURFACE);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(rowBoxX, ry, rowBoxW, 6.4, 1.2, 1.2, 'FD');
    doc.setFont(mono ? 'courier' : 'helvetica', mono ? 'bold' : 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...SLATE_TEXT);
    const short = doc.splitTextToSize(val || '-', rowBoxW - 3)[0] || '-';
    doc.text(short, rowBoxX + 2, ry + 4.3);
  });

  y += cardH + 4;

  // Status Pembayaran strip
  const isPaid = order.status === 'Lunas';
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, contentW, 8.8, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_TEXT);
  doc.text('Status Pembayaran:', margin + 4, y + 5.6);

  const badgeText = isPaid
    ? 'SUDAH DIBAYAR / LUNAS'
    : order.status === 'Sebagian'
    ? 'DIBAYAR SEBAGIAN'
    : order.status === 'Jatuh Tempo'
    ? 'JATUH TEMPO'
    : 'MENUNGGU PEMBAYARAN';
  const badgeColor: [number, number, number] = isPaid
    ? GREEN_STAMP
    : order.status === 'Jatuh Tempo'
    ? [220, 38, 38]
    : [0, 143, 168];

  const badgeW = doc.getTextWidth(badgeText) + 9;
  doc.setFillColor(isPaid ? 220 : 230, isPaid ? 252 : 247, isPaid ? 231 : 250);
  doc.roundedRect(margin + 31, y + 1.8, badgeW, 5.2, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...badgeColor);
  doc.text(badgeText, margin + 31 + badgeW / 2, y + 5.4, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text(`Telah Dibayar: ${formatRp(order.paidAmount)}`, margin + contentW - 4, y + 5.6, { align: 'right' });

  y += 12.5;

  // Table 1: BARANG / PRODUK (SUPPLY)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...NAVY);
  doc.text('BARANG / PRODUK (SUPPLY)', margin, y + 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...MUTED);
  doc.text(`Subtotal Barang: ${formatRp(goodsTotal)}`, margin + contentW, y + 3, { align: 'right' });

  const goodsRows = goods.length
    ? goods.map((it, i) => [
        String(i + 1),
        it.code || `BRG-${String(i + 1).padStart(2, '0')}`,
        it.desc,
        it.unit || 'Pcs',
        String(it.qty),
        formatRp(it.price),
        `${it.discountPct || 0}%`,
        formatRp(calcLineTotal(it)),
      ])
    : [['-', '-', 'Tidak ada item barang', '-', '-', '-', '-', 'Rp 0']];

  autoTable(doc, {
    startY: y + 5,
    margin: { left: margin, right: margin },
    head: [['No', 'Kode', 'Nama Barang / Deskripsi', 'Satuan', 'Qty', 'Harga Satuan', 'Disc %', 'Jumlah']],
    body: goodsRows,
    foot: [
      [
        {
          content: 'TOTAL TAGIHAN',
          colSpan: 7,
          styles: { halign: 'right', valign: 'middle', cellPadding: { top: 2.8, bottom: 2.8, left: 3, right: 3 } },
        },
        {
          content: formatRp(goodsTotal),
          styles: { halign: 'right', valign: 'middle', cellPadding: { top: 2.8, bottom: 2.8, left: 2.4, right: 2.4 } },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.2,
      cellPadding: 2.4,
      lineColor: BORDER,
      lineWidth: 0.2,
      textColor: SLATE_TEXT,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
    },
    footStyles: {
      fillColor: SURFACE,
      textColor: NAVY,
      fontStyle: 'bold',
      fontSize: 7.4,
      lineColor: BORDER,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 19 },
      3: { halign: 'center', cellWidth: 15 },
      4: { halign: 'center', cellWidth: 11 },
      5: { halign: 'right', cellWidth: 26 },
      6: { halign: 'center', cellWidth: 14 },
      7: { halign: 'right', cellWidth: 28 },
    },
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 32;
  y += 8;

  // Guard page break if needed
  if (y > 215) {
    doc.addPage();
    y = 14;
  }

  // Bottom 2-column summary section
  const sumLeftW = 94;
  const sumRightW = contentW - sumLeftW - 5;
  const sumRightX = margin + sumLeftW + 5;

  // Terbilang Box
  doc.setFillColor(...SURFACE);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, sumLeftW, 18, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...MUTED);
  doc.text('TERBILANG TOTAL TAGIHAN', margin + 4, y + 5.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...NAVY);
  const terbLines = doc.splitTextToSize(terbilangRupiah(grandTotal), sumLeftW - 8);
  doc.text(terbLines.slice(0, 2), margin + 4, y + 10.6);

  // Rekening Pembayaran Resmi Box — Styled GREEN matching Kwitansi
  doc.setFillColor(...GREEN_BG);
  doc.setDrawColor(...GREEN_BORDER);
  doc.roundedRect(margin, y + 21, sumLeftW, 22, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(...GREEN_TEXT);
  doc.text('REKENING PEMBAYARAN RESMI', margin + 4, y + 26.5);
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(6, 95, 70);
  const bankLines = doc.splitTextToSize(settings.bankAccount || '-', sumLeftW - 8);
  doc.text(bankLines.slice(0, 2), margin + 4, y + 31.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.setTextColor(...GREEN_TEXT);
  doc.text('Pembayaran melalui transfer ke rekening resmi perusahaan maksimal 14 hari kalender.', margin + 4, y + 39.2);

  // Notes Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...SLATE_TEXT);
  doc.text('Catatan Tambahan Invoice', margin, y + 48);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y + 49.8, sumLeftW, 9.5, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(doc.splitTextToSize(order.notes || '-', sumLeftW - 6).slice(0, 2), margin + 3, y + 54.4);

  // Right Box: RINGKASAN PENJUMLAHAN & PPN
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(sumRightX, y, sumRightW, 50, 2.2, 2.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...NAVY);
  doc.text(`RINGKASAN PENJUMLAHAN & PPN ${taxRate}%`, sumRightX + 4, y + 6);
  doc.line(sumRightX + 4, y + 8, sumRightX + sumRightW - 4, y + 8);

  const kvRow = (ry: number, label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...(bold ? NAVY : MUTED));
    doc.text(label, sumRightX + 4, ry);
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setTextColor(...(bold ? NAVY : SLATE_TEXT));
    doc.text(val, sumRightX + sumRightW - 4, ry, { align: 'right' });
  };

  kvRow(y + 15, 'Total Barang / Supply', formatRp(subtotal), true);
  kvRow(y + 22, 'Diskon Tambahan (Rp)', formatRp(extraDiscount));
  kvRow(y + 28.5, 'Dasar Pengenaan Pajak (DPP)', formatRp(dpp));

  // Highlighted PPN Row
  doc.setFillColor(...AMBER_BG);
  doc.setDrawColor(...AMBER_BORDER);
  doc.roundedRect(sumRightX + 3, y + 32.5, sumRightW - 6, 7.6, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...AMBER_TEXT);
  doc.text(`PPN ${taxRate}% (Otomatis)`, sumRightX + 5.5, y + 37.3);
  doc.setFont('courier', 'bold');
  doc.text(formatRp(tax), sumRightX + sumRightW - 5.5, y + 37.3, { align: 'right' });

  // Grand Total Navy Bar
  doc.setFillColor(...NAVY);
  doc.roundedRect(sumRightX, y + 43, sumRightW, 11.5, 2, 2, 'F');
  doc.setFillColor(...CYAN);
  doc.rect(sumRightX + 2, y + 53.3, sumRightW - 4, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('GRAND TOTAL TAGIHAN', sumRightX + 4, y + 50);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(formatRp(grandTotal), sumRightX + sumRightW - 4, y + 50.2, { align: 'right' });

  // Footer & Signature (City + Date + Company Name + KEUANGAN / OTORISASI per Screenshot #2)
  let footY = Math.max(y + 63, 243);
  if (footY + 46 > 294) {
    doc.addPage();
    footY = 20;
  }
  doc.setDrawColor(...BORDER);
  doc.line(margin, footY - 2, margin + contentW, footY - 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(`Dibuat oleh: ${order.createdBy || 'Admin'}`, margin, footY + 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...MUTED);
  doc.text(`Terima kasih atas kepercayaan Anda bersama ${settings.companyName}.`, margin, footY + 30.5);

  const sigCenterX = margin + contentW - 30;
  const invCity = settings.city || 'Jakarta';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(`${invCity}, ${formatIndoLongDate(order.date)}`, sigCenterX, footY + 2.2, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...NAVY);
  doc.text(settings.companyName.toUpperCase(), sigCenterX, footY + 6.6, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...MUTED);
  doc.text('KEUANGAN / OTORISASI', sigCenterX, footY + 10.6, { align: 'center' });

  const sigLineY = footY + 39.5;
  await drawStampAndSignature(
    doc,
    settings,
    sigCenterX,
    sigLineY - 3.6,
    order.includeStamp,
    order.includeSignature,
    false,
    ''
  );
  // Order: Nama (di atas garis) -> Garis (di tengah) -> Jabatan (di bawah garis)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text((settings.authorizedSigner || 'KEUANGAN').toUpperCase(), sigCenterX, sigLineY - 1.5, { align: 'center' });
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.35);
  doc.line(sigCenterX - 24, sigLineY, sigCenterX + 24, sigLineY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(...MUTED);
  doc.text(settings.authorizedTitle || 'Direktur Utama', sigCenterX, sigLineY + 3.8, { align: 'center' });

  await drawDocumentWatermark(doc, 154, 140);
  doc.save(`Invoice_${order.invoiceNumber.replaceAll('/', '-')}.pdf`);
}

/* =====================================================================
 * 2. KWITANSI PDF — Mirrors Document #3 Format with CSC Navy/Cyan Theme
 * ===================================================================== */
export async function generateReceiptPDF(settings: CompanySettings, receipt: Receipt) {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 12;
  const contentW = 210 - margin * 2;
  const isPaid = receipt.status === 'Lunas';

  // Header
  let y = drawCompanyHeader(
    doc,
    settings,
    'Bukti Pembayaran Resmi',
    'KWITANSI',
    receipt.receiptNumber
  );

  // Two-column top boxes
  const gap = 4;
  const leftW = 104;
  const rightW = contentW - leftW - gap;
  const cardH = 42;

  // Left: DATA CUSTOMER / SUDAH TERIMA DARI
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, leftW, cardH, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(...NAVY);
  doc.text('DATA CUSTOMER / SUDAH TERIMA DARI', margin + 4, y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.setTextColor(...MUTED);
  doc.text('Data pembayar resmi', margin + leftW - 4, y + 5.8, { align: 'right' });
  doc.line(margin + 4, y + 7.6, margin + leftW - 4, y + 7.6);

  const halfL = (leftW - 11) / 2;
  drawFieldBox(doc, margin + 4, y + 9.2, leftW - 8, 6.8, 'Nama Customer / Perusahaan', receipt.customerName, { bold: true });
  drawFieldBox(doc, margin + 4, y + 20.2, halfL, 6.6, 'No. Telepon / WhatsApp', receipt.customerPhone || '-');
  drawFieldBox(doc, margin + 7 + halfL, y + 20.2, halfL, 6.6, 'Email / NPWP (Opsional)', receipt.customerEmail || '-');
  drawFieldBox(doc, margin + 4, y + 30.8, leftW - 8, 6.5, 'Alamat Customer', receipt.customerAddress || '-');

  // Right: NOMOR & PEMBAYARAN
  const rx = margin + leftW + gap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(rx, y, rightW, cardH, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(...NAVY);
  doc.text('NOMOR & PEMBAYARAN', rx + 4, y + 5.8);
  doc.setTextColor(...(isPaid ? GREEN_STAMP : CYAN));
  doc.setFontSize(7);
  doc.text(receipt.status.toUpperCase(), rx + rightW - 4, y + 5.8, { align: 'right' });
  doc.line(rx + 4, y + 7.6, rx + rightW - 4, y + 7.6);

  const halfR = (rightW - 11) / 2;
  drawFieldBox(doc, rx + 4, y + 9.2, rightW - 8, 6.8, 'Nomor Kwitansi', receipt.receiptNumber, { bold: true, mono: true });
  drawFieldBox(doc, rx + 4, y + 20.2, rightW - 8, 6.6, 'Nomor NPWP Perusahaan', settings.npwp || '-', { mono: true });
  drawFieldBox(doc, rx + 4, y + 30.8, halfR, 6.5, 'Tanggal Kwitansi', receipt.date);
  drawFieldBox(doc, rx + 7 + halfR, y + 30.8, halfR, 6.5, 'Metode Bayar', receipt.paymentMethod);

  y += cardH + 4;

  // Keterangan Kegiatan / Untuk Pembayaran (Dark Navy Header Box)
  const kH = 51;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, contentW, kH, 2.5, 2.5, 'FD');
  doc.setFillColor(...NAVY);
  doc.roundedRect(margin, y, contentW, 8, 2, 2, 'F');
  doc.rect(margin, y + 4.8, contentW, 3.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(255, 255, 255);
  doc.text('KETERANGAN KEGIATAN / UNTUK PEMBAYARAN', margin + 4, y + 5.4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(186, 230, 253);
  doc.text(
    receipt.invoiceRef ? `Ref. Invoice: ${receipt.invoiceRef}` : 'Detail transaksi & kegiatan',
    margin + contentW - 4,
    y + 5.4,
    { align: 'right' }
  );

  drawFieldBox(doc, margin + 4, y + 10, contentW - 8, 7, 'Sudah Diterima Dari', receipt.receivedFrom, { bold: true });
  drawFieldBox(doc, margin + 4, y + 21.5, contentW - 8, 13.5, 'Untuk Pembayaran (Utama)', receipt.purpose);
  drawFieldBox(doc, margin + 4, y + 39.2, contentW - 8, 6.6, 'Catatan Tambahan (Opsional)', receipt.notes || '-');

  y += kH + 4;

  // Nominal Pembayaran (Banyaknya Uang) Box — Positioned directly ABOVE Rekening
  const nomH = 24;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, contentW, nomH, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(...NAVY);
  doc.text('NOMINAL PEMBAYARAN (BANYAKNYA UANG)', margin + 4, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...MUTED);
  doc.text('Jumlah Uang (Rp)', margin + 4, y + 10.2);
  doc.setFillColor(...NAVY_DARK);
  doc.roundedRect(margin + 4, y + 11.4, 11, 8, 1.4, 1.4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Rp', margin + 9.5, y + 16.6, { align: 'center' });

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin + 16, y + 11.4, 58, 8, 1.4, 1.4, 'FD');
  doc.setTextColor(...NAVY);
  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.text(Math.round(receipt.amount).toLocaleString('id-ID'), margin + 19, y + 16.8);

  const tx = margin + 78;
  const tw = contentW - 82;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...MUTED);
  doc.text('Terbilang (Otomatis)', tx, y + 10.2);
  doc.setFillColor(...CYAN_SOFT);
  doc.setDrawColor(168, 224, 236);
  doc.roundedRect(tx, y + 11.4, tw, 8, 1.4, 1.4, 'FD');
  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(7.5);
  const terbText = doc.splitTextToSize(terbilangRupiah(receipt.amount), tw - 6);
  doc.text(terbText.slice(0, 2), tx + 3, y + 16.3);

  y += nomH + 4;

  // Rekening Pembayaran Resmi Box — Styled GREEN per request
  const rekH = 16.5;
  doc.setFillColor(...GREEN_BG);
  doc.setDrawColor(...GREEN_BORDER);
  doc.roundedRect(margin, y, contentW, rekH, 2.2, 2.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(...GREEN_TEXT);
  doc.text('REKENING PEMBAYARAN RESMI', margin + 4, y + 5.6);
  doc.setFont('courier', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(6, 95, 70);
  doc.text(settings.bankAccount || '-', margin + 4, y + 11.6);

  const sigY = y + rekH + 18;
  // Left Jumlah Diterima + Stamp Box
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, sigY + 6, 36, 15, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...MUTED);
  doc.text('JUMLAH DITERIMA', margin + 3.5, sigY + 10.6);
  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text(formatRp(receipt.amount), margin + 3.5, sigY + 17.3);

  // Green Stamp Box
  const stampFill: [number, number, number] = isPaid ? GREEN_STAMP : [0, 143, 168];
  doc.setFillColor(stampFill[0], stampFill[1], stampFill[2]);
  doc.roundedRect(margin + 38, sigY + 6, 26, 15, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(255, 255, 255);
  doc.text(isPaid ? 'SUDAH' : 'TERCATAT', margin + 51, sigY + 12.2, { align: 'center' });
  doc.text(isPaid ? 'DIBAYARKAN' : receipt.status.toUpperCase().split(' ')[0], margin + 51, sigY + 16.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...MUTED);
  doc.text(
    'Kwitansi ini merupakan bukti pembayaran resmi yang sah apabila telah ditandatangani dan/atau dibubuhi stempel perusahaan.',
    margin,
    sigY + 27,
    { maxWidth: 92 }
  );

  // Right signature block (Layer 1: Materai -> Layer 2: Tanda Tangan -> Layer 3: Stempel)
  const rightCenter = margin + contentW - 30;
  const city = settings.city || 'Jakarta';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(`${city}, ${formatIndoLongDate(receipt.paidDate || receipt.date)}`, rightCenter, sigY + 2, {
    align: 'center',
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...NAVY);
  doc.text(settings.companyName.toUpperCase(), rightCenter, sigY + 6.8, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...MUTED);
  doc.text('KEUANGAN / OTORISASI', rightCenter, sigY + 11.2, { align: 'center' });

  const kwtLineY = sigY + 41;
  await drawStampAndSignature(
    doc,
    settings,
    rightCenter,
    kwtLineY - 3.6,
    receipt.includeStamp,
    receipt.includeSignature,
    receipt.includeMaterai,
    receipt.materaiImage
  );
  // Order: Nama (di atas garis) -> Garis (di tengah) -> Jabatan (di bawah garis)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...NAVY);
  doc.text((receipt.receivedBy || settings.authorizedSigner || 'KEUANGAN').toUpperCase(), rightCenter, kwtLineY - 1.5, {
    align: 'center',
  });
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.35);
  doc.line(rightCenter - 24, kwtLineY, rightCenter + 24, kwtLineY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text(settings.authorizedTitle || 'Direktur Utama', rightCenter, kwtLineY + 3.8, {
    align: 'center',
  });

  await drawDocumentWatermark(doc, 152, 136);
  doc.save(`Kwitansi_${receipt.receiptNumber.replaceAll('/', '-')}.pdf`);
}

export async function exportProfitSharePDF(
  settings: CompanySettings,
  config: ProfitShareConfig,
  allOrders: Order[],
  allExpenses: Expense[],
  filteredOrders: Order[],
  filteredExpenses: Expense[],
  employees: Employee[],
  periodLabel: string,
  year: string,
  month: string,
  withdrawals: ProfitShareWithdrawal[] = []
): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const margin = 12;
  const contentW = pageW - margin * 2;

  const totalIncome = filteredOrders.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
  const totalExpense = filteredExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const netProfit = totalIncome - totalExpense;
  const distributable = Math.max(0, netProfit);

  const shareOf = (pct: number) => Math.round((distributable * pct) / 100);
  const komisarisAmt = shareOf(config.komisarisPct);
  const direksiAmt = shareOf(config.direksiPct);
  const kasAmt = shareOf(config.kasPerusahaanPct);
  const operasionalAmt = shareOf(config.operasionalPct);

  const generatedStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // Navy Executive Header
  doc.setFillColor(...NAVY);
  doc.roundedRect(margin, 9, contentW, 29, 3, 3, 'F');
  doc.setFillColor(...CYAN);
  doc.rect(margin + 2, 36.2, contentW - 4, 1.8, 'F');

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin + 4, 12.2, 21, 21, 2.5, 2.5, 'F');
  if (settings.logo && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(settings.logo)) {
    try {
      doc.addImage(settings.logo, getLogoFormat(settings.logo), margin + 5, 13.2, 19, 19, undefined, 'FAST');
    } catch {
      doc.setTextColor(...NAVY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('CSC', margin + 14.5, 24.2, { align: 'center' });
    }
  } else {
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('CSC', margin + 14.5, 24.2, { align: 'center' });
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text((settings.companyName || 'PT. CAKRAWALA SUPPLY CHAIN').toUpperCase(), margin + 29, 18.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(219, 234, 254);
  doc.text(settings.address || '-', margin + 29, 24.1);
  doc.text(`Telp. ${settings.phone || '-'}${settings.npwp ? `  ·  NPWP: ${settings.npwp}` : ''}`, margin + 29, 28.8);

  const rightX = margin + contentW - 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(186, 230, 253);
  doc.text('DOKUMEN RAHASIA · KHUSUS JAJARAN DIREKSI', rightX, 17, { align: 'right' });
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('LAPORAN PEMBAGIAN HASIL (NET PROFIT)', rightX, 24, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...GOLD_TEXT);
  doc.text(`Periode ${periodLabel}  ·  Dicetak ${generatedStr}`, rightX, 29.8, { align: 'right' });

  // KPI Summary Strip
  const kpis: Array<{ label: string; value: string; accent: [number, number, number]; text: [number, number, number] }> = [
    { label: 'TOTAL PEMASUKAN KAS', value: formatRp(totalIncome), accent: [5, 150, 105], text: [4, 120, 87] },
    { label: 'TOTAL PENGELUARAN', value: formatRp(totalExpense), accent: [225, 29, 72], text: [190, 18, 60] },
    {
      label: netProfit >= 0 ? 'NET PROFIT (LABA BERSIH)' : 'RUGI BERSIH',
      value: formatRp(netProfit),
      accent: netProfit >= 0 ? NAVY : [225, 29, 72],
      text: netProfit >= 0 ? NAVY : [190, 18, 60],
    },
    { label: 'DANA SIAP DIBAGIKAN', value: formatRp(distributable), accent: [0, 143, 168], text: [0, 119, 141] },
  ];
  const cardGap = 4;
  const cardW = (contentW - cardGap * 3) / 4;
  kpis.forEach((k, i) => {
    const x = margin + i * (cardW + cardGap);
    const y = 43;
    doc.setFillColor(...SURFACE);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(x, y, cardW, 17, 2, 2, 'FD');
    doc.setFillColor(...k.accent);
    doc.rect(x, y, cardW, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text(k.label, x + 4, y + 6.5);
    doc.setFontSize(10.5);
    doc.setTextColor(...k.text);
    doc.text(k.value, x + 4, y + 13);
  });

  // Stakeholder Allocation Table
  const komisarisList = employees.filter((e) => e.status === 'Aktif' && e.role === 'Komisaris');
  const direksiList = employees.filter((e) => e.status === 'Aktif' && e.role === 'Direktur Utama');
  const formatNames = (list: Employee[], fallback: string) =>
    list.length > 0 ? list.map((e) => e.name).join(', ') : fallback;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text(`Skema Pembagian Net Profit (${periodLabel})`, margin, 68);

  autoTable(doc, {
    startY: 71,
    margin: { left: margin, right: margin },
    head: [['Pos Pembagian', 'Penerima / Keterangan', 'Persentase', 'Nominal Alokasi']],
    body: [
      ['Komisaris', formatNames(komisarisList, 'Dewan Komisaris'), `${config.komisarisPct}%`, formatRp(komisarisAmt)],
      ['Direksi', formatNames(direksiList, 'Jajaran Direksi'), `${config.direksiPct}%`, formatRp(direksiAmt)],
      ['Kas Perusahaan', 'Cadangan & Ekspansi Perusahaan', `${config.kasPerusahaanPct}%`, formatRp(kasAmt)],
      [
        'Biaya Operasional Perusahaan',
        'Dana Dukungan Operasional',
        `${config.operasionalPct}%`,
        formatRp(operasionalAmt),
      ],
    ],
    foot: [
      [
        'TOTAL ALOKASI',
        config.updatedBy ? `Skema diperbarui oleh ${config.updatedBy}` : 'Skema Aktif',
        `${Math.round((config.komisarisPct + config.direksiPct + config.kasPerusahaanPct + config.operasionalPct) * 100) / 100}%`,
        formatRp(distributable),
      ],
    ],
    styles: { fontSize: 8.2, cellPadding: 2.8, lineColor: BORDER, lineWidth: 0.2 },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: CYAN_SOFT, textColor: NAVY, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: SURFACE },
    columnStyles: {
      2: { halign: 'center' },
      3: { halign: 'right' },
    },
  });

  // 12-Month Breakdown Table
  const monthlyRows = MONTH_SHORT.map((label, idx) => {
    const mm = String(idx + 1).padStart(2, '0');
    const inc = allOrders
      .filter((o) => (o.date || '').startsWith(`${year}-${mm}`))
      .reduce((s, o) => s + Number(o.paidAmount || 0), 0);
    const exp = allExpenses
      .filter((e) => (e.date || '').startsWith(`${year}-${mm}`))
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const net = inc - exp;
    const dist = Math.max(0, net);
    return {
      label: MONTH_FULL[idx] || label,
      inc,
      exp,
      net,
      kom: Math.round((dist * config.komisarisPct) / 100),
      dir: Math.round((dist * config.direksiPct) / 100),
      kas: Math.round((dist * config.kasPerusahaanPct) / 100),
      ops: Math.round((dist * config.operasionalPct) / 100),
    };
  });

  const sumYear = monthlyRows.reduce(
    (acc, r) => ({
      inc: acc.inc + r.inc,
      exp: acc.exp + r.exp,
      net: acc.net + r.net,
      kom: acc.kom + r.kom,
      dir: acc.dir + r.dir,
      kas: acc.kas + r.kas,
      ops: acc.ops + r.ops,
    }),
    { inc: 0, exp: 0, net: 0, kom: 0, dir: 0, kas: 0, ops: 0 }
  );

  const afterAllocY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 115;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text(`Rincian Distribusi Bulanan Tahun ${year}`, margin, afterAllocY + 9);

  autoTable(doc, {
    startY: afterAllocY + 12,
    margin: { left: margin, right: margin },
    head: [
      [
        'Bulan',
        'Pemasukan',
        'Pengeluaran',
        'Net Profit',
        `Komisaris (${config.komisarisPct}%)`,
        `Direksi (${config.direksiPct}%)`,
        `Kas (${config.kasPerusahaanPct}%)`,
        `Operasional (${config.operasionalPct}%)`,
      ],
    ],
    body: monthlyRows.map((r) => [
      r.label,
      formatRp(r.inc),
      formatRp(r.exp),
      formatRp(r.net),
      formatRp(r.kom),
      formatRp(r.dir),
      formatRp(r.kas),
      formatRp(r.ops),
    ]),
    foot: [
      [
        `TOTAL ${year}`,
        formatRp(sumYear.inc),
        formatRp(sumYear.exp),
        formatRp(sumYear.net),
        formatRp(sumYear.kom),
        formatRp(sumYear.dir),
        formatRp(sumYear.kas),
        formatRp(sumYear.ops),
      ],
    ],
    styles: { fontSize: 7.4, cellPadding: 2.1, lineColor: BORDER, lineWidth: 0.18 },
    headStyles: { fillColor: [0, 143, 168], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: SURFACE },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
  });

  // Page 2: Pemisahan Saldo Bank BCA & Riwayat Pengambilan (Tahun ${year})
  const yearPrefix = `${year}-`;
  const yearOrders = allOrders.filter((o) => (o.date || '').startsWith(yearPrefix));
  const yearExpenses = allExpenses.filter((e) => (e.date || '').startsWith(yearPrefix));
  const yearWithdrawals = withdrawals.filter((w) => (w.date || '').startsWith(yearPrefix));

  const allIn = yearOrders.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
  const allOut = yearExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const grossBank = allIn - allOut;
  const distBase = Math.max(0, grossBank);
  const komAlloc = Math.round((distBase * config.komisarisPct) / 100);
  const dirAlloc = Math.round((distBase * config.direksiPct) / 100);
  const cashOpsAlloc = grossBank > 0 ? Math.max(0, grossBank - komAlloc - dirAlloc) : grossBank;
  const komWd = yearWithdrawals
    .filter((w) => w.recipient === 'Komisaris')
    .reduce((s, w) => s + Number(w.amount || 0), 0);
  const dirWd = yearWithdrawals
    .filter((w) => w.recipient === 'Direksi')
    .reduce((s, w) => s + Number(w.amount || 0), 0);
  const komRemain = Math.max(0, komAlloc - komWd);
  const dirRemain = Math.max(0, dirAlloc - dirWd);
  const totalBca = grossBank - komWd - dirWd;

  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  doc.text(`Pemisahan Saldo Bank BCA (Total Tahun ${year})`, margin, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED);
  doc.text(
    `Rekening: ${settings.bankAccount || 'Bank BCA'}  ·  Basis: Summary & Charts Total ${year} − Pengambilan ${year}`,
    margin,
    25.2
  );

  autoTable(doc, {
    startY: 29,
    margin: { left: margin, right: margin },
    head: [['Pos Saldo Bank', 'Porsi %', `Hak Tahun ${year}`, `Sudah Diambil (${year})`, 'Sisa Saldo di Bank']],
    body: [
      [
        'Cash Perusahaan + Operasional',
        `${Math.round((config.kasPerusahaanPct + config.operasionalPct) * 100) / 100}%`,
        formatRp(cashOpsAlloc),
        formatRp(0),
        formatRp(cashOpsAlloc),
      ],
      ['Profit Sharing Komisaris', `${config.komisarisPct}%`, formatRp(komAlloc), formatRp(komWd), formatRp(komRemain)],
      ['Profit Sharing Direksi', `${config.direksiPct}%`, formatRp(dirAlloc), formatRp(dirWd), formatRp(dirRemain)],
    ],
    foot: [
      [
        `TOTAL KESELURUHAN SALDO DI BANK BCA (${year})`,
        '100%',
        formatRp(grossBank),
        formatRp(komWd + dirWd),
        formatRp(totalBca),
      ],
    ],
    styles: { fontSize: 8.2, cellPadding: 3, lineColor: BORDER, lineWidth: 0.2 },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: GREEN_BG, textColor: GREEN_TEXT, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: SURFACE },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  const afterBankY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 75;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text(`Riwayat Pengambilan Profit Sharing Tahun ${year} (Komisaris & Direksi)`, margin, afterBankY + 10);

  autoTable(doc, {
    startY: afterBankY + 13,
    margin: { left: margin, right: margin },
    head: [['Tanggal', 'Penerima', 'Nama Pejabat', 'Metode', 'No. Referensi', 'Catatan', 'Nominal']],
    body: yearWithdrawals.length
      ? yearWithdrawals.map((w) => [
          w.date,
          w.recipient,
          w.recipientName,
          w.method,
          w.referenceNo || '-',
          w.notes || '-',
          formatRp(w.amount),
        ])
      : [['-', '-', `Belum ada catatan pengambilan profit sharing tahun ${year}`, '-', '-', '-', '-']],
    foot: yearWithdrawals.length
      ? [[`TOTAL PENGAMBILAN ${year}`, '', '', '', '', '', formatRp(komWd + dirWd)]]
      : undefined,
    styles: { fontSize: 7.6, cellPadding: 2.3, lineColor: BORDER, lineWidth: 0.18 },
    headStyles: { fillColor: [0, 143, 168], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: CYAN_SOFT, textColor: NAVY, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: SURFACE },
    columnStyles: { 6: { halign: 'right' } },
  });

  // Watermark across all landscape pages (centered at x=148.5)
  const wm = await getTransparentWatermarkAsset(0.055);
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    if (wm) {
      const widthMm = 118;
      const hMm = widthMm * wm.aspect;
      try {
        doc.addImage(
          wm.dataUrl,
          'PNG',
          (pageW - widthMm) / 2,
          106 - hMm / 2,
          widthMm,
          hMm,
          'csc-wm-ps',
          'FAST'
        );
      } catch {
        // Ignore watermark decode failure
      }
    }
    doc.setDrawColor(...BORDER);
    doc.line(margin, 198, pageW - margin, 198);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(`${settings.companyName} · Pembagian Hasil (Rahasia Jajaran Direksi)`, margin, 203);
    doc.text(`Halaman ${p} dari ${pageCount}`, pageW - margin, 203, { align: 'right' });
  }

  doc.save(`Pembagian-Hasil-${year}-${month}.pdf`);
}
