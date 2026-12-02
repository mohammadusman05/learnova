// ============================================================
// Reads the text of Word (.docx), PowerPoint (.pptx) and Excel (.xlsx) lecture files in the browser.
// These files are zip folders of XML files, so they must be unzipped first: the old code searched the
// zipped bytes directly and found no text. Uses the same small unzip as the pre/post test's Excel reader
// (testSet.js). Only the text is taken; nothing inside the file (macros, embedded objects) is ever run.
//   Word        → the document's paragraphs and tables, in order
//   PowerPoint  → each slide's text in show order, kept as pages, so citations name the slide ("p.6" = slide 6)
//   Excel       → every sheet, one line per row, cells joined with " | "
// Old binary formats (.doc, .ppt, .xls, before 2007) are not zip files and can't be read this way.
// ============================================================
import { unzip, xmlText } from './testSet.js';

/** old format → the format to save it as */
export const LEGACY_OFFICE = { doc: "docx", ppt: "pptx", xls: "xlsx" };

const tidy = (s) => s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

// paragraph-by-paragraph text of one XML part: textTag holds the words, paraEnd closes a paragraph
const paragraphs = (xml, textTag, paraEnd, tab, br) => {
  const re = new RegExp(`<${textTag}(?:\\s[^>]*)?>([\\s\\S]*?)</${textTag}>|<${tab}\\s*/>|<${br}\\b[^>]*>|</${paraEnd}>`, "g");   // a line break is <w:br/> in Word, <a:br>…</a:br> in PowerPoint
  let out = "";
  for (const m of String(xml || "").matchAll(re)) {
    if (m[1] !== undefined) out += xmlText(m[1]);
    else if (m[0].startsWith(`<${tab}`)) out += "\t";
    else if (m[0].startsWith(`<${br}`)) out += "\n";
    else out += "\n";
  }
  return tidy(out);
};

const openZip = async (buf, wanted, kind) => {
  try { return await unzip(buf, wanted); }
  catch (e) {
    if (/valid \.xlsx/.test(e.message)) throw new Error(`This ${kind} file could not be opened. It may be password-protected or damaged: save it as PDF and upload that.`);
    throw e;
  }
};

const readDocx = async (buf) => {
  const f = await openZip(buf, n => n === "word/document.xml", "Word");
  if (!f["word/document.xml"]) throw new Error("This does not look like a Word (.docx) file.");
  return { text: paragraphs(f["word/document.xml"], "w:t", "w:p", "w:tab", "w:br") };
};

const readPptx = async (buf) => {
  const f = await openZip(buf, n => n === "ppt/presentation.xml" || n === "ppt/_rels/presentation.xml.rels" || /^ppt\/slides\/slide\d+\.xml$/.test(n), "PowerPoint");
  const slideFiles = Object.keys(f).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  if (!slideFiles.length) throw new Error("No slides found in this PowerPoint (.pptx) file.");
  // show order: presentation.xml lists the slides in order by relationship id; the .rels file maps each id to a slide file
  const rels = {};
  for (const m of (f["ppt/_rels/presentation.xml.rels"] || "").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = (m[0].match(/\bId="([^"]+)"/) || [])[1], target = (m[0].match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && target) rels[id] = "ppt/" + target.replace(/^\/?ppt\//, "").replace(/^\.\//, "");
  }
  let order = [...(f["ppt/presentation.xml"] || "").matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)].map(m => rels[m[1]]).filter(n => n && f[n] !== undefined);
  if (!order.length) order = slideFiles.sort((a, z) => (+a.match(/(\d+)\.xml$/)[1]) - (+z.match(/(\d+)\.xml$/)[1]));
  const pages = order.map(n => paragraphs(f[n], "a:t", "a:p", "a:tab", "a:br"));
  return { text: pages.join("\n\n"), pages };
};

const readXlsx = async (buf) => {
  const f = await openZip(buf, n => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || n === "xl/_rels/workbook.xml.rels" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n), "Excel");
  const shared = [...(f["xl/sharedStrings.xml"] || "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xmlText([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join("")));
  const rels = {};
  for (const m of (f["xl/_rels/workbook.xml.rels"] || "").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = (m[0].match(/\bId="([^"]+)"/) || [])[1], target = (m[0].match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && target) rels[id] = "xl/" + target.replace(/^\/?xl\//, "");
  }
  let sheets = [...(f["xl/workbook.xml"] || "").matchAll(/<sheet\b[^>]*>/g)].map(m => ({ name: xmlText((m[0].match(/\bname="([^"]*)"/) || [])[1] || ""), file: rels[(m[0].match(/\br:id="([^"]+)"/) || [])[1]] })).filter(s => s.file && f[s.file] !== undefined);
  if (!sheets.length) sheets = Object.keys(f).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, z) => (+a.match(/(\d+)\.xml$/)[1]) - (+z.match(/(\d+)\.xml$/)[1])).map((file, i) => ({ name: `Sheet ${i + 1}`, file }));
  if (!sheets.length) throw new Error("No sheets found in this Excel (.xlsx) file.");
  const blocks = sheets.map(({ name, file }) => {
    const lines = [];
    for (const rm of f[file].matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = (cm[1].match(/\bt="(\w+)"/) || [])[1], inner = cm[2] || "";
        const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        const val = type === "s" ? shared[+v] ?? "" : type === "inlineStr" ? xmlText([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join("")) : v !== undefined ? xmlText(v) : "";
        if (String(val).trim()) cells.push(String(val).trim());
      }
      if (cells.length) lines.push(cells.join(" | "));
    }
    return lines.length ? `Sheet: ${name}\n${lines.join("\n")}` : "";
  }).filter(Boolean);
  return { text: blocks.join("\n\n") };
};

/** ArrayBuffer of a .docx / .pptx / .xlsx file → { text, pages? } (pages only for PowerPoint: one per slide) */
export const readOfficeText = async (buf, ext) => {
  if (ext === "docx") return readDocx(buf);
  if (ext === "pptx") return readPptx(buf);
  if (ext === "xlsx") return readXlsx(buf);
  throw new Error(`.${ext} files are not supported here.`);
};
