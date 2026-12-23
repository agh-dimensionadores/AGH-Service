"use client";

import { useMemo, useState } from "react";
import {
  MAQUINAS_CLIENTE_CAMPOS,
  type MaquinasClienteCampoId,
} from "@/lib/reportes-maquinas-cliente";

const DEFAULT_IDS = MAQUINAS_CLIENTE_CAMPOS.filter((c) => c.defaultOn).map(
  (c) => c.id
);

function chipClass(active: boolean) {
  return active
    ? "cursor-pointer rounded-lg border border-[var(--accent)] bg-[rgba(182,255,59,0.12)] px-3 py-1.5 text-sm font-medium text-[var(--accent)]"
    : "cursor-pointer rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm text-[var(--ink-muted)] hover:border-[rgba(182,255,59,0.35)] hover:text-white";
}

function actionClass() {
  return "rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--ink-muted)] hover:border-[rgba(182,255,59,0.35)] hover:text-white";
}

export function MaquinasClienteExportFields() {
  const [selected, setSelected] = useState<Set<MaquinasClienteCampoId>>(
    () => new Set(DEFAULT_IDS)
  );

  const countLabel = useMemo(() => {
    const n = selected.size;
    return `${n} columna${n === 1 ? "" : "s"}`;
  }, [selected]);

  function toggle(id: MaquinasClienteCampoId) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm text-[var(--ink-muted)]">Columnas del Excel</p>
          <p className="text-xs text-[var(--ink-muted)]">{countLabel}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            className={actionClass()}
            onClick={() =>
              setSelected(new Set(MAQUINAS_CLIENTE_CAMPOS.map((c) => c.id)))
            }
          >
            Todas
          </button>
          <button
            type="button"
            className={actionClass()}
            onClick={() => setSelected(new Set(DEFAULT_IDS))}
          >
            Por defecto
          </button>
          <button
            type="button"
            className={actionClass()}
            onClick={() => setSelected(new Set())}
          >
            Ninguna
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {MAQUINAS_CLIENTE_CAMPOS.map((campo) => {
          const active = selected.has(campo.id);
          return (
            <label key={campo.id} className={chipClass(active)}>
              <input
                type="checkbox"
                name="campo"
                value={campo.id}
                checked={active}
                onChange={() => toggle(campo.id)}
                className="sr-only"
              />
              {campo.header}
            </label>
          );
        })}
      </div>
    </div>
  );
}
