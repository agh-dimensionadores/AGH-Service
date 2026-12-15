"use client";

import { PhotoThumb } from "@/components/image-lightbox";
import { usePendingFotos } from "@/components/pending-fotos";
import { MAX_FOTOS_CALIBRACION } from "@/lib/uploads";
import { Field, inputClass } from "@/components/ui";

export function StockCalibracionFotosField({
  stockId,
  existing = [],
  compact = false,
  className = "",
}: {
  stockId?: number;
  existing?: { id: number }[];
  compact?: boolean;
  className?: string;
}) {
  const slots = Math.max(0, MAX_FOTOS_CALIBRACION - existing.length);
  const { inputRef, pending, replaceFromInput, removeAt, clearAll } =
    usePendingFotos(slots);

  return (
    <section
      className={`rounded-xl border border-[var(--line)] p-4 ${
        compact ? "" : "sm:col-span-2"
      } ${className}`}
    >
      <h3 className="brand-font mb-1 text-lg font-semibold text-white">
        Calibración
      </h3>
      <p className="mb-4 text-xs text-[var(--ink-muted)]">
        Opcional, solo Cubiscan. Hasta {MAX_FOTOS_CALIBRACION} fotos (JPG, PNG,
        WEBP o GIF · máx. 2 MB cada una). Se pueden cargar o cambiar después,
        aunque la unidad ya esté asignada.
      </p>
      {existing.length && stockId != null ? (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {existing.map((foto) => (
            <div
              key={foto.id}
              className="overflow-hidden rounded-lg border border-[var(--line)]"
            >
              <PhotoThumb
                src={`/api/stock/${stockId}/calibracion/${foto.id}`}
                alt={`Calibración ${foto.id}`}
                className="h-28 w-full object-cover"
              />
              <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-xs text-[var(--ink-muted)]">
                <input
                  type="checkbox"
                  name="quitarFotoCalibracion"
                  value={foto.id}
                  className="accent-[var(--accent)]"
                />
                Quitar
              </label>
            </div>
          ))}
        </div>
      ) : null}
      {pending.length ? (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {pending.map((p, index) => (
            <div
              key={p.url}
              className="overflow-hidden rounded-lg border border-dashed border-[var(--line)]"
            >
              <PhotoThumb
                src={p.url}
                alt={p.file.name}
                className="h-28 w-full object-cover"
              />
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <p className="min-w-0 truncate text-xs text-[var(--ink-muted)]">
                  Nueva · {p.file.name}
                </p>
                <button
                  type="button"
                  className="shrink-0 text-xs text-[var(--danger)] hover:underline"
                  onClick={() => removeAt(index)}
                >
                  Quitar
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {slots > 0 ? (
        <div className="space-y-2">
          <Field label="Adjuntar fotos de calibración">
            <input
              ref={inputRef}
              name="fotosCalibracion"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              className={inputClass}
              onChange={(e) => replaceFromInput(e.target.files)}
            />
          </Field>
          {pending.length ? (
            <button
              type="button"
              className="text-xs text-[var(--ink-muted)] hover:text-white hover:underline"
              onClick={clearAll}
            >
              Limpiar selección
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
