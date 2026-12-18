import { NextResponse } from "next/server";
import { getCalibracionFoto } from "@/lib/stock-calibracion-fotos";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; fotoId: string }> }
) {
  const id = Number((await params).id);
  const fotoId = Number((await params).fotoId);
  if (!Number.isInteger(id) || !Number.isInteger(fotoId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const foto = await getCalibracionFoto(id, fotoId);
  if (!foto) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(foto.imagen), {
    headers: {
      "Content-Type": foto.imagenMime || "image/jpeg",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
