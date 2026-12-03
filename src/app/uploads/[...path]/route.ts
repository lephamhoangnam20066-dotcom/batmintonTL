import { readUpload } from "@/server/storage";

export const dynamic = "force-dynamic";

/** Phục vụ ảnh người dùng tải lên (driver local). Tên file ngẫu nhiên, bất biến → cache dài hạn. */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const file = await readUpload((await params).path);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
