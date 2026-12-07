import { parseResume } from "@/lib/gemini";
import { FriendlyError, toFriendlyMessage } from "@/lib/errors";
import { RULES, guard } from "@/lib/guard";
import { todayIST } from "@/lib/pipeline";
import { MAX_RESUME_BYTES, MIN_TEXT_CHARS, resumeKind, resumeText } from "@/lib/resume";

// Reading the file is quick; the AI call can wait out a short rate limit.
export const maxDuration = 60;

/**
 * POST multipart/form-data with a "resume" file (PDF, DOCX or TXT, max 4 MB).
 * Returns { profile: ResumeProfile }. The file is read in memory and never stored.
 */
export async function POST(request: Request) {
  const refused = guard(request, RULES.resume);
  if (refused) return refused;
  // Refuse oversized uploads before reading the body.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_RESUME_BYTES + 64 * 1024) {
    return Response.json({ error: "That file is over 4 MB. Upload a smaller PDF or a DOCX." }, { status: 413 });
  }

  let file: File;
  try {
    const form = await request.formData();
    const f = form.get("resume");
    if (!(f instanceof File) || f.size === 0) return Response.json({ error: "Choose a resume file to upload." }, { status: 400 });
    file = f;
  } catch {
    return Response.json({ error: "Upload a PDF, DOCX or TXT file under 4 MB." }, { status: 400 });
  }

  if (file.size > MAX_RESUME_BYTES) {
    return Response.json({ error: "That file is over 4 MB. Upload a smaller PDF or a DOCX." }, { status: 413 });
  }
  const kind = resumeKind(file);
  if (!kind) {
    return Response.json({ error: "Upload your resume as a PDF, DOCX or TXT file." }, { status: 415 });
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = await resumeText(kind, bytes);
    const today = todayIST();

    let profile;
    if (text.length >= MIN_TEXT_CHARS) {
      profile = await parseResume({ text }, today);
    } else if (kind === "pdf") {
      // Scanned resume with no text layer: let Gemini read the PDF itself.
      console.log(`[resume] ${text.length} chars of text, sending the PDF to Gemini`);
      profile = await parseResume({ file: { inlineData: { mimeType: "application/pdf", data: Buffer.from(bytes).toString("base64") } } }, today);
    } else {
      throw new FriendlyError("We couldn't find much text in that file. Add a few lines about yourself in the form instead.", 422);
    }

    if (!profile.skills.length && !profile.profile) {
      throw new FriendlyError("That file doesn't look like a resume. Upload your resume, or fill in the form yourself.", 422);
    }
    console.log(`[resume] parsed ${kind}: ${profile.skills.length} skills, ${profile.projects.length} projects, categories=${profile.categories.join(", ")}`);
    return Response.json({ profile });
  } catch (err) {
    const status = err instanceof FriendlyError && err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (!(err instanceof FriendlyError)) console.error("[resume] failed:", (err as Error)?.message);
    return Response.json({ error: toFriendlyMessage(err).replace("while searching", "while reading your resume") }, { status });
  }
}
