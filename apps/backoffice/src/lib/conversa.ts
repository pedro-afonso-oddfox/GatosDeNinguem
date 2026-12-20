import { unzipSync } from "fflate";

/** A WhatsApp export as the phone gives it: the conversation's text, and the photos when "Incluir multimédia" was chosen. */
export type ChatFile = { text: string; photos: Map<string, File> };

const PHOTO = /\.(jpe?g|png|webp|heic|gif)$/i;
const photoType = (name: string) => (/\.png$/i.test(name) ? "image/png" : /\.webp$/i.test(name) ? "image/webp" : /\.heic$/i.test(name) ? "image/heic" : /\.gif$/i.test(name) ? "image/gif" : "image/jpeg");

function readBytes(file: Blob) {
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error("Não foi possível ler o ficheiro."));
    reader.readAsArrayBuffer(file);
  });
}

const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;

/** Reads the .txt, or the .zip with the .txt and photos inside (iPhone always sends a .zip). */
export async function readChatFile(file: Blob): Promise<ChatFile> {
  const bytes = await readBytes(file);
  if (!isZip(bytes)) return { text: new TextDecoder("utf-8").decode(bytes), photos: new Map() };
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new Error("Não foi possível abrir este ficheiro .zip. Exporte a conversa outra vez.");
  }
  const names = Object.keys(entries);
  const chat = names.find((n) => /(^|\/)_chat\.txt$/i.test(n)) ?? names.find((n) => /\.txt$/i.test(n));
  if (!chat) throw new Error("Este .zip não tem a conversa (.txt). Use «Exportar conversa» no WhatsApp.");
  const photos = new Map<string, File>();
  for (const n of names) {
    if (!PHOTO.test(n)) continue;
    const base = n.split("/").pop()!;
    photos.set(base, new File([entries[n]!], base, { type: photoType(base) }));
  }
  return { text: new TextDecoder("utf-8").decode(entries[chat]), photos };
}

/** Recognises a WhatsApp export among shared files. */
export const looksLikeChat = (f: { name: string; type: string }) => /\.(txt|zip)$/i.test(f.name) || f.type === "text/plain" || /zip/.test(f.type);
