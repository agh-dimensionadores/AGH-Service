import Link from "next/link";
import { prismaPg } from "@/lib/prisma";
import { clienteLabel } from "@/lib/clientes";
import { IconSearch } from "@/components/icons";
import {
  Badge,
  EmptyState,
  PageHeader,
  PrimaryLink,
  SecondaryLink,
  inputClass,
} from "@/components/ui";
import type { Prisma } from "@prisma/client-pg";

export const dynamic = "force-dynamic";

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q: qRaw } = await searchParams;
  const q = (qRaw || "").trim();
  const asId = Number(q);
  const matchId = Boolean(q) && Number.isInteger(asId) && asId > 0;

  const where: Prisma.ClienteWhereInput | undefined = q
    ? {
        OR: [
          { empresa: { contains: q, mode: "insensitive" } },
          { nombre: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { cuit: { contains: q, mode: "insensitive" } },
          ...(matchId ? [{ id: asId }] : []),
        ],
      }
    : undefined;

  const [clientes, counts] = await Promise.all([
    prismaPg.cliente.findMany({
      where,
      orderBy: [{ empresa: "asc" }, { nombre: "asc" }],
    }),
    prismaPg.clienteMaquina.groupBy({
      by: ["idCliente"],
      where: { liberadaEn: null },
      _count: { _all: true },
    }),
  ]);
  const countMap = new Map(counts.map((c) => [c.idCliente, c._count._all]));
  const hayFiltros = Boolean(q);

  return (
    <div>
      <PageHeader
        title="Clientes"
        description="Buscá por empresa, contacto, email, CUIT o ID."
        action={<PrimaryLink href="/clientes/nuevo">Nuevo cliente</PrimaryLink>}
      />

      <form
        method="get"
        className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-[var(--line)] bg-[rgba(255,255,255,0.02)] p-4"
      >
        <div className="min-w-[14rem] flex-1">
          <label className="mb-1.5 block text-sm text-[var(--ink-muted)]">
            Buscar
          </label>
          <div className="relative">
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Empresa, contacto, email, CUIT…"
              className={`${inputClass} field-input-with-icon`}
            />
          </div>
        </div>
        <button type="submit" className="btn-primary">
          Buscar
        </button>
        {hayFiltros ? (
          <SecondaryLink href="/clientes">Limpiar</SecondaryLink>
        ) : null}
      </form>

      {hayFiltros ? (
        <p className="mb-3 text-sm text-[var(--ink-muted)]">
          {clientes.length} resultado{clientes.length === 1 ? "" : "s"}
          {` para “${q}”`}
        </p>
      ) : null}

      {clientes.length === 0 ? (
        <EmptyState
          title={hayFiltros ? "Sin resultados" : "Sin clientes"}
          description={
            hayFiltros
              ? "Probá con otra empresa, contacto, email o CUIT."
              : "Registrá el primer cliente; se guardará en PostgreSQL."
          }
          action={
            hayFiltros ? (
              <SecondaryLink href="/clientes">Ver todos</SecondaryLink>
            ) : (
              <PrimaryLink href="/clientes/nuevo">Agregar cliente</PrimaryLink>
            )
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Cliente</th>
                <th className="hidden sm:table-cell">Contacto</th>
                <th>Activo</th>
                <th>Máquinas</th>
              </tr>
            </thead>
            <tbody>
              {clientes.map((cliente) => (
                <tr key={cliente.id}>
                  <td className="text-[var(--ink-muted)]">{cliente.id}</td>
                  <td>
                    <Link
                      href={`/clientes/${cliente.id}`}
                      className="font-medium text-[var(--accent)] hover:underline"
                    >
                      {clienteLabel(cliente)}
                    </Link>
                    {cliente.nombre &&
                    cliente.nombre !== (cliente.empresa ?? "") ? (
                      <p className="text-[var(--ink-muted)]">{cliente.nombre}</p>
                    ) : null}
                  </td>
                  <td className="hidden text-[var(--ink-muted)] sm:table-cell">
                    <p>{cliente.email || "—"}</p>
                  </td>
                  <td>
                    <Badge tone={cliente.activo === 1 ? "ok" : "danger"}>
                      {cliente.activo === 1 ? "Activo" : "Inactivo"}
                    </Badge>
                  </td>
                  <td>{countMap.get(cliente.id) ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
