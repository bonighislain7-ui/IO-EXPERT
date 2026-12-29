import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import {formatDateFr} from './format';
import type {
  GeneratedReport,
  ReportChartConfig,
  ReportHeaderConfig,
  ReportSection,
} from '../types/domain';

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_\-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'rapport_io_expert';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function hexToClean(hex: string): string {
  const cleaned = (hex || '#0B1F3A').replace('#', '');
  return /^[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned.toUpperCase() : '0B1F3A';
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hexToClean(hex);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Rend un graphique vectoriel simple en PNG haute définition via Canvas 2D hors écran
 * pour inclusion fidèle dans les exports Word (.docx) et PDF (.pdf).
 */
export function renderReportChartToPng(
  chart: ReportChartConfig,
  accentColor = '#0B1F3A'
): {dataUrl: string; width: number; height: number} | null {
  if (!chart || !chart.data || chart.data.length === 0) return null;
  const rows = chart.data.slice(0, 10);
  const scale = 2;
  const width = 760;
  const height = chart.type === 'horizontal_bar' ? Math.max(260, 88 + rows.length * 36) : 340;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#DCE3EE';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.fillStyle = '#0B1F3A';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(chart.title, 24, 30);

  if (chart.unit) {
    ctx.fillStyle = '#64748B';
    ctx.font = '11px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Unité : ${chart.unit}`, 24, 48);
  }

  const maxVal = Math.max(1, ...rows.map((r) => r.value));
  const barColor = `#${hexToClean(accentColor)}`;

  if (chart.type === 'horizontal_bar') {
    const labelWidth = 220;
    const rightPad = 70;
    const barAreaW = width - labelWidth - rightPad - 24;
    let y = 72;

    for (const row of rows) {
      const label = row.label.length > 30 ? `${row.label.slice(0, 29)}…` : row.label;
      ctx.fillStyle = '#334155';
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(label, labelWidth, y + 15);

      const barW = Math.max(4, (row.value / maxVal) * barAreaW);
      ctx.fillStyle = '#EFF3F8';
      ctx.fillRect(labelWidth + 12, y + 2, barAreaW, 20);
      ctx.fillStyle = barColor;
      ctx.fillRect(labelWidth + 12, y + 2, barW, 20);

      ctx.fillStyle = '#0B1F3A';
      ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(row.value), labelWidth + 18 + barW, y + 16);
      y += 34;
    }
  } else {
    const top = 74;
    const bottom = height - 66;
    const left = 54;
    const right = width - 28;
    const plotW = right - left;
    const plotH = bottom - top;

    // Lignes horizontales de grille
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.font = '11px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    for (let step = 0; step <= 4; step++) {
      const y = bottom - (step / 4) * plotH;
      const val = Math.round((step / 4) * maxVal);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.fillText(String(val), left - 8, y + 4);
    }

    const slotW = plotW / rows.length;
    const barW = Math.min(54, slotW * 0.56);

    rows.forEach((row, idx) => {
      const cx = left + slotW * idx + slotW / 2;
      const barH = Math.max(2, (row.value / maxVal) * plotH);
      ctx.fillStyle = idx % 2 === 0 ? barColor : '#1D4ED8';
      ctx.fillRect(cx - barW / 2, bottom - barH, barW, barH);

      ctx.fillStyle = '#0B1F3A';
      ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(row.value), cx, bottom - barH - 6);

      const label = row.label.length > 14 ? `${row.label.slice(0, 13)}…` : row.label;
      ctx.fillStyle = '#475569';
      ctx.font = '11px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, cx, bottom + 18);
    });
  }

  return {dataUrl: canvas.toDataURL('image/png'), width, height};
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Exporte un rapport réel au format Microsoft Word (.docx)
 * avec en-tête officiel, tableaux stylés, graphiques PNG et numérotation des pages.
 */
export async function exportReportToDocx(
  report: Pick<GeneratedReport, 'title' | 'period_label' | 'reference_number' | 'status'>,
  header: ReportHeaderConfig,
  sections: ReportSection[]
): Promise<void> {
  const accent = hexToClean(header.accent_color || '#0B1F3A');
  const exportSections = sections.filter((s) => s.include_in_export);
  const children: (Paragraph | Table)[] = [];

  // En-tête officiel (page 1)
  const noBorder = {style: BorderStyle.NONE, size: 0, color: 'FFFFFF'};
  const cellBorders = {top: noBorder, bottom: noBorder, left: noBorder, right: noBorder};

  children.push(
    new Table({
      width: {size: 100, type: WidthType.PERCENTAGE},
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: {size: 55, type: WidthType.PERCENTAGE},
              borders: cellBorders,
              children: [
                new Paragraph({
                  children: [new TextRun({text: header.ministry_line, bold: true, size: 18, color: accent})],
                }),
                new Paragraph({
                  children: [new TextRun({text: '-----------------', size: 14, color: '64748B'})],
                }),
                new Paragraph({
                  children: [new TextRun({text: header.drena_line, bold: true, size: 18, color: '0F1E33'})],
                }),
                new Paragraph({
                  children: [new TextRun({text: header.service_line, size: 18, color: '475569'})],
                }),
              ],
            }),
            new TableCell({
              width: {size: 45, type: WidthType.PERCENTAGE},
              borders: cellBorders,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({text: header.republic_line, bold: true, size: 18, color: accent})],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({text: header.motto_line, italics: true, size: 18, color: '475569'})],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: {before: 120},
                  children: [
                    new TextRun({
                      text: `${header.city || 'Abidjan'}, le ${formatDateFr(header.report_date)}`,
                      size: 18,
                      color: '334155',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  if (report.reference_number) {
    children.push(
      new Paragraph({
        spacing: {before: 200, after: 80},
        children: [
          new TextRun({text: `Réf. : ${report.reference_number}`, bold: true, size: 18, color: '334155'}),
        ],
      })
    );
  }

  if (header.recipient) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: {before: 80, after: 160},
        children: [
          new TextRun({text: 'À l’attention de : ', bold: true, size: 18, color: '475569'}),
          new TextRun({text: header.recipient, size: 18, color: '0F1E33'}),
        ],
      })
    );
  }

  // Bandeau titre
  children.push(
    new Table({
      width: {size: 100, type: WidthType.PERCENTAGE},
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: {fill: accent, type: ShadingType.CLEAR},
              margins: {top: 180, bottom: 180, left: 240, right: 240},
              borders: cellBorders,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({text: report.title.toUpperCase(), bold: true, size: 28, color: 'FFFFFF'})],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: {before: 60},
                  children: [
                    new TextRun({
                      text: [report.period_label, `Statut : ${report.status}`].filter(Boolean).join('  ·  '),
                      size: 18,
                      color: 'DBEAFE',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  // Sections
  for (const section of exportSections) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: {before: 320, after: 120},
        border: {bottom: {style: BorderStyle.SINGLE, size: 6, color: accent}},
        children: [new TextRun({text: section.title, bold: true, size: 24, color: accent})],
      })
    );

    const paragraphs = section.body.split(/\r?\n/);
    for (const line of paragraphs) {
      if (!line.trim()) {
        children.push(new Paragraph({spacing: {after: 80}}));
        continue;
      }
      children.push(
        new Paragraph({
          spacing: {after: 100, line: 276},
          children: [new TextRun({text: line, size: 21, color: '1E293B'})],
        })
      );
    }

    for (const tbl of section.tables) {
      if (tbl.caption) {
        children.push(
          new Paragraph({
            spacing: {before: 160, after: 80},
            children: [new TextRun({text: tbl.caption, bold: true, italics: true, size: 19, color: '334155'})],
          })
        );
      }

      const headerRow = new TableRow({
        tableHeader: true,
        children: tbl.headers.map(
          (h) =>
            new TableCell({
              shading: {fill: accent, type: ShadingType.CLEAR},
              margins: {top: 90, bottom: 90, left: 110, right: 110},
              children: [new Paragraph({children: [new TextRun({text: h, bold: true, size: 18, color: 'FFFFFF'})]})],
            })
        ),
      });

      const bodyRows = (tbl.rows.length > 0 ? tbl.rows : [tbl.headers.map(() => '—')]).map(
        (r, rIdx) =>
          new TableRow({
            children: tbl.headers.map(
              (_, cIdx) =>
                new TableCell({
                  shading: rIdx % 2 === 1 ? {fill: 'F8FAFC', type: ShadingType.CLEAR} : undefined,
                  margins: {top: 80, bottom: 80, left: 110, right: 110},
                  children: [
                    new Paragraph({
                      children: [new TextRun({text: r[cIdx] ?? '—', size: 18, color: '0F1E33'})],
                    }),
                  ],
                })
            ),
          })
      );

      children.push(
        new Table({
          width: {size: 100, type: WidthType.PERCENTAGE},
          rows: [headerRow, ...bodyRows],
        })
      );
    }

    if (section.chart && section.chart.data.length > 0) {
      const rendered = renderReportChartToPng(section.chart, `#${accent}`);
      if (rendered) {
        const displayW = 540;
        const displayH = Math.round((rendered.height / rendered.width) * displayW);
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: {before: 180, after: 140},
            children: [
              new ImageRun({
                data: dataUrlToUint8Array(rendered.dataUrl),
                transformation: {width: displayW, height: displayH},
                type: 'png',
              }),
            ],
          })
        );
      }
    }
  }

  // Bloc signature
  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: {before: 420, after: 60},
      children: [
        new TextRun({
          text: `Fait à ${header.city || 'Abidjan'}, le ${formatDateFr(header.report_date)}`,
          size: 20,
          color: '334155',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: {after: 420},
      children: [new TextRun({text: header.signatory_title, bold: true, size: 20, color: accent})],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({text: header.signatory_name, bold: true, size: 21, color: '0F1E33'})],
    })
  );
  if (header.signatory_matricule) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({text: `Matricule : ${header.signatory_matricule}`, size: 18, color: '64748B'}),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          titlePage: true,
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${report.title}${report.reference_number ? ` — ${report.reference_number}` : ''}`,
                    size: 16,
                    color: '64748B',
                  }),
                ],
              }),
            ],
          }),
          first: new Header({children: []}),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: header.show_page_numbers
                  ? [
                      new TextRun({text: 'IO EXPERT  ·  Page ', size: 16, color: '64748B'}),
                      new TextRun({children: [PageNumber.CURRENT], size: 16, color: '64748B'}),
                      new TextRun({text: ' / ', size: 16, color: '64748B'}),
                      new TextRun({children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B'}),
                    ]
                  : [new TextRun({text: 'IO EXPERT', size: 16, color: '64748B'})],
              }),
            ],
          }),
          first: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: header.show_page_numbers
                  ? [
                      new TextRun({text: 'IO EXPERT  ·  Page ', size: 16, color: '64748B'}),
                      new TextRun({children: [PageNumber.CURRENT], size: 16, color: '64748B'}),
                      new TextRun({text: ' / ', size: 16, color: '64748B'}),
                      new TextRun({children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B'}),
                    ]
                  : [new TextRun({text: 'IO EXPERT', size: 16, color: '64748B'})],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${sanitizeFileName(report.title)}.docx`);
}

/**
 * Exporte un rapport réel au format PDF A4 avec en-tête officiel,
 * tableaux autoTable, graphiques PNG HD et numérotation des pages (Page X / Y).
 */
export function exportReportToPdf(
  report: Pick<GeneratedReport, 'title' | 'period_label' | 'reference_number' | 'status'>,
  header: ReportHeaderConfig,
  sections: ReportSection[]
): void {
  const doc = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentW = pageW - margin * 2;
  const accentRgb = hexToRgb(header.accent_color || '#0B1F3A');
  const exportSections = sections.filter((s) => s.include_in_export);

  let y = 16;

  // En-tête officiel page 1
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...accentRgb);
  doc.text(doc.splitTextToSize(header.ministry_line, contentW * 0.54), margin, y);
  doc.text(header.republic_line, pageW - margin, y, {align: 'right'});

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(header.motto_line, pageW - margin, y + 5, {align: 'right'});

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 30, 51);
  doc.text(header.drena_line, margin, y + 11);
  doc.setTextColor(71, 85, 105);
  doc.text(header.service_line, margin, y + 15.5);
  doc.text(`${header.city || 'Abidjan'}, le ${formatDateFr(header.report_date)}`, pageW - margin, y + 15.5, {
    align: 'right',
  });

  y += 22;
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  if (report.reference_number) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(`Réf. : ${report.reference_number}`, margin, y);
    y += 5;
  }

  if (header.recipient) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const recLines = doc.splitTextToSize(`À l’attention de : ${header.recipient}`, contentW * 0.75);
    doc.text(recLines, pageW - margin, y, {align: 'right'});
    y += recLines.length * 4 + 3;
  }

  // Bandeau titre
  const titleLines = doc.splitTextToSize(report.title.toUpperCase(), contentW - 12);
  const bannerH = titleLines.length * 6.5 + 12;
  doc.setFillColor(...accentRgb);
  doc.roundedRect(margin, y, contentW, bannerH, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(titleLines, pageW / 2, y + 8, {align: 'center'});
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(219, 234, 254);
  doc.text(
    [report.period_label, `Statut : ${report.status}`].filter(Boolean).join('  ·  '),
    pageW / 2,
    y + bannerH - 3.5,
    {align: 'center'}
  );
  y += bannerH + 10;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 22) {
      doc.addPage();
      y = 20;
    }
  };

  for (const section of exportSections) {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...accentRgb);
    doc.text(section.title, margin, y);
    y += 2;
    doc.setDrawColor(...accentRgb);
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageW - margin, y);
    y += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    const bodyLines = doc.splitTextToSize(section.body || '', contentW);
    for (const line of bodyLines) {
      ensureSpace(6);
      doc.text(line, margin, y);
      y += 4.6;
    }
    y += 2.5;

    for (const tbl of section.tables) {
      ensureSpace(22);
      if (tbl.caption) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        doc.text(tbl.caption, margin, y);
        y += 3.5;
      }

      autoTable(doc, {
        startY: y,
        head: [tbl.headers],
        body: tbl.rows.length > 0 ? tbl.rows : [tbl.headers.map(() => '—')],
        margin: {left: margin, right: margin},
        theme: 'grid',
        styles: {fontSize: 8.2, cellPadding: 2.2, textColor: [15, 30, 51]},
        headStyles: {fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold'},
        alternateRowStyles: {fillColor: [248, 250, 252]},
      });
      const finalY = (doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY ?? y + 14;
      y = finalY + 6;
    }

    if (section.chart && section.chart.data.length > 0) {
      const rendered = renderReportChartToPng(section.chart, header.accent_color);
      if (rendered) {
        const imgW = contentW * 0.92;
        const imgH = (rendered.height / rendered.width) * imgW;
        ensureSpace(imgH + 6);
        doc.addImage(rendered.dataUrl, 'PNG', margin + (contentW - imgW) / 2, y, imgW, imgH);
        y += imgH + 7;
      }
    }

    y += 3;
  }

  // Bloc signature
  ensureSpace(34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Fait à ${header.city || 'Abidjan'}, le ${formatDateFr(header.report_date)}`, pageW - margin, y, {
    align: 'right',
  });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...accentRgb);
  doc.text(header.signatory_title, pageW - margin, y + 6, {align: 'right'});
  doc.setTextColor(15, 30, 51);
  doc.text(header.signatory_name, pageW - margin, y + 22, {align: 'right'});
  if (header.signatory_matricule) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Matricule : ${header.signatory_matricule}`, pageW - margin, y + 27, {align: 'right'});
  }

  // En-têtes courants (pages 2+) et numérotation des pages (toutes pages)
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${report.title}${report.reference_number ? ` — ${report.reference_number}` : ''}`,
        pageW - margin,
        9.5,
        {align: 'right'}
      );
      doc.setDrawColor(220, 227, 238);
      doc.setLineWidth(0.2);
      doc.line(margin, 11.5, pageW - margin, 11.5);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const footerLabel = header.show_page_numbers ? `IO EXPERT  ·  Page ${i} / ${totalPages}` : 'IO EXPERT';
    doc.text(footerLabel, pageW / 2, pageH - 8, {align: 'center'});
  }

  doc.save(`${sanitizeFileName(report.title)}.pdf`);
}
