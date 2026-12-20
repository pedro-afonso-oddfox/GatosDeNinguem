import { inflateSync, unzipSync } from "fflate";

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
const u16 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u32 = (b: Uint8Array, i: number) => (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16)) + b[i + 3]! * 0x1000000;
const u64 = (b: Uint8Array, i: number) => u32(b, i) + u32(b, i + 4) * 0x100000000;

type Entry = { name: string; method: number; size: number; offset: number };

const TOO_BIG = "Não foi possível abrir este ficheiro .zip. Exporte a conversa outra vez ou, se for muito grande, escolha «Sem multimédia».";

/**
 * Lists a zip's files from its central directory, reading only the end of the file. An export with photos and
 * videos of a busy group can be hundreds of megabytes (or more): it is never read whole into memory.
 */
async function zipEntries(file: Blob): Promise<Entry[]> {
  const tailSize = Math.min(file.size, 65_557);
  const tailStart = file.size - tailSize;
  const tail = await readBytes(file.slice(tailStart));
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error(TOO_BIG);
  let dirSize = u32(tail, eocd + 12);
  let dirOffset = u32(tail, eocd + 16);
  let dirEnd = tailStart + eocd;
  // ZIP64 (very big exports): the real numbers are in the ZIP64 record, when there is one.
  const loc = eocd - 20;
  if (loc >= 0 && u32(tail, loc) === 0x07064b50) {
    const at = u64(tail, loc + 8);
    const rec = await readBytes(file.slice(at, at + 56));
    if (u32(rec, 0) === 0x06064b50) { dirSize = u64(rec, 40); dirOffset = u64(rec, 48); dirEnd = at; }
  }
  // Some phones write the number of files, the index's size and its position cut to what fits in the old zip
  // format (the iPhone's WhatsApp does, with thousands of photos). The index always ends where the end record
  // starts, so its real start is found from there, and the count is not trusted at all.
  const isDir = async (at: number) => at >= 0 && at < dirEnd && u32(await readBytes(file.slice(at, at + 4)), 0) === 0x02014b50;
  const candidates = [dirOffset, dirEnd - dirSize];
  for (let k = 1; k <= 4; k++) candidates.push(dirOffset + k * 0x100000000, dirEnd - dirSize - k * 0x100000000);
  let dirStart = -1;
  for (const c of candidates) if (await isDir(c)) { dirStart = c; break; }
  if (dirStart < 0) throw new Error(TOO_BIG);
  const dir = await readBytes(file.slice(dirStart, dirEnd));
  const out: Entry[] = [];
  const decoder = new TextDecoder("utf-8");
  for (let p = 0; p + 46 <= dir.length && u32(dir, p) === 0x02014b50;) {
    const method = u16(dir, p + 10);
    let size = u32(dir, p + 20);
    const nameLen = u16(dir, p + 28), extraLen = u16(dir, p + 30), commentLen = u16(dir, p + 32);
    let offset = u32(dir, p + 42);
    const name = decoder.decode(dir.subarray(p + 46, p + 46 + nameLen));
    // ZIP64 extra field with the real size and offset.
    for (let e = p + 46 + nameLen; e + 4 <= p + 46 + nameLen + extraLen;) {
      const id = u16(dir, e), len = u16(dir, e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (u32(dir, p + 24) === 0xffffffff) q += 8;
        if (size === 0xffffffff) { size = u64(dir, q); q += 8; }
        if (offset === 0xffffffff) offset = u64(dir, q);
      }
      e += 4 + len;
    }
    out.push({ name, method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/**
 * Plan B: walks the zip from the start, one local file header after the other, until it finds the conversation.
 * Works when the index at the end cannot be read; stops at a file whose size is only written after its data.
 */
async function scanForChat(file: Blob, limit = 2000): Promise<Entry | undefined> {
  const decoder = new TextDecoder("utf-8");
  let offset = 0;
  for (let n = 0; n < limit && offset + 30 <= file.size; n++) {
    const head = await readBytes(file.slice(offset, offset + 30));
    if (u32(head, 0) !== 0x04034b50) return undefined;
    const flags = u16(head, 6), method = u16(head, 8);
    let size = u32(head, 18);
    const nameLen = u16(head, 26), extraLen = u16(head, 28);
    const meta = await readBytes(file.slice(offset + 30, offset + 30 + nameLen + extraLen));
    const name = decoder.decode(meta.subarray(0, nameLen));
    for (let e = nameLen; e + 4 <= meta.length;) {
      const id = u16(meta, e), len = u16(meta, e + 2);
      if (id === 0x0001 && size === 0xffffffff && len >= 16) size = u64(meta, e + 12);
      e += 4 + len;
    }
    if (/\.txt$/i.test(name) && !name.split("/").pop()!.startsWith("._")) return { name, method, size, offset };
    if (flags & 0x08 && size === 0) return undefined;
    offset += 30 + nameLen + extraLen + size;
  }
  return undefined;
}

/**
 * Plan C: looks for the conversation's own header anywhere in the file, a piece at a time. Used when neither the
 * index nor the walk from the start found it (an iPhone export with thousands of photos and videos can have an
 * index that leaves the conversation out, and entries whose size is only written after their data).
 */
async function searchForChat(file: Blob, chunk = 16 * 1024 * 1024): Promise<Entry | undefined> {
  const decoder = new TextDecoder("utf-8");
  let fallback: Entry | undefined;
  // From the end backwards: in the big iPhone exports the conversation comes after the photos and videos.
  const last = Math.max(0, Math.floor((file.size - 1) / chunk) * chunk);
  for (let base = last; base >= 0; base -= chunk) {
    const bytes = await readBytes(file.slice(base, Math.min(file.size, base + chunk + 4096)));
    const end = Math.min(bytes.length - 30, chunk);
    for (let i = bytes.indexOf(0x50); i >= 0 && i < end; i = bytes.indexOf(0x50, i + 1)) {
      if (bytes[i + 1] !== 0x4b || bytes[i + 2] !== 3 || bytes[i + 3] !== 4) continue;
      const nameLen = u16(bytes, i + 26), extraLen = u16(bytes, i + 28);
      if (nameLen === 0 || nameLen > 1024 || i + 30 + nameLen > bytes.length) continue;
      const name = decoder.decode(bytes.subarray(i + 30, i + 30 + nameLen));
      const own = name.split("/").pop()!;
      if (!/\.txt$/i.test(own) || own.startsWith("._")) continue;
      const method = u16(bytes, i + 8);
      if (method !== 0 && method !== 8) continue;
      let size = u32(bytes, i + 18);
      for (let e = i + 30 + nameLen; e + 4 <= i + 30 + nameLen + extraLen && e + 4 <= bytes.length;) {
        const id = u16(bytes, e), len = u16(bytes, e + 2);
        if (id === 0x0001 && size === 0xffffffff && len >= 16) size = u64(bytes, e + 12);
        e += 4 + len;
      }
      const start = base + i + 30 + nameLen + extraLen;
      if (size === 0 || size === 0xffffffff) size = await sizeUntilDescriptor(file, start, method);
      const entry = { name, method, size, offset: base + i };
      if (/^_chat\.txt$/i.test(own)) return entry;
      fallback ??= entry;
    }
  }
  return fallback;
}

/** Size of an entry whose size is only written after its data (in a "PK 7 8" record). */
async function sizeUntilDescriptor(file: Blob, start: number, method: number): Promise<number> {
  const window = await readBytes(file.slice(start, Math.min(file.size, start + 256 * 1024 * 1024)));
  for (let i = window.indexOf(0x50); i >= 0; i = window.indexOf(0x50, i + 1)) {
    if (window[i + 1] === 0x4b && ((window[i + 2] === 7 && window[i + 3] === 8) || (window[i + 2] === 3 && window[i + 3] === 4) || (window[i + 2] === 1 && window[i + 3] === 2))) return i;
  }
  // Compressed data knows where it ends: the rest of the window is enough.
  return method === 8 ? window.length : 0;
}

/** One file's bytes, as a slice of the zip (no copy) when it is stored, or inflated when compressed. */
async function entryBlob(file: Blob, e: Entry, type: string): Promise<Blob> {
  // A file past the first 4 GB may have its position cut to 32 bits, like the index's.
  let at = e.offset, head = await readBytes(file.slice(at, at + 30));
  for (let k = 1; u32(head, 0) !== 0x04034b50 && k <= 4 && e.offset + k * 0x100000000 < file.size; k++) {
    at = e.offset + k * 0x100000000;
    head = await readBytes(file.slice(at, at + 30));
  }
  if (u32(head, 0) !== 0x04034b50) throw new Error(TOO_BIG);
  const start = at + 30 + u16(head, 26) + u16(head, 28);
  const raw = file.slice(start, start + e.size);
  if (e.method === 0) return raw.slice(0, raw.size, type);
  if (e.method === 8) return new Blob([inflateSync(await readBytes(raw))], { type });
  throw new Error(TOO_BIG);
}

/** Reads the .txt, or the .zip with the .txt and photos inside (iPhone always sends a .zip). Videos and audio are skipped. */
export async function readChatFile(file: Blob, options: {
  /** Which photos are worth opening, once the conversation is read (e.g. only those of new messages). Default: all, up to 300. */
  photosWanted?: (text: string) => Set<string> | undefined;
} = {}): Promise<ChatFile> {
  const start = await readBytes(file.slice(0, 4));
  if (!isZip(start)) return { text: new TextDecoder("utf-8").decode(await readBytes(file)), photos: new Map() };
  let entries: Entry[] = [];
  try {
    entries = await zipEntries(file);
  } catch {
    // The index could not be read: the plan B below still looks for the conversation.
  }
  const files = entries.filter((e) => !e.name.endsWith("/"));
  // macOS adds "._name" copies with no content; they are not the conversation.
  const isChat = (e: Entry) => !e.name.split("/").pop()!.startsWith("._");
  let chat = files.find((e) => /(^|\/)_chat\.txt$/i.test(e.name) && isChat(e)) ?? files.find((e) => /\.txt$/i.test(e.name) && isChat(e));
  if (!chat) chat = await scanForChat(file).catch(() => undefined);
  const readText = async (e: Entry | undefined) => {
    if (!e) return undefined;
    try {
      return new TextDecoder("utf-8").decode(await readBytes(await entryBlob(file, e, "text/plain")));
    } catch {
      return undefined;
    }
  };
  let text = await readText(chat);
  if (text === undefined) text = await readText(await searchForChat(file).catch(() => undefined));
  // Last resort for files that are not too big: open the whole zip at once, as before.
  if (text === undefined && file.size <= 150_000_000) {
    try {
      const all = unzipSync(await readBytes(file), { filter: (f) => /\.txt$/i.test(f.name) && !f.name.split("/").pop()!.startsWith("._") });
      const name = Object.keys(all).find((n) => /(^|\/)_chat\.txt$/i.test(n)) ?? Object.keys(all)[0];
      if (name) text = new TextDecoder("utf-8").decode(all[name]);
    } catch {
      // Falls through to the message below.
    }
  }
  if (text === undefined) {
    const names = files.map((e) => e.name.split("/").pop()!).filter(Boolean);
    const seen = names.length ? ` Dentro do ficheiro encontrámos: ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` e mais ${names.length - 5}` : ""}.` : "";
    const mb = Math.round(file.size / 1_000_000);
    throw new Error(`Este .zip (${mb} MB) não tem a conversa (.txt).${seen} Use «Exportar conversa» no WhatsApp, de preferência «Sem multimédia».`);
  }
  const photos = new Map<string, File>();
  const wanted = options.photosWanted?.(text);
  for (const e of files) {
    if (!PHOTO.test(e.name)) continue;
    const base = e.name.split("/").pop()!;
    // A big group has thousands of photos: only the ones the new messages need are opened.
    if (wanted ? !wanted.has(base) : photos.size >= 300) continue;
    // Photos stay inside the zip until they are shown or sent; a compressed one is opened only if small.
    if (e.method !== 0 && e.size > 15_000_000) continue;
    try {
      photos.set(base, new File([await entryBlob(file, e, photoType(base))], base, { type: photoType(base) }));
    } catch {
      // A photo that cannot be read is simply left out.
    }
  }
  return { text, photos };
}

/** Recognises a WhatsApp export among shared files. */
export const looksLikeChat = (f: { name: string; type: string }) => /\.(txt|zip)$/i.test(f.name) || f.type === "text/plain" || /zip/.test(f.type);
