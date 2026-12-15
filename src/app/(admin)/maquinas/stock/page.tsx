import { prismaPg } from "@/lib/prisma";
import {
  EmptyState,
  PageHeader,
  PrimaryLink,
  SecondaryLink,
} from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function StockMaquinasPage() {
  const rows = await prismaPg.maquinaStock.findMany({
    where: { idClienteMaquina: null },
    orderBy: { creadoEn: "desc" },
    include: {
      maquina: {
        select: { marca: true, modelo: true },
      },
    },
  });

  return (
    <div>
      <PageHeader
        title="Stock"
        description="Unidades que todavía no están asignadas a un cliente."
        action={
          <div className="flex flex-wrap gap-2">
            <SecondaryLink href="/maquinas">Volver</SecondaryLink>
            <PrimaryLink href="/maquinas/stock/nuevo">Agregar stock</PrimaryLink>
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          title="Sin stock"
          description="Cargá unidades para poder asignarlas a clientes."
          action={
            <PrimaryLink href="/maquinas/stock/nuevo">Agregar stock</PrimaryLink>
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <section
              key={row.id}
              className="card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"
            >
              <div>
                <p className="text-sm text-[var(--ink-muted)]">
                  {row.maquina.marca}
                </p>
                <p className="font-medium text-white">
                  {row.maquina.modelo?.trim() || "Sin modelo"}
                </p>
                <p className="mt-1 font-mono text-sm text-[var(--accent)]">
                  {row.numeroSerie}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <PrimaryLink
                  href={`/maquinas/asignar?catalogoId=${row.idMaquina}&stockId=${row.id}`}
                >
                  Asignar
                </PrimaryLink>
                <SecondaryLink href={`/maquinas/stock/${row.id}`}>
                  Ver máquina
                </SecondaryLink>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
