import Link from "next/link";
import { prismaPg } from "@/lib/prisma";
import { getClientesMap, clienteLabel } from "@/lib/clientes";
import {
  Badge,
  EmptyState,
  PageHeader,
  PrimaryLink,
  estadoTone,
} from "@/components/ui";
import {
  formatDateTime,
  labelEstado,
  machineName,
  mantenimientoTitulo,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

function historialHref(page?: number) {
  if (page && page > 1) return `/historial?page=${page}`;
  return "/historial";
}

export default async function HistorialPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageRaw } = await searchParams;
  const totalItems = await prismaPg.clienteMantenimiento.count();
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const pageNum = Math.min(
    Math.max(1, Number.parseInt(pageRaw || "1", 10) || 1),
    totalPages
  );

  const actividad = await prismaPg.clienteMantenimiento.findMany({
    orderBy: { solicitado: "desc" },
    skip: (pageNum - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    include: {
      instalacion: {
        include: {
          maquina: { select: { marca: true, modelo: true } },
        },
      },
    },
  });
  const clientesMap = await getClientesMap(
    actividad
      .map((item) => item.instalacion?.idCliente)
      .filter((id): id is number => id != null)
  );

  return (
    <div>
      <PageHeader
        title="Historial"
        description="Expediente cronológico desde clientes_mantenimientos."
      />

      {totalItems === 0 ? (
        <EmptyState
          title="Sin actividad"
          description="Todavía no hay trabajos registrados."
          action={
            <PrimaryLink href="/mantenimientos/nuevo">
              Nuevo mantenimiento
            </PrimaryLink>
          }
        />
      ) : (
        <>
          <p className="mb-3 text-sm text-[var(--ink-muted)]">
            {totalItems} trabajo{totalItems === 1 ? "" : "s"}
            {totalPages > 1 ? ` · página ${pageNum} de ${totalPages}` : ""}
          </p>
          <div className="card p-5">
            <ol className="relative space-y-0 border-l border-[var(--line)] pl-6">
              {actividad.map((item) => (
                <li key={item.id} className="relative pb-5 last:pb-0">
                  <span className="absolute -left-[1.45rem] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/mantenimientos/${item.id}`}
                      className="font-medium text-white hover:text-[var(--accent)]"
                    >
                      {mantenimientoTitulo(item)}
                    </Link>
                    <Badge tone={estadoTone(item.estado)}>
                      {labelEstado(item.estado)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">
                    {item.instalacion
                      ? machineName(item.instalacion)
                      : "Sin equipo"}{" "}
                    ·{" "}
                    {item.instalacion
                      ? clienteLabel(
                          clientesMap.get(item.instalacion.idCliente)
                        )
                      : item.empresaTemp?.trim() || "Empresa provisional"}{" "}
                    · {formatDateTime(item.solicitado)}
                  </p>
                </li>
              ))}
            </ol>
          </div>

          {totalPages > 1 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[var(--ink-muted)]">
                {(pageNum - 1) * PAGE_SIZE + 1}–
                {Math.min(pageNum * PAGE_SIZE, totalItems)} de {totalItems}
              </p>
              <div className="flex flex-wrap gap-2">
                {pageNum > 1 ? (
                  <Link
                    href={historialHref(pageNum - 1)}
                    className="btn-ghost"
                  >
                    Anterior
                  </Link>
                ) : (
                  <span className="btn-ghost pointer-events-none opacity-40">
                    Anterior
                  </span>
                )}
                {pageNum < totalPages ? (
                  <Link
                    href={historialHref(pageNum + 1)}
                    className="btn-primary"
                  >
                    Siguiente
                  </Link>
                ) : (
                  <span className="btn-primary pointer-events-none opacity-40">
                    Siguiente
                  </span>
                )}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
