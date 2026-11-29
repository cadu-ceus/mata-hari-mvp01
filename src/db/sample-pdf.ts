/**
 * Builds a tiny one-page PDF (Helvetica, WinAnsi) so seeded appointment
 * documents can be opened in the prototype. Returns base64.
 */
export function samplePdf(title: string, lines: string[], footer: string) {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const ops: string[] = ["BT", "/F2 18 Tf", "60 770 Td", `(${esc(title)}) Tj`, "/F1 11 Tf", "0 -34 Td"];
  for (const l of lines) ops.push(`(${esc(l)}) Tj`, "0 -18 Td");
  ops.push("0 -40 Td", "/F1 8 Tf", `(${esc(footer)}) Tj`, "ET");
  // Signature lines.
  ops.push("60 200 m 260 200 l S", "330 200 m 530 200 l S", "BT /F1 9 Tf 60 186 Td (Signature of watcher) Tj 270 0 Td (Signature of appointing official) Tj ET");
  const content = ops.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1").toString("base64");
}
