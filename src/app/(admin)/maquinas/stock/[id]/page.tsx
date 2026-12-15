import { notFound, redirect } from "next/navigation";
import {
  deleteStockMaquina,
  updateStockCalibracionFotos,
  updateStockPoImagen,
} from "@/app/actions";
import { DangerButton, GuardedForm, SubmitButton } from "@/components/form";
import { StockCalibracionFotosField } from "@/components/stock-calibracion-fotos-field";
import { StockPoImagenField } from "@/components/stock-po-imagen-field";
import { prismaPg } from "@/lib/prisma";
import { marcaEsAgh, marcaEsCubiscan, marcaEsImportacion } from "@/lib/marcas";
import { listCalibracionFotos } from "@/lib/stock-calibracion-fotos";
import { stockHasPoImagen } from "@/lib/stock-po-imagen";
import { PageHeader, Panel, SecondaryLink } from "@/components/ui";

export const dynamic = "force-dynamic";

function toDate(value: Date | null | undefined) {
  if (!value) return "—";
  const day = String(value.getUTCDate()).padStart(2, "0");
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${value.getUTCFullYear()}`;
}

function formatMoney(value: { toString(): string } | null | undefined) {
  if (value == null) return "—";
  const n = Number(value.toString());
  if (Number.isNaN(n)) return value.toString();
  return n.toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default async function StockMaquinaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const row = await prismaPg.maquinaStock.findUnique({
    where: { id },
    include: {
      maquina: { select: { marca: true, modelo: true } },
    },
  });
  if (!row) notFound();
  if (row.idClienteMaquina) redirect(`/maquinas/${row.idClienteMaquina}`);

  const agh = marcaEsAgh(row.maquina.marca);
  const importacion = marcaEsImportacion(row.maquina.marca);
  const cubiscan = marcaEsCubiscan(row.maquina.marca);
  const hasPo = importacion ? await stockHasPoImagen(row.id) : false;
  const fotosCalibracion = cubiscan ? await listCalibracionFotos(row.id) : [];
  const remove = deleteStockMaquina.bind(null, row.id);
  const modelo = row.maquina.modelo?.trim() || "Sin modelo";

  return (
    <div>
      <PageHeader
        title={`${row.maquina.marca} ${modelo}`}
        description={`Nro. serie ${row.numeroSerie}`}
        action={<SecondaryLink href="/maquinas/stock">Volver a stock</SecondaryLink>}
      />

      <Panel className="max-w-2xl">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">Marca</dt>
            <dd className="mt-0.5 text-sm text-white">{row.maquina.marca}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">Modelo</dt>
            <dd className="mt-0.5 text-sm text-white">{modelo}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">Nro. de serie</dt>
            <dd className="mt-0.5 font-mono text-sm text-[var(--accent)]">
              {row.numeroSerie}
            </dd>
          </div>
          {agh ? (
            <>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  Fecha de fabricación
                </dt>
                <dd className="mt-0.5 text-sm text-white">
                  {toDate(row.fechaFabricacion)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Precio</dt>
                <dd className="mt-0.5 text-sm text-white">
                  {formatMoney(row.precio)}
                </dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  Fecha de importación
                </dt>
                <dd className="mt-0.5 text-sm text-white">
                  {toDate(row.fechaImportacion)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Nro. de despacho</dt>
                <dd className="mt-0.5 text-sm text-white">
                  {row.despachoImportacion?.trim() || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">PO</dt>
                <dd className="mt-0.5 text-sm text-white">{row.po?.trim() || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Origen</dt>
                <dd className="mt-0.5 text-sm text-white">
                  {row.origen?.trim() || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Valor FO</dt>
                <dd className="mt-0.5 text-sm text-white">
                  {formatMoney(row.valorFo)}
                </dd>
              </div>
            </>
          )}
        </dl>

        {importacion ? (
          <GuardedForm
            action={updateStockPoImagen.bind(null, row.id)}
            className="mt-5"
          >
            <StockPoImagenField stockId={row.id} hasImage={hasPo} compact />
            <div className="mt-3">
              <SubmitButton>
                {hasPo ? "Actualizar boleta" : "Guardar boleta"}
              </SubmitButton>
            </div>
          </GuardedForm>
        ) : null}

        {cubiscan ? (
          <GuardedForm
            action={updateStockCalibracionFotos.bind(null, row.id)}
            className="mt-4"
          >
            <StockCalibracionFotosField
              stockId={row.id}
              existing={fotosCalibracion}
              compact
            />
            <div className="mt-3">
              <SubmitButton>Guardar calibración</SubmitButton>
            </div>
          </GuardedForm>
        ) : null}

        {row.estado === "disponible" ? (
          <form action={remove} className="mt-5 border-t border-[var(--line)] pt-4">
            <DangerButton formAction={remove}>Quitar de stock</DangerButton>
          </form>
        ) : null}
      </Panel>
    </div>
  );
}
