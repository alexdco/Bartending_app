// Public sink for CSP violation reports (spec 0085 AC-11). Always answers 204
// with no body; never echoes input or touches the database. Kept reports go
// to the Vercel logs as one JSON line each.
import { CSP_REPORT_MAX_BYTES, isAcceptedContentType, parseCspReport } from "@/security/csp-report";

function noContent(): Response {
  return new Response(null, { status: 204 });
}

export async function POST(request: Request): Promise<Response> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (declaredLength > CSP_REPORT_MAX_BYTES) return noContent();
  if (!isAcceptedContentType(request.headers.get("content-type"))) return noContent();

  let body: string;
  try {
    body = await request.text();
  } catch {
    return noContent();
  }
  // The header can be missing or wrong, so check what actually arrived.
  if (new TextEncoder().encode(body).byteLength > CSP_REPORT_MAX_BYTES) return noContent();

  const log = parseCspReport(body);
  if (log !== null) {
    console.warn(JSON.stringify(log));
  }
  return noContent();
}
