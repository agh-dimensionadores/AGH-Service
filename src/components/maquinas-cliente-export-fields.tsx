"use client";

import { useRef } from "react";
import {
  MAQUINAS_CLIENTE_CAMPOS,
  type MaquinasClienteCampoId,
} from "@/lib/reportes-maquinas-cliente";

export function MaquinasClienteExportFields() {
  const rootRef = useRef<HTMLFieldSetElement>(null);

  function setAll(checked: boolean) {
    const root = rootRef.current;
    if (!root) return;
    root
      .querySelectorAll<HTMLInputElement>('input[type="checkbox"][name="campo"]')
      .forEach((input) => {
        input.checked = checked;
      });
  }

  function setDefaults() {
    const root = rootRef.current;
    if (!root) return;
    const defaults = new Set<MaquinasClienteCampoId>(
      MAQUINAS_CLIENTE_CAMPOS.filter((c) => c.defaultOn).map((c) => c.id)
    );
    root
      .querySelectorAll<HTMLInputElement>('input[type="checkbox"][name="campo"]')
      .forEach((input) => {
        input.checked = defaults.has(input.value as MaquinasClienteCampoId);
      });
  }

  return (
    <fieldset ref={rootRef}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm text-[var(--ink-muted)]">
          Columnas del Excel
        </legend>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            className="text-[var(--accent)] hover:underline"
            onClick={() => setAll(true)}
          >
            Todas
          </button>
          <span className="text-[var(--ink-muted)]">·</span>
          <button
            type="button"
            className="text-[var(--accent)] hover:underline"
            onClick={setDefaults}
          >
            Por defecto
          </button>
          <span className="text-[var(--ink-muted)]">·</span>
          <button
            type="button"
            className="text-[var(--ink-muted)] hover:text-white hover:underline"
            onClick={() => setAll(false)}
          >
            Ninguna
          </button>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {MAQUINAS_CLIENTE_CAMPOS.map((campo) => (
          <label
            key={campo.id}
            className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[rgba(255,255,255,0.02)] px-3 py-2.5 hover:border-[rgba(182,255,59,0.35)]"
          >
            <input
              type="checkbox"
              name="campo"
              value={campo.id}
              defaultChecked={campo.defaultOn}
              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span className="text-sm text-white">{campo.header}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
