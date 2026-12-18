import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getSession } from "@/lib/auth";
import { prismaPg } from "@/lib/prisma";
import { clienteLabel } from "@/lib/clientes";
import { marcaEsAgh, marcaEsCubiscan } from "@/lib/marcas";
import {
  maquinasClienteColumnas,
  resolveMaquinasClienteCampos,
  type MaquinasClienteCampoId,
} from "@/lib/reportes-maquinas-cliente";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function fechaCompra(value: Date | null) {
  if (!value) return "";
  const day = String(value.getUTCDate()).padStart(2, "0");
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${value.getUTCFullYear()}`;
}

function fileSlug(value: string) {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return slug || "clientes";
}

function labelModalidad(value: string) {
  if (value === "alquiler") return "Alquiler";
  if (value === "venta") return "Venta";
  return value;
}

type Row = Record<MaquinasClienteCampoId, string>;

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || session.rol !== "admin") {
    return new Response("No autorizado", { status: 401 });
  }

  const clienteRaw = Number(req.nextUrl.searchParams.get("cliente"));
  const clienteId =
    Number.isInteger(clienteRaw) && clienteRaw > 0 ? clienteRaw : null;
  const campos = resolveMaquinasClienteCampos(
    req.nextUrl.searchParams.getAll("campo")
  );
  const columnas = maquinasClienteColumnas(campos);

  const unidades = await prismaPg.clienteMaquina.findMany({
    where: {
      liberadaEn: null,
      ...(clienteId ? { idCliente: clienteId } : {}),
    },
    select: {
      numeroSerie: true,
      sitio: true,
      direccion: true,
      ordenCompra: true,
      numeroRemito: true,
      fechaCompra: true,
      fechaFabricacion: true,
      modalidad: true,
      anydesk: true,
      serieCompu: true,
      serieCamara: true,
      serieEcoflow: true,
      seriePistola: true,
      cliente: { select: { nombre: true, empresa: true } },
      maquina: { select: { marca: true, modelo: true } },
    },
  });

  const rows: Row[] = unidades
    .map((unidad) => {
      const esAgh = marcaEsAgh(unidad.maquina.marca);
      const esCubiscan = marcaEsCubiscan(unidad.maquina.marca);
      // Cubiscan: entrega = fechaFabricacion. AGH: la entrega al cliente
      // se carga como fecha de compra, y en el Excel va en "Fecha de entrega".
      const fecha = esAgh ? "" : fechaCompra(unidad.fechaCompra);
      const entrega = esCubiscan
        ? fechaCompra(unidad.fechaFabricacion)
        : esAgh
          ? fechaCompra(unidad.fechaCompra)
          : "";

      return {
        cliente: clienteLabel(unidad.cliente),
        marca: unidad.maquina.marca?.trim() || "",
        modelo: unidad.maquina.modelo?.trim() || "",
        serie: unidad.numeroSerie,
        sitio: unidad.sitio?.trim() || "",
        direccion: unidad.direccion?.trim() || "",
        ordenCompra: unidad.ordenCompra?.trim() || "",
        numeroRemito: unidad.numeroRemito?.trim() || "",
        fecha,
        entrega,
        modalidad: labelModalidad(unidad.modalidad),
        anydesk: unidad.anydesk?.trim() || "",
        serieCompu: unidad.serieCompu?.trim() || "",
        serieCamara: unidad.serieCamara?.trim() || "",
        serieEcoflow: unidad.serieEcoflow?.trim() || "",
        seriePistola: unidad.seriePistola?.trim() || "",
      };
    })
    .sort((a, b) => {
      const byCliente = a.cliente.localeCompare(b.cliente, "es");
      if (byCliente !== 0) return byCliente;
      const byMarca = a.marca.localeCompare(b.marca, "es");
      if (byMarca !== 0) return byMarca;
      const byModelo = a.modelo.localeCompare(b.modelo, "es");
      if (byModelo !== 0) return byModelo;
      return a.serie.localeCompare(b.serie, "es");
    });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "AGH Service";
  const sheet = workbook.addWorksheet("Máquinas por cliente");
  sheet.columns = columnas;
  sheet.addRows(
    rows.map((row) => {
      const out: Record<string, string> = {};
      for (const campo of campos) out[campo] = row[campo];
      return out;
    })
  );
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columnas.length },
  };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const clienteNombre = clienteId
    ? rows[0]?.cliente || `cliente-${clienteId}`
    : "todos";
  const filename = `maquinas-por-cliente-${fileSlug(clienteNombre)}.xlsx`;
  const buffer = await workbook.xlsx.writeBuffer();

  return new Response(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
