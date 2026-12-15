import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

export type StatementExportOutcome =
  | { kind: "shared"; fileName: string }
  | { kind: "copied"; fileName: string };

/**
 * Adapter around the platform's file/share services. Native opens the share
 * sheet with a real CSV file; the web build keeps the content usable by
 * copying it to the clipboard (navigator.share cannot share file URIs).
 */
export async function shareStatementCsv(
  content: string,
  fileName: string,
  dialogTitle: string,
): Promise<StatementExportOutcome> {
  if (Platform.OS !== "web" && (await Sharing.isAvailableAsync())) {
    // Loaded lazily so the web bundle never touches the native file-system module.
    const { File, Paths } = await import("expo-file-system");
    const file = new File(Paths.cache, fileName);
    if (file.exists) file.delete();
    file.create();
    file.write(content);
    await Sharing.shareAsync(file.uri, {
      mimeType: "text/csv",
      UTI: "public.comma-separated-values-text",
      dialogTitle,
    });
    return { kind: "shared", fileName };
  }
  await Clipboard.setStringAsync(content);
  return { kind: "copied", fileName };
}
