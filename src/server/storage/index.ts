import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { AppError } from "../errors";

/**
 * Lưu ảnh người dùng tải lên. Driver `local` ghi vào ./uploads (CHỈ dùng cho dev/self-host có đĩa bền).
 * Production trên Vercel PHẢI dùng object storage (S3/Supabase Storage/Vercel Blob): filesystem ở đó là tạm thời
 * và sẽ mất khi redeploy — nên ở đó driver local từ chối ghi thay vì âm thầm làm mất ảnh.
 *
 * Bảo mật: không tin MIME/đuôi file do client gửi; đọc "magic bytes"; sinh tên ngẫu nhiên; KHÔNG nhận SVG
 * (SVG có thể chứa script → XSS khi được mở trực tiếp).
 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export type UploadScope = "venues" | "courts" | "reviews" | "avatars";

const EXT_TO_MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

export function sniffImage(buf: Uint8Array): "jpg" | "png" | "webp" | "gif" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return "png";
  if (buf.length >= 12 && String.fromCharCode(...buf.slice(0, 4)) === "RIFF" && String.fromCharCode(...buf.slice(8, 12)) === "WEBP") return "webp";
  if (buf.length >= 6 && ["GIF87a", "GIF89a"].includes(String.fromCharCode(...buf.slice(0, 6)))) return "gif";
  return null;
}

export const uploadDir = () => path.resolve(process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"));

function assertDriver() {
  const driver = process.env.STORAGE_DRIVER ?? "local";
  if (driver !== "local") throw new AppError("POLICY", `Driver lưu trữ "${driver}" chưa được hiện thực trong bản này. Hãy dùng STORAGE_DRIVER=local hoặc bổ sung driver (xem README).`);
  if (process.env.NODE_ENV === "production" && process.env.VERCEL) {
    throw new AppError("POLICY", "Chưa cấu hình object storage cho môi trường Vercel nên chưa thể tải ảnh lên (filesystem tạm thời sẽ làm mất ảnh). Xem README mục Lưu trữ ảnh.");
  }
}

export async function saveImage(file: File, scope: UploadScope): Promise<{ url: string; key: string }> {
  assertDriver();
  if (!(file instanceof File) || file.size === 0) throw new AppError("VALIDATION", "Vui lòng chọn một ảnh.");
  if (file.size > MAX_IMAGE_BYTES) throw new AppError("VALIDATION", `Ảnh quá lớn (tối đa ${MAX_IMAGE_BYTES / 1024 / 1024}MB).`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniffImage(bytes);
  if (!ext) throw new AppError("VALIDATION", "Chỉ chấp nhận ảnh JPG, PNG, WebP hoặc GIF.");
  const year = new Date().getUTCFullYear();
  const key = `${scope}/${year}/${randomBytes(12).toString("hex")}.${ext}`;
  const full = path.join(uploadDir(), key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes, { flag: "wx" });
  return { url: `/uploads/${key}`, key };
}

export async function deleteImage(url: string): Promise<void> {
  if (!url.startsWith("/uploads/")) return; // ảnh seed/ngoài: không xóa
  const key = url.slice("/uploads/".length);
  const full = path.resolve(uploadDir(), key);
  if (!full.startsWith(uploadDir() + path.sep)) return;
  await unlink(full).catch(() => undefined);
}

/** Đọc file để phục vụ qua route; trả null nếu không hợp lệ (chống path traversal). */
export async function readUpload(segments: string[]): Promise<{ data: Buffer; mime: string } | null> {
  const rel = segments.join("/");
  if (!/^[a-z]+\/\d{4}\/[a-f0-9]{24}\.(jpg|png|webp|gif)$/.test(rel)) return null;
  const full = path.resolve(uploadDir(), rel);
  if (!full.startsWith(uploadDir() + path.sep)) return null;
  try {
    return { data: await readFile(full), mime: EXT_TO_MIME[rel.split(".").pop()!]! };
  } catch {
    return null;
  }
}
