import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { BadRequestException, Body, Controller, Get, Inject, NotFoundException, Param, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { AdminGuard, Voluntarios } from "../common/admin.guard";
import { API_OPTIONS, type ApiOptions } from "../common/options";
import { parseBody } from "../common/validation";
import { diskPhotoStore, type PhotoStore } from "./photo-store";
import { isPhotoWidth, readSized } from "./photo-sizes";

/** Photos arrive already resized by the back office, so a few megabytes is plenty. */
export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
export const photoTypes = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
const contentTypes: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

const uploadSchema = z.object({
  type: z.enum(Object.keys(photoTypes) as [keyof typeof photoTypes, ...(keyof typeof photoTypes)[]], { message: "Use uma fotografia JPG, PNG ou WebP." }),
  /** The file contents, base64-encoded (no data: prefix). */
  data: z.string().min(1),
});

/** Photo uploads for cats and page galleries, stored on disk or in the database and served back publicly. */
@Controller("uploads")
export class UploadsController {
  private readonly store: PhotoStore;
  constructor(@Inject(API_OPTIONS) private readonly options: ApiOptions) {
    this.store = photoStoreFor(options);
  }

  @Post()
  @Voluntarios()
  @UseGuards(AdminGuard)
  async upload(@Body() body: unknown, @Req() req: FastifyRequest) {
    return storeUpload(this.store, body, this.options.publicUrl ?? `${req.protocol}://${req.headers.host}`);
  }

  /** The photo, or with `?w=480|960|1600` a lighter WebP copy of it that wide (see photo-sizes.ts). */
  @Get(":name")
  async serve(@Param("name") name: string, @Query("w") w: string | undefined, @Res() res: FastifyReply) {
    const match = /^[0-9a-f-]{36}\.(jpg|png|webp)$/.exec(name);
    if (!match) throw new NotFoundException();
    const width = w === undefined ? undefined : Number(w);
    if (width !== undefined && !isPhotoWidth(width)) throw new NotFoundException();
    const file = width ? await readSized(this.store, name, width) : await this.store.read(name);
    if (!file) throw new NotFoundException();
    const type = width && isWebp(file) ? "image/webp" : contentTypes[match[1]!]!;
    return res.header("content-type", type).header("cache-control", "public, max-age=31536000, immutable").send(file);
  }
}

export function photoStoreFor(options: ApiOptions): PhotoStore {
  return options.photoStore ?? diskPhotoStore(options.uploadDir ?? join(process.cwd(), "uploads"));
}

/** Checks and stores one photo; returns its public address. */
export async function storeUpload(store: PhotoStore, body: unknown, base: string) {
  const { type, data } = parseBody(uploadSchema, body);
  return storePhotoBytes(store, type, Buffer.from(data, "base64"), base);
}

/** Checks and stores a photo's bytes (an upload, or a photo copied from Instagram); returns its public address. */
export async function storePhotoBytes(store: PhotoStore, type: keyof typeof photoTypes, bytes: Buffer, base: string) {
  if (bytes.length === 0) throw new BadRequestException("A fotografia está vazia.");
  if (bytes.length > MAX_UPLOAD_BYTES) throw new BadRequestException("A fotografia é demasiado grande (máximo 6 MB).");
  if (!looksLike(type, bytes)) throw new BadRequestException("O ficheiro não parece ser uma fotografia.");
  const name = `${randomUUID()}.${photoTypes[type]}`;
  await store.save(name, type, await withoutMetadata(type, bytes));
  return { url: `${base}/uploads/${name}` };
}

/** Only photos stored here may be attached to a comment. */
export const uploadedPhotoPattern = /\/uploads\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

const isWebp = (b: Buffer) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP";

/** Checks the first bytes, so a renamed text file is not stored as a photo. */
function looksLike(type: keyof typeof photoTypes, b: Buffer) {
  if (type === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8;
  if (type === "image/png") return b.subarray(0, 4).toString("hex") === "89504e47";
  return b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP";
}

/**
 * Photos from phones carry where and when they were taken (GPS in EXIF), the phone's model and sometimes the owner's
 * name. None of it belongs on a public site, so a photo that has any is saved again without it, upright.
 * Photos without such data are kept exactly as sent.
 */
export async function withoutMetadata(type: keyof typeof photoTypes, bytes: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    return bytes; // not readable as an image: nothing that a browser would show either
  }
  if (!meta.exif && !meta.xmp && !meta.iptc) return bytes;
  const image = sharp(bytes, { limitInputPixels: 40_000_000 }).rotate().keepIccProfile();
  if (type === "image/png") return image.png().toBuffer();
  if (type === "image/webp") return image.webp({ quality: 90 }).toBuffer();
  return image.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

/** Marks the one-off clean-up of photos stored before their metadata was removed on upload (December 2026). */
const CLEANED_MARKER = "limpeza-metadados-2026-12.txt";

/**
 * Photos uploaded before December 2026 may still carry GPS and phone details. Goes through them once, in place:
 * same name and address, so every page that shows them keeps working. Resized copies never had any.
 * Returns how many photos were cleaned; does nothing on later starts.
 */
export async function cleanStoredPhotos(store: PhotoStore): Promise<{ cleaned: number; checked: number } | undefined> {
  if (await store.read(CLEANED_MARKER)) return undefined;
  let cleaned = 0;
  let checked = 0;
  for (const name of await store.list()) {
    const match = /^[0-9a-f-]{36}\.(jpg|png|webp)$/.exec(name);
    if (!match) continue;
    const bytes = await store.read(name);
    if (!bytes) continue;
    checked++;
    const type = contentTypes[match[1]!] as keyof typeof photoTypes;
    const clean = await withoutMetadata(type, bytes).catch(() => bytes);
    if (clean !== bytes) {
      await store.replace(name, type, clean);
      cleaned++;
    }
  }
  await store.replace(CLEANED_MARKER, "text/plain", Buffer.from(`Fotos verificadas: ${checked}; limpas: ${cleaned}; ${new Date().toISOString()}\n`));
  return { cleaned, checked };
}
