/**
 * Server-only: read the text out of an uploaded resume (PDF, DOCX or TXT).
 * The file stays in memory for this one request; nothing is written to disk or logged.
 */
import { extractText } from "unpdf";
import mammoth from "mammoth";
import { FriendlyError } from "./errors";

/** Vercel caps request bodies at 4.5 MB, so stay under it. */
export const MAX_RESUME_BYTES = 4 * 1024 * 1024;
/** Less text than this usually means a scanned (image-only) PDF. */
export const MIN_TEXT_CHARS = 200;

export type ResumeKind = "pdf" | "docx" | "txt";

export function resumeKind(file: File): ResumeKind | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (name.endsWith(".docx") || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (name.endsWith(".txt") || file.type === "text/plain") return "txt";
  return null;
}

/** PDF files start with "%PDF", DOCX files are zip archives starting with "PK". */
function looksLike(kind: ResumeKind, bytes: Uint8Array): boolean {
  const head = String.fromCharCode(...bytes.slice(0, 4));
  if (kind === "pdf") return head === "%PDF";
  if (kind === "docx") return head.startsWith("PK");
  return true;
}

export async function resumeText(kind: ResumeKind, bytes: Uint8Array): Promise<string> {
  if (!looksLike(kind, bytes)) {
    throw new FriendlyError(`That file doesn't look like a real ${kind.toUpperCase()}. Save your resume as PDF or DOCX and upload it again.`, 400);
  }
  try {
    let text: string;
    if (kind === "pdf") {
      // unpdf takes ownership of the buffer, so give it a copy (the caller may still need the bytes).
      text = (await extractText(bytes.slice(), { mergePages: true })).text;
    } else if (kind === "docx") {
      text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
    } else {
      text = new TextDecoder().decode(bytes);
    }
    return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  } catch (err) {
    console.warn(`[resume] could not read ${kind}:`, (err as Error)?.message);
    if (kind === "pdf") return ""; // let the caller try Gemini on the file itself
    throw new FriendlyError("We couldn't open that file. Save your resume as a PDF and upload it again.", 400);
  }
}
