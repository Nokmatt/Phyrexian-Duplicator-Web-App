import type { PdfJob } from "../app/pdf-store.ts";
import { useTexts } from "../i18n/language.ts";
import { LoadingBar } from "./LoadingBar.tsx";

/** Où en est le PDF, sur la page du deck comme dans les autres onglets. */
export function PdfProgress({ job }: { job: Extract<PdfJob, { state: "running" }> }) {
  const texts = useTexts().export;
  const { done, total, name, since } = job;
  const step = done === total ? texts.assembling : name;
  return (
    <LoadingBar
      detail={[texts.progress(done, total), ...(step ? [step] : [])].join(" · ")}
      label={texts.running}
      since={since}
      value={total > 0 ? done / total : 0}
    />
  );
}
