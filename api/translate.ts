// Vercel Function: POST /api/translate. Set ANTHROPIC_API_KEY in the Vercel
// project's environment variables (optionally TRANSLATE_MODEL and ALLOWED_ORIGIN).
import { handleTranslate } from '../server/translate';

export async function POST(request: Request): Promise<Response> {
  return handleTranslate(request, process.env);
}
