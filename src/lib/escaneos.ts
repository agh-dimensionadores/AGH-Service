import { Prisma } from "@prisma/client-pg";
import { prismaPg } from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";

export type ConteoEscaneos = {
  escaneos: number;
  bultos: number;
  ultimo: string | null;
};

const CONTEO_VACIO: ConteoEscaneos = { escaneos: 0, bultos: 0, ultimo: null };

export function conteoEscaneos(
  map: Map<number, ConteoEscaneos>,
  id: number
): ConteoEscaneos {
  return map.get(id) ?? CONTEO_VACIO;
}

export function formatEscaneos(n: number) {
  const cantidad = n.toLocaleString("es-AR");
  return `${cantidad} escaneo${n === 1 ? "" : "s"}`;
}

export function formatBultos(n: number) {
  const cantidad = n.toLocaleString("es-AR");
  return `${cantidad} bulto${n === 1 ? "" : "s"}`;
}

export function formatUltimoEscaneo(ultimo: string | null) {
  return formatDateTime(ultimo);
}

export function formatEscaneosYBultos(conteo: ConteoEscaneos) {
  const base = `${formatEscaneos(conteo.escaneos)} · ${formatBultos(conteo.bultos)}`;
  if (!conteo.ultimo) return base;
  return `${base} · último ${formatUltimoEscaneo(conteo.ultimo)}`;
}

/** Cada fila de escaneos_detalle es un bulto. */
const BULTOS_SQL = Prisma.sql`COALESCE(det.bultos, 0)`;

const DETALLE_SQL = Prisma.sql`
  LEFT JOIN (
    SELECT escaneo_id, COUNT(*)::int AS bultos
    FROM escaneos_detalle
    GROUP BY escaneo_id
  ) det ON det.escaneo_id = e.id
`;

/** Escaneos y bultos de cada instalación. Si pasás clienteId, solo los de ese cliente. */
export async function countEscaneosPorInstalacion(
  ids: number[],
  clienteId?: number
) {
  const unique = [
    ...new Set(ids.filter((id) => Number.isInteger(id) && id > 0)),
  ];
  const map = new Map<number, ConteoEscaneos>();
  if (!unique.length) return map;

  const rows =
    clienteId != null
      ? await prismaPg.$queryRaw<
          {
            id_cliente_maquina: number;
            escaneos: number;
            bultos: number;
            ultimo: string | null;
          }[]
        >`
          SELECT e.id_cliente_maquina,
                 COUNT(*)::int AS escaneos,
                 COALESCE(SUM(${BULTOS_SQL}), 0)::int AS bultos,
                 MAX(e.timestamp_str) AS ultimo
          FROM escaneos e
          ${DETALLE_SQL}
          WHERE e.id_cliente_maquina IN (${Prisma.join(unique)})
            AND e.cliente_id = ${clienteId}
          GROUP BY e.id_cliente_maquina
        `
      : await prismaPg.$queryRaw<
          {
            id_cliente_maquina: number;
            escaneos: number;
            bultos: number;
            ultimo: string | null;
          }[]
        >`
          SELECT e.id_cliente_maquina,
                 COUNT(*)::int AS escaneos,
                 COALESCE(SUM(${BULTOS_SQL}), 0)::int AS bultos,
                 MAX(e.timestamp_str) AS ultimo
          FROM escaneos e
          ${DETALLE_SQL}
          WHERE e.id_cliente_maquina IN (${Prisma.join(unique)})
          GROUP BY e.id_cliente_maquina
        `;

  for (const row of rows) {
    map.set(row.id_cliente_maquina, {
      escaneos: Number(row.escaneos),
      bultos: Number(row.bultos),
      ultimo: row.ultimo,
    });
  }
  return map;
}

export type EscaneosPorCliente = {
  clienteId: number | null;
  escaneos: number;
  bultos: number;
  ultimo: string | null;
};

/**
 * Escaneos y bultos de una serie (todas las asignaciones, incluidas las liberadas),
 * agrupados por el cliente que los hizo.
 */
export async function escaneosPorClienteDeSerie(
  numeroSerie: string
): Promise<EscaneosPorCliente[]> {
  const [porEscaneo, asignaciones] = await Promise.all([
    prismaPg.$queryRaw<
      {
        cliente_id: number | null;
        escaneos: number;
        bultos: number;
        ultimo: string | null;
      }[]
    >`
      SELECT e.cliente_id,
             COUNT(*)::int AS escaneos,
             COALESCE(SUM(${BULTOS_SQL}), 0)::int AS bultos,
             MAX(e.timestamp_str) AS ultimo
      FROM escaneos e
      JOIN clientes_maquinas cm ON cm.id = e.id_cliente_maquina
      ${DETALLE_SQL}
      WHERE cm.numero_serie = ${numeroSerie}
      GROUP BY e.cliente_id
    `,
    prismaPg.clienteMaquina.findMany({
      where: { numeroSerie },
      select: { idCliente: true },
      distinct: ["idCliente"],
    }),
  ]);

  const map = new Map<number | null, ConteoEscaneos>();
  for (const row of porEscaneo) {
    map.set(row.cliente_id, {
      escaneos: Number(row.escaneos),
      bultos: Number(row.bultos),
      ultimo: row.ultimo,
    });
  }
  for (const asignacion of asignaciones) {
    if (!map.has(asignacion.idCliente)) {
      map.set(asignacion.idCliente, { escaneos: 0, bultos: 0, ultimo: null });
    }
  }

  return [...map.entries()]
    .map(([clienteId, conteo]) => ({ clienteId, ...conteo }))
    .sort(
      (a, b) =>
        b.escaneos - a.escaneos ||
        b.bultos - a.bultos ||
        (a.clienteId ?? 0) - (b.clienteId ?? 0)
    );
}
