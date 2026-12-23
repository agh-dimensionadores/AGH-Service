import { Prisma } from "@prisma/client-pg";
import { prismaPg } from "@/lib/prisma";
import {
  MAX_FOTO_UNIDAD_BYTES,
  MAX_FOTOS_CALIBRACION,
  readUploadedImage,
} from "@/lib/uploads";

export type CalibracionFotoMeta = { id: number };

export async function listCalibracionFotos(
  stockId: number
): Promise<CalibracionFotoMeta[]> {
  return prismaPg.$queryRaw<CalibracionFotoMeta[]>`
    SELECT id
    FROM maquinas_stock_calibracion_fotos
    WHERE id_stock = ${stockId}
    ORDER BY orden ASC, id ASC
  `;
}

export async function listCalibracionFotosMap(
  stockIds: number[]
): Promise<Map<number, CalibracionFotoMeta[]>> {
  const map = new Map<number, CalibracionFotoMeta[]>();
  const unique = [...new Set(stockIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (!unique.length) return map;
  const rows = await prismaPg.$queryRaw<{ id: number; id_stock: number }[]>`
    SELECT id, id_stock
    FROM maquinas_stock_calibracion_fotos
    WHERE id_stock IN (${Prisma.join(unique)})
    ORDER BY orden ASC, id ASC
  `;
  for (const row of rows) {
    const list = map.get(row.id_stock) ?? [];
    list.push({ id: row.id });
    map.set(row.id_stock, list);
  }
  return map;
}

export async function getCalibracionFoto(
  stockId: number,
  fotoId: number
): Promise<{ imagen: Buffer; imagenMime: string } | null> {
  const rows = await prismaPg.$queryRaw<
    { imagen: Buffer; imagen_mime: string }[]
  >`
    SELECT imagen, imagen_mime
    FROM maquinas_stock_calibracion_fotos
    WHERE id = ${fotoId} AND id_stock = ${stockId}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return { imagen: Buffer.from(row.imagen), imagenMime: row.imagen_mime };
}

export async function saveCalibracionFotos(stockId: number, formData: FormData) {
  const quitar = formData
    .getAll("quitarFotoCalibracion")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (quitar.length) {
    await prismaPg.$executeRaw`
      DELETE FROM maquinas_stock_calibracion_fotos
      WHERE id_stock = ${stockId}
        AND id IN (${Prisma.join(quitar)})
    `;
  }

  const countRows = await prismaPg.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n
    FROM maquinas_stock_calibracion_fotos
    WHERE id_stock = ${stockId}
  `;
  const remaining = Number(countRows[0]?.n ?? 0);
  const slots = Math.max(0, MAX_FOTOS_CALIBRACION - remaining);
  const files = formData
    .getAll("fotosCalibracion")
    .filter((v): v is File => v instanceof File && v.size > 0)
    .slice(0, slots);

  let ordenN = remaining;
  for (const file of files) {
    const image = await readUploadedImage(file, MAX_FOTO_UNIDAD_BYTES);
    if (!image) continue;
    await prismaPg.$executeRaw`
      INSERT INTO maquinas_stock_calibracion_fotos
        (id_stock, imagen, imagen_mime, orden)
      VALUES (
        ${stockId},
        ${Buffer.from(image.bytes)},
        ${image.mime},
        ${ordenN}
      )
    `;
    ordenN += 1;
  }
}
