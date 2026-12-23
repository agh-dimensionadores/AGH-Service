import { NextResponse } from "next/server";
import { prismaPg } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function etagFor(updatedAt: Date | null) {
  const ts = updatedAt?.getTime() ?? 0;
  return `"${Number.isFinite(ts) ? ts : 0}"`;
}

const CACHE_HEADERS = {
  "Cache-Control": "private, max-age=31536000, immutable",
} as const;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const meta = await prismaPg.maquina.findUnique({
    where: { idmachine: id },
    select: { imagenMime: true, imagenUpdatedAt: true },
  });

  if (!meta?.imagenMime) {
    return new NextResponse("Not found", { status: 404 });
  }

  const etag = etagFor(meta.imagenUpdatedAt);
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        ...CACHE_HEADERS,
      },
    });
  }

  const maquina = await prismaPg.maquina.findUnique({
    where: { idmachine: id },
    select: { imagen: true, imagenMime: true, imagenUpdatedAt: true },
  });

  if (!maquina?.imagen) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(new Uint8Array(maquina.imagen), {
    status: 200,
    headers: {
      "Content-Type": maquina.imagenMime || "image/jpeg",
      ETag: etagFor(maquina.imagenUpdatedAt),
      ...CACHE_HEADERS,
    },
  });
}
