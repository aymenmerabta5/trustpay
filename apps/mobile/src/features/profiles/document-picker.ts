import { File } from "expo-file-system";
import { mimeTypeForFileName } from "./model";

export interface PickedDocument {
  name: string;
  mimeType: string;
}

/**
 * Platform adapter around the system document picker. The API accepts the
 * document metadata without an uploaded storage object, so mobile can submit
 * a real picked file name even though storage upload is web-only.
 */
export async function pickKycDocument(): Promise<PickedDocument | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ["image/*", "application/pdf"] });
  if (picked.canceled) return null;
  const file = picked.result;
  return { name: file.name, mimeType: mimeTypeForFileName(file.name) };
}
