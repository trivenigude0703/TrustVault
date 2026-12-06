import { buildRequestMetadata, handleApiError } from "@/lib/api-helpers";
import { authorizeDocumentView, requireAuthenticatedUser } from "@/lib/security";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;
    const { document, fileBytes } = await authorizeDocumentView(
      user,
      id,
      buildRequestMetadata(request)
    );

    const safeContentType =
      document.mimeType === "text/plain"
        ? "text/plain; charset=utf-8"
        : document.mimeType;

    return new Response(new Uint8Array(fileBytes), {
      status: 200,
      headers: {
        "Content-Type": safeContentType,
        "Content-Disposition": `inline; filename="${document.originalFilename.replace(/"/g, "")}"`,
        "Content-Length": String(fileBytes.length),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        Pragma: "no-cache",
        "Content-Security-Policy": "default-src 'none'; script-src 'none'; object-src 'self'; frame-ancestors 'self'",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
