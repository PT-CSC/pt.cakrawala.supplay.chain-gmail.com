import ExcelJS from 'exceljs';
import { CompanySettings, Expense, Order } from '../types';
import { getPeriodLabel, getSafeLogoSrc } from './format';

const COLORS = {
  navy: 'FF04244F',
  navyLight: 'FF0B3B73',
  cyan: 'FF008FA8',
  cyanBright: 'FF00B8D4',
  ice: 'FFF0F7FC',
  iceAlt: 'FFF8FAFC',
  mint: 'FFE6F7FA',
  white: 'FFFFFFFF',
  border: 'FFDCE6F0',
  borderDark: 'FF94A3B8',
  textDark: 'FF0F172A',
  textMuted: 'FF475569',
  textLight: 'FFCBD5E1',
  greenBg: 'FFDCFCE7',
  greenText: 'FF166534',
  skyBg: 'FFE0F2FE',
  skyText: 'FF075985',
  amberBg: 'FFFEF3C7',
  amberText: 'FF92400E',
  redBg: 'FFFEE2E2',
  redText: 'FF991B1B',
  slateBg: 'FFF1F5F9',
  slateText: 'FF475569',
} as const;

const CURRENCY_FMT = '"Rp "#,##0;-"Rp "#,##0;"Rp "0';
const PCT_FMT = '0.0%';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.border } },
  left: { style: 'thin', color: { argb: COLORS.border } },
  bottom: { style: 'thin', color: { argb: COLORS.border } },
  right: { style: 'thin', color: { argb: COLORS.border } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: COLORS.navy } },
  bottom: { style: 'double', color: { argb: COLORS.navy } },
  left: { style: 'thin', color: { argb: COLORS.border } },
  right: { style: 'thin', color: { argb: COLORS.border } },
};

function getStatusColors(status: string): { bg: string; fg: string } {
  switch (status) {
    case 'Lunas':
      return { bg: COLORS.greenBg, fg: COLORS.greenText };
    case 'Sebagian':
      return { bg: COLORS.skyBg, fg: COLORS.skyText };
    case 'Menunggu':
      return { bg: COLORS.amberBg, fg: COLORS.amberText };
    case 'Jatuh Tempo':
      return { bg: COLORS.redBg, fg: COLORS.redText };
    default:
      return { bg: COLORS.slateBg, fg: COLORS.slateText };
  }
}

async function normalizeLogoToPngForExcel(
  rawLogo?: string
): Promise<{ base64: string; extension: 'png'; width: number; height: number } | null> {
  const safe = getSafeLogoSrc(rawLogo);
  if (!safe) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 120;
        const h = img.naturalHeight || 120;
        // Render onto a crisp 280x280 rounded white badge so corners blend cleanly into the navy banner
        const cardSize = 280;
        const radius = 28;
        const pad = 18;
        const canvas = document.createElement('canvas');
        canvas.width = cardSize;
        canvas.height = cardSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, cardSize, cardSize);
        ctx.beginPath();
        ctx.moveTo(radius, 0);
        ctx.lineTo(cardSize - radius, 0);
        ctx.quadraticCurveTo(cardSize, 0, cardSize, radius);
        ctx.lineTo(cardSize, cardSize - radius);
        ctx.quadraticCurveTo(cardSize, cardSize, cardSize - radius, cardSize);
        ctx.lineTo(radius, cardSize);
        ctx.quadraticCurveTo(0, cardSize, 0, cardSize - radius);
        ctx.lineTo(0, radius);
        ctx.quadraticCurveTo(0, 0, radius, 0);
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#DCE6F0';
        ctx.stroke();

        ctx.save();
        ctx.clip();
        const maxInner = cardSize - pad * 2;
        const ratio = Math.min(maxInner / Math.max(1, w), maxInner / Math.max(1, h));
        const drawW = w * ratio;
        const drawH = h * ratio;
        const drawX = (cardSize - drawW) / 2;
        const drawY = (cardSize - drawH) / 2;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        ctx.restore();

        const pngData = canvas.toDataURL('image/png');
        resolve({
          base64: pngData.replace(/^data:image\/png;base64,/, ''),
          extension: 'png',
          width: cardSize,
          height: cardSize,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = safe;
  });
}

function applyBanner(
  ws: ExcelJS.Worksheet,
  colCount: number,
  lastColLetter: string,
  title: string,
  subtitle: string,
  metaLine: string
) {
  ws.mergeCells(`A1:${lastColLetter}1`);
  ws.mergeCells(`A2:${lastColLetter}2`);
  ws.mergeCells(`A3:${lastColLetter}3`);
  ws.mergeCells(`A4:${lastColLetter}4`);

  ws.getRow(1).height = 32;
  ws.getRow(2).height = 20;
  ws.getRow(3).height = 19;
  ws.getRow(4).height = 5;

  for (let c = 1; c <= colCount; c++) {
    for (let r = 1; r <= 3; r++) {
      ws.getRow(r).getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
    }
    ws.getRow(4).getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.cyanBright } };
  }

  const c1 = ws.getCell('A1');
  c1.value = title;
  c1.font = { name: 'Calibri', size: 15, bold: true, color: { argb: COLORS.white } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const c2 = ws.getCell('A2');
  c2.value = subtitle;
  c2.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FFE0F2FE' } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const c3 = ws.getCell('A3');
  c3.value = metaLine;
  c3.font = { name: 'Calibri', size: 9, color: { argb: COLORS.textLight } };
  c3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
}

function addLogoToWorksheet(
  wb: ExcelJS.Workbook,
  ws: ExcelJS.Worksheet,
  logoData: { base64: string; extension: 'png'; width: number; height: number } | null,
  colWidths: number[]
) {
  if (!logoData || colWidths.length === 0) return;
  try {
    const imgId = wb.addImage({
      base64: logoData.base64,
      extension: logoData.extension,
    });
    const EMU_PER_PX = 9525;
    const bannerHeightPx = ((32 + 20 + 19) * 4) / 3; // 94.67 px
    const logoSizePx = 74;
    const rightMarginPx = 14;
    const topOffsetPx = Math.max(4, Math.round((bannerHeightPx - logoSizePx) / 2)); // ~10 px centered

    // Place cleanly inside the rightmost column using exact OOXML EMU offsets
    const lastColIdx = colWidths.length - 1;
    const lastColWidth = colWidths[lastColIdx];
    const lastColPx = Math.floor(lastColWidth * 7) + 5;
    const leftOffsetPx = Math.max(4, lastColPx - logoSizePx - rightMarginPx);

    const anchorTl = {
      nativeCol: lastColIdx,
      nativeColOff: Math.round(leftOffsetPx * EMU_PER_PX),
      nativeRow: 0,
      nativeRowOff: Math.round(topOffsetPx * EMU_PER_PX),
    } as unknown as ExcelJS.Anchor;

    ws.addImage(imgId, {
      tl: anchorTl,
      ext: { width: logoSizePx, height: logoSizePx },
      editAs: 'oneCell',
    });
  } catch {
    // Ignore image embed failure gracefully
  }
}

export async function exportCorporateExcel(
  orders: Order[],
  expenses: Expense[],
  label: string,
  year: string,
  month: string,
  settings?: CompanySettings
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const companyName = settings?.companyName || 'PT. CAKRAWALA SUPPLAY CHAIN';
  const tagline = settings?.tagline || 'Solusi Lengkap Kebutuhan Usaha Anda';
  const periodLabel = getPeriodLabel(month, year);
  const generatedStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const metaInfo = `NPWP: ${settings?.npwp || '-'}  |  Telp: ${settings?.phone || '-'}  |  Periode: ${periodLabel}  |  Dicetak: ${generatedStr}`;

  wb.creator = companyName;
  wb.created = new Date();
  wb.title = `Laporan ${label} - ${periodLabel}`;
  wb.calcProperties.fullCalcOnLoad = true;

  const logoData = await normalizeLogoToPngForExcel(settings?.logo);

  // Create sheets in executive order
  const wsSummary = wb.addWorksheet('Ringkasan Eksekutif', {
    properties: { tabColor: { argb: COLORS.navy } },
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });

  const wsOrders = wb.addWorksheet('Pesanan & Invoice', {
    properties: { tabColor: { argb: COLORS.cyan } },
    views: [{ state: 'frozen', ySplit: 6 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });

  const wsExpenses = wb.addWorksheet('Pengeluaran', {
    properties: { tabColor: { argb: 'FF0284C7' } },
    views: [{ state: 'frozen', ySplit: 6 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });

  // =====================================================================
  // SHEET 2: PESANAN & INVOICE (live row formulas + SUM footer)
  // =====================================================================
  const orderHeaders = [
    'No',
    'No. Invoice',
    'No. Kwitansi',
    'Tanggal',
    'Jatuh Tempo',
    'Pelanggan',
    'Subtotal',
    'PPN',
    'Total Tagihan',
    'Terbayar',
    'Piutang',
    'Status',
    'Metode Bayar',
    'Dibuat Oleh',
  ];
  const orderWidths = [7, 23, 23, 14, 14, 30, 19, 17, 20, 20, 20, 16, 20, 20];
  wsOrders.columns = orderWidths.map((width) => ({ width }));

  applyBanner(
    wsOrders,
    orderWidths.length,
    'N',
    `${companyName} — PESANAN & INVOICE`,
    tagline,
    metaInfo
  );
  addLogoToWorksheet(wb, wsOrders, logoData, orderWidths);
  wsOrders.getRow(5).height = 8;

  const ordHeaderRow = wsOrders.getRow(6);
  ordHeaderRow.height = 28;
  orderHeaders.forEach((h, i) => {
    const cell = ordHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: i === 0 || i === 3 || i === 4 || i === 11 ? 'center' : i >= 6 && i <= 10 ? 'right' : 'left',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  const ordDataStart = 7;
  let ordDataEnd = ordDataStart;
  let sumSubtotal = 0;
  let sumTax = 0;
  let sumTotal = 0;
  let sumPaid = 0;
  let sumReceivable = 0;

  if (orders.length === 0) {
    const r = wsOrders.getRow(ordDataStart);
    r.height = 26;
    wsOrders.mergeCells(`A${ordDataStart}:N${ordDataStart}`);
    const emptyCell = r.getCell(1);
    emptyCell.value = 'Tidak ada data pesanan / invoice pada periode ini.';
    emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: COLORS.textMuted } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    emptyCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.iceAlt } };
    emptyCell.border = THIN_BORDER;
    ordDataEnd = ordDataStart;
  } else {
    orders.forEach((o, idx) => {
      const rowNum = ordDataStart + idx;
      const r = wsOrders.getRow(rowNum);
      r.height = 23;
      const isAlt = idx % 2 === 1;
      const rowBg = isAlt ? COLORS.iceAlt : COLORS.white;

      const subVal = Number(o.subtotal || 0);
      const taxVal = Number(o.tax || 0);
      const discVal = Number(o.extraDiscount || 0);
      const computedTotal = Math.max(0, subVal - discVal + taxVal);
      const totalVal = Number(o.total || computedTotal);
      const paidVal = Number(o.paidAmount || 0);
      const recvVal = Math.max(0, totalVal - paidVal);

      sumSubtotal += subVal;
      sumTax += taxVal;
      sumTotal += totalVal;
      sumPaid += paidVal;
      sumReceivable += recvVal;

      const vals: Array<ExcelJS.CellValue> = [
        idx + 1,
        o.invoiceNumber,
        o.receiptNumber || '-',
        o.date,
        o.dueDate,
        o.customerName,
        subVal,
        taxVal,
        discVal > 0 ? totalVal : { formula: `G${rowNum}+H${rowNum}`, result: totalVal },
        paidVal,
        { formula: `MAX(0,I${rowNum}-J${rowNum})`, result: recvVal },
        o.status,
        o.paymentMethod || '-',
        o.createdBy || '-',
      ];

      vals.forEach((val, colIdx) => {
        const cell = r.getCell(colIdx + 1);
        cell.value = val;
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: colIdx === 1 || colIdx === 8,
          color: { argb: COLORS.textDark },
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.border = THIN_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal:
            colIdx === 0 || colIdx === 3 || colIdx === 4 || colIdx === 11
              ? 'center'
              : colIdx >= 6 && colIdx <= 10
              ? 'right'
              : 'left',
          wrapText: colIdx === 5,
        };
        if (colIdx >= 6 && colIdx <= 10) {
          cell.numFmt = CURRENCY_FMT;
        }
        if (colIdx === 11) {
          const st = getStatusColors(o.status);
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.bg } };
          cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: st.fg } };
        }
      });
    });
    ordDataEnd = ordDataStart + orders.length - 1;
  }

  const ordTotalRowNum = ordDataEnd + 1;
  const ordTotalRow = wsOrders.getRow(ordTotalRowNum);
  ordTotalRow.height = 26;
  wsOrders.mergeCells(`A${ordTotalRowNum}:F${ordTotalRowNum}`);
  const ordTotalLabel = ordTotalRow.getCell(1);
  ordTotalLabel.value =
    orders.length > 0
      ? {
          formula: `"TOTAL ("&COUNTA(B${ordDataStart}:B${ordDataEnd})&" INVOICE)"`,
          result: `TOTAL (${orders.length} INVOICE)`,
        }
      : 'TOTAL (0 INVOICE)';
  ordTotalLabel.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: COLORS.navy } };
  ordTotalLabel.alignment = { vertical: 'middle', horizontal: 'right' };

  const sumCols: Array<{ col: number; letter: string; res: number }> = [
    { col: 7, letter: 'G', res: sumSubtotal },
    { col: 8, letter: 'H', res: sumTax },
    { col: 9, letter: 'I', res: sumTotal },
    { col: 10, letter: 'J', res: sumPaid },
    { col: 11, letter: 'K', res: sumReceivable },
  ];
  for (let c = 1; c <= 14; c++) {
    const cell = ordTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.ice } };
    cell.border = TOTAL_BORDER;
  }
  sumCols.forEach(({ col, letter, res }) => {
    const cell = ordTotalRow.getCell(col);
    cell.value = {
      formula: orders.length > 0 ? `SUM(${letter}${ordDataStart}:${letter}${ordDataEnd})` : '0',
      result: res,
    };
    cell.numFmt = CURRENCY_FMT;
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: COLORS.navy } };
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
  });

  if (orders.length > 0) {
    wsOrders.autoFilter = {
      from: { row: 6, column: 1 },
      to: { row: ordDataEnd, column: 14 },
    };
  }

  // =====================================================================
  // SHEET 3: PENGELUARAN (live SUM footer)
  // =====================================================================
  const expHeaders = ['No', 'Tanggal', 'Kategori', 'Keterangan', 'Nominal', 'Dicatat Oleh'];
  const expWidths = [7, 16, 26, 48, 22, 24];
  wsExpenses.columns = expWidths.map((width) => ({ width }));

  applyBanner(
    wsExpenses,
    expWidths.length,
    'F',
    `${companyName} — RINCIAN PENGELUARAN`,
    tagline,
    metaInfo
  );
  addLogoToWorksheet(wb, wsExpenses, logoData, expWidths);
  wsExpenses.getRow(5).height = 8;

  const expHeaderRow = wsExpenses.getRow(6);
  expHeaderRow.height = 28;
  expHeaders.forEach((h, i) => {
    const cell = expHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.cyan } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: i === 0 || i === 1 ? 'center' : i === 4 ? 'right' : 'left',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  const expDataStart = 7;
  let expDataEnd = expDataStart;
  let sumExpenses = 0;

  if (expenses.length === 0) {
    const r = wsExpenses.getRow(expDataStart);
    r.height = 26;
    wsExpenses.mergeCells(`A${expDataStart}:F${expDataStart}`);
    const emptyCell = r.getCell(1);
    emptyCell.value = 'Tidak ada data pengeluaran pada periode ini.';
    emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: COLORS.textMuted } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    emptyCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.iceAlt } };
    emptyCell.border = THIN_BORDER;
    expDataEnd = expDataStart;
  } else {
    expenses.forEach((e, idx) => {
      const rowNum = expDataStart + idx;
      const r = wsExpenses.getRow(rowNum);
      r.height = 23;
      const rowBg = idx % 2 === 1 ? COLORS.iceAlt : COLORS.white;
      const amt = Number(e.amount || 0);
      sumExpenses += amt;

      const vals = [idx + 1, e.date, e.category, e.desc, amt, e.createdBy || '-'];
      vals.forEach((val, colIdx) => {
        const cell = r.getCell(colIdx + 1);
        cell.value = val;
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: colIdx === 4,
          color: { argb: COLORS.textDark },
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.border = THIN_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colIdx === 0 || colIdx === 1 ? 'center' : colIdx === 4 ? 'right' : 'left',
          wrapText: colIdx === 3,
        };
        if (colIdx === 4) cell.numFmt = CURRENCY_FMT;
      });
    });
    expDataEnd = expDataStart + expenses.length - 1;
  }

  const expTotalRowNum = expDataEnd + 1;
  const expTotalRow = wsExpenses.getRow(expTotalRowNum);
  expTotalRow.height = 26;
  wsExpenses.mergeCells(`A${expTotalRowNum}:D${expTotalRowNum}`);
  for (let c = 1; c <= 6; c++) {
    const cell = expTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.mint } };
    cell.border = TOTAL_BORDER;
  }
  const expLbl = expTotalRow.getCell(1);
  expLbl.value =
    expenses.length > 0
      ? {
          formula: `"TOTAL PENGELUARAN ("&COUNTA(B${expDataStart}:B${expDataEnd})&" TRANSAKSI)"`,
          result: `TOTAL PENGELUARAN (${expenses.length} TRANSAKSI)`,
        }
      : 'TOTAL PENGELUARAN (0 TRANSAKSI)';
  expLbl.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: COLORS.navy } };
  expLbl.alignment = { vertical: 'middle', horizontal: 'right' };

  const expSumCell = expTotalRow.getCell(5);
  expSumCell.value = {
    formula: expenses.length > 0 ? `SUM(E${expDataStart}:E${expDataEnd})` : '0',
    result: sumExpenses,
  };
  expSumCell.numFmt = CURRENCY_FMT;
  expSumCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: COLORS.navy } };
  expSumCell.alignment = { vertical: 'middle', horizontal: 'right' };

  if (expenses.length > 0) {
    wsExpenses.autoFilter = {
      from: { row: 6, column: 1 },
      to: { row: expDataEnd, column: 6 },
    };
  }

  // =====================================================================
  // SHEET 1: RINGKASAN EKSEKUTIF (Cross-sheet live KPI, Status & Category formulas)
  // =====================================================================
  const summaryWidths = [8, 32, 22, 22, 22, 18];
  wsSummary.columns = summaryWidths.map((width) => ({ width }));

  applyBanner(
    wsSummary,
    summaryWidths.length,
    'F',
    companyName,
    `LAPORAN ${label.toUpperCase()} — RINGKASAN EKSEKUTIF`,
    metaInfo
  );
  addLogoToWorksheet(wb, wsSummary, logoData, summaryWidths);
  wsSummary.getRow(5).height = 10;

  // Section 1: KPI Keuangan Utama
  wsSummary.mergeCells('A6:F6');
  const s1 = wsSummary.getCell('A6');
  s1.value = 'I. RINGKASAN KINERJA KEUANGAN UTAMA (RUMUS OTOMATIS)';
  s1.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.navy } };
  s1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.mint } };
  s1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  s1.border = { bottom: { style: 'medium', color: { argb: COLORS.cyan } } };
  wsSummary.getRow(6).height = 24;

  const kpiHead = wsSummary.getRow(7);
  kpiHead.height = 23;
  wsSummary.mergeCells('A7:C7');
  wsSummary.mergeCells('D7:F7');
  kpiHead.getCell(1).value = 'Indikator Keuangan';
  kpiHead.getCell(4).value = 'Nilai (Otomatis dari Sheet Data)';
  [1, 4].forEach((col) => {
    const cell = kpiHead.getCell(col);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
    cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'left' : 'right', indent: 1 };
    cell.border = THIN_BORDER;
  });
  for (let c = 1; c <= 6; c++) kpiHead.getCell(c).border = THIN_BORDER;

  const ordRangeB = `'Pesanan & Invoice'!$B$${ordDataStart}:$B$${ordDataEnd}`;
  const ordRangeG = `'Pesanan & Invoice'!$G$${ordDataStart}:$G$${ordDataEnd}`;
  const ordRangeH = `'Pesanan & Invoice'!$H$${ordDataStart}:$H$${ordDataEnd}`;
  const ordRangeI = `'Pesanan & Invoice'!$I$${ordDataStart}:$I$${ordDataEnd}`;
  const ordRangeJ = `'Pesanan & Invoice'!$J$${ordDataStart}:$J$${ordDataEnd}`;
  const ordRangeK = `'Pesanan & Invoice'!$K$${ordDataStart}:$K$${ordDataEnd}`;
  const ordRangeL = `'Pesanan & Invoice'!$L$${ordDataStart}:$L$${ordDataEnd}`;
  const expRangeB = `'Pengeluaran'!$B$${expDataStart}:$B$${expDataEnd}`;
  const expRangeC = `'Pengeluaran'!$C$${expDataStart}:$C$${expDataEnd}`;
  const expRangeE = `'Pengeluaran'!$E$${expDataStart}:$E$${expDataEnd}`;

  const netProfit = sumPaid - sumExpenses;
  const profitMargin = sumPaid > 0 ? netProfit / sumPaid : 0;
  const collectionRate = sumTotal > 0 ? sumPaid / sumTotal : 0;

  const kpiRows: Array<{
    label: string;
    formula: string;
    result: number;
    fmt: string;
    highlight?: 'navy' | 'profit' | 'red';
  }> = [
    { label: 'Jumlah Invoice Diterbitkan', formula: orders.length ? `COUNTA(${ordRangeB})` : '0', result: orders.length, fmt: '#,##0' },
    { label: 'Total Subtotal (DPP)', formula: orders.length ? `SUM(${ordRangeG})` : '0', result: sumSubtotal, fmt: CURRENCY_FMT },
    { label: 'Total Pajak (PPN)', formula: orders.length ? `SUM(${ordRangeH})` : '0', result: sumTax, fmt: CURRENCY_FMT },
    { label: 'Total Nilai Tagihan (Bruto)', formula: orders.length ? `SUM(${ordRangeI})` : '0', result: sumTotal, fmt: CURRENCY_FMT, highlight: 'navy' },
    { label: 'Total Pemasukan Kas (Terbayar)', formula: orders.length ? `SUM(${ordRangeJ})` : '0', result: sumPaid, fmt: CURRENCY_FMT },
    { label: 'Total Sisa Piutang', formula: orders.length ? `SUM(${ordRangeK})` : '0', result: sumReceivable, fmt: CURRENCY_FMT },
    { label: 'Total Pengeluaran Operasional', formula: expenses.length ? `SUM(${expRangeE})` : '0', result: sumExpenses, fmt: CURRENCY_FMT },
    {
      label: 'Laba / (Rugi) Bersih Kas',
      formula: 'D12-D14',
      result: netProfit,
      fmt: CURRENCY_FMT,
      highlight: netProfit >= 0 ? 'profit' : 'red',
    },
    { label: 'Margin Laba Bersih (%)', formula: 'IFERROR(D15/D12,0)', result: profitMargin, fmt: PCT_FMT },
    { label: 'Tingkat Pelunasan / Kolektibilitas (%)', formula: 'IFERROR(D12/D11,0)', result: collectionRate, fmt: PCT_FMT },
  ];

  kpiRows.forEach((item, idx) => {
    const rNum = 8 + idx;
    const row = wsSummary.getRow(rNum);
    row.height = item.highlight ? 25 : 22;
    wsSummary.mergeCells(`A${rNum}:C${rNum}`);
    wsSummary.mergeCells(`D${rNum}:F${rNum}`);

    const bg =
      item.highlight === 'profit'
        ? COLORS.greenBg
        : item.highlight === 'red'
        ? COLORS.redBg
        : item.highlight === 'navy'
        ? COLORS.ice
        : idx % 2 === 1
        ? COLORS.iceAlt
        : COLORS.white;
    const fg =
      item.highlight === 'profit'
        ? COLORS.greenText
        : item.highlight === 'red'
        ? COLORS.redText
        : item.highlight === 'navy'
        ? COLORS.navy
        : COLORS.textDark;

    const lblCell = row.getCell(1);
    lblCell.value = item.label;
    lblCell.font = { name: 'Calibri', size: item.highlight ? 10.5 : 10, bold: Boolean(item.highlight), color: { argb: fg } };
    lblCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    lblCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const valCell = row.getCell(4);
    valCell.value = { formula: item.formula, result: item.result };
    valCell.numFmt = item.fmt;
    valCell.font = { name: 'Calibri', size: item.highlight ? 11 : 10, bold: true, color: { argb: fg } };
    valCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    valCell.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };

    for (let c = 1; c <= 6; c++) row.getCell(c).border = THIN_BORDER;
  });

  // Section 2: Breakdown Status Invoice (COUNTIF / SUMIF)
  let nextRow = 19;
  wsSummary.getRow(nextRow - 1).height = 12;
  wsSummary.mergeCells(`A${nextRow}:F${nextRow}`);
  const s2 = wsSummary.getCell(`A${nextRow}`);
  s2.value = 'II. REKAPITULASI STATUS INVOICE (COUNTIF & SUMIF)';
  s2.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.navy } };
  s2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.mint } };
  s2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  s2.border = { bottom: { style: 'medium', color: { argb: COLORS.cyan } } };
  wsSummary.getRow(nextRow).height = 24;

  const stHeadNum = nextRow + 1;
  const stHead = wsSummary.getRow(stHeadNum);
  stHead.height = 23;
  const stCols = ['No', 'Status Invoice', 'Jumlah', 'Total Tagihan', 'Terbayar', 'Sisa Piutang'];
  stCols.forEach((h, i) => {
    const cell = stHead.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: i === 0 || i === 2 ? 'center' : i >= 3 ? 'right' : 'left',
    };
    cell.border = THIN_BORDER;
  });

  const statuses: Order['status'][] = ['Lunas', 'Sebagian', 'Menunggu', 'Jatuh Tempo', 'Draft'];
  const stStart = stHeadNum + 1;
  statuses.forEach((stName, idx) => {
    const rNum = stStart + idx;
    const row = wsSummary.getRow(rNum);
    row.height = 21;
    const matching = orders.filter((o) => o.status === stName);
    const cnt = matching.length;
    const tot = matching.reduce((s, o) => s + Number(o.total || 0), 0);
    const paid = matching.reduce((s, o) => s + Number(o.paidAmount || 0), 0);
    const recv = matching.reduce((s, o) => s + Math.max(0, Number(o.total || 0) - Number(o.paidAmount || 0)), 0);
    const stClr = getStatusColors(stName);

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = stName;
    row.getCell(3).value = { formula: orders.length ? `COUNTIF(${ordRangeL},B${rNum})` : '0', result: cnt };
    row.getCell(4).value = { formula: orders.length ? `SUMIF(${ordRangeL},B${rNum},${ordRangeI})` : '0', result: tot };
    row.getCell(5).value = { formula: orders.length ? `SUMIF(${ordRangeL},B${rNum},${ordRangeJ})` : '0', result: paid };
    row.getCell(6).value = { formula: orders.length ? `SUMIF(${ordRangeL},B${rNum},${ordRangeK})` : '0', result: recv };

    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? COLORS.iceAlt : COLORS.white } };
      cell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.textDark } };
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 3 ? 'center' : c >= 4 ? 'right' : 'left',
      };
      if (c >= 4) cell.numFmt = CURRENCY_FMT;
    }
    row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stClr.bg } };
    row.getCell(2).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: stClr.fg } };
    row.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const stEnd = stStart + statuses.length - 1;
  const stTotalNum = stEnd + 1;
  const stTotalRow = wsSummary.getRow(stTotalNum);
  stTotalRow.height = 24;
  wsSummary.mergeCells(`A${stTotalNum}:B${stTotalNum}`);
  stTotalRow.getCell(1).value = 'TOTAL STATUS INVOICE';
  stTotalRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };
  stTotalRow.getCell(3).value = { formula: `SUM(C${stStart}:C${stEnd})`, result: orders.length };
  stTotalRow.getCell(4).value = { formula: `SUM(D${stStart}:D${stEnd})`, result: sumTotal };
  stTotalRow.getCell(5).value = { formula: `SUM(E${stStart}:E${stEnd})`, result: sumPaid };
  stTotalRow.getCell(6).value = { formula: `SUM(F${stStart}:F${stEnd})`, result: sumReceivable };
  for (let c = 1; c <= 6; c++) {
    const cell = stTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.ice } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.navy } };
    cell.border = TOTAL_BORDER;
    if (c === 3) cell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (c >= 4) {
      cell.numFmt = CURRENCY_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    }
  }

  // Section 3: Breakdown Pengeluaran per Kategori (COUNTIF / SUMIF)
  const catSecNum = stTotalNum + 2;
  wsSummary.getRow(catSecNum - 1).height = 12;
  wsSummary.mergeCells(`A${catSecNum}:F${catSecNum}`);
  const s3 = wsSummary.getCell(`A${catSecNum}`);
  s3.value = 'III. REKAPITULASI PENGELUARAN PER KATEGORI (COUNTIF & SUMIF)';
  s3.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.navy } };
  s3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.mint } };
  s3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  s3.border = { bottom: { style: 'medium', color: { argb: COLORS.cyan } } };
  wsSummary.getRow(catSecNum).height = 24;

  const catHeadNum = catSecNum + 1;
  const catHead = wsSummary.getRow(catHeadNum);
  catHead.height = 23;
  wsSummary.mergeCells(`D${catHeadNum}:E${catHeadNum}`);
  catHead.getCell(1).value = 'No';
  catHead.getCell(2).value = 'Kategori Pengeluaran';
  catHead.getCell(3).value = 'Jumlah Transaksi';
  catHead.getCell(4).value = 'Total Nominal';
  catHead.getCell(6).value = 'Porsi (%)';
  [1, 2, 3, 4, 6].forEach((c) => {
    const cell = catHead.getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.cyan } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 1 || c === 3 ? 'center' : c >= 4 ? 'right' : 'left',
    };
  });
  for (let c = 1; c <= 6; c++) catHead.getCell(c).border = THIN_BORDER;

  const categories = Array.from(new Set(expenses.map((e) => e.category).filter(Boolean)));
  const activeCategories = categories.length > 0 ? categories : ['Gaji Karyawan', 'Operasional Server', 'Sewa & Utilitas'];
  const catStart = catHeadNum + 1;
  const catEnd = catStart + activeCategories.length - 1;
  const catTotalNum = catEnd + 1;

  activeCategories.forEach((cat, idx) => {
    const rNum = catStart + idx;
    const row = wsSummary.getRow(rNum);
    row.height = 21;
    wsSummary.mergeCells(`D${rNum}:E${rNum}`);
    const matching = expenses.filter((e) => e.category === cat);
    const cnt = matching.length;
    const tot = matching.reduce((s, e) => s + Number(e.amount || 0), 0);
    const share = sumExpenses > 0 ? tot / sumExpenses : 0;

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = cat;
    row.getCell(3).value = { formula: expenses.length ? `COUNTIF(${expRangeC},B${rNum})` : '0', result: cnt };
    row.getCell(4).value = { formula: expenses.length ? `SUMIF(${expRangeC},B${rNum},${expRangeE})` : '0', result: tot };
    row.getCell(6).value = { formula: `IFERROR(D${rNum}/$D$${catTotalNum},0)`, result: share };

    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? COLORS.iceAlt : COLORS.white } };
      cell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.textDark } };
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 3 ? 'center' : c >= 4 ? 'right' : 'left',
      };
    }
    row.getCell(4).numFmt = CURRENCY_FMT;
    row.getCell(6).numFmt = PCT_FMT;
  });

  const catTotalRow = wsSummary.getRow(catTotalNum);
  catTotalRow.height = 24;
  wsSummary.mergeCells(`A${catTotalNum}:B${catTotalNum}`);
  wsSummary.mergeCells(`D${catTotalNum}:E${catTotalNum}`);
  catTotalRow.getCell(1).value = 'TOTAL PENGELUARAN';
  catTotalRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };
  catTotalRow.getCell(3).value = { formula: `SUM(C${catStart}:C${catEnd})`, result: expenses.length };
  catTotalRow.getCell(4).value = { formula: `SUM(D${catStart}:D${catEnd})`, result: sumExpenses };
  catTotalRow.getCell(6).value = { formula: `IFERROR(SUM(F${catStart}:F${catEnd}),0)`, result: sumExpenses > 0 ? 1 : 0 };
  for (let c = 1; c <= 6; c++) {
    const cell = catTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.mint } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.navy } };
    cell.border = TOTAL_BORDER;
    if (c === 3) cell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (c === 4) {
      cell.numFmt = CURRENCY_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    }
    if (c === 6) {
      cell.numFmt = PCT_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    }
  }

  // Footer note & signature area
  const sigRowNum = catTotalNum + 2;
  wsSummary.mergeCells(`A${sigRowNum}:C${sigRowNum}`);
  wsSummary.getCell(`A${sigRowNum}`).value =
    'Catatan: Seluruh angka pada ringkasan ini terhubung otomatis dengan rumus Excel ke sheet Pesanan & Invoice serta Pengeluaran.';
  wsSummary.getCell(`A${sigRowNum}`).font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: COLORS.textMuted } };
  wsSummary.getCell(`A${sigRowNum}`).alignment = { wrapText: true, vertical: 'top' };

  const city = settings?.city || 'Jakarta';
  wsSummary.mergeCells(`D${sigRowNum}:F${sigRowNum}`);
  wsSummary.getCell(`D${sigRowNum}`).value = `${city}, ${generatedStr}`;
  wsSummary.getCell(`D${sigRowNum}`).font = { name: 'Calibri', size: 9.5, color: { argb: COLORS.textDark } };
  wsSummary.getCell(`D${sigRowNum}`).alignment = { horizontal: 'center', vertical: 'middle' };

  wsSummary.mergeCells(`D${sigRowNum + 1}:F${sigRowNum + 1}`);
  wsSummary.getCell(`D${sigRowNum + 1}`).value = companyName;
  wsSummary.getCell(`D${sigRowNum + 1}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: COLORS.navy } };
  wsSummary.getCell(`D${sigRowNum + 1}`).alignment = { horizontal: 'center', vertical: 'middle' };

  wsSummary.mergeCells(`D${sigRowNum + 4}:F${sigRowNum + 4}`);
  const signerName = wsSummary.getCell(`D${sigRowNum + 4}`);
  signerName.value = settings?.authorizedSigner || 'Keuangan / Otorisasi';
  signerName.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.navy } };
  signerName.alignment = { horizontal: 'center', vertical: 'bottom' };
  signerName.border = { bottom: { style: 'thin', color: { argb: COLORS.navy } } };

  wsSummary.mergeCells(`D${sigRowNum + 5}:F${sigRowNum + 5}`);
  const signerTitle = wsSummary.getCell(`D${sigRowNum + 5}`);
  signerTitle.value = settings?.authorizedTitle || 'Direktur Utama';
  signerTitle.font = { name: 'Calibri', size: 9, color: { argb: COLORS.textMuted } };
  signerTitle.alignment = { horizontal: 'center', vertical: 'top' };

  // Trigger browser download
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Laporan-${label}-${year}-${month}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
