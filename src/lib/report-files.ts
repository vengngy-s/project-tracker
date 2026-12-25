import { today } from '../../functions/api/src/rules';
import { cellText, hasChart, trimChart, type Block, type Chart, type Section } from './reports';

export interface ReportInfo { title: string; filters: string; by: string; sections: Section[] }
const COLOR = { blue: '#257de0', green: '#008a17', red: '#ec4647' };
const INK = '#171b23', SOFT = '#5d6675', LINE = '#e1e5eb', HEAD = '#f0f2f5';
const FONT = "'Segoe UI', 'Noto Sans Khmer', 'Khmer OS', 'Leelawadee UI', Arial, sans-serif";
const made = () => new Date().toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' });

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = (info: ReportInfo, ext: string) => `project-report${info.sections.length === 1 ? `-${info.sections[0].key}` : ''}_${today()}.${ext}`;

// ---------- charts as pictures ----------
interface Picture { data: string; width: number; height: number }
function draw(full: Chart): Picture {
  const chart = trimChart(full);
  const W = 680, rows = chart.labels.length, two = chart.series.length > 1;
  const H = chart.kind === 'bars' ? rows * 26 + 8 : 220;
  const canvas = document.createElement('canvas');
  const scale = 3;
  canvas.width = W * scale; canvas.height = H * scale;
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  c.font = `12px ${FONT}`; c.textBaseline = 'middle';
  const fit = (s: string, w: number) => { let t = s; while (c.measureText(t).width > w && t.length > 1) t = t.slice(0, -2) + '…'; return t; };
  const max = chart.percent ? 100 : Math.max(1, ...chart.series.flatMap((s) => s.values));
  const label = (v: number) => (chart.percent ? `${v}%` : String(v));
  if (chart.kind === 'bars') {
    const left = 190, room = W - left - 50;
    chart.labels.forEach((name, i) => {
      const y = 4 + i * 26, v = chart.series[0].values[i];
      c.fillStyle = INK; c.textAlign = 'right'; c.fillText(fit(name, left - 14), left - 8, y + 13);
      c.fillStyle = HEAD; c.beginPath(); c.roundRect(left, y + 4, room, 18, [0, 4, 4, 0]); c.fill();
      c.fillStyle = COLOR[chart.series[0].color]; c.beginPath(); c.roundRect(left, y + 4, (v / max) * room, 18, [0, 4, 4, 0]); c.fill();
      c.fillStyle = INK; c.textAlign = 'left'; c.fillText(label(v), left + room + 8, y + 13);
    });
  } else {
    const top = two ? 40 : 22, bottom = H - 26, slot = (W - 20) / rows, w = Math.min(36, (slot * 0.7) / chart.series.length);
    if (two) chart.series.reduce((x, s) => {
      c.fillStyle = COLOR[s.color]; c.fillRect(x, 6, 10, 10); c.fillStyle = INK; c.textAlign = 'left'; c.fillText(s.name, x + 15, 11.5);
      return x + 35 + c.measureText(s.name).width;
    }, 10);
    c.strokeStyle = LINE; c.beginPath(); c.moveTo(10, bottom + 0.5); c.lineTo(W - 10, bottom + 0.5); c.stroke();
    chart.labels.forEach((name, i) => {
      const mid = 10 + slot * (i + 0.5);
      chart.series.forEach((s, k) => {
        const v = s.values[i], h = (v / max) * (bottom - top), x = mid + (k - chart.series.length / 2) * w + 1;
        c.fillStyle = COLOR[s.color]; if (h) { c.beginPath(); c.roundRect(x, bottom - h, w - 2, h, [4, 4, 0, 0]); c.fill(); }
        c.fillStyle = INK; c.textAlign = 'center'; if (v) c.fillText(label(v), x + (w - 2) / 2, bottom - h - 8);
      });
      c.fillStyle = SOFT; c.textAlign = 'center'; c.fillText(fit(rows > 8 ? name.replace(/ 20(\d\d)$/, " '$1") : name, slot - 4), mid, bottom + 13);
    });
  }
  return { data: canvas.toDataURL('image/png'), width: W, height: H };
}
const bytes = (dataUrl: string) => Uint8Array.from(atob(dataUrl.split(',')[1]), (x) => x.charCodeAt(0));

// ---------- Word ----------
export async function saveWord(info: ReportInfo) {
  const d = await import('docx');
  const hex = (s: string) => s.slice(1);
  const run = (text: string, x: object = {}) => new d.TextRun({ text, ...x });
  const thin = { style: d.BorderStyle.SINGLE, size: 4, color: hex(LINE) }, none = { style: d.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const WIDTH = 9638; // text width of an A4 page with 2 cm margins, in twentieths of a point
  const cell = (text: string, width: number, x: { head?: boolean; right?: boolean } = {}) => new d.TableCell({
    width: { size: width, type: d.WidthType.DXA }, margins: { top: 50, bottom: 50, left: 80, right: 80 }, shading: x.head ? { type: d.ShadingType.CLEAR, fill: hex(HEAD), color: 'auto' } : undefined,
    children: [new d.Paragraph({ alignment: x.right ? d.AlignmentType.RIGHT : d.AlignmentType.LEFT, keepNext: x.head, children: [run(text, { size: 18, bold: x.head })] })],
  });
  const table = (b: Block) => {
    // Give each column room for its longest text, so dates and names stay on one line where they can.
    const share = b.columns.map((c, i) => Math.min(30, Math.max(7, c.name.length, ...b.rows.map((r) => cellText(r[i], c).length)) + 2)), total = share.reduce((s, x) => s + x, 0), widths = share.map((s) => Math.floor((s / total) * WIDTH));
    const right = (i: number) => i > 0 && b.rows.every((r) => r[i] === null || typeof r[i] === 'number');
    return new d.Table({
      width: { size: WIDTH, type: d.WidthType.DXA }, columnWidths: widths, borders: { top: thin, bottom: thin, left: none, right: none, insideHorizontal: thin, insideVertical: none },
      rows: [new d.TableRow({ tableHeader: true, cantSplit: true, children: b.columns.map((c, i) => cell(c.name, widths[i], { head: true, right: right(i) })) }),
        ...b.rows.map((r) => new d.TableRow({ cantSplit: true, children: r.map((v, i) => cell(cellText(v, b.columns[i]), widths[i], { right: right(i) })) }))],
    });
  };
  const figures = (s: Section) => new d.Table({
    width: { size: WIDTH, type: d.WidthType.DXA }, columnWidths: s.figures.map(() => Math.floor(WIDTH / s.figures.length)), borders: { top: thin, bottom: thin, left: none, right: none, insideHorizontal: none, insideVertical: thin },
    rows: [new d.TableRow({ cantSplit: true, children: s.figures.map(([name, value]) => new d.TableCell({ width: { size: Math.floor(WIDTH / s.figures.length), type: d.WidthType.DXA }, margins: { top: 90, bottom: 90, left: 100, right: 60 },
      children: [new d.Paragraph({ children: [run(name, { size: 16, color: hex(SOFT) })] }), new d.Paragraph({ children: [run(value, { size: 28, bold: true })] })] })) })],
  });
  const body: any[] = [
    new d.Paragraph({ heading: d.HeadingLevel.TITLE, children: [run(info.title)] }),
    new d.Paragraph({ children: [run(info.filters)] }), new d.Paragraph({ spacing: { after: 200 }, children: [run(`Made on ${made()} by ${info.by}`, { color: hex(SOFT) })] }),
  ];
  info.sections.forEach((s, i) => {
    body.push(new d.Paragraph({ heading: d.HeadingLevel.HEADING_1, pageBreakBefore: i > 0, children: [run(s.title)] }));
    if (s.note) body.push(new d.Paragraph({ children: [run(s.note, { color: hex(SOFT) })] }));
    body.push(figures(s));
    for (const b of s.blocks) {
      body.push(new d.Paragraph({ heading: d.HeadingLevel.HEADING_2, children: [run(b.title)] }));
      if (b.note) body.push(new d.Paragraph({ keepNext: true, children: [run(b.note, { color: hex(SOFT), size: 18 })] }));
      if (!b.rows.length) { body.push(new d.Paragraph({ children: [run(b.empty, { color: hex(SOFT) })] })); continue; }
      if (hasChart(b)) {
        const p = draw(b.chart), w = 600;
        body.push(new d.Paragraph({ keepNext: true, spacing: { after: 100 }, children: [new d.ImageRun({ type: 'png', data: bytes(p.data), transformation: { width: w, height: Math.round((p.height / p.width) * w) }, altText: { name: b.title, title: b.title, description: `Chart: ${b.title}. The table below has the same numbers.` } })] }));
      }
      body.push(table(b));
    }
  });
  const heading = (size: number, before: number, after: number) => ({ run: { size, bold: true, color: hex(INK), font: 'Calibri' }, paragraph: { spacing: { before, after }, keepNext: true } });
  const doc = new d.Document({
    title: info.title, creator: info.by,
    styles: { default: { document: { run: { font: 'Calibri', size: 21, color: hex(INK) }, paragraph: { spacing: { after: 80 } } }, title: heading(44, 0, 80), heading1: heading(32, 240, 120), heading2: heading(25, 280, 100) } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
      footers: { default: new d.Footer({ children: [new d.Paragraph({ alignment: d.AlignmentType.RIGHT, children: [new d.TextRun({ size: 16, color: hex(SOFT), children: ['Page ', d.PageNumber.CURRENT, ' of ', d.PageNumber.TOTAL_PAGES] })] })] }) },
      children: body,
    }],
  });
  saveBlob(await d.Packer.toBlob(doc), fileName(info, 'docx'));
}

// ---------- PDF ----------
/** The PDF's built-in font has Latin letters only. Anything else, such as Khmer, is drawn by the browser and placed as a picture. */
const plain = (s: string) => /^[\x20-\x7E\xA0-\xFF–—‘’“”•…€™]*$/.test(s);
function textPicture(s: string, size: number, color: string, bold: boolean, maxWidth: number): Picture {
  const c = document.createElement('canvas').getContext('2d')!;
  const font = `${bold ? 600 : 400} ${size}px ${FONT}`;
  c.font = font;
  const width = Math.min(maxWidth, Math.ceil(c.measureText(s).width) + 2), height = size * 1.7;
  c.canvas.width = width * 4; c.canvas.height = height * 4;
  c.scale(4, 4); c.font = font; c.fillStyle = color; c.textBaseline = 'middle';
  c.fillText(s, 0, height / 2, width);
  return { data: c.canvas.toDataURL('image/png'), width, height };
}
export async function savePdf(info: ReportInfo) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const M = 46, W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), wide = W - 2 * M;
  let y = M;
  const text = (s: string, x: number, size: number, o: { color?: string; bold?: boolean; width?: number } = {}) => {
    const color = o.color ?? INK, width = o.width ?? wide;
    if (!plain(s)) { const p = textPicture(s, size, color, !!o.bold, width); doc.addImage(p.data, 'PNG', x, y - p.height * 0.68, p.width, p.height); return p.height; }
    doc.setFont('helvetica', o.bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
    const lines = doc.splitTextToSize(s, width) as string[];
    doc.text(lines, x, y);
    return lines.length * size * 1.25;
  };
  const room = (need: number) => { if (y + need > H - M) { doc.addPage(); y = M + 10; } };
  y += 14; y += text(info.title, M, 22, { bold: true }) - 4;
  y += text(info.filters, M, 10.5); y += text(`Made on ${made()} by ${info.by}`, M, 9.5, { color: SOFT }) + 8;
  info.sections.forEach((s, i) => {
    if (i) { doc.addPage(); y = M + 10; }
    y += 10; y += text(s.title, M, 16, { bold: true });
    if (s.note) y += text(s.note, M, 9.5, { color: SOFT });
    const w = wide / s.figures.length, top = y;
    doc.setDrawColor(LINE).setLineWidth(0.7).roundedRect(M, top, wide, 46, 4, 4);
    s.figures.forEach(([name, value], k) => {
      if (k) doc.line(M + k * w, top, M + k * w, top + 46);
      y = top + 16; text(name, M + k * w + 8, s.figures.length > 5 ? 7 : 8, { color: SOFT, width: w - 10 }); y = top + 35; text(value, M + k * w + 8, 14, { bold: true, width: w - 10 });
    });
    y = top + 60;
    for (const b of s.blocks) {
      const chart = hasChart(b) ? draw(b.chart) : null, ch = chart ? (chart.height / chart.width) * wide : 0;
      room(40 + ch + Math.min(b.rows.length, 3) * 18 + 20);
      y += 18; y += text(b.title, M, 12.5, { bold: true }) - 2;
      if (b.note) y += text(b.note, M, 8.5, { color: SOFT });
      if (!b.rows.length) { y += 2; y += text(b.empty, M, 9.5, { color: SOFT }); continue; }
      if (chart) { doc.addImage(chart.data, 'PNG', M, y - 6, wide, ch); y += ch + 2; }
      const right = b.columns.map((_, k) => k > 0 && b.rows.every((r) => r[k] === null || typeof r[k] === 'number'));
      autoTable(doc, {
        startY: y - 4, margin: { left: M, right: M, top: M, bottom: M }, theme: 'plain', rowPageBreak: 'avoid',
        head: [b.columns.map((c) => c.name)], body: b.rows.map((r) => r.map((v, k) => cellText(v, b.columns[k]))),
        styles: { font: 'helvetica', fontSize: 8.5, textColor: INK, cellPadding: { top: 4, bottom: 4, left: 5, right: 5 }, lineColor: LINE, lineWidth: { bottom: 0.6 }, overflow: 'linebreak' },
        headStyles: { fillColor: HEAD, fontStyle: 'bold' },
        columnStyles: Object.fromEntries(b.columns.map((_, k) => [k, { halign: right[k] ? 'right' : 'left' }])),
        didParseCell: (h) => { if (right[h.column.index]) h.cell.styles.halign = 'right'; const raw = String(h.cell.raw ?? ''); if (!plain(raw)) h.cell.text = [' ']; },
        didDrawCell: (h) => {
          const raw = String(h.cell.raw ?? '');
          if (plain(raw)) return;
          const p = textPicture(raw, 8.5, INK, h.section === 'head', h.cell.width - 10);
          doc.addImage(p.data, 'PNG', h.cell.x + 5, h.cell.y + (h.cell.height - p.height) / 2, p.width, p.height);
        },
      });
      y = (doc as any).lastAutoTable.finalY + 6;
    }
  });
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { doc.setPage(p); doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(SOFT).text(`Page ${p} of ${pages}`, W - M, H - 22, { align: 'right' }); }
  doc.setProperties({ title: info.title, author: info.by });
  saveBlob(doc.output('blob'), fileName(info, 'pdf'));
}

// ---------- Excel and CSV ----------
export async function saveExcel(info: ReportInfo) {
  const { default: write } = await import('write-excel-file/browser');
  const bold = (value: string, x: object = {}) => ({ value, type: String, fontWeight: 'bold' as const, ...x });
  const sheets = info.sections.map((s) => {
    const rows: any[][] = [[bold(`${info.title}: ${s.title}`, { fontSize: 14 })], [{ value: info.filters, type: String }], [], ...s.figures.map(([k, v]) => [{ value: k, type: String }, { value: v, type: String }])];
    for (const b of s.blocks) {
      rows.push([], [bold(b.title, { fontSize: 12 })]);
      if (b.note) rows.push([{ value: b.note, type: String }]);
      if (!b.rows.length) { rows.push([{ value: b.empty, type: String }]); continue; }
      rows.push(b.columns.map((c) => bold(c.name, { backgroundColor: HEAD })));
      for (const r of b.rows) rows.push(r.map((v, i) => (v === null || v === '' ? null : typeof v === 'number' ? { value: b.columns[i].percent ? v / 100 : v, type: Number, format: b.columns[i].percent ? '0%' : undefined } : { value: v, type: String })));
    }
    return { sheet: s.title, data: rows, columns: [{ width: 30 }, { width: 30 }, ...Array.from({ length: 6 }, () => ({ width: 18 }))] };
  });
  saveBlob(await write(sheets as any).toBlob(), fileName(info, 'xlsx'));
}
export function blockCsv(b: Block): string {
  const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return '\uFEFF' + [b.columns.map((c) => cell(c.name)), ...b.rows.map((r) => r.map((v, i) => (typeof v === 'number' ? cellText(v, b.columns[i]) : cell(v ?? ''))))].map((r) => r.join(',')).join('\r\n');
}
export const saveCsv = (b: Block) => saveBlob(new Blob([blockCsv(b)], { type: 'text/csv;charset=utf-8' }), `${b.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}_${today()}.csv`);
