import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { computePredikat, formatRentangHafalan } from './firestoreService';
import {
  fitInBox,
  formatTanggalIndonesia,
  getKopLines,
  getLocalIsoToday,
  loadImageAsset,
  safeFilePart,
  type BelumKirimExportOptions,
  type BukuPenghubungPdfOptions,
  type ExportRaportPdfOptions,
  type LoadedImageAsset,
} from './pdfUtils';
import type { LaporanRumahItem, SetoranSekolahItem, TargetHafalanItem } from '../types';

const FONT = 'Calibri';

const BORDER_NONE = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const BORDER_THIN = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
};

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const base64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function makeImageRun(
  asset: LoadedImageAsset | null,
  maxW: number,
  maxH: number
): ImageRun | null {
  if (!asset) return null;
  const bytes = dataUrlToUint8Array(asset.dataUrl);
  if (!bytes) return null;
  const fit = fitInBox(asset.width, asset.height, maxW, maxH);
  return new ImageRun({
    type: 'png',
    data: bytes,
    transformation: {
      width: Math.max(12, Math.round(fit.w)),
      height: Math.max(12, Math.round(fit.h)),
    },
  });
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function txt(
  text: string,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    underline?: boolean;
  }
): TextRun {
  return new TextRun({
    text,
    font: FONT,
    bold: opts?.bold ?? false,
    italics: opts?.italics ?? false,
    size: Math.round((opts?.size ?? 9) * 2), // docx uses half-points
    color: opts?.color ?? '0F172A',
    underline: opts?.underline ? {} : undefined,
  });
}

function buildKopSuratTable(
  pengaturan: Record<string, string>,
  logoKiri: LoadedImageAsset | null,
  logoKanan: LoadedImageAsset | null
): Table {
  const kopLines = getKopLines(pengaturan);
  const leftRun = makeImageRun(logoKiri, 66, 66);
  const rightRun = makeImageRun(logoKanan, 66, 66);

  const centerParagraphs = kopLines.map((line, idx) => {
    const isLast = idx === kopLines.length - 1 && kopLines.length > 1;
    const isTopSub = idx === 0 && kopLines.length > 2;
    return new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: isLast ? 0 : 30 },
      children: [
        txt(isLast ? line : line.toUpperCase(), {
          bold: !isLast,
          size: isLast ? 8.5 : isTopSub ? 10 : 12.5,
          color: isLast ? '334155' : isTopSub ? '0F172A' : '064E3B',
        }),
      ],
    });
  });

  const doubleBottom = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0F172A' },
  };

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0F172A' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: doubleBottom,
            margins: { bottom: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: leftRun ? [leftRun] : [],
              }),
            ],
          }),
          new TableCell({
            width: { size: 72, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: doubleBottom,
            margins: { bottom: 100, left: 80, right: 80 },
            children: centerParagraphs,
          }),
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: doubleBottom,
            margins: { bottom: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: rightRun ? [rightRun] : [],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildStyledDataTable(params: {
  headers: string[];
  colWidths: number[]; // percentages summing to 100
  aligns?: Array<'left' | 'center' | 'right'>;
  headerBg: string;
  rows: string[][];
  emptyText: string;
  fontSize?: number;
}): Table {
  const { headers, colWidths, aligns = [], headerBg, rows, emptyText, fontSize = 8 } = params;
  const toAlign = (idx: number) =>
    aligns[idx] === 'center'
      ? AlignmentType.CENTER
      : aligns[idx] === 'right'
      ? AlignmentType.RIGHT
      : AlignmentType.LEFT;

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h, i) =>
        new TableCell({
          width: { size: colWidths[i] ?? 10, type: WidthType.PERCENTAGE },
          shading: { fill: headerBg, type: ShadingType.CLEAR, color: 'auto' },
          borders: BORDER_THIN,
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 70, bottom: 70, left: 70, right: 70 },
          children: [
            new Paragraph({
              alignment: toAlign(i),
              spacing: { before: 0, after: 0 },
              children: [txt(h, { bold: true, size: fontSize, color: 'FFFFFF' })],
            }),
          ],
        })
    ),
  });

  const bodyRows =
    rows.length === 0
      ? [
          new TableRow({
            children: [
              new TableCell({
                columnSpan: headers.length,
                borders: BORDER_THIN,
                margins: { top: 90, bottom: 90, left: 80, right: 80 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [txt(emptyText, { italics: true, size: fontSize, color: '64748B' })],
                  }),
                ],
              }),
            ],
          }),
        ]
      : rows.map(
          (row, rIdx) =>
            new TableRow({
              cantSplit: true,
              children: row.map(
                (cellText, cIdx) =>
                  new TableCell({
                    width: { size: colWidths[cIdx] ?? 10, type: WidthType.PERCENTAGE },
                    shading:
                      rIdx % 2 === 1
                        ? { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' }
                        : undefined,
                    borders: BORDER_THIN,
                    verticalAlign: VerticalAlign.CENTER,
                    margins: { top: 60, bottom: 60, left: 70, right: 70 },
                    children: [
                      new Paragraph({
                        alignment: toAlign(cIdx),
                        spacing: { before: 0, after: 0 },
                        children: [txt(cellText, { size: fontSize, color: '0F172A' })],
                      }),
                    ],
                  })
              ),
            })
        );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });
}

function buildInfoBoxTable(pairsLeft: Array<[string, string]>, pairsRight: Array<[string, string]>): Table {
  const rowCount = Math.max(pairsLeft.length, pairsRight.length);
  const rows: TableRow[] = [];
  for (let i = 0; i < rowCount; i++) {
    const l = pairsLeft[i];
    const r = pairsRight[i];
    rows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 18, type: WidthType.PERCENTAGE },
            borders: BORDER_NONE,
            shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
            margins: { top: 38, bottom: 38, left: 90, right: 20 },
            children: [new Paragraph({ children: [txt(l ? l[0] : '', { bold: true, size: 8.5, color: '334155' })] })],
          }),
          new TableCell({
            width: { size: 32, type: WidthType.PERCENTAGE },
            borders: BORDER_NONE,
            shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
            margins: { top: 38, bottom: 38, left: 20, right: 60 },
            children: [new Paragraph({ children: [txt(l ? `: ${l[1]}` : '', { size: 8.5, color: '0F172A' })] })],
          }),
          new TableCell({
            width: { size: 18, type: WidthType.PERCENTAGE },
            borders: BORDER_NONE,
            shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
            margins: { top: 38, bottom: 38, left: 60, right: 20 },
            children: [new Paragraph({ children: [txt(r ? r[0] : '', { bold: true, size: 8.5, color: '334155' })] })],
          }),
          new TableCell({
            width: { size: 32, type: WidthType.PERCENTAGE },
            borders: BORDER_NONE,
            shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
            margins: { top: 38, bottom: 38, left: 20, right: 90 },
            children: [new Paragraph({ children: [txt(r ? `: ${r[1]}` : '', { size: 8.5, color: '0F172A' })] })],
          }),
        ],
      })
    );
  }
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    rows,
  });
}

function buildSignatureCell(params: {
  line1: string;
  line2: string;
  image: LoadedImageAsset | null;
  name: string;
  nip?: string;
  underlineName?: boolean;
  widthPct: number;
}): TableCell {
  const { line1, line2, image, name, nip, underlineName = true, widthPct } = params;
  const imgRun = makeImageRun(image, 118, 48);
  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 20 },
      children: [txt(line1, { size: 8.8, color: '334155' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: imgRun ? 40 : 420 },
      children: [txt(line2, { bold: true, size: 8.8, color: '0F172A' })],
    }),
  ];
  if (imgRun) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 40 },
        children: [imgRun],
      })
    );
  }
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 20 },
      children: [txt(name, { bold: underlineName, underline: underlineName, size: 9, color: '0F172A' })],
    })
  );
  if (nip) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [txt(`NIP. ${nip}`, { size: 8, color: '475569' })],
      })
    );
  }
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: BORDER_NONE,
    verticalAlign: VerticalAlign.TOP,
    margins: { top: 40, bottom: 20, left: 40, right: 40 },
    children,
  });
}

function buildFooter(labelLeft: string): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          txt(`${labelLeft}  |  Halaman `, { size: 7.5, color: '64748B' }),
          new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 15, color: '64748B' }),
          txt(' dari ', { size: 7.5, color: '64748B' }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 15, color: '64748B' }),
        ],
      }),
    ],
  });
}

function sectionHeading(title: string, spaceBefore = 180): Paragraph {
  return new Paragraph({
    spacing: { before: spaceBefore, after: 60 },
    keepNext: true,
    children: [txt(title, { bold: true, size: 9.5, color: '0F172A' })],
  });
}

// ============================================================
// 1. EXPORT LAPORAN RESMI (.docx)
// ============================================================
export interface ExportLaporanWordOptions {
  pengaturan: Record<string, string>;
  orientation: 'portrait' | 'landscape';
  documentTitle: string;
  subtitleText: string;
  siswaLabel: string;
  kelasLabel: string;
  guruLabel: string;
  summaryDataText: string;
  showSekolahTable: boolean;
  showRumahTable: boolean;
  rumahTableHeading: string;
  includeTarget: boolean;
  sekolahRows: SetoranSekolahItem[];
  rumahRows: LaporanRumahItem[];
  targetRows: TargetHafalanItem[];
  tanggalSurat: string;
  guruNama: string;
  guruNip?: string;
  ttdGuruDataUrl?: string;
  fileName: string;
}

export async function exportLaporanWord(options: ExportLaporanWordOptions): Promise<void> {
  const {
    pengaturan,
    orientation,
    documentTitle,
    subtitleText,
    siswaLabel,
    kelasLabel,
    guruLabel,
    summaryDataText,
    showSekolahTable,
    showRumahTable,
    rumahTableHeading,
    includeTarget,
    sekolahRows,
    rumahRows,
    targetRows,
    tanggalSurat,
    guruNama,
    guruNip,
    ttdGuruDataUrl,
    fileName,
  } = options;

  const [logoKiri, logoKanan, ttdKepala, ttdGuru] = await Promise.all([
    loadImageAsset(pengaturan.kop_logo_kiri_url || ''),
    loadImageAsset(pengaturan.kop_logo_kanan_url || ''),
    loadImageAsset(pengaturan.ttd_kepala_url || ''),
    loadImageAsset(ttdGuruDataUrl || ''),
  ]);

  const children: Array<Paragraph | Table> = [
    buildKopSuratTable(pengaturan, logoKiri, logoKanan),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 180, after: 40 },
      children: [txt(documentTitle, { bold: true, size: 11.5, color: '0F172A' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 140 },
      children: [txt(subtitleText, { size: 8.5, color: '475569' })],
    }),
    buildInfoBoxTable(
      [
        ['Siswa', siswaLabel],
        ['Kelas', kelasLabel],
      ],
      [
        ['Guru Pengampu', guruLabel],
        ['Ringkasan', summaryDataText],
      ]
    ),
  ];

  let sectionNo = 1;

  if (showSekolahTable) {
    children.push(sectionHeading(`${sectionNo++}. Riwayat Setoran Hafalan Sekolah (${sekolahRows.length})`));
    children.push(
      buildStyledDataTable({
        headers: ['No', 'Tanggal', 'Siswa', 'Kelas', 'Materi', 'Ayat / Hal.', 'Nilai', 'Predikat', 'Guru'],
        colWidths: [5, 11, 16, 8, 17, 12, 7, 11, 13],
        aligns: ['center', 'left', 'left', 'left', 'left', 'left', 'right', 'left', 'left'],
        headerBg: '047857',
        rows: sekolahRows.map((r, i) => [
          String(i + 1),
          r.tanggal,
          r.nama_siswa || '-',
          r.nama_kelas || '-',
          r.judul_hafalan || '-',
          formatRentangHafalan(r.ayat_awal, r.ayat_akhir, r.kategori, r.judul_hafalan),
          String(r.nilai),
          r.predikat,
          r.nama_guru || '-',
        ]),
        emptyText: 'Tidak ada data setoran sekolah pada filter terpilih.',
        fontSize: 7.5,
      })
    );
  }

  if (showRumahTable) {
    children.push(sectionHeading(`${sectionNo++}. ${rumahTableHeading} (${rumahRows.length})`));
    children.push(
      buildStyledDataTable({
        headers: ['No', 'Tanggal', 'Jenis', 'Siswa', 'Materi', 'Durasi', 'Status Siswa', 'Evaluasi Guru', 'Nilai'],
        colWidths: [5, 11, 10, 15, 19, 8, 12, 13, 7],
        aligns: ['center', 'left', 'left', 'left', 'left', 'right', 'left', 'left', 'right'],
        headerBg: 'B45309',
        rows: rumahRows.map((r, i) => [
          String(i + 1),
          r.tanggal,
          r.jenis_kegiatan,
          r.nama_siswa || '-',
          `${r.judul_hafalan || '-'} (${formatRentangHafalan(
            r.ayat_awal,
            r.ayat_akhir,
            r.kategori,
            r.judul_hafalan
          )})`,
          `${r.durasi_menit} mnt`,
          r.status_aktivitas,
          r.status_evaluasi,
          r.nilai_evaluasi !== null ? String(r.nilai_evaluasi) : '-',
        ]),
        emptyText: 'Tidak ada data murojaah / laporan rumah pada filter terpilih.',
        fontSize: 7.5,
      })
    );
  }

  if (includeTarget) {
    children.push(sectionHeading(`${sectionNo++}. Target Hafalan Semester (${targetRows.length})`));
    children.push(
      buildStyledDataTable({
        headers: ['No', 'Siswa', 'Kelas', 'Kategori', 'Materi', 'Ayat / Hal.', 'Periode', 'Status'],
        colWidths: [5, 18, 9, 16, 17, 13, 13, 9],
        aligns: ['center', 'left', 'left', 'left', 'left', 'left', 'left', 'left'],
        headerBg: '1E40AF',
        rows: targetRows.map((t, i) => [
          String(i + 1),
          t.nama_siswa || '-',
          t.nama_kelas || '-',
          t.kategori || '-',
          t.judul_hafalan || '-',
          formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan),
          `${t.semester} ${t.tahun_pelajaran}`,
          t.status,
        ]),
        emptyText: 'Tidak ada target hafalan pada filter terpilih.',
        fontSize: 7.5,
      })
    );
  }

  const kota = pengaturan.kota_surat || 'Brebes';
  children.push(new Paragraph({ spacing: { before: 260, after: 0 }, children: [] }));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: BORDER_NONE,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            buildSignatureCell({
              line1: 'Mengetahui,',
              line2: 'Kepala Madrasah,',
              image: ttdKepala,
              name: pengaturan.kepala_madrasah || '........................................',
              nip: pengaturan.nip_kepala_madrasah || undefined,
              widthPct: 50,
            }),
            buildSignatureCell({
              line1: `${kota}, ${formatTanggalIndonesia(tanggalSurat)}`,
              line2: 'Guru Pengampu Tahfidz,',
              image: ttdGuru,
              name: guruNama || '........................................',
              nip: guruNip || undefined,
              widthPct: 50,
            }),
          ],
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906, // A4 portrait width (twips)
              height: 16838, // A4 portrait height (twips)
              orientation:
                orientation === 'landscape'
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
            },
            margin: { top: 680, bottom: 720, left: 760, right: 760 },
          },
        },
        footers: {
          default: buildFooter(`${documentTitle} — ${pengaturan.nama_instansi || 'MI Syuriyah Pebatan'}`),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, fileName);
}

// ============================================================
// 2. EXPORT BUKU PENGHUBUNG TAHFIDZ DIGITAL (.docx)
// ============================================================
export async function exportBukuPenghubungWord(
  options: BukuPenghubungPdfOptions
): Promise<void> {
  const { pengaturan, student, targets, setorans, rumahs, tanggalCetak } = options;
  const [logoKiri, logoKanan] = await Promise.all([
    loadImageAsset(pengaturan.kop_logo_kiri_url || ''),
    loadImageAsset(pengaturan.kop_logo_kanan_url || ''),
  ]);

  const kota = pengaturan.kota_surat || 'Brebes';
  const children: Array<Paragraph | Table> = [
    buildKopSuratTable(pengaturan, logoKiri, logoKanan),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 180, after: 35 },
      children: [
        txt("BUKU PENGHUBUNG & KARTU KONTROL TAHFIDZ AL-QUR'AN SISWA", {
          bold: true,
          size: 11,
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 140 },
      children: [
        txt(
          `Tahun Pelajaran ${pengaturan.tahun_pelajaran_aktif || '2026/2027'}  ·  Semester ${
            pengaturan.semester_aktif || 'Ganjil'
          }`,
          { size: 8.5, color: '475569' }
        ),
      ],
    }),
    buildInfoBoxTable(
      [
        ['Nama Siswa', `${student.nama}${student.nis ? ` (${student.nis})` : ''}`],
        ['Kelas / Tingkat', student.nama_kelas ? `Kelas ${student.nama_kelas}` : '-'],
        [
          'Rata-rata Nilai',
          student.rata_nilai_sekolah
            ? `${student.rata_nilai_sekolah} (${computePredikat(student.rata_nilai_sekolah)})`
            : '-',
        ],
      ],
      [
        ['Guru Pembimbing', student.nama_guru || '-'],
        ['Setoran Sekolah', `${student.jumlah_setoran_sekolah} kali`],
        [
          'Murojaah & Rumah',
          `${student.jumlah_murojaah + student.jumlah_hafalan_baru} kali (Target ${
            student.target_tercapai
          }/${student.total_target})`,
        ],
      ]
    ),
    sectionHeading(`1. Target Hafalan Semester Aktif (${targets.length})`),
    buildStyledDataTable({
      headers: ['No', 'Materi / Surah', 'Kategori', 'Rentang', 'Periode', 'Status'],
      colWidths: [6, 26, 20, 17, 18, 13],
      aligns: ['center', 'left', 'left', 'left', 'left', 'left'],
      headerBg: '1E40AF',
      rows: targets.map((t, i) => [
        String(i + 1),
        t.judul_hafalan || '-',
        t.kategori || '-',
        formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan),
        `${t.semester} ${t.tahun_pelajaran}`,
        t.status,
      ]),
      emptyText: 'Belum ada target hafalan yang ditetapkan.',
      fontSize: 8,
    }),
    sectionHeading(`2. Riwayat Setoran Hafalan di Madrasah (${setorans.length})`),
    buildStyledDataTable({
      headers: ['No', 'Tanggal', 'Materi / Surah', 'Ayat / Hal.', 'Nilai', 'Predikat & Catatan'],
      colWidths: [6, 13, 24, 16, 9, 32],
      aligns: ['center', 'left', 'left', 'left', 'right', 'left'],
      headerBg: '047857',
      rows: setorans.map((st, i) => [
        String(i + 1),
        st.tanggal,
        st.judul_hafalan || '-',
        formatRentangHafalan(st.ayat_awal, st.ayat_akhir, st.kategori, st.judul_hafalan),
        String(st.nilai),
        st.catatan ? `${st.predikat} — ${st.catatan}` : st.predikat,
      ]),
      emptyText: 'Belum ada riwayat setoran sekolah.',
      fontSize: 8,
    }),
    sectionHeading(`3. Riwayat Murojaah & Hafalan di Rumah (${rumahs.length})`),
    buildStyledDataTable({
      headers: ['No', 'Tanggal', 'Jenis', 'Materi', 'Durasi', 'Evaluasi Guru', 'Nilai'],
      colWidths: [6, 12, 12, 26, 10, 26, 8],
      aligns: ['center', 'left', 'left', 'left', 'right', 'left', 'right'],
      headerBg: 'B45309',
      rows: rumahs.map((r, i) => [
        String(i + 1),
        r.tanggal,
        r.jenis_kegiatan,
        `${r.judul_hafalan || '-'} (${formatRentangHafalan(
          r.ayat_awal,
          r.ayat_akhir,
          r.kategori,
          r.judul_hafalan
        )})`,
        `${r.durasi_menit} mnt`,
        r.catatan_guru ? `${r.status_evaluasi} — ${r.catatan_guru}` : r.status_evaluasi,
        r.nilai_evaluasi !== null ? String(r.nilai_evaluasi) : '-',
      ]),
      emptyText: 'Belum ada riwayat hafalan rumah / murojaah.',
      fontSize: 7.5,
    }),
    new Paragraph({ spacing: { before: 280, after: 0 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: BORDER_NONE,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            buildSignatureCell({
              line1: 'Mengetahui,',
              line2: 'Orang Tua / Wali Murid',
              image: null,
              name: '( ........................................ )',
              underlineName: false,
              widthPct: 50,
            }),
            buildSignatureCell({
              line1: `${kota}, ${formatTanggalIndonesia(tanggalCetak)}`,
              line2: 'Guru Tahfidz Pembimbing',
              image: null,
              name: student.nama_guru || 'Ustadz / Ustadzah',
              underlineName: true,
              widthPct: 50,
            }),
          ],
        }),
      ],
    }),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838, orientation: PageOrientation.PORTRAIT },
            margin: { top: 680, bottom: 720, left: 760, right: 760 },
          },
        },
        footers: {
          default: buildFooter(`Buku Penghubung Tahfidz — ${student.nama}`),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `Buku_Penghubung_${safeFilePart(student.nama)}.docx`);
}

// ============================================================
// 3. EXPORT RAPORT TAHFIDZ SISWA / KELAS (.docx)
// ============================================================
export async function exportRaportWord(options: ExportRaportPdfOptions): Promise<void> {
  const {
    bundles,
    pengaturan,
    semesterLabel,
    tahunPelajaranLabel,
    tanggalRaport,
    includeTarget,
    includeMurojaah,
    customGuruNama,
    customGuruNip,
    ttdGuruDataUrl,
    customCatatan,
    fileName,
  } = options;

  if (bundles.length === 0) return;

  const [logoKiri, logoKanan, ttdKepala, ttdGuru] = await Promise.all([
    loadImageAsset(pengaturan.kop_logo_kiri_url || ''),
    loadImageAsset(pengaturan.kop_logo_kanan_url || ''),
    loadImageAsset(pengaturan.ttd_kepala_url || ''),
    loadImageAsset(ttdGuruDataUrl || ''),
  ]);

  const kota = pengaturan.kota_surat || 'Brebes';
  const kepalaNama = pengaturan.kepala_madrasah || '........................................';
  const kepalaNip = pengaturan.nip_kepala_madrasah || '';

  const sections = bundles.map((bundle) => {
    const guruNama =
      customGuruNama?.trim() ||
      bundle.guru?.nama ||
      bundle.siswa.nama_guru_tahfidz ||
      '........................................';
    const guruNip = customGuruNip?.trim() || bundle.guru?.nip || '';
    const kelasNama = bundle.kelas?.nama_kelas || bundle.siswa.nama_kelas || '-';
    const waliKelas = bundle.kelas?.wali_kelas || '-';
    const noteText = customCatatan?.trim() || bundle.catatanOtomatis;

    const kpiTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            { label: 'SETORAN SEKOLAH', val: `${bundle.setorans.length} kali`, color: '064E3B' },
            {
              label: 'RATA-RATA NILAI',
              val: bundle.rataNilaiSekolah !== null ? String(bundle.rataNilaiSekolah) : '-',
              color: '047857',
            },
            {
              label: 'MUROJAAH / RUMAH',
              val: `${bundle.rumahs.length}x (${bundle.totalDurasiRumah} mnt)`,
              color: 'B45309',
            },
            {
              label: 'TARGET TERCAPAI',
              val: `${bundle.targetTercapai}/${bundle.totalTarget} (${bundle.persenTarget}%)`,
              color: '1E40AF',
            },
          ].map(
            (k) =>
              new TableCell({
                width: { size: 25, type: WidthType.PERCENTAGE },
                borders: BORDER_THIN,
                shading: { fill: 'FFFFFF', type: ShadingType.CLEAR, color: 'auto' },
                margins: { top: 80, bottom: 80, left: 60, right: 60 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 30 },
                    children: [txt(k.label, { bold: true, size: 6.8, color: '64748B' })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 0 },
                    children: [txt(k.val, { bold: true, size: 10.5, color: k.color })],
                  }),
                ],
              })
          ),
        }),
      ],
    });

    const secLetters = ['A', 'B', 'C', 'D'];
    let secIdx = 0;

    const children: Array<Paragraph | Table> = [
      buildKopSuratTable(pengaturan, logoKiri, logoKanan),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 160, after: 30 },
        children: [
          txt("LAPORAN HASIL BELAJAR (RAPORT) TAHFIDZ AL-QUR'AN", {
            bold: true,
            size: 11.5,
            color: '064E3B',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 120 },
        children: [
          txt(`Semester ${semesterLabel}  ·  Tahun Pelajaran ${tahunPelajaranLabel}`, {
            size: 8.5,
            color: '475569',
          }),
        ],
      }),
      buildInfoBoxTable(
        [
          ['Nama Peserta Didik', bundle.siswa.nama],
          ['NIS / NISN', `${bundle.siswa.nis || '-'} / ${bundle.siswa.nisn || '-'}`],
          ['Kelas', `Kelas ${kelasNama}`],
        ],
        [
          ['Guru Tahfidz', guruNama === '........................................' ? '-' : guruNama],
          ['Wali Kelas', waliKelas],
          ['Predikat Akhir', bundle.predikatAkhir],
        ]
      ),
      new Paragraph({ spacing: { before: 110, after: 0 }, children: [] }),
      kpiTable,
      sectionHeading(
        `${secLetters[secIdx++]}. Rekapitulasi Capaian & Nilai Hafalan (${bundle.materiRows.length} materi)`,
        150
      ),
      buildStyledDataTable({
        headers: ['No', 'Materi / Surah', 'Kategori', 'Cakupan', 'Setor', 'Rata-rata', 'Terbaik', 'Predikat'],
        colWidths: [6, 22, 18, 15, 7, 10, 9, 13],
        aligns: ['center', 'left', 'left', 'left', 'center', 'right', 'right', 'left'],
        headerBg: '047857',
        rows: bundle.materiRows.map((m, i) => [
          String(i + 1),
          m.judul,
          m.kategori,
          m.rentangTerakhir,
          String(m.jumlahSetoran),
          String(m.rataNilai),
          String(m.nilaiTerbaik),
          m.predikat,
        ]),
        emptyText: 'Belum ada setoran sekolah pada periode ini.',
        fontSize: 7.5,
      }),
    ];

    if (includeTarget) {
      children.push(
        sectionHeading(
          `${secLetters[secIdx++]}. Progres Target Hafalan Semester (${bundle.targets.length})`,
          130
        )
      );
      children.push(
        buildStyledDataTable({
          headers: ['No', 'Materi / Surah', 'Kategori', 'Rentang Target', 'Periode', 'Status'],
          colWidths: [6, 26, 20, 17, 18, 13],
          aligns: ['center', 'left', 'left', 'left', 'left', 'left'],
          headerBg: '1E40AF',
          rows: bundle.targets.map((t, i) => [
            String(i + 1),
            t.judul_hafalan || '-',
            t.kategori || '-',
            formatRentangHafalan(t.ayat_awal, t.ayat_akhir, t.kategori, t.judul_hafalan),
            `${t.semester} ${t.tahun_pelajaran}`,
            t.status,
          ]),
          emptyText: 'Belum ada target hafalan pada periode ini.',
          fontSize: 7.5,
        })
      );
    }

    if (includeMurojaah) {
      const displayRumah = bundle.rumahs.slice(0, 12);
      children.push(
        sectionHeading(
          `${secLetters[secIdx++]}. Riwayat Murojaah & Hafalan Rumah (${bundle.rumahs.length}${
            bundle.rumahs.length > 12 ? ', ditampilkan 12 terbaru' : ''
          })`,
          130
        )
      );
      children.push(
        buildStyledDataTable({
          headers: ['No', 'Tanggal', 'Jenis', 'Materi', 'Durasi', 'Evaluasi Guru', 'Nilai'],
          colWidths: [6, 12, 13, 29, 10, 22, 8],
          aligns: ['center', 'left', 'left', 'left', 'right', 'left', 'right'],
          headerBg: 'B45309',
          rows: displayRumah.map((r, i) => [
            String(i + 1),
            r.tanggal,
            r.jenis_kegiatan,
            `${r.judul_hafalan || '-'} (${formatRentangHafalan(
              r.ayat_awal,
              r.ayat_akhir,
              r.kategori,
              r.judul_hafalan
            )})`,
            `${r.durasi_menit} mnt`,
            r.status_evaluasi,
            r.nilai_evaluasi !== null ? String(r.nilai_evaluasi) : '-',
          ]),
          emptyText: 'Belum ada laporan murojaah / hafalan rumah.',
          fontSize: 7.3,
        })
      );
    }

    children.push(sectionHeading(`${secLetters[secIdx++]}. Catatan & Deskripsi Perkembangan`, 130));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                shading: { fill: 'ECFDF5', type: ShadingType.CLEAR, color: 'auto' },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: 'A7F3D0' },
                  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'A7F3D0' },
                  left: { style: BorderStyle.SINGLE, size: 4, color: 'A7F3D0' },
                  right: { style: BorderStyle.SINGLE, size: 4, color: 'A7F3D0' },
                },
                margins: { top: 90, bottom: 90, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    spacing: { before: 0, after: 0, line: 276 },
                    children: [txt(noteText, { size: 8.3, color: '064E3B' })],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );

    children.push(new Paragraph({ spacing: { before: 180, after: 0 }, children: [] }));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: BORDER_NONE,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              buildSignatureCell({
                line1: 'Mengetahui,',
                line2: 'Orang Tua / Wali Murid',
                image: null,
                name: '( ........................................ )',
                underlineName: false,
                widthPct: 50,
              }),
              buildSignatureCell({
                line1: `${kota}, ${formatTanggalIndonesia(tanggalRaport)}`,
                line2: 'Guru Tahfidz Pembimbing',
                image: ttdGuru,
                name: guruNama,
                nip: guruNip || undefined,
                widthPct: 50,
              }),
            ],
          }),
        ],
      })
    );

    children.push(new Paragraph({ spacing: { before: 120, after: 0 }, children: [] }));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: BORDER_NONE,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({ width: { size: 25, type: WidthType.PERCENTAGE }, borders: BORDER_NONE, children: [new Paragraph({})] }),
              buildSignatureCell({
                line1: 'Mengetahui,',
                line2: 'Kepala Madrasah',
                image: ttdKepala,
                name: kepalaNama,
                nip: kepalaNip || undefined,
                widthPct: 50,
              }),
              new TableCell({ width: { size: 25, type: WidthType.PERCENTAGE }, borders: BORDER_NONE, children: [new Paragraph({})] }),
            ],
          }),
        ],
      })
    );

    return {
      properties: {
        page: {
          size: { width: 11906, height: 16838, orientation: PageOrientation.PORTRAIT },
          margin: { top: 600, bottom: 660, left: 720, right: 720 },
        },
      },
      footers: {
        default: buildFooter(
          `Raport Tahfidz ${pengaturan.nama_instansi || 'MI Syuriyah Pebatan'} — Semester ${semesterLabel} ${tahunPelajaranLabel}`
        ),
      },
      children,
    };
  });

  const doc = new Document({ sections });
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, fileName.replace(/\.pdf$/i, '.docx'));
}

export async function exportBelumKirimWord(options: BelumKirimExportOptions): Promise<void> {
  const {
    pengaturan,
    judulPeriode,
    rentangLabel,
    filterKelasLabel,
    filterAktivitasLabel,
    totalSiswa,
    sudahKirim,
    belumKirim,
    rows,
    namaPenandatangan,
  } = options;

  const [logoKiri, logoKanan, ttdKepala] = await Promise.all([
    loadImageAsset(pengaturan.kop_logo_kiri_url || pengaturan.logo_url || ''),
    loadImageAsset(pengaturan.kop_logo_kanan_url || ''),
    loadImageAsset(pengaturan.ttd_kepala_url || ''),
  ]);

  const persen = totalSiswa > 0 ? Math.round((sudahKirim / totalSiswa) * 100) : 0;
  const kota = pengaturan.kota_surat || 'Brebes';
  const kepalaNama = pengaturan.kepala_madrasah || 'H. Ahmad Fauzi, S.Pd.I';
  const kepalaNip = pengaturan.nip_kepala_madrasah || '';

  const kpiCell = (label: string, value: string, bg: string, color: string) =>
    new TableCell({
      width: { size: 25, type: WidthType.PERCENTAGE },
      shading: { fill: bg, type: ShadingType.CLEAR, color: 'auto' },
      borders: BORDER_THIN,
      margins: { top: 70, bottom: 70, left: 60, right: 60 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 20 },
          children: [txt(label, { bold: true, size: 7, color: '64748B' })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [txt(value, { bold: true, size: 12, color })],
        }),
      ],
    });

  const children: Array<Paragraph | Table> = [
    buildKopSuratTable(pengaturan, logoKiri, logoKanan),
    new Paragraph({ spacing: { before: 160, after: 40 }, alignment: AlignmentType.CENTER, children: [
      txt('LAPORAN SISWA BELUM MENGIRIMKAN HAFALAN RUMAH / MUROJAAH', {
        bold: true,
        size: 12,
        color: '064E3B',
      }),
    ]}),
    new Paragraph({ spacing: { before: 0, after: 25 }, alignment: AlignmentType.CENTER, children: [
      txt(`${judulPeriode} · ${rentangLabel}`, { size: 9.5, color: '334155' }),
    ]}),
    new Paragraph({ spacing: { before: 0, after: 120 }, alignment: AlignmentType.CENTER, children: [
      txt(`Kelas: ${filterKelasLabel}  |  Jenis Kegiatan: ${filterAktivitasLabel}`, {
        size: 8.5,
        color: '475569',
      }),
    ]}),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            kpiCell('TOTAL SISWA', String(totalSiswa), 'F8FAFC', '0F172A'),
            kpiCell('SUDAH MENGIRIM', String(sudahKirim), 'ECFDF5', '065F46'),
            kpiCell('BELUM MENGIRIM', String(belumKirim), 'FEF2F2', 'B91C1C'),
            kpiCell('PARTISIPASI', `${persen}%`, 'FFFBEB', '92400E'),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { before: 120, after: 0 }, children: [] }),
    buildStyledDataTable({
      headers: ['No', 'Nama Siswa', 'NIS', 'Kelas', 'Guru Tahfidz', 'Wali Murid / HP', 'Keterangan'],
      colWidths: [6, 22, 10, 9, 17, 22, 14],
      aligns: ['center', 'left', 'center', 'center', 'left', 'left', 'left'],
      headerBg: '064E3B',
      rows: rows.map((r, i) => [
        String(i + 1),
        r.nama,
        r.nis || '-',
        r.nama_kelas || '-',
        r.nama_guru_tahfidz || '-',
        r.nama_wali
          ? `${r.nama_wali}${r.no_hp_wali ? ` (${r.no_hp_wali})` : ''}`
          : r.no_hp_wali || '-',
        r.catatan || 'Belum mengirim',
      ]),
      emptyText: 'Alhamdulillah, seluruh siswa telah mengirimkan laporan pada periode ini.',
      fontSize: 8.5,
    }),
    new Paragraph({ spacing: { before: 220, after: 0 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: BORDER_NONE,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            buildSignatureCell({
              line1: 'Mengetahui,',
              line2: 'Kepala Madrasah',
              image: ttdKepala,
              name: kepalaNama,
              nip: kepalaNip || undefined,
              widthPct: 50,
            }),
            buildSignatureCell({
              line1: `${kota}, ${formatTanggalIndonesia(getLocalIsoToday())}`,
              line2: 'Guru Tahfidz / Admin',
              image: null,
              name: namaPenandatangan || '( .................................... )',
              underlineName: Boolean(namaPenandatangan),
              widthPct: 50,
            }),
          ],
        }),
      ],
    }),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838, orientation: PageOrientation.PORTRAIT },
            margin: { top: 680, bottom: 680, left: 720, right: 720 },
          },
        },
        footers: {
          default: buildFooter(
            `SIKHA MI ${pengaturan.nama_instansi || 'MI Syuriyah Pebatan'} — Laporan Belum Mengirim (${rentangLabel})`
          ),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = (
    options.fileName ||
    `Laporan_Belum_Kirim_${safeFilePart(judulPeriode)}_${safeFilePart(filterKelasLabel)}_${safeFilePart(rentangLabel)}.docx`
  ).replace(/\.pdf$/i, '.docx');
  downloadBlob(blob, safeName);
}

