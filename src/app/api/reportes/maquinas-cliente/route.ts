import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getSession } from "@/lib/auth";
import { prismaPg } from "@/lib/prisma";
import { clienteLabel } from "@/lib/clientes";
import { marcaEsCubiscan } from "@/lib/marcas";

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

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || session.rol !== "admin") {
    return new Response("No autorizado", { status: 401 });
  }

  const clienteRaw = Number(req.nextUrl.searchParams.get("cliente"));
  const clienteId =
    Number.isInteger(clienteRaw) && clienteRaw > 0 ? clienteRaw : null;

  const unidades = await prismaPg.clienteMaquina.findMany({
    where: {
      liberadaEn: null,
      ...(clienteId ? { idCliente: clienteId } : {}),
    },
    select: {
      numeroSerie: true,
      sitio: true,
      ordenCompra: true,
      fechaCompra: true,
      fechaFabricacion: true,
      cliente: { select: { nombre: true, empresa: true } },
      maquina: { select: { marca: true, modelo: true } },
    },
  });

  const rows = unidades
    .map((unidad) => ({
      cliente: clienteLabel(unidad.cliente),
      marca: unidad.maquina.marca?.trim() || "",
      modelo: unidad.maquina.modelo?.trim() || "",
      serie: unidad.numeroSerie,
      sitio: unidad.sitio?.trim() || "",
      ordenCompra: unidad.ordenCompra?.trim() || "",
      fecha: fechaCompra(unidad.fechaCompra),
      entrega: marcaEsCubiscan(unidad.maquina.marca)
        ? fechaCompra(unidad.fechaFabricacion)
        : "",
    }))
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
  sheet.columns = [
    { header: "Cliente", key: "cliente", width: 32 },
    { header: "Marca", key: "marca", width: 18 },
    { header: "Modelo", key: "modelo", width: 22 },
    { header: "Nro. de serie", key: "serie", width: 20 },
    { header: "Sitio", key: "sitio", width: 28 },
    { header: "Nro. de orden de compra", key: "ordenCompra", width: 24 },
    { header: "Fecha de compra", key: "fecha", width: 18 },
    { header: "Fecha de entrega", key: "entrega", width: 18 },
  ];
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: 8 },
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
