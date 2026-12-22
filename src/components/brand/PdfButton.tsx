import { useState } from "react";
import { FileDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import type { PdfTools } from "@/lib/pdf";

/** Downloads a PDF. Its library loads only when someone asks for one. */
export function PdfButton({ make, disabled = false }: { make: (tools: PdfTools) => Promise<{ save: () => void }>; disabled?: boolean }) {
  const { t, loc, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try { (await make({ t, loc, lang })).save(); } catch (e) { toast.error(`${t("pdfFailed")} ${e instanceof Error ? e.message : ""}`); }
    setBusy(false);
  }
  return <Button variant="outline" disabled={disabled || busy} onClick={() => void run()}><FileDown />{t("pdfDownload")}</Button>;
}
