import type { jsPDF as JsPDFInstance } from 'jspdf';
import { CompanySettings, Expense, Order, OrderStatus } from '../types';

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export const MONTH_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatRp(value: number | string | undefined): string {
  const n = Math.round(Number(value || 0));
  return 'Rp ' + n.toLocaleString('id-ID');
}

export function formatRpCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${sign}${Math.round(abs / 1_000_000)}jt`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`;
  return `${sign}${abs}`;
}

export function formatDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  const mi = parseInt(m, 10) - 1;
  return `${d} ${MONTH_SHORT[mi] || m} ${y}`;
}

export function getPeriodLabel(month: string, year: string): string {
  if (month === 'ALL') return `Tahun ${year}`;
  const idx = parseInt(month, 10) - 1;
  return `${MONTH_FULL[idx] || month} ${year}`;
}

export function matchesPeriod(dateStr: string, month: string, year: string): boolean {
  if (!dateStr) return false;
  const [y, m] = dateStr.split('-');
  if (y !== year) return false;
  if (month !== 'ALL' && m !== month) return false;
  return true;
}

export function getStatusClass(status: OrderStatus): string {
  switch (status) {
    case 'Lunas':
      return 'text-emerald-700';
    case 'Sebagian':
      return 'text-sky-700';
    case 'Menunggu':
      return 'text-amber-700';
    case 'Jatuh Tempo':
      return 'text-red-700';
    default:
      return 'text-slate-600';
  }
}

export function getSafeLogoSrc(logo?: string): string | null {
  if (!logo) return null;
  const cleaned = logo.replace(/\s+/g, '');
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function getCompanyShareUrl(preferred?: string): string {
  const candidates = [
    preferred,
    typeof window !== 'undefined' ? window.location.origin : '',
  ];
  for (const raw of candidates) {
    const cleaned = String(raw || '').trim().replace(/\/+$/, '');
    if (!cleaned) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      const origin = parsed.origin.replace('://ais-dev-', '://ais-pre-');
      return origin;
    } catch {
      continue;
    }
  }
  return '';
}

export function buildMainShareLink(baseUrl: string, syncVersion?: number): string {
  const origin = getCompanyShareUrl(baseUrl);
  if (!origin) return '';
  const params = new URLSearchParams({ sync: '1' });
  if (syncVersion && Number.isFinite(syncVersion) && syncVersion > 0) {
    params.set('v', String(Math.round(syncVersion)));
  }
  return `${origin}/?${params.toString()}`;
}

export function buildEmployeeShareLink(
  baseUrl: string,
  email: string,
  syncVersion?: number
): string {
  const origin = getCompanyShareUrl(baseUrl);
  if (!origin) return '';
  const cleanEmail = String(email || '').trim().toLowerCase();
  const params = new URLSearchParams();
  if (cleanEmail) {
    params.set('email', cleanEmail);
  }
  params.set('sync', '1');
  if (syncVersion && Number.isFinite(syncVersion) && syncVersion > 0) {
    params.set('v', String(Math.round(syncVersion)));
  }
  return `${origin}/?${params.toString()}`;
}

export function formatPhoneForWhatsApp(phone?: string): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (!digits || digits.length < 8) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export async function exportOrdersExcel(
  orders: Order[],
  expenses: Expense[],
  label: string,
  year: string,
  month: string,
  settings?: CompanySettings
): Promise<void> {
  const { exportCorporateExcel } = await import('./excelExport');
  await exportCorporateExcel(orders, expenses, label, year, month, settings);
}

async function preparePdfLogo(
  rawLogo?: string
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG'; width: number; height: number } | null> {
  const safe = getSafeLogoSrc(rawLogo);
  if (!safe) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 120;
        const h = img.naturalHeight || 120;
        if (safe.startsWith('data:image/png;base64,')) {
          resolve({ dataUrl: safe, format: 'PNG', width: w, height: h });
          return;
        }
        if (safe.startsWith('data:image/jpeg;base64,') || safe.startsWith('data:image/jpg;base64,')) {
          resolve({ dataUrl: safe, format: 'JPEG', width: w, height: h });
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: canvas.toDataURL('image/png'), format: 'PNG', width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = safe;
  });
}

export async function exportFinancialPDF(
  settings: CompanySettings,
  orders: Order[],
  expenses: Expense[],
  periodLabel: string,
  year: string,
  month: string
): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const totalIn = orders.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
  const totalBill = orders.reduce((s, o) => s + Number(o.total || 0), 0);
  const totalReceivable = orders.reduce((s, o) => s + Math.max(0, Number(o.total) - Number(o.paidAmount)), 0);
  const totalOut = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const netProfit = totalIn - totalOut;
  const generatedStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // Branded Navy Header Banner with Logo
  doc.setFillColor(4, 36, 79);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setFillColor(0, 184, 212);
  doc.rect(0, 32.2, 210, 1.8, 'F');

  const logoObj = await preparePdfLogo(settings.logo);
  const textX = logoObj ? 41 : 14;
  if (logoObj) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 5.5, 22, 22, 3, 3, 'F');
    const maxBox = 18.5;
    const ratio = Math.min(maxBox / Math.max(1, logoObj.width), maxBox / Math.max(1, logoObj.height));
    const drawW = logoObj.width * ratio;
    const drawH = logoObj.height * ratio;
    const drawX = 14 + (22 - drawW) / 2;
    const drawY = 5.5 + (22 - drawH) / 2;
    doc.addImage(logoObj.dataUrl, logoObj.format, drawX, drawY, drawW, drawH, undefined, 'FAST');
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(settings.companyName || 'PT. CAKRAWALA SUPPLAY CHAIN', textX, 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(203, 240, 248);
  doc.text(settings.tagline || 'Solusi Lengkap Kebutuhan Usaha Anda', textX, 17.5);
  doc.setTextColor(226, 232, 240);
  doc.setFontSize(7.6);
  doc.text(`NPWP: ${settings.npwp || '-'} · Telp: ${settings.phone || '-'}`, textX, 22.5);
  if (settings.address) {
    const addrLines = doc.splitTextToSize(settings.address, 95);
    doc.text(addrLines[0] || '', textX, 27);
  }

  // Right-aligned Report Label
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('LAPORAN KEUANGAN', 196, 12.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(125, 211, 252);
  doc.text(`Periode ${periodLabel}`, 196, 18, { align: 'right' });
  doc.setTextColor(203, 213, 225);
  doc.setFontSize(7.3);
  doc.text(`Dicetak: ${generatedStr}`, 196, 23, { align: 'right' });

  // 4 Modern KPI Summary Cards
  const cards: Array<{ label: string; value: string; accent: [number, number, number]; text: [number, number, number] }> = [
    { label: 'TOTAL PEMASUKAN KAS', value: formatRp(totalIn), accent: [5, 150, 105], text: [4, 120, 87] },
    { label: 'TOTAL PENGELUARAN', value: formatRp(totalOut), accent: [225, 29, 72], text: [190, 18, 60] },
    {
      label: netProfit >= 0 ? 'KEUNTUNGAN BERSIH' : 'RUGI BERSIH',
      value: formatRp(netProfit),
      accent: netProfit >= 0 ? [4, 36, 79] : [225, 29, 72],
      text: netProfit >= 0 ? [4, 36, 79] : [190, 18, 60],
    },
    { label: 'TOTAL SISA PIUTANG', value: formatRp(totalReceivable), accent: [217, 119, 6], text: [180, 83, 9] },
  ];

  const cardW = 43.2;
  const cardGap = 3;
  cards.forEach((c, idx) => {
    const x = 14 + idx * (cardW + cardGap);
    const y = 40;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(220, 230, 240);
    doc.roundedRect(x, y, cardW, 17, 2, 2, 'FD');
    doc.setFillColor(...c.accent);
    doc.roundedRect(x, y, 2, 17, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, x + 4.5, y + 6);
    doc.setFontSize(8.8);
    doc.setTextColor(...c.text);
    doc.text(c.value, x + 4.5, y + 12.5);
  });

  // Table 1: Pesanan & Invoice
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(4, 36, 79);
  doc.text('Rincian Pesanan & Invoice', 14, 65);

  autoTable(doc, {
    startY: 68,
    head: [['No. Invoice', 'Tanggal', 'Pelanggan', 'Total Tagihan', 'Terbayar', 'Status']],
    body: orders.length
      ? orders.map((o) => [
          o.invoiceNumber,
          o.date,
          o.customerName,
          formatRp(o.total),
          formatRp(o.paidAmount),
          o.status,
        ])
      : [['-', '-', 'Tidak ada data invoice pada periode ini', '-', '-', '-']],
    foot: orders.length
      ? [['TOTAL', '', `${orders.length} Invoice`, formatRp(totalBill), formatRp(totalIn), '']]
      : undefined,
    styles: { fontSize: 7.8, cellPadding: 2.6, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [4, 36, 79], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [240, 247, 252], textColor: [4, 36, 79], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'center' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.column.index === 5) {
        const val = String(hookData.cell.raw || '');
        if (val === 'Lunas') hookData.cell.styles.textColor = [22, 101, 52];
        else if (val === 'Sebagian') hookData.cell.styles.textColor = [7, 89, 133];
        else if (val === 'Menunggu') hookData.cell.styles.textColor = [146, 64, 14];
        else if (val === 'Jatuh Tempo') hookData.cell.styles.textColor = [153, 27, 27];
      }
    },
  });

  // Table 2: Rincian Pengeluaran
  const afterOrdersY = (doc as JsPDFInstance & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(4, 36, 79);
  doc.text('Rincian Pengeluaran Operasional', 14, afterOrdersY + 10);

  autoTable(doc, {
    startY: afterOrdersY + 13,
    head: [['Tanggal', 'Kategori', 'Keterangan', 'Nominal']],
    body: expenses.length
      ? expenses.map((e) => [e.date, e.category, e.desc, formatRp(e.amount)])
      : [['-', '-', 'Tidak ada data pengeluaran pada periode ini', '-']],
    foot: expenses.length
      ? [['TOTAL', '', `${expenses.length} Transaksi`, formatRp(totalOut)]]
      : undefined,
    styles: { fontSize: 7.8, cellPadding: 2.6, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [0, 143, 168], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [230, 247, 250], textColor: [4, 36, 79], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 3: { halign: 'right' } },
  });

  // Clean Page Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(220, 230, 240);
    doc.line(14, 283, 196, 283);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`${settings.companyName} · Laporan Keuangan (${periodLabel})`, 14, 288);
    doc.text(`Halaman ${i} dari ${pageCount}`, 196, 288, { align: 'right' });
  }

  doc.save(`Laporan-Keuangan-${year}-${month}.pdf`);
}

export async function exportSingleDocumentPDF(settings: CompanySettings, order: Order, type: 'invoice' | 'kwitansi') {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const isInv = type === 'invoice';
  const title = isInv ? 'INVOICE TAGIHAN' : 'KWITANSI PEMBAYARAN';
  const docNo = isInv ? order.invoiceNumber : order.receiptNumber || 'KWT-OTOMATIS';

  doc.setFillColor(4, 36, 79);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setFillColor(0, 184, 212);
  doc.rect(0, 30.5, 210, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(settings.companyName, 14, 13);
  doc.setFontSize(8.5);
  doc.text(settings.address || '', 14, 19);
  doc.text(`Telp: ${settings.phone || '-'} · NPWP: ${settings.npwp || '-'}`, 14, 24);

  doc.setFontSize(13);
  doc.text(title, 196, 13, { align: 'right' });
  doc.setFontSize(9);
  doc.text(docNo, 196, 19, { align: 'right' });
  doc.text(`Tanggal: ${formatDateId(order.date)}`, 196, 24, { align: 'right' });

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9);
  doc.text('Ditujukan kepada:', 14, 42);
  doc.setFontSize(11);
  doc.text(order.customerName, 14, 48);
  doc.setFontSize(8.5);
  doc.text(order.customerEmail || '-', 14, 53);

  doc.text(`Status: ${order.status}`, 196, 42, { align: 'right' });
  doc.text(`Jatuh Tempo: ${formatDateId(order.dueDate)}`, 196, 48, { align: 'right' });
  doc.text(`Metode: ${order.paymentMethod}`, 196, 53, { align: 'right' });

  autoTable(doc, {
    startY: 61,
    head: [['Deskripsi Produk / Layanan', 'Qty', 'Harga Satuan', 'Jumlah']],
    body: order.items.map((it) => [
      it.desc,
      String(it.qty),
      formatRp(it.price),
      formatRp(it.qty * it.price),
    ]),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [4, 36, 79], textColor: 255 },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
  });

  const finalY = (doc as JsPDFInstance & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120;
  doc.setFontSize(9);
  doc.text('Pembayaran transfer ke:', 14, finalY + 12);
  doc.text(settings.bankAccount || '-', 14, finalY + 18);

  doc.text(`Subtotal: ${formatRp(order.subtotal)}`, 196, finalY + 12, { align: 'right' });
  doc.text(`PPN (${order.taxRate}%): ${formatRp(order.tax)}`, 196, finalY + 18, { align: 'right' });
  doc.setFontSize(11);
  doc.text(`Total Tagihan: ${formatRp(order.total)}`, 196, finalY + 26, { align: 'right' });
  doc.setTextColor(4, 120, 87);
  doc.text(`Telah Dibayar: ${formatRp(order.paidAmount)}`, 196, finalY + 33, { align: 'right' });

  const safeDocNo = docNo.replaceAll('/', '-');
  doc.save(`${safeDocNo}.pdf`);
}
