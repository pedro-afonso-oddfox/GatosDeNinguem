import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { alertShareText, type CareAlert } from "@gn/domain";
import { Button } from "@gn/ui";
import { useApi } from "./api";
import { photoSrc } from "./photos";

/**
 * Shares a gatil alert in the WhatsApp groups: the phone's own share sheet with the cat's photo and the message
 * (the person picks the volunteers' group and the usual group), or WhatsApp with the message where files cannot be shared.
 * WhatsApp on some iPhones drops the text when a photo goes with it, so the text is also copied, ready to paste.
 */
export async function shareAlert(input: { text: string; photoUrl?: string; catName: string }): Promise<"partilhado" | "cancelado" | "whatsapp"> {
  await navigator.clipboard?.writeText(input.text).catch(() => undefined);
  if (typeof navigator.share === "function") {
    let files: File[] = [];
    if (input.photoUrl) {
      try {
        const blob = await (await fetch(input.photoUrl)).blob();
        const file = new File([blob], `${input.catName}.${blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg"}`, { type: blob.type || "image/jpeg" });
        if (navigator.canShare?.({ files: [file] })) files = [file];
      } catch { /* share without the photo */ }
    }
    try {
      await navigator.share(files.length ? { text: input.text, files } : { text: input.text });
      return "partilhado";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelado";
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(input.text)}`, "_blank", "noopener");
  return "whatsapp";
}

/** The button under an alert. Knows where the cat is and its photo from the gatil list. */
export function ShareAlertButton({ alert }: { alert: CareAlert }) {
  const api = useApi();
  const shelter = useQuery({ queryKey: ["shelter"], queryFn: () => api.shelter() });
  const [done, setDone] = useState<string>();
  const row = shelter.data?.find((r) => r.cat.id === alert.catId);
  async function share() {
    const link = `${window.location.origin}/cuidados/${encodeURIComponent(alert.catId)}`;
    const r = await shareAlert({ text: alertShareText(alert, row?.care?.location, link), photoUrl: row?.cat.photo?.url ? photoSrc(row.cat.photo.url) : undefined, catName: alert.catName });
    setDone(r === "cancelado" ? undefined : "Partilhado. O texto também ficou copiado, se precisar de o colar.");
  }
  return (
    <div className="gn-stack gn-stack--s">
      <div><Button variant="secondary" onClick={() => void share()}>Partilhar no WhatsApp</Button></div>
      {done ? <p className="small muted" role="status">{done}</p> : null}
    </div>
  );
}
