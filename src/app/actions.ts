"use server";

import { createHash, randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hashPassword, requireAdmin, requireCliente } from "@/lib/auth";
import { parseGenero } from "@/lib/saludo";
import {
  buildCubiscanOrdenHtml,
  copyPlanillaSurveyFields,
  emptyCubiscanPayload,
  stripPlanillaBoilerplate,
  type CubiscanOrdenPayload,
  type CubiscanRefaccion,
} from "@/lib/cubiscan-planilla";
import { mailConfigured, sendMail } from "@/lib/mail";
import {
  emailDestinosFromForm,
  emailDestinosFromFormOrStored,
  formatEmailDestinos,
  resolveEmailDestinosGuardado,
} from "@/lib/email-destinos";
import { prismaPg } from "@/lib/prisma";
import {
  MAX_FOTO_MANTENIMIENTO_BYTES,
  MAX_FOTO_SOLICITUD_BYTES,
  MAX_FOTO_UNIDAD_BYTES,
  MAX_FOTOS_MANTENIMIENTO,
  MAX_FOTOS_SOLICITUD,
  MAX_FOTOS_UNIDAD,
  readUploadedImage,
} from "@/lib/uploads";
import { saveRemitoFotos, setNumeroRemito } from "@/lib/remito-fotos";
import { saveOrdenCompraFotos } from "@/lib/orden-compra-fotos";
import { saveStockPoImagen } from "@/lib/stock-po-imagen";
import { saveCalibracionFotos } from "@/lib/stock-calibracion-fotos";
import { getCliente, clienteLabel } from "@/lib/clientes";
import {
  calibracionModeloLabel,
  calibracionPesoAplica,
  extractCalibracionPeso,
  mergePayloadWithCalibracion,
  parseCalibracionPesoForm,
  stripCalibracionFromPayload,
} from "@/lib/calibracion-peso";
import { buildNumeroSerie, TIPOS_AGENDA_SIN_CLIENTE } from "@/lib/utils";
import {
  marcaEsAgh,
  marcaEsCubiscan,
  marcaEsImportacion,
  marcaUsaStock,
} from "@/lib/marcas";
import {
  MSG_SERIE_DUPLICADA,
  numeroSerieYaExiste,
} from "@/lib/numero-serie";
import {
  checkSectionsFor,
  planillaFirmaLabel,
  planillaKind,
  planillaModeloFromMaquina,
  planillaTitulo,
  type PlanillaKind,
} from "@/lib/planilla-template";
import { Prisma } from "@prisma/client-pg";

function str(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function optionalStr(formData: FormData, key: string) {
  const value = str(formData, key);
  return value || null;
}

function optionalInt(formData: FormData, key: string) {
  const value = str(formData, key);
  if (!value) return null;
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

function requiredInt(formData: FormData, key: string) {
  const n = optionalInt(formData, key);
  if (n == null) throw new Error(`${key} es obligatorio`);
  return n;
}

function optionalDate(formData: FormData, key: string) {
  const value = str(formData, key);
  if (!value) return null;
  return new Date(value);
}

function fileFrom(formData: FormData, key: string) {
  const value = formData.get(key);
  return value instanceof File ? value : null;
}

function newClientToken() {
  return randomBytes(24).toString("hex").slice(0, 100);
}

function touch(...paths: string[]) {
  for (const path of paths) revalidatePath(path);
}

export async function createCliente(formData: FormData) {
  const empresa = str(formData, "empresa");
  if (!empresa) throw new Error("La empresa es obligatoria");

  const nombre = optionalStr(formData, "nombre") || empresa;
  const email = optionalStr(formData, "email");
  const cuit = optionalStr(formData, "cuit");
  const direccion = optionalStr(formData, "direccion");
  const token = newClientToken();
  const activo = optionalInt(formData, "activo") ?? 1;

  const created = await prismaPg.cliente.create({
    data: {
      nombre,
      empresa,
      email,
      cuit,
      direccion,
      token,
      activo,
      fechaCreacion: new Date(),
    },
    select: { id: true },
  });

  // Mantener cliente_id alineado con id (columna legacy / otras apps)
  await prismaPg.cliente.update({
    where: { id: created.id },
    data: { clienteId: created.id },
  });

  touch("/clientes");
  redirect(`/clientes/${created.id}`);
}

export async function updateCliente(id: number, formData: FormData) {
  const empresa = str(formData, "empresa");
  if (!empresa) throw new Error("La empresa es obligatoria");

  const nombre = optionalStr(formData, "nombre") || empresa;

  await prismaPg.cliente.update({
    where: { id },
    data: {
      nombre,
      empresa,
      email: optionalStr(formData, "email"),
      cuit: optionalStr(formData, "cuit"),
      direccion: optionalStr(formData, "direccion"),
      activo: optionalInt(formData, "activo") ?? 1,
    },
  });

  touch(`/clientes/${id}`, "/clientes");
  redirect(`/clientes/${id}?ok=1`);
}

export async function deleteCliente(id: number) {
  await prismaPg.cliente.delete({ where: { id } });
  touch("/clientes");
  redirect("/clientes");
}

export async function createCloudUser(clienteId: number, formData: FormData) {
  const email = str(formData, "email").toLowerCase();
  const password = str(formData, "password");
  const fullName = optionalStr(formData, "fullName");

  if (!email || !email.includes("@")) {
    throw new Error("Ingresá un email válido para el usuario");
  }
  if (password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres");
  }

  const cliente = await prismaPg.cliente.findUnique({
    where: { id: clienteId },
    select: { id: true },
  });
  if (!cliente) throw new Error("El cliente no existe");

  const exists = await prismaPg.cloudUser.findUnique({
    where: { email },
    select: { id: true },
  });
  if (exists) throw new Error("Ya existe un usuario de Voxel Cloud con ese email");

  await prismaPg.cloudUser.create({
    data: {
      email,
      fullName,
      // Voxel Cloud actualmente valida hashes SHA-256 hexadecimales.
      passwordHash: createHash("sha256").update(password).digest("hex"),
      role: "viewer",
      clienteId,
      isActive: true,
      createdAt: new Date(),
    },
  });

  touch(`/clientes/${clienteId}`);
  redirect(`/clientes/${clienteId}?cloudUser=created`);
}

/** Usuario AGH Service (PostgreSQL agh_usuarios) — un solo acceso por cliente */
export async function createAghUsuario(clienteId: number, formData: FormData) {
  const email = str(formData, "email").toLowerCase();
  const password = str(formData, "password");
  const nombre = str(formData, "nombre") || "Cliente";
  const genero = parseGenero(str(formData, "genero"));

  if (!email || !email.includes("@")) {
    throw new Error("Ingresá un email válido");
  }
  if (password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres");
  }

  const cliente = await prismaPg.cliente.findUnique({
    where: { id: clienteId },
    select: { id: true, nombre: true },
  });
  if (!cliente) throw new Error("El cliente no existe");

  const yaTiene = await prismaPg.usuario.findFirst({
    where: { clienteId, rol: "cliente" },
    select: { id: true },
  });
  if (yaTiene) {
    throw new Error("Este cliente ya tiene un usuario de AGH Service");
  }

  const emailTaken = await prismaPg.usuario.findUnique({
    where: { email },
    select: { id: true },
  });
  if (emailTaken) {
    throw new Error("Ese email ya está en uso en AGH Service");
  }

  await prismaPg.usuario.create({
    data: {
      email,
      nombre,
      genero,
      rol: "cliente",
      clienteId,
      passwordHash: await hashPassword(password),
    },
  });

  touch(`/clientes/${clienteId}`);
  redirect(`/clientes/${clienteId}?aghUser=created`);
}

export async function resetAghUsuarioPassword(
  clienteId: number,
  formData: FormData
) {
  const password = str(formData, "password");
  if (password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres");
  }

  const user = await prismaPg.usuario.findFirst({
    where: { clienteId, rol: "cliente" },
    select: { id: true },
  });
  if (!user) throw new Error("Este cliente no tiene usuario de AGH Service");

  await prismaPg.usuario.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password) },
  });

  touch(`/clientes/${clienteId}`);
  redirect(`/clientes/${clienteId}?aghUser=password`);
}

/** Admin: crear otro usuario administrador (sin cliente asociado). */
export async function createAdminUsuario(formData: FormData) {
  await requireAdmin();

  const email = str(formData, "email").toLowerCase();
  const password = str(formData, "password");
  const nombre = str(formData, "nombre") || "Administrador";
  const genero = parseGenero(str(formData, "genero"));

  if (!email || !email.includes("@")) {
    throw new Error("Ingresá un email válido");
  }
  if (password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres");
  }

  const emailTaken = await prismaPg.usuario.findUnique({
    where: { email },
    select: { id: true },
  });
  if (emailTaken) {
    throw new Error("Ese email ya está en uso");
  }

  await prismaPg.usuario.create({
    data: {
      email,
      nombre,
      genero,
      rol: "admin",
      clienteId: null,
      passwordHash: await hashPassword(password),
    },
  });

  touch("/configuracion");
  redirect("/configuracion?admin=created");
}

export async function resetAdminUsuarioPassword(formData: FormData) {
  const session = await requireAdmin();
  const password = str(formData, "password");
  if (password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres");
  }

  await prismaPg.usuario.update({
    where: { id: session.id },
    data: { passwordHash: await hashPassword(password) },
  });

  touch("/configuracion");
  redirect("/configuracion?admin=password");
}

/** Actualiza nombre/género del admin logueado (para Bienvenido/Bienvenida). */
export async function updateMiPerfil(formData: FormData) {
  const session = await requireAdmin();
  const nombre = str(formData, "nombre") || session.nombre;
  const genero = parseGenero(str(formData, "genero"));

  await prismaPg.usuario.update({
    where: { id: session.id },
    data: { nombre, genero },
  });

  touch("/", "/configuracion");
  redirect("/configuracion?admin=perfil");
}

/** Modelos del catálogo que aparecen de base en /maquinas. */
export async function saveMaquinasFavoritas(formData: FormData) {
  await requireAdmin();

  const ids = formData
    .getAll("favorito")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);

  await prismaPg.$transaction([
    prismaPg.maquina.updateMany({ data: { favorito: false } }),
    ...(ids.length
      ? [
          prismaPg.maquina.updateMany({
            where: { idmachine: { in: ids } },
            data: { favorito: true },
          }),
        ]
      : []),
  ]);

  touch("/configuracion", "/maquinas");
  redirect("/configuracion?favoritos=ok");
}

/** Cliente portal: solicitar mantenimiento / arreglo */
export async function solicitarMantenimientoCliente(formData: FormData) {
  const session = await requireCliente();
  const idClienteMaquina = requiredInt(formData, "maquinaId");
  const tipo = str(formData, "tipo") || "Correctivo";
  const descripcion = str(formData, "descripcion");
  if (!descripcion) throw new Error("La descripción es obligatoria");

  const unidad = await prismaPg.clienteMaquina.findFirst({
    where: { id: idClienteMaquina, idCliente: session.clienteId! },
    select: { id: true },
  });
  if (!unidad) throw new Error("Máquina no válida");

  const item = await prismaPg.clienteMantenimiento.create({
    data: {
      idClienteMaquina,
      tipo,
      descripcion,
      estado: "abierto",
      solicitado: new Date(),
    },
  });

  await saveMantenimientoFotos(item.id, formData);

  touch(
    "/portal",
    "/portal/historial",
    `/portal/maquinas/${idClienteMaquina}`,
    "/mantenimientos",
    `/mantenimientos/${item.id}`
  );
  redirect("/portal/historial?ok=1");
}

/** Catálogo: tabla maquinas */
export async function createCatalogoMaquina(formData: FormData) {
  const marca = str(formData, "marca");
  const modelo = optionalStr(formData, "modelo");
  if (!marca) throw new Error("La marca es obligatoria");

  const image = await readUploadedImage(fileFrom(formData, "imagen"));

  if (image) {
    // Raw SQL: Prisma a veces no reemplaza bien BYTEA en updates; en create también usamos lo mismo.
    await prismaPg.$executeRaw`
      INSERT INTO maquinas (marca, modelo, imagen, imagen_mime, imagen_updated_at)
      VALUES (${marca}, ${modelo}, ${image.bytes}, ${image.mime}, NOW())
    `;
  } else {
    await prismaPg.maquina.create({
      data: { marca, modelo },
    });
  }

  touch("/maquinas");
  redirect("/maquinas");
}

export async function updateCatalogoMaquina(id: number, formData: FormData) {
  const marca = str(formData, "marca");
  const modelo = optionalStr(formData, "modelo");
  if (!marca) throw new Error("La marca es obligatoria");

  const existing = await prismaPg.maquina.findUnique({
    where: { idmachine: id },
    select: { idmachine: true },
  });
  if (!existing) throw new Error("El modelo no existe");

  const image = await readUploadedImage(fileFrom(formData, "imagen"));
  const quitarImagen = str(formData, "quitarImagen") === "1";

  if (image) {
    await prismaPg.$executeRaw`
      UPDATE maquinas
      SET
        marca = ${marca},
        modelo = ${modelo},
        imagen = ${image.bytes},
        imagen_mime = ${image.mime},
        imagen_updated_at = NOW()
      WHERE idmachine = ${id}
    `;
  } else if (quitarImagen) {
    await prismaPg.$executeRaw`
      UPDATE maquinas
      SET
        marca = ${marca},
        modelo = ${modelo},
        imagen = NULL,
        imagen_mime = NULL,
        imagen_updated_at = NOW()
      WHERE idmachine = ${id}
    `;
  } else {
    await prismaPg.maquina.update({
      where: { idmachine: id },
      data: { marca, modelo },
    });
  }

  touch("/maquinas", `/maquinas/catalogo/${id}`);
  redirect(`/maquinas/catalogo/${id}?ok=1`);
}

export async function deleteCatalogoMaquina(id: number) {
  const usadas = await prismaPg.clienteMaquina.count({
    where: { idMaquina: id },
  });
  if (usadas > 0) {
    throw new Error("No se puede eliminar: hay unidades asignadas de este modelo");
  }
  await prismaPg.maquina.delete({ where: { idmachine: id } });
  touch("/maquinas");
  redirect("/maquinas");
}

/** Asignar unidad: clientes_maquinas */
export async function asignarMaquina(
  formData: FormData
): Promise<{ error: string } | void> {
  const idCliente = requiredInt(formData, "clienteId");
  const idMaquina = requiredInt(formData, "catalogoId");
  const digitos =
    str(formData, "numeroSerieDigitos") || str(formData, "numeroSerie");

  const catalogo = await prismaPg.maquina.findUnique({
    where: { idmachine: idMaquina },
    select: { modelo: true, marca: true },
  });
  if (!catalogo) return { error: "Modelo de catálogo no encontrado" };

  const usaStock = marcaUsaStock(catalogo.marca);
  const esAgh = marcaEsAgh(catalogo.marca);
  const stockId = optionalInt(formData, "stockId");

  let stockItem: {
    id: number;
    numeroSerie: string;
    fechaFabricacion: Date | null;
  } | null = null;
  if (usaStock) {
    if (stockId == null) {
      return {
        error: esAgh
          ? "Para AGH tenés que elegir una unidad de stock. Si no hay, cargala en Stock primero."
          : "Para Cubiscan / Conlida / Cubetape tenés que elegir una unidad de stock. Si no hay, cargala en Stock primero.",
      };
    }
    const stock = await prismaPg.maquinaStock.findFirst({
      where: {
        id: stockId,
        idMaquina,
        estado: "disponible",
      },
      select: { id: true, numeroSerie: true, fechaFabricacion: true },
    });
    if (!stock) {
      return {
        error:
          "No hay stock disponible de ese modelo (o la unidad ya fue asignada).",
      };
    }
    stockItem = stock;
  }

  let numeroSerie: string;
  try {
    numeroSerie = stockItem?.numeroSerie
      ? buildNumeroSerie(catalogo.modelo, stockItem.numeroSerie)
      : buildNumeroSerie(catalogo.modelo, digitos);
  } catch (e) {
    return {
      error:
        e instanceof Error ? e.message : "El nro. de serie es obligatorio",
    };
  }

  if (
    await numeroSerieYaExiste(numeroSerie, {
      excludeStockId: stockItem?.id,
    })
  ) {
    return { error: MSG_SERIE_DUPLICADA };
  }

  // AGH: venta/alquiler. Importación: venta.
  const modalidadRaw = str(formData, "modalidad") || "venta";
  const modalidad =
    esAgh && modalidadRaw === "alquiler" ? "alquiler" : "venta";

  let fechaInicioAlquiler: Date | null = null;
  let fechaFinAlquiler: Date | null = null;
  let comentarioAlquiler: string | null = null;

  if (modalidad === "alquiler") {
    fechaInicioAlquiler = optionalDate(formData, "fechaInicioAlquiler");
    fechaFinAlquiler = optionalDate(formData, "fechaFinAlquiler");
    comentarioAlquiler = optionalStr(formData, "comentarioAlquiler");
    if (!fechaInicioAlquiler || !fechaFinAlquiler) {
      return {
        error: "En alquiler son obligatorias fecha de inicio y fin",
      };
    }
    if (fechaFinAlquiler < fechaInicioAlquiler) {
      return { error: "La fecha de fin no puede ser anterior al inicio" };
    }
  }

  const fechaFabricacion =
    optionalDate(formData, "fechaFabricacion") ??
    stockItem?.fechaFabricacion ??
    null;

  let unidad;
  try {
    unidad = await prismaPg.$transaction(async (tx) => {
      const created = await tx.clienteMaquina.create({
        data: {
          idCliente,
          idMaquina,
          numeroSerie,
          sitio: optionalStr(formData, "ubicacion"),
          direccion: optionalStr(formData, "direccionMaquina"),
          anydesk: optionalStr(formData, "anydesk"),
          serieCompu: optionalStr(formData, "serieCompu"),
          serieCamara: optionalStr(formData, "serieCamara"),
          serieEcoflow: optionalStr(formData, "serieEcoflow"),
          seriePistola: optionalStr(formData, "seriePistola"),
          modalidad,
          ordenCompra: optionalStr(formData, "ordenCompra"),
          fechaCompra:
            modalidad === "venta"
              ? optionalDate(formData, "fechaCompra")
              : null,
          fechaFabricacion,
        },
      });

      if (stockItem) {
        await tx.maquinaStock.update({
          where: { id: stockItem.id },
          data: {
            estado: "asignado",
            idClienteMaquina: created.id,
          },
        });
      }

      if (
        modalidad === "alquiler" &&
        fechaInicioAlquiler &&
        fechaFinAlquiler
      ) {
        await tx.maquinaAlquiler.create({
          data: {
            idClienteMaquina: created.id,
            idCliente,
            fechaInicio: fechaInicioAlquiler,
            fechaFin: fechaFinAlquiler,
            comentario: comentarioAlquiler,
          },
        });
      }

      return created;
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/unique|duplicate|numero_serie/i.test(msg)) {
      return { error: MSG_SERIE_DUPLICADA };
    }
    throw e;
  }

  await saveUnidadFotos(unidad.id, formData);
  await setNumeroRemito(unidad.id, optionalStr(formData, "numeroRemito"));

  touch(
    "/maquinas",
    "/maquinas/stock",
    `/clientes/${idCliente}`,
    `/maquinas/${unidad.id}`
  );
  redirect(`/maquinas/${unidad.id}`);
}

export async function crearStockMaquina(
  formData: FormData
): Promise<{ error: string } | void> {
  const idMaquina = requiredInt(formData, "catalogoId");
  const catalogo = await prismaPg.maquina.findUnique({
    where: { idmachine: idMaquina },
    select: { marca: true, modelo: true },
  });
  if (!catalogo) return { error: "Modelo de catálogo no encontrado" };
  if (!marcaUsaStock(catalogo.marca)) {
    return { error: "Ese modelo no usa stock" };
  }

  const esAgh = marcaEsAgh(catalogo.marca);
  const esImportacion = marcaEsImportacion(catalogo.marca);

  let fechaImportacion: Date | null = null;
  let despachoImportacion: string | null = null;
  let po: string | null = null;
  let origen: string | null = null;
  let valorFo: Prisma.Decimal | null = null;
  let fechaFabricacion: Date | null = null;
  let precio: Prisma.Decimal | null = null;

  if (esAgh) {
    fechaFabricacion = optionalDate(formData, "fechaFabricacion");
    if (!fechaFabricacion) {
      return { error: "La fecha de fabricación es obligatoria para AGH" };
    }
    const precioRaw = str(formData, "precio").replace(",", ".");
    if (precioRaw) {
      if (Number.isNaN(Number(precioRaw))) {
        return { error: "Indicá un precio numérico válido" };
      }
      precio = new Prisma.Decimal(precioRaw);
    }
  } else if (esImportacion) {
    fechaImportacion = optionalDate(formData, "fechaImportacion");
    despachoImportacion = optionalStr(formData, "despachoImportacion");
    po = optionalStr(formData, "po");
    origen = optionalStr(formData, "origen");
    const valorFoRaw = str(formData, "valorFo").replace(",", ".");
    if (valorFoRaw) {
      if (Number.isNaN(Number(valorFoRaw))) {
        return { error: "Indicá un Valor FO numérico válido" };
      }
      valorFo = new Prisma.Decimal(valorFoRaw);
    }
  } else {
    return { error: "Ese modelo no usa stock" };
  }

  const serieRaw =
    str(formData, "numeroSerie") || str(formData, "numerosSerie");
  let numeroSerie: string;
  try {
    numeroSerie = buildNumeroSerie(catalogo.modelo, serieRaw);
  } catch (e) {
    return {
      error:
        e instanceof Error ? e.message : "El nro. de serie es obligatorio",
    };
  }

  if (await numeroSerieYaExiste(numeroSerie)) {
    return { error: MSG_SERIE_DUPLICADA };
  }

  try {
    const created = await prismaPg.maquinaStock.create({
      data: {
        idMaquina,
        numeroSerie,
        fechaImportacion,
        despachoImportacion,
        po,
        origen,
        valorFo,
        fechaFabricacion,
        precio,
        estado: "disponible",
      },
    });
    if (esImportacion) {
      await saveStockPoImagen(created.id, formData);
    }
    if (marcaEsCubiscan(catalogo.marca)) {
      await saveCalibracionFotos(created.id, formData);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/unique|duplicate|numero_serie/i.test(msg)) {
      return { error: MSG_SERIE_DUPLICADA };
    }
    throw e;
  }

  touch("/maquinas/stock", "/maquinas");
  redirect("/maquinas/stock");
}

/** Carga o reemplaza la imagen de la OC/PO de un stock de importación (también si ya está asignado). */
export async function updateStockPoImagen(
  stockId: number,
  formData: FormData
): Promise<{ error: string } | void> {
  await requireAdmin();
  const item = await prismaPg.maquinaStock.findUnique({
    where: { id: stockId },
    select: {
      id: true,
      idClienteMaquina: true,
      maquina: { select: { marca: true } },
    },
  });
  if (!item) return { error: "Unidad de stock no encontrada" };
  if (!marcaEsImportacion(item.maquina.marca)) {
    return { error: "Solo aplica a stock de importación (Cubiscan / Conlida / Cubetape)" };
  }

  const file = formData.get("poImagen");
  const quitar = formData.get("quitarPoImagen");
  const hasFile = file instanceof File && file.size > 0;
  const wantsRemove = quitar === "1" || quitar === "on";
  if (!hasFile && !wantsRemove) {
    return { error: "Elegí una imagen o marcá quitar la actual" };
  }

  await saveStockPoImagen(stockId, formData);

  const paths = ["/maquinas/stock", "/maquinas"];
  if (item.idClienteMaquina) paths.push(`/maquinas/${item.idClienteMaquina}`);
  touch(...paths);
}

/** Fotos de calibración de un stock Cubiscan (también si ya está asignado). */
export async function updateStockCalibracionFotos(
  stockId: number,
  formData: FormData
): Promise<{ error: string } | void> {
  await requireAdmin();
  const item = await prismaPg.maquinaStock.findUnique({
    where: { id: stockId },
    select: {
      id: true,
      idClienteMaquina: true,
      maquina: { select: { marca: true } },
    },
  });
  if (!item) return { error: "Unidad de stock no encontrada" };
  if (!marcaEsCubiscan(item.maquina.marca)) {
    return { error: "Las fotos de calibración solo aplican a Cubiscan" };
  }

  const hasFile = formData
    .getAll("fotosCalibracion")
    .some((v) => v instanceof File && v.size > 0);
  const wantsRemove = formData.getAll("quitarFotoCalibracion").some((v) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0;
  });
  if (!hasFile && !wantsRemove) {
    return { error: "Elegí fotos de calibración o marcá las que querés quitar" };
  }

  await saveCalibracionFotos(stockId, formData);

  const paths = ["/maquinas/stock", "/maquinas"];
  if (item.idClienteMaquina) paths.push(`/maquinas/${item.idClienteMaquina}`);
  touch(...paths);
}

export async function deleteStockMaquina(id: number) {
  const item = await prismaPg.maquinaStock.findUnique({
    where: { id },
    select: { id: true, estado: true },
  });
  if (!item) throw new Error("Unidad de stock no encontrada");
  if (item.estado !== "disponible") {
    throw new Error("Solo se pueden eliminar unidades disponibles en stock");
  }
  await prismaPg.maquinaStock.delete({ where: { id } });
  touch("/maquinas/stock", "/maquinas");
  redirect("/maquinas/stock");
}

export async function updateMaquina(
  id: number,
  formData: FormData
): Promise<{ error: string } | void> {
  const existing = await prismaPg.clienteMaquina.findUnique({
    where: { id },
    select: { id: true, modalidad: true, liberadaEn: true },
  });
  if (!existing) return { error: "Equipo no encontrado" };
  if (existing.liberadaEn) {
    return {
      error:
        "Esta unidad ya fue liberada (historial). Asigná de nuevo desde stock.",
    };
  }

  const idCliente = requiredInt(formData, "clienteId");
  const idMaquina = requiredInt(formData, "catalogoId");
  const digitos =
    str(formData, "numeroSerieDigitos") || str(formData, "numeroSerie");

  const catalogo = await prismaPg.maquina.findUnique({
    where: { idmachine: idMaquina },
    select: { modelo: true },
  });
  if (!catalogo) return { error: "Modelo de catálogo no encontrado" };

  let numeroSerie: string;
  try {
    numeroSerie = buildNumeroSerie(catalogo.modelo, digitos);
  } catch (e) {
    return {
      error:
        e instanceof Error ? e.message : "El nro. de serie es obligatorio",
    };
  }

  const stockVinculado = await prismaPg.maquinaStock.findFirst({
    where: { idClienteMaquina: id },
    select: { id: true },
  });

  if (
    await numeroSerieYaExiste(numeroSerie, {
      excludeUnidadId: id,
      excludeStockId: stockVinculado?.id,
    })
  ) {
    return { error: MSG_SERIE_DUPLICADA };
  }

  try {
    await prismaPg.clienteMaquina.update({
      where: { id },
      data: {
        idCliente,
        idMaquina,
        numeroSerie,
        sitio: optionalStr(formData, "ubicacion"),
        direccion: optionalStr(formData, "direccionMaquina"),
        anydesk: optionalStr(formData, "anydesk"),
        serieCompu: optionalStr(formData, "serieCompu"),
        serieCamara: optionalStr(formData, "serieCamara"),
        serieEcoflow: optionalStr(formData, "serieEcoflow"),
        seriePistola: optionalStr(formData, "seriePistola"),
        // modalidad no se cambia acá
        modalidad: existing.modalidad,
        ordenCompra: optionalStr(formData, "ordenCompra"),
        fechaCompra:
          existing.modalidad === "venta"
            ? optionalDate(formData, "fechaCompra")
            : null,
        fechaFabricacion: optionalDate(formData, "fechaFabricacion"),
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/unique|duplicate|numero_serie/i.test(msg)) {
      return { error: MSG_SERIE_DUPLICADA };
    }
    throw e;
  }

  await setNumeroRemito(id, optionalStr(formData, "numeroRemito"));

  // Mantener la serie alineada en el stock vinculado
  if (stockVinculado) {
    await prismaPg.maquinaStock.update({
      where: { id: stockVinculado.id },
      data: { numeroSerie },
    });
  }

  await saveUnidadFotos(id, formData);

  touch(`/maquinas/${id}`, "/maquinas", `/clientes/${idCliente}`);
  redirect(`/maquinas/${id}?ok=1`);
}

/** Solo permite cambiar fecha de fin (y comentario) del alquiler activo. */
export async function updateAlquilerFin(alquilerId: number, formData: FormData) {
  const alquiler = await prismaPg.maquinaAlquiler.findUnique({
    where: { id: alquilerId },
    include: {
      instalacion: { select: { liberadaEn: true } },
    },
  });
  if (!alquiler) throw new Error("Alquiler no encontrado");
  if (alquiler.instalacion.liberadaEn) {
    return { error: "Esta unidad ya fue liberada" };
  }

  const fechaFin = optionalDate(formData, "fechaFin");
  if (!fechaFin) throw new Error("La fecha de fin es obligatoria");
  if (fechaFin < alquiler.fechaInicio) {
    throw new Error("La fecha de fin no puede ser anterior al inicio");
  }

  await prismaPg.maquinaAlquiler.update({
    where: { id: alquilerId },
    data: {
      fechaFin,
      comentario: optionalStr(formData, "comentario"),
      // fechaInicio e idCliente no se tocan
    },
  });

  touch(`/maquinas/${alquiler.idClienteMaquina}`);
  redirect(`/maquinas/${alquiler.idClienteMaquina}?alquiler=ok`);
}

/**
 * Termina el alquiler: conserva historial (unidad + períodos) y
 * libera la serie al stock para asignarla a otro cliente.
 */
export async function liberarMaquinaAlquiler(
  id: number
): Promise<{ error: string } | void> {
  const unidad = await prismaPg.clienteMaquina.findUnique({
    where: { id },
    select: {
      id: true,
      idCliente: true,
      idMaquina: true,
      numeroSerie: true,
      modalidad: true,
      liberadaEn: true,
      fechaFabricacion: true,
      alquileres: {
        orderBy: { fechaInicio: "desc" },
        take: 1,
        select: { id: true, fechaFin: true },
      },
    },
  });
  if (!unidad) return { error: "Equipo no encontrado" };
  if (unidad.modalidad !== "alquiler") {
    return { error: "Solo se pueden liberar equipos en modalidad alquiler" };
  }
  if (unidad.liberadaEn) {
    return { error: "Esta unidad ya fue liberada" };
  }

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const alquilerActual = unidad.alquileres[0] ?? null;

  await prismaPg.$transaction(async (tx) => {
    if (alquilerActual && alquilerActual.fechaFin > hoy) {
      await tx.maquinaAlquiler.update({
        where: { id: alquilerActual.id },
        data: { fechaFin: hoy },
      });
    }

    await tx.clienteMaquina.update({
      where: { id },
      data: { liberadaEn: new Date() },
    });

    const stock = await tx.maquinaStock.findFirst({
      where: {
        OR: [{ idClienteMaquina: id }, { numeroSerie: unidad.numeroSerie }],
      },
      select: { id: true },
    });

    if (stock) {
      await tx.maquinaStock.update({
        where: { id: stock.id },
        data: {
          estado: "disponible",
          idClienteMaquina: null,
        },
      });
    } else {
      await tx.maquinaStock.create({
        data: {
          idMaquina: unidad.idMaquina,
          numeroSerie: unidad.numeroSerie,
          fechaFabricacion: unidad.fechaFabricacion,
          estado: "disponible",
        },
      });
    }
  });

  touch(
    "/maquinas",
    "/maquinas/stock",
    `/clientes/${unidad.idCliente}`,
    `/maquinas/${id}`
  );
  redirect(`/maquinas/${id}?alquiler=liberada`);
}

/** Nuevo período de alquiler sobre la misma unidad. */
export async function crearPeriodoAlquiler(
  idClienteMaquina: number,
  formData: FormData
) {
  const unidad = await prismaPg.clienteMaquina.findUnique({
    where: { id: idClienteMaquina },
    select: { id: true, idCliente: true, modalidad: true, liberadaEn: true },
  });
  if (!unidad) throw new Error("Equipo no encontrado");
  if (unidad.liberadaEn) {
    throw new Error("Esta unidad ya fue liberada; asignala de nuevo desde stock");
  }
  if (unidad.modalidad !== "alquiler") {
    throw new Error("Este equipo no está en modalidad alquiler");
  }

  const fechaInicio = optionalDate(formData, "fechaInicio");
  const fechaFin = optionalDate(formData, "fechaFin");
  if (!fechaInicio || !fechaFin) {
    throw new Error("Inicio y fin son obligatorios");
  }
  if (fechaFin < fechaInicio) {
    throw new Error("La fecha de fin no puede ser anterior al inicio");
  }

  await prismaPg.maquinaAlquiler.create({
    data: {
      idClienteMaquina,
      idCliente: unidad.idCliente,
      fechaInicio,
      fechaFin,
      comentario: optionalStr(formData, "comentario"),
    },
  });

  touch(`/maquinas/${idClienteMaquina}`);
  redirect(`/maquinas/${idClienteMaquina}?alquiler=nuevo`);
}

export async function deleteMaquina(id: number) {
  const unidad = await prismaPg.$transaction(async (tx) => {
    await tx.maquinaStock.updateMany({
      where: { idClienteMaquina: id },
      data: { estado: "disponible", idClienteMaquina: null },
    });
    return tx.clienteMaquina.delete({ where: { id } });
  });
  touch("/maquinas", "/maquinas/stock", `/clientes/${unidad.idCliente}`);
  redirect("/maquinas");
}

export async function createMantenimiento(formData: FormData) {
  const idClienteMaquina = requiredInt(formData, "maquinaId");
  const tipo = str(formData, "tipo");
  const descripcion = optionalStr(formData, "descripcion");
  if (!tipo) throw new Error("El tipo es obligatorio");

  const item = await prismaPg.clienteMantenimiento.create({
    data: {
      idClienteMaquina,
      tipo,
      descripcion,
      estado: "abierto",
      solicitado: optionalDate(formData, "solicitado") ?? new Date(),
      programado: optionalDateTimeLocal(formData, "programado"),
      asignadoA: optionalStr(formData, "asignadoA"),
    },
  });

  await saveMantenimientoFotos(item.id, formData);

  touch(
    "/mantenimientos",
    "/calendario",
    `/maquinas/${idClienteMaquina}`,
    `/mantenimientos/${item.id}`
  );
  redirect(`/maquinas/${idClienteMaquina}`);
}

export async function updateMantenimiento(id: number, formData: FormData) {
  const existing = await prismaPg.clienteMantenimiento.findUnique({
    where: { id },
    select: {
      id: true,
      tipo: true,
      descripcion: true,
      solicitado: true,
      estado: true,
      arreglado: true,
      idClienteMaquina: true,
    },
  });
  if (!existing) throw new Error("Mantenimiento no encontrado");

  await prismaPg.clienteMantenimiento.update({
    where: { id },
    data: {
      // Equipo / pedido del cliente: no se puede cambiar
      idClienteMaquina: existing.idClienteMaquina,
      tipo: existing.tipo,
      descripcion: existing.descripcion,
      solicitado: existing.solicitado,
      // El estado solo cambia con "Cerrar trabajo"
      estado: existing.estado,
      arreglado: existing.arreglado,
      programado: optionalDateTimeLocal(formData, "programado"),
      asignadoA: optionalStr(formData, "asignadoA"),
    },
  });

  touch(
    `/mantenimientos/${id}`,
    ...(existing.idClienteMaquina != null
      ? [`/maquinas/${existing.idClienteMaquina}`]
      : []),
    "/mantenimientos",
    "/calendario"
  );
  redirect(`/mantenimientos/${id}?ok=1`);
}

export async function cerrarMantenimiento(id: number, formData: FormData) {
  const existing = await prismaPg.clienteMantenimiento.findUnique({
    where: { id },
    select: {
      id: true,
      tipo: true,
      descripcion: true,
      solicitado: true,
      idClienteMaquina: true,
      estado: true,
      instalacion: { select: { maquina: { select: { marca: true, modelo: true } } } },
    },
  });
  if (!existing) throw new Error("Mantenimiento no encontrado");
  const kind = existing.instalacion
    ? planillaKind(
        existing.instalacion.maquina.marca,
        existing.instalacion.maquina.modelo
      )
    : null;
  const tienePlanilla = Boolean(kind);
  if (existing.estado === "cerrado") {
    redirect(
      tienePlanilla
        ? `/mantenimientos/${id}/planilla-cubiscan`
        : `/mantenimientos/${id}`
    );
  }

  const arreglado = optionalDate(formData, "arreglado") ?? new Date();

  await prismaPg.clienteMantenimiento.update({
    where: { id },
    data: {
      tipo: existing.tipo,
      descripcion: existing.descripcion,
      solicitado: existing.solicitado,
      estado: "cerrado",
      arreglado,
      programado: optionalDateTimeLocal(formData, "programado"),
      asignadoA: optionalStr(formData, "asignadoA"),
    },
  });

  touch(
    `/mantenimientos/${id}`,
    `/mantenimientos/${id}/planilla-cubiscan`,
    ...(existing.idClienteMaquina != null
      ? [`/maquinas/${existing.idClienteMaquina}`]
      : []),
    "/mantenimientos",
    "/calendario"
  );
  redirect(
    tienePlanilla
      ? `/mantenimientos/${id}/planilla-cubiscan`
      : `/mantenimientos/${id}?cerrado=1`
  );
}

function planillaMailOpts(
  kind: PlanillaKind,
  payload: CubiscanOrdenPayload,
  firmaIngeniero?: string | null,
  firmaCliente?: string | null
) {
  return {
    html: buildCubiscanOrdenHtml({
      payload,
      firmaIngeniero,
      firmaCliente,
      sections: checkSectionsFor(kind),
      titulo: planillaTitulo(kind),
      firmaLabel: planillaFirmaLabel(kind),
    }),
    subject: `${planillaTitulo(kind)} · ${payload.modelo} · ${payload.numeroSerie}`,
    filename:
      kind === "agh"
        ? `orden-agh-${payload.numeroSerie || "orden"}.html`
        : `orden-cubiscan-${payload.numeroSerie || "orden"}.html`,
  };
}

function parseCubiscanPayload(formData: FormData): CubiscanOrdenPayload {
  const checks: Record<string, string | boolean> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string") continue;
    if (key.startsWith("checkNota_")) {
      const checkId = key.slice("checkNota_".length);
      const note = value.trim();
      if (note) checks[`${checkId}_nota`] = note;
      continue;
    }
    if (!key.startsWith("check_")) continue;
    const checkId = key.slice("check_".length);
    if (value === "true" || value === "on") checks[checkId] = true;
    else if (value === "si" || value === "no") checks[checkId] = value;
    else if (value) checks[checkId] = value;
  }

  const cantidades = formData.getAll("ref_cantidad").map((v) => String(v));
  const numeros = formData.getAll("ref_numero").map((v) => String(v));
  const descripciones = formData.getAll("ref_descripcion").map((v) => String(v));
  const estados = formData.getAll("ref_estado").map((v) => String(v));
  const n = Math.max(
    cantidades.length,
    numeros.length,
    descripciones.length,
    estados.length
  );
  const refacciones: CubiscanRefaccion[] = Array.from({ length: n }, (_, i) => {
    const est = (estados[i] ?? "").trim();
    return {
      cantidad: (cantidades[i] ?? "").trim(),
      numeroParte: (numeros[i] ?? "").trim(),
      descripcion: (descripciones[i] ?? "").trim(),
      estado: est === "nueva" ? "nueva" : "reemplazada",
    };
  });

  const fallo = str(formData, "falloResuelto");
  const velocidad = str(formData, "velocidadServicio");
  const trato = str(formData, "tratoIngeniero");
  const instalacion = str(formData, "instalacion");
  const mantTipo = str(formData, "mantenimientoTipo");

  return emptyCubiscanPayload({
    modelo: str(formData, "modelo"),
    ingenieros: str(formData, "ingenieros"),
    horaLlegada: str(formData, "horaLlegada"),
    ubicacion: str(formData, "ubicacion"),
    contacto: str(formData, "contacto"),
    nroOrden: str(formData, "nroOrden"),
    fecha: str(formData, "fecha"),
    cliente: str(formData, "cliente"),
    numeroSerie: str(formData, "numeroSerie"),
    embalaje: formData.get("embalaje") === "on" || formData.get("embalaje") === "true",
    instalacion:
      instalacion === "venta" || instalacion === "renta" ? instalacion : "",
    mantenimientoTipo:
      mantTipo === "preventivo" || mantTipo === "correctivo" ? mantTipo : "",
    checks,
    comentarios: stripPlanillaBoilerplate(str(formData, "comentarios")),
    refacciones,
    falloResuelto:
      fallo === "si" || fallo === "no" || fallo === "en_proceso" ? fallo : "",
    velocidadServicio:
      velocidad === "rapido" || velocidad === "normal" || velocidad === "lento"
        ? velocidad
        : "",
    tratoIngeniero:
      trato === "amable" || trato === "descortes" ? trato : "",
    tiempoReparacion: str(formData, "tiempoReparacion"),
    fechaCalificacion: str(formData, "fechaCalificacion"),
    horarioCalificacion: str(formData, "horarioCalificacion"),
    sugerencias: str(formData, "sugerencias"),
    representanteCliente: str(formData, "representanteCliente"),
    representanteCubiscan: str(formData, "representanteCubiscan"),
  });
}

async function applyPlanillaIdentity(
  payload: CubiscanOrdenPayload,
  item: Awaited<ReturnType<typeof loadCubiscanMantenimiento>>
) {
  const cliente = await getCliente(item.instalacion.idCliente);
  const { marca, modelo } = item.instalacion.maquina;
  payload.cliente = clienteLabel(cliente);
  payload.numeroSerie = item.instalacion.numeroSerie;
  payload.modelo = planillaModeloFromMaquina(marca, modelo);
  return payload;
}

async function loadCubiscanMantenimiento(id: number) {
  const item = await prismaPg.clienteMantenimiento.findUnique({
    where: { id },
    include: {
      instalacion: { include: { maquina: true } },
      ordenCubiscan: { include: { fotos: { select: { id: true, orden: true } } } },
    },
  });
  if (!item) throw new Error("Mantenimiento no encontrado");
  if (!item.instalacion) {
    throw new Error("Este trabajo no tiene equipo asignado");
  }
  const kind = planillaKind(
    item.instalacion.maquina.marca,
    item.instalacion.maquina.modelo
  );
  if (!kind) {
    throw new Error("Esta planilla solo aplica a equipos CubiScan, ODC o PDC");
  }
  return { ...item, instalacion: item.instalacion };
}

function resolveFirmas(
  formData: FormData,
  saved: { firmaIngeniero: string | null; firmaCliente: string | null } | null
) {
  const fromFormIng = str(formData, "firmaIngeniero");
  const fromFormCli = str(formData, "firmaCliente");
  const firmaIngeniero = fromFormIng.startsWith("data:image/")
    ? fromFormIng
    : saved?.firmaIngeniero || "";
  const firmaCliente = fromFormCli.startsWith("data:image/")
    ? fromFormCli
    : saved?.firmaCliente || "";
  return { firmaIngeniero, firmaCliente };
}

async function ensureMantenimientoFotosTable() {
  await prismaPg.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS clientes_mantenimientos_fotos (
      id SERIAL PRIMARY KEY,
      id_mantenimiento INTEGER NOT NULL
        REFERENCES clientes_mantenimientos(id) ON DELETE CASCADE,
      imagen BYTEA NOT NULL,
      imagen_mime VARCHAR(50) NOT NULL,
      orden INTEGER NOT NULL DEFAULT 0,
      creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await prismaPg.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS clientes_mantenimientos_fotos_mant_idx
      ON clientes_mantenimientos_fotos (id_mantenimiento)
  `);
}

async function saveMantenimientoFotos(
  idMantenimiento: number,
  formData: FormData
) {
  await ensureMantenimientoFotosTable();

  const remaining = await prismaPg.clienteMantenimientoFoto.count({
    where: { idMantenimiento },
  });
  const slots = Math.max(0, MAX_FOTOS_SOLICITUD - remaining);
  const files = formData
    .getAll("fotosSolicitud")
    .filter((v): v is File => v instanceof File && v.size > 0)
    .slice(0, slots);

  let ordenN = remaining;
  for (const file of files) {
    const image = await readUploadedImage(file, MAX_FOTO_SOLICITUD_BYTES);
    if (!image) continue;
    await prismaPg.clienteMantenimientoFoto.create({
      data: {
        idMantenimiento,
        imagen: Buffer.from(image.bytes),
        imagenMime: image.mime,
        orden: ordenN,
      },
    });
    ordenN += 1;
  }
}

async function ensureUnidadFotosTable() {
  await prismaPg.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS clientes_maquinas_fotos (
      id SERIAL PRIMARY KEY,
      id_cliente_maquina INTEGER NOT NULL
        REFERENCES clientes_maquinas(id) ON DELETE CASCADE,
      imagen BYTEA NOT NULL,
      imagen_mime VARCHAR(50) NOT NULL,
      orden INTEGER NOT NULL DEFAULT 0,
      creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await prismaPg.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS clientes_maquinas_fotos_unidad_idx
      ON clientes_maquinas_fotos (id_cliente_maquina)
  `);
}

async function saveUnidadFotos(idClienteMaquina: number, formData: FormData) {
  await ensureUnidadFotosTable();

  const quitar = formData
    .getAll("quitarFotoUnidad")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (quitar.length) {
    await prismaPg.clienteMaquinaFoto.deleteMany({
      where: { id: { in: quitar }, idClienteMaquina },
    });
  }

  const remaining = await prismaPg.clienteMaquinaFoto.count({
    where: { idClienteMaquina },
  });
  const slots = Math.max(0, MAX_FOTOS_UNIDAD - remaining);
  const files = formData
    .getAll("fotosUnidad")
    .filter((v): v is File => v instanceof File && v.size > 0)
    .slice(0, slots);

  let ordenN = remaining;
  for (const file of files) {
    const image = await readUploadedImage(file, MAX_FOTO_UNIDAD_BYTES);
    if (!image) continue;
    await prismaPg.clienteMaquinaFoto.create({
      data: {
        idClienteMaquina,
        imagen: Buffer.from(image.bytes),
        imagenMime: image.mime,
        orden: ordenN,
      },
    });
    ordenN += 1;
  }

  await saveRemitoFotos(idClienteMaquina, formData);
  await saveOrdenCompraFotos(idClienteMaquina, formData);
}

async function ensureCubiscanFotosTable() {
  await prismaPg.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS cubiscan_orden_fotos (
      id SERIAL PRIMARY KEY,
      id_orden INTEGER NOT NULL
        REFERENCES cubiscan_ordenes_servicio(id) ON DELETE CASCADE,
      imagen BYTEA NOT NULL,
      imagen_mime VARCHAR(50) NOT NULL,
      orden INTEGER NOT NULL DEFAULT 0
    )
  `);
}

async function saveCubiscanFotos(idMantenimiento: number, formData: FormData) {
  await ensureCubiscanFotosTable();
  const orden = await prismaPg.cubiscanOrdenServicio.findUnique({
    where: { idMantenimiento },
    select: { id: true },
  });
  if (!orden) return;

  const quitar = formData
    .getAll("quitarFoto")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (quitar.length) {
    await prismaPg.cubiscanOrdenFoto.deleteMany({
      where: { id: { in: quitar }, idOrden: orden.id },
    });
  }

  const remaining = await prismaPg.cubiscanOrdenFoto.count({
    where: { idOrden: orden.id },
  });
  const slots = Math.max(0, MAX_FOTOS_MANTENIMIENTO - remaining);
  const files = formData
    .getAll("fotos")
    .filter((v): v is File => v instanceof File && v.size > 0)
    .slice(0, slots);

  let ordenN = remaining;
  for (const file of files) {
    const image = await readUploadedImage(file, MAX_FOTO_MANTENIMIENTO_BYTES);
    if (!image) continue;
    await prismaPg.cubiscanOrdenFoto.create({
      data: {
        idOrden: orden.id,
        imagen: Buffer.from(image.bytes),
        imagenMime: image.mime,
        orden: ordenN,
      },
    });
    ordenN += 1;
  }
}

async function upsertCubiscanOrden(
  id: number,
  item: Awaited<ReturnType<typeof loadCubiscanMantenimiento>>,
  formData: FormData,
  extra: {
    emailDestino?: string | null;
    requireFirmas?: boolean;
  }
) {
  if (item.ordenCubiscan?.emailEnviadoEn) {
    throw new Error("La orden ya se envió y no se puede editar");
  }

  const payload = await applyPlanillaIdentity(
    parseCubiscanPayload(formData),
    item
  );
  const existingPayload = item.ordenCubiscan?.payload
    ? emptyCubiscanPayload(
        item.ordenCubiscan.payload as unknown as Partial<CubiscanOrdenPayload>
      )
    : null;
  if (existingPayload) {
    copyPlanillaSurveyFields(payload, existingPayload);
  }
  payload.representanteCubiscan =
    payload.representanteCubiscan ||
    existingPayload?.representanteCubiscan ||
    payload.ingenieros ||
    item.asignadoA ||
    "";
  if (
    !payload.modelo ||
    !payload.ingenieros ||
    !payload.cliente ||
    !payload.numeroSerie
  ) {
    throw new Error("Completá modelo, representante(s), cliente y nro. de serie");
  }

  const { firmaIngeniero, firmaCliente } = resolveFirmas(
    formData,
    item.ordenCubiscan
  );
  if (
    extra.requireFirmas &&
    !firmaIngeniero.startsWith("data:image/")
  ) {
    throw new Error("Se requiere la firma del representante para enviar");
  }

  const arreglado = payload.fecha
    ? new Date(`${payload.fecha}T12:00:00`)
    : new Date();

  const emailDestino =
    extra.emailDestino !== undefined
      ? extra.emailDestino
      : item.ordenCubiscan?.emailDestino ?? null;

  const { marca, modelo } = item.instalacion.maquina;
  const calibracionGuardada = calibracionPesoAplica(marca, modelo)
    ? extractCalibracionPeso(item.ordenCubiscan?.payload)
    : null;

  await prismaPg.$transaction([
    prismaPg.clienteMantenimiento.update({
      where: { id },
      data: {
        estado: "cerrado",
        arreglado,
        comentarioArreglo:
          stripPlanillaBoilerplate(payload.comentarios) ||
          stripPlanillaBoilerplate(item.comentarioArreglo) ||
          null,
        asignadoA: payload.ingenieros || item.asignadoA,
      },
    }),
    prismaPg.cubiscanOrdenServicio.upsert({
      where: { idMantenimiento: id },
      create: {
        idMantenimiento: id,
        payload: mergePayloadWithCalibracion(
          payload as unknown as Record<string, unknown>,
          calibracionGuardada
        ) as unknown as Prisma.InputJsonValue,
        firmaIngeniero: firmaIngeniero || null,
        firmaCliente:
          firmaCliente.startsWith("data:image/")
            ? firmaCliente
            : item.ordenCubiscan?.firmaCliente ?? null,
        emailDestino,
      },
      update: {
        payload: mergePayloadWithCalibracion(
          payload as unknown as Record<string, unknown>,
          calibracionGuardada
        ) as unknown as Prisma.InputJsonValue,
        firmaIngeniero: firmaIngeniero || null,
        firmaCliente:
          firmaCliente.startsWith("data:image/")
            ? firmaCliente
            : item.ordenCubiscan?.firmaCliente ?? null,
        emailDestino,
      },
    }),
  ]);

  await saveCubiscanFotos(id, formData);

  return { payload, firmaIngeniero, firmaCliente };
}

function parseSurveyPayload(formData: FormData): Partial<CubiscanOrdenPayload> {
  const fallo = str(formData, "falloResuelto");
  const velocidad = str(formData, "velocidadServicio");
  const trato = str(formData, "tratoIngeniero");
  return {
    falloResuelto:
      fallo === "si" || fallo === "no" || fallo === "en_proceso" ? fallo : "",
    velocidadServicio:
      velocidad === "rapido" || velocidad === "normal" || velocidad === "lento"
        ? velocidad
        : "",
    tratoIngeniero: trato === "amable" || trato === "descortes" ? trato : "",
    tiempoReparacion: str(formData, "tiempoReparacion"),
    fechaCalificacion: str(formData, "fechaCalificacion"),
    horarioCalificacion: str(formData, "horarioCalificacion"),
    sugerencias: str(formData, "sugerencias"),
    representanteCliente: str(formData, "representanteCliente"),
  };
}

async function loadMantenimientoEncuestaCliente(
  id: number,
  clienteId: number
) {
  const item = await prismaPg.clienteMantenimiento.findUnique({
    where: { id },
    include: {
      instalacion: { include: { maquina: true } },
      ordenCubiscan: true,
    },
  });
  if (!item?.instalacion) throw new Error("Trabajo no encontrado");
  if (item.instalacion.idCliente !== clienteId) {
    throw new Error("No autorizado");
  }
  const kind = planillaKind(
    item.instalacion.maquina.marca,
    item.instalacion.maquina.modelo
  );
  if (!kind) throw new Error("Este trabajo no tiene encuesta de servicio");
  if (item.estado !== "cerrado") {
    throw new Error("La encuesta estará disponible cuando el trabajo esté cerrado");
  }
  if (!item.ordenCubiscan) {
    throw new Error("El técnico aún está preparando la orden de servicio");
  }
  if (item.ordenCubiscan.emailEnviadoEn) {
    throw new Error("La orden ya fue enviada y la encuesta está cerrada");
  }
  return { item: { ...item, instalacion: item.instalacion }, kind };
}

/** Encuesta de servicio completada por el cliente en el portal. */
export async function guardarEncuestaCliente(id: number, formData: FormData) {
  const session = await requireCliente();
  const { item } = await loadMantenimientoEncuestaCliente(
    id,
    session.clienteId!
  );

  const existing = emptyCubiscanPayload(
    item.ordenCubiscan!.payload as unknown as Partial<CubiscanOrdenPayload>
  );
  const survey = parseSurveyPayload(formData);
  Object.assign(existing, survey);

  await prismaPg.cubiscanOrdenServicio.update({
    where: { idMantenimiento: id },
    data: {
      payload: existing as unknown as Prisma.InputJsonValue,
    },
  });

  touch(
    `/portal/mantenimientos/${id}/encuesta`,
    "/portal/historial",
    `/mantenimientos/${id}/planilla-cubiscan`,
    `/mantenimientos/${id}`
  );
  redirect(`/portal/mantenimientos/${id}/encuesta?guardado=1`);
}

async function ensureOrdenStubForCalibracion(
  id: number,
  item: Awaited<ReturnType<typeof loadCubiscanMantenimiento>>
) {
  if (item.ordenCubiscan) return item.ordenCubiscan;

  const cliente = await getCliente(item.instalacion.idCliente);
  const payload = await applyPlanillaIdentity(
    emptyCubiscanPayload({
      ingenieros: item.asignadoA || "",
      nroOrden: String(id),
      fecha:
        item.arreglado?.toISOString().slice(0, 10) ||
        new Date().toISOString().slice(0, 10),
      ubicacion: item.instalacion.sitio || "",
      representanteCubiscan: item.asignadoA || "",
    }),
    item
  );

  return prismaPg.cubiscanOrdenServicio.create({
    data: {
      idMantenimiento: id,
      payload: payload as unknown as Prisma.InputJsonValue,
      emailDestino: cliente?.email?.toLowerCase() || null,
    },
  });
}

/** Plantilla opcional de calibración de peso (CubiScan). */
export async function guardarCalibracionPeso(id: number, formData: FormData) {
  await requireAdmin();
  const item = await loadCubiscanMantenimiento(id);
  const { marca, modelo } = item.instalacion.maquina;
  if (!calibracionPesoAplica(marca, modelo)) {
    throw new Error("La calibración de peso solo aplica a equipos CubiScan");
  }
  if (item.ordenCubiscan?.emailEnviadoEn) {
    throw new Error("La orden ya fue enviada y no se puede editar");
  }

  const orden = await ensureOrdenStubForCalibracion(id, item);
  const calibracion = parseCalibracionPesoForm(formData);
  calibracion.equipo = item.instalacion.numeroSerie;
  calibracion.modeloEquipo = calibracionModeloLabel(marca, modelo);
  const savedCalibracion = extractCalibracionPeso(orden.payload);
  if (savedCalibracion?.firmaIngeniero && !calibracion.firmaIngeniero) {
    calibracion.firmaIngeniero = savedCalibracion.firmaIngeniero;
  }

  const planilla = emptyCubiscanPayload(
    stripCalibracionFromPayload(
      (orden.payload as Record<string, unknown>) ?? {}
    ) as Partial<CubiscanOrdenPayload>
  );

  await prismaPg.cubiscanOrdenServicio.update({
    where: { idMantenimiento: id },
    data: {
      payload: mergePayloadWithCalibracion(
        planilla as unknown as Record<string, unknown>,
        calibracion
      ) as unknown as Prisma.InputJsonValue,
    },
  });

  touch(
    `/mantenimientos/${id}`,
    `/mantenimientos/${id}/planilla-cubiscan`,
    `/mantenimientos/${id}/planilla-cubiscan/calibracion-peso`,
    `/maquinas/${item.idClienteMaquina}`
  );
  redirect(`/mantenimientos/${id}/planilla-cubiscan/calibracion-peso?guardado=1`);
}

/** Una sola acción de formulario: guardar o enviar según `intent`. */
export async function submitPlanillaCubiscan(
  id: number,
  formData: FormData
) {
  if (str(formData, "intent") === "enviar") {
    await enviarPlanillaCubiscan(id, formData);
    return;
  }
  await guardarPlanillaCubiscan(id, formData);
}

/** Guarda la planilla CubiScan sin enviar (sigue editable). */
export async function guardarPlanillaCubiscan(
  id: number,
  formData: FormData
) {
  await requireAdmin();
  const item = await loadCubiscanMantenimiento(id);
  await upsertCubiscanOrden(id, item, formData, {
    emailDestino: resolveEmailDestinosGuardado(formData),
  });

  touch(
    `/mantenimientos/${id}`,
    `/mantenimientos/${id}/planilla-cubiscan`,
    `/maquinas/${item.idClienteMaquina}`,
    "/mantenimientos",
    "/calendario"
  );
  redirect(`/mantenimientos/${id}/planilla-cubiscan?guardado=1`);
}

/** Guarda, envía el mail y bloquea la edición. */
export async function enviarPlanillaCubiscan(
  id: number,
  formData: FormData
) {
  await requireAdmin();
  const item = await loadCubiscanMantenimiento(id);
  if (item.ordenCubiscan?.emailEnviadoEn) {
    redirect(`/mantenimientos/${id}/planilla-cubiscan`);
  }

  const destinos = emailDestinosFromForm(formData);
  if (!destinos.length) {
    throw new Error("Ingresá al menos un email de destino válido");
  }
  const emailDestino = formatEmailDestinos(destinos);
  if (!mailConfigured()) {
    throw new Error(
      "SMTP no configurado. Definí SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS y SMTP_FROM en .env"
    );
  }

  const { payload, firmaIngeniero, firmaCliente } = await upsertCubiscanOrden(
    id,
    item,
    formData,
    { emailDestino, requireFirmas: true }
  );

  const kind =
    planillaKind(
      item.instalacion.maquina.marca,
      item.instalacion.maquina.modelo
    ) ?? "cubiscan";
  const mail = planillaMailOpts(kind, payload, firmaIngeniero, firmaCliente);

  try {
    await sendMail({
      to: destinos,
      subject: mail.subject,
      html: mail.html,
      attachments: [
        {
          filename: mail.filename,
          content: mail.html,
          contentType: "text/html; charset=utf-8",
        },
      ],
    });
  } catch (err) {
    await prismaPg.cubiscanOrdenServicio.update({
      where: { idMantenimiento: id },
      data: {
        emailError:
          err instanceof Error ? err.message : "No se pudo enviar el correo",
      },
    });
    throw new Error(
      err instanceof Error ? err.message : "No se pudo enviar el correo"
    );
  }

  await prismaPg.cubiscanOrdenServicio.update({
    where: { idMantenimiento: id },
    data: {
      emailDestino,
      emailEnviadoEn: new Date(),
      emailError: null,
    },
  });

  touch(
    `/mantenimientos/${id}`,
    `/mantenimientos/${id}/planilla-cubiscan`,
    `/maquinas/${item.idClienteMaquina}`,
    "/mantenimientos",
    "/calendario"
  );
  redirect(`/mantenimientos/${id}/planilla-cubiscan?enviado=1`);
}

/** Reenvía la orden CubiScan ya guardada. */
export async function reenviarPlanillaCubiscan(
  id: number,
  formData: FormData
) {
  await requireAdmin();
  const orden = await prismaPg.cubiscanOrdenServicio.findUnique({
    where: { idMantenimiento: id },
    include: {
      mantenimiento: {
        include: { instalacion: { include: { maquina: true } } },
      },
    },
  });
  if (!orden) throw new Error("No hay planilla para este trabajo");
  if (!orden.mantenimiento.instalacion) {
    throw new Error("Este trabajo no tiene equipo asignado");
  }

  const destinos = emailDestinosFromFormOrStored(formData, orden.emailDestino);
  if (!destinos.length) {
    throw new Error("Ingresá al menos un email de destino válido");
  }
  const emailDestino = formatEmailDestinos(destinos);

  const payload = emptyCubiscanPayload(
    orden.payload as unknown as Partial<CubiscanOrdenPayload>
  );
  payload.comentarios = stripPlanillaBoilerplate(payload.comentarios);
  const kind =
    planillaKind(
      orden.mantenimiento.instalacion.maquina.marca,
      orden.mantenimiento.instalacion.maquina.modelo
    ) ?? "cubiscan";
  const mail = planillaMailOpts(
    kind,
    payload,
    orden.firmaIngeniero,
    orden.firmaCliente
  );

  if (!mailConfigured()) {
    throw new Error(
      "SMTP no configurado. Definí SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS y SMTP_FROM en .env"
    );
  }

  await sendMail({
    to: destinos,
    subject: mail.subject,
    html: mail.html,
    attachments: [
      {
        filename: mail.filename,
        content: mail.html,
        contentType: "text/html; charset=utf-8",
      },
    ],
  });

  await prismaPg.cubiscanOrdenServicio.update({
    where: { id: orden.id },
    data: {
      emailDestino,
      emailEnviadoEn: new Date(),
      emailError: null,
    },
  });

  touch(`/mantenimientos/${id}/planilla-cubiscan`);
  redirect(`/mantenimientos/${id}/planilla-cubiscan?enviado=1`);
}

export async function deleteMantenimiento(_id: number) {
  throw new Error("Los trabajos de mantenimiento no se pueden eliminar");
}

/** Agenda: crear reunión o instalación con nombre provisional (sin cliente). */
export async function crearEventoAgenda(formData: FormData) {
  await requireAdmin();
  const fecha = str(formData, "fecha");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    throw new Error("Fecha inválida");
  }
  const tipo = str(formData, "tipo");
  if (!(TIPOS_AGENDA_SIN_CLIENTE as readonly string[]).includes(tipo)) {
    throw new Error("Tipo inválido. Usá Reunión o Instalación.");
  }
  const empresaTemp = optionalStr(formData, "empresaTemp");
  if (!empresaTemp) {
    throw new Error("Ingresá un nombre de empresa (puede ser provisorio)");
  }
  const hora = optionalStr(formData, "hora");
  const asignadoA = optionalStr(formData, "asignadoA");
  const descripcion = optionalStr(formData, "descripcion");
  const programado = combineFechaHora(fecha, hora);

  const item = await prismaPg.clienteMantenimiento.create({
    data: {
      idClienteMaquina: null,
      empresaTemp,
      tipo,
      descripcion,
      estado: "abierto",
      solicitado: new Date(),
      programado,
      asignadoA,
    },
  });

  touch("/calendario", "/mantenimientos", `/mantenimientos/${item.id}`);
  redirect(`/calendario?mes=${fecha.slice(0, 7)}&dia=${fecha}`);
}

/** Agenda: asignar un pendiente a un día (hora y quién opcionales). */
export async function programarMantenimiento(formData: FormData) {
  const id = requiredInt(formData, "mantenimientoId");
  const fecha = str(formData, "fecha");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    throw new Error("Fecha inválida");
  }
  const hora = optionalStr(formData, "hora");
  const asignadoA = optionalStr(formData, "asignadoA");
  const programado = combineFechaHora(fecha, hora);

  const item = await prismaPg.clienteMantenimiento.update({
    where: { id },
    data: { programado, asignadoA },
  });

  const paths = [
    "/calendario",
    "/mantenimientos",
    `/mantenimientos/${id}`,
  ];
  if (item.idClienteMaquina != null) {
    paths.push(`/maquinas/${item.idClienteMaquina}`);
  }
  touch(...paths);
  redirect(`/calendario?mes=${fecha.slice(0, 7)}&dia=${fecha}`);
}

export async function desprogramarMantenimiento(id: number, formData: FormData) {
  const item = await prismaPg.clienteMantenimiento.update({
    where: { id },
    data: { programado: null, asignadoA: null },
  });

  const mes = optionalStr(formData, "mes") || new Date().toISOString().slice(0, 7);
  const dia = optionalStr(formData, "dia");

  const paths = [
    "/calendario",
    "/mantenimientos",
    `/mantenimientos/${id}`,
  ];
  if (item.idClienteMaquina != null) {
    paths.push(`/maquinas/${item.idClienteMaquina}`);
  }
  touch(...paths);
  redirect(dia ? `/calendario?mes=${mes}&dia=${dia}` : `/calendario?mes=${mes}`);
}

function optionalDateTimeLocal(formData: FormData, key: string) {
  const value = str(formData, key);
  if (!value) return null;
  // datetime-local: YYYY-MM-DDTHH:mm
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
    return new Date(value);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return combineFechaHora(value, null);
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function combineFechaHora(fecha: string, hora: string | null) {
  const time =
    hora && /^\d{1,2}:\d{2}$/.test(hora)
      ? hora.padStart(5, "0")
      : "00:00";
  return new Date(`${fecha}T${time}:00`);
}
