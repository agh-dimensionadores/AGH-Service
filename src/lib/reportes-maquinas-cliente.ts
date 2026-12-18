export const MAQUINAS_CLIENTE_CAMPOS = [
  { id: "cliente", header: "Cliente", width: 32, defaultOn: true },
  { id: "marca", header: "Marca", width: 18, defaultOn: true },
  { id: "modelo", header: "Modelo", width: 22, defaultOn: true },
  { id: "serie", header: "Nro. de serie", width: 20, defaultOn: true },
  { id: "sitio", header: "Sitio", width: 28, defaultOn: true },
  { id: "direccion", header: "Dirección", width: 32, defaultOn: false },
  {
    id: "ordenCompra",
    header: "Nro. de orden de compra",
    width: 24,
    defaultOn: true,
  },
  { id: "numeroRemito", header: "Nro. de remito", width: 20, defaultOn: false },
  { id: "fecha", header: "Fecha de compra", width: 18, defaultOn: true },
  {
    id: "entrega",
    header: "Fecha de entrega",
    width: 18,
    defaultOn: true,
  },
  { id: "modalidad", header: "Modalidad", width: 14, defaultOn: false },
  { id: "anydesk", header: "AnyDesk", width: 16, defaultOn: false },
  { id: "serieCompu", header: "Serie PC", width: 18, defaultOn: false },
  { id: "serieCamara", header: "Serie cámara", width: 18, defaultOn: false },
  { id: "serieEcoflow", header: "Serie Ecoflow", width: 18, defaultOn: false },
  { id: "seriePistola", header: "Serie pistola", width: 18, defaultOn: false },
] as const;

export type MaquinasClienteCampoId =
  (typeof MAQUINAS_CLIENTE_CAMPOS)[number]["id"];

const CAMPO_IDS = new Set(
  MAQUINAS_CLIENTE_CAMPOS.map((campo) => campo.id)
);

export function isMaquinasClienteCampoId(
  value: string
): value is MaquinasClienteCampoId {
  return CAMPO_IDS.has(value as MaquinasClienteCampoId);
}

/** Si no hay selección válida, usa los campos marcados por defecto. */
export function resolveMaquinasClienteCampos(
  raw: string[]
): MaquinasClienteCampoId[] {
  const selected = raw.filter(isMaquinasClienteCampoId);
  if (selected.length > 0) return selected;
  return MAQUINAS_CLIENTE_CAMPOS.filter((c) => c.defaultOn).map((c) => c.id);
}

export function maquinasClienteColumnas(ids: MaquinasClienteCampoId[]) {
  const byId = new Map(MAQUINAS_CLIENTE_CAMPOS.map((c) => [c.id, c]));
  return ids
    .map((id) => byId.get(id))
    .filter((c): c is (typeof MAQUINAS_CLIENTE_CAMPOS)[number] => Boolean(c))
    .map((c) => ({ header: c.header, key: c.id, width: c.width }));
}
