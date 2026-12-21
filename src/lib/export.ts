import { formatDateBR } from "../../shared/dates";
import type { MeetingRecord } from "../../shared/types";
import { wardName } from "../../shared/wards";

/** Monta CSV com separador ";" (padrão do Excel em português) e BOM UTF-8. */
export function toCSV(rows: (string | number | null)[][]): string {
  const esc = (v: string | number | null) => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false }) : v;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + rows.map((r) => r.map(esc).join(";")).join("\r\n");
}

export function meetingsCSV(records: MeetingRecord[]): string {
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date) || wardName(a.wardId).localeCompare(wardName(b.wardId)));
  return toCSV([
    ["Data", "Ala", "Contagem", "Por nome", "Batismos", "Observação"],
    ...sorted.map((r) => [formatDateBR(r.date), wardName(r.wardId), r.counted === false ? "" : r.attendance, r.nameCount ?? "", r.baptisms, r.notes]),
  ]);
}

type SaveFn = (r: { filename: string; data: Blob }) => Promise<unknown>;
type ClaudeHost = { use?: (n: string) => Promise<{ save: SaveFn } | null> };

/**
 * Entrega o arquivo ao usuário. Quando o app roda dentro de uma visualização que
 * bloqueia downloads diretos (ex.: pré-visualização no Claude), usa o salvamento da própria visualização.
 */
export async function download(filename: string, content: string | Blob, type = "text/csv;charset=utf-8") {
  const blob = typeof content === "string" ? new Blob([content], { type }) : content;
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (host?.use) {
    const dl = await host.use("downloads").catch(() => null);
    if (dl) {
      await dl.save({ filename, data: blob });
      return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface PdfSection {
  title: string;
  lines?: string[];
  table?: { head: string[]; body: (string | number)[][] };
}

/** Gera um PDF de verdade (jsPDF), com cabeçalho, textos e tabelas. */
export async function exportPDF(filename: string, title: string, subtitle: string, sections: PdfSection[]) {
  const [{ jsPDF }, autoTableMod] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = autoTableMod.default;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 107, 107);
  doc.rect(0, 0, W, 64, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(title, 40, 32);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(subtitle, 40, 50);
  let y = 90;
  for (const s of sections) {
    if (y > 740) {
      doc.addPage();
      y = 50;
    }
    doc.setTextColor(30, 42, 90);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(s.title, 40, y);
    y += 16;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(40, 40, 40);
    for (const line of s.lines ?? []) {
      const wrapped = doc.splitTextToSize(line, W - 80);
      if (y + wrapped.length * 13 > 800) {
        doc.addPage();
        y = 50;
      }
      doc.text(wrapped, 40, y);
      y += wrapped.length * 13 + 2;
    }
    if (s.table) {
      autoTable(doc, {
        startY: y + 4,
        head: [s.table.head],
        body: s.table.body.map((r) => r.map(String)),
        margin: { left: 40, right: 40 },
        styles: { fontSize: 9, cellPadding: 4 },
        headStyles: { fillColor: [15, 107, 107] },
        alternateRowStyles: { fillColor: [239, 250, 250] },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }
    y += 14;
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    doc.text(`Frequência · Estaca Pirituba · gerado em ${new Date().toLocaleString("pt-BR")} · página ${i} de ${pages}`, 40, 820);
  }
  await download(filename, doc.output("blob"));
}
