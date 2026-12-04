import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Document, Packer, Paragraph, HeadingLevel, TextRun, Table, TableRow, TableCell, WidthType } from "docx";
import type { ApplicationPack } from "./drafter";

function wrap(text: string, font: { widthOfTextAtSize: (t: string, s: number) => number }, size: number, max: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) > max) {
        if (line) lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function packToPdf(pack: ApplicationPack): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const margin = 56;
  const width = 595;
  const height = 842;
  const contentWidth = width - margin * 2;
  let page = doc.addPage([width, height]);
  let y = height - margin;

  const ensure = (need: number) => {
    if (y - need < margin) {
      page = doc.addPage([width, height]);
      y = height - margin;
    }
  };
  const line = (text: string, size = 11, f = font, color = rgb(0.1, 0.1, 0.12), gap = 4) => {
    for (const l of wrap(text, f, size, contentWidth)) {
      ensure(size + gap);
      page.drawText(l, { x: margin, y: y - size, size, font: f, color });
      y -= size + gap;
    }
  };

  line("Application plan - write your statement from it", 9, font, rgb(0.4, 0.4, 0.45), 6);
  line(pack.opportunity.title, 20, bold, rgb(0.05, 0.1, 0.25), 8);
  line(`${pack.opportunity.org}${pack.opportunity.deadline ? ` | Deadline ${pack.opportunity.deadline}` : " | Deadline not announced: check the official page"}`, 10, font, rgb(0.35, 0.35, 0.4), 14);

  line("Applicant", 13, bold, rgb(0.05, 0.1, 0.25), 6);
  const a = pack.applicant;
  line(`Name: ${a.name}`);
  line(`Degree: ${a.level} in ${a.field} | CGPA ${a.cgpa}`);
  line(`Location: ${a.city}, ${a.country}`, 11, font, undefined, 12);

  line("Statement plan", 13, bold, rgb(0.05, 0.1, 0.25), 6);
  for (const para of pack.statement.split("\n")) {
    if (para.trim() === "") {
      y -= 6;
    } else {
      line(para, 11, font, undefined, 5);
    }
  }
  y -= 10;

  line("Documents", 13, bold, rgb(0.05, 0.1, 0.25), 6);
  for (const d of pack.documents) {
    line(`${d.status === "ready" ? "[x]" : "[ ]"} ${d.name}${d.status === "ready" ? "" : "  (upload needed)"}`);
  }
  y -= 8;

  line("Before you submit", 13, bold, rgb(0.05, 0.1, 0.25), 6);
  for (const c of pack.checklist) line(`- ${c}`);

  const pages = doc.getPages();
  pages.forEach((p, i) =>
    p.drawText(`Page ${i + 1} of ${pages.length} - generated ${pack.generatedAt.slice(0, 10)} - review before submitting`, {
      x: margin,
      y: 28,
      size: 8,
      font,
      color: rgb(0.5, 0.5, 0.55),
    }),
  );
  return doc.save();
}

export async function packToDocx(pack: ApplicationPack): Promise<Buffer> {
  const a = pack.applicant;
  const para = (text: string) => new Paragraph({ children: [new TextRun({ text, size: 22 })], spacing: { after: 120 } });
  const heading = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 } });
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: pack.opportunity.title, heading: HeadingLevel.HEADING_1 }),
          para(`${pack.opportunity.org}${pack.opportunity.deadline ? ` | Deadline ${pack.opportunity.deadline}` : " | Deadline not announced: check the official page"}`),
          heading("Applicant"),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              ["Name", a.name],
              ["Degree", `${a.level} in ${a.field}`],
              ["CGPA", a.cgpa],
              ["Location", `${a.city}, ${a.country}`],
            ].map(
              ([k, v]) =>
                new TableRow({
                  children: [
                    new TableCell({ width: { size: 30, type: WidthType.PERCENTAGE }, children: [para(k)] }),
                    new TableCell({ width: { size: 70, type: WidthType.PERCENTAGE }, children: [para(v)] }),
                  ],
                }),
            ),
          }),
          heading("Statement plan"),
          ...pack.statement.split("\n").map((l) => para(l)),
          heading("Documents"),
          ...pack.documents.map((d) => para(`${d.status === "ready" ? "[x]" : "[ ]"} ${d.name}${d.status === "ready" ? "" : " (upload needed)"}`)),
          heading("Before you submit"),
          ...pack.checklist.map((c) => para(`- ${c}`)),
        ],
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}
