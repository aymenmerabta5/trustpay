# @repo/pdf

Server-side PDF generation via `@react-pdf/renderer` + `qrcode` + `dejavu-fonts-ttf`.

## Templates

- `InvoiceTemplate` — A4 portrait, items table, totals, notes
- `CertificateTemplate` — A4 landscape, border styles, QR verification
- `AgreementTemplate` — A4 landscape, multi-party, signatures

## Borders

`classic | formal | minimal | modern | ornate | premium` in `src/borders/`

## Usage (server)

```ts
import {
  generateQRCodeDataUrl,
  generateVerificationCode,
  InvoiceTemplate,
  renderPdfToBuffer,
} from "@repo/pdf";
import { createElement } from "react";

const code = generateVerificationCode();
const qr = await generateQRCodeDataUrl(`https://example.com/verify/${code}`);
const buffer = await renderPdfToBuffer(
  createElement(InvoiceTemplate, {
    data: { ...exampleInvoiceData, verificationCode: code, qrCodeDataUrl: qr },
  }),
);
// buffer is Node Buffer — persist to S3 or return base64
```

## Server rendering

Call `renderPdfToBuffer` only from server code. It admits at most two calls,
serializes font setup and rendering, and reloads local font faces for each
document so Arabic shaping state cannot leak between requests. A full renderer
returns `PdfRenderBusyError`; callers can map it to a retryable response.

Templates, fonts, QR helpers, and browser download utilities are exported from
the package root, so payment and document features can use them directly
without a generic PDF endpoint.
