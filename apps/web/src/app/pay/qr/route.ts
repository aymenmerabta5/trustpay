import { NextResponse } from "next/server";
import { createContext } from "@repo/api";
import { generateQRCodeDataUrl } from "@repo/pdf";

const TOKEN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;

/**
 * Authenticated QR image for a payment-link token. The QR payload is the
 * public `/pay/<token>` URL on this origin; the token itself is validated
 * server-side by the checkout link procedures when the payer opens it.
 */
export async function GET(req: Request): Promise<NextResponse> {
  try {
    const context = await createContext(req.headers);
    if (!context.user?.id || context.user.banned === true) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = new URL(req.url).searchParams.get("token")?.trim() ?? "";
  if (!token || token.length > 200 || !TOKEN_PATTERN.test(token)) {
    return NextResponse.json({ error: "Invalid payment token" }, { status: 400 });
  }
  const origin = new URL(req.url).origin;
  const payload = `${origin}/pay/${token}`;
  const dataUrl = await generateQRCodeDataUrl(payload);
  return NextResponse.json(
    { dataUrl, payload, token },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
