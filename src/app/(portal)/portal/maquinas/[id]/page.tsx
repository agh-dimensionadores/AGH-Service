import { notFound } from "next/navigation";
import { requireCliente } from "@/lib/auth";
import { prismaPg } from "@/lib/prisma";
import { MachineThumb } from "@/components/machine-thumb";
import { marcaEsCubiscan } from "@/lib/marcas";
import { PhotoGallery } from "@/components/image-lightbox";
import {
  Badge,
  PageHeader,
  Panel,
  PrimaryLink,
  SecondaryLink,
  estadoTone,
} from "@/components/ui";
import {
  equipoEstado,
  formatDate,
  labelEstado,
  machineName,
  mantenimientoTitulo,
} from "@/lib/utils";
import {
  conteoEscaneos,
  countEscaneosPorInstalacion,
  formatBultos,
  formatEscaneos,
  formatUltimoEscaneo,
} from "@/lib/escaneos";

export const dynamic = "force-dynamic";

export default async function PortalMaquinaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireCliente();
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const unidad = await prismaPg.clienteMaquina.findFirst({
    where: { id, idCliente: session.clienteId! },
    include: {
      maquina: true,
      mantenimientos: { orderBy: { solicitado: "desc" } },
      fotos: { select: { id: true }, orderBy: { orden: "asc" } },
    },
  });

  if (!unidad) notFound();

  const escaneosMap = await countEscaneosPorInstalacion(
    [unidad.id],
    session.clienteId!
  );
  const estado = equipoEstado(unidad.mantenimientos);

  return (
    <div>
      <PageHeader
        title={machineName(unidad)}
        description={`Nro. serie ${unidad.numeroSerie}`}
        action={
          <div className="flex flex-wrap gap-2">
            <SecondaryLink href="/portal">Volver</SecondaryLink>
            <PrimaryLink href={`/portal/solicitar?maquinaId=${unidad.id}`}>
              Solicitar arreglo
            </PrimaryLink>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <Panel>
          <h3 className="brand-font mb-4 text-lg font-semibold text-white">
            Datos de la máquina
          </h3>
          <MachineThumb
            maquina={unidad.maquina}
            alt={machineName(unidad)}
            className="mb-4 machine-thumb object-cover"
          />
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Estado</dt>
              <dd>
                <Badge tone={estadoTone(estado)}>{labelEstado(estado)}</Badge>
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Marca</dt>
              <dd className="text-white">{unidad.maquina.marca}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Modelo</dt>
              <dd className="text-white">{unidad.maquina.modelo || "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">ID Voxel Cam</dt>
              <dd className="font-mono text-[var(--accent)]">{unidad.id}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Nro. de serie</dt>
              <dd className="font-mono text-white">{unidad.numeroSerie}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Escaneos</dt>
              <dd className="text-white">
                {formatEscaneos(conteoEscaneos(escaneosMap, unidad.id).escaneos)}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Bultos</dt>
              <dd className="text-white">
                {formatBultos(conteoEscaneos(escaneosMap, unidad.id).bultos)}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Último escaneo</dt>
              <dd className="text-white">
                {formatUltimoEscaneo(
                  conteoEscaneos(escaneosMap, unidad.id).ultimo
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Sitio</dt>
              <dd className="text-white">{unidad.sitio || "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">AnyDesk</dt>
              <dd className="font-mono text-white">{unidad.anydesk || "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Serie PC</dt>
              <dd className="font-mono text-white">{unidad.serieCompu || "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Serie cámara</dt>
              <dd className="font-mono text-white">{unidad.serieCamara || "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Serie EcoFlow</dt>
              <dd className="font-mono text-white">{unidad.serieEcoflow || "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Serie pistola</dt>
              <dd className="font-mono text-white">{unidad.seriePistola || "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
              <dt className="text-[var(--ink-muted)]">Fecha de compra</dt>
              <dd className="text-white">{formatDate(unidad.fechaCompra)}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">
                {marcaEsCubiscan(unidad.maquina.marca)
                  ? "Fecha de entrega"
                  : "Fecha de fabricación"}
              </dt>
              <dd className="mt-1 text-white">
                {formatDate(unidad.fechaFabricacion)}
              </dd>
            </div>
          </dl>
          {unidad.fotos.length ? (
            <div className="mt-5">
              <p className="mb-2 text-sm text-[var(--ink-muted)]">
                Fotos · clic para ampliar
              </p>
              <PhotoGallery
                photos={unidad.fotos.map((foto) => ({
                  id: foto.id,
                  src: `/api/maquinas/${unidad.id}/fotos/${foto.id}`,
                  alt: `Foto ${foto.id}`,
                }))}
              />
            </div>
          ) : null}
        </Panel>

        <Panel>
          <h3 className="brand-font mb-4 text-lg font-semibold text-white">
            Historial de reparaciones
          </h3>
          {unidad.mantenimientos.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">
              Todavía no hay trabajos registrados en esta máquina.
            </p>
          ) : (
            <ol className="relative space-y-0 border-l border-[var(--line)] pl-6">
              {unidad.mantenimientos.map((item) => (
                <li key={item.id} className="relative pb-5 last:pb-0">
                  <span className="absolute -left-[1.45rem] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-white">
                      {mantenimientoTitulo(item)}
                    </p>
                    <Badge tone={estadoTone(item.estado)}>
                      {labelEstado(item.estado)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">
                    {item.tipo} · {formatDate(item.solicitado)}
                    {item.arreglado
                      ? ` · Arreglado ${formatDate(item.arreglado)}`
                      : ""}
                  </p>
                  {item.descripcion ? (
                    <p className="mt-2 text-sm leading-relaxed text-[#d8e0da]">
                      {item.descripcion}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}
