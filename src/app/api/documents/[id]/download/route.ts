import { buildRequestMetadata, handleApiError } from "@/lib/api-helpers";
import { authorizeDocumentDownload, requireAuthenticatedUser } from "@/lib/security";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;
    const { document, fileBytes } = await authorizeDocumentDownload(
      user,
      id,
      buildRequestMetadata(request)
    );

    const safeFilename = document.originalFilename.replace(/["\r\n]/g, "_");
    return new Response(new Uint8Array(fileBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
        "Content-Length": String(fileBytes.length),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        Pragma: "no-cache",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
