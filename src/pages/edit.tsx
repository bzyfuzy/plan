import React, { useState } from "react";
import data from "../ikh_nuudel.json";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export default function PlanFullEditor() {
  const [json, setJson] = useState<JsonValue>(data as JsonValue);
  const [tab, setTab] = useState("plan_overview");

  const root = json as Record<string, JsonValue>;
  const tabs = Object.keys(root);

  function updateRoot(key: string, value: JsonValue) {
    setJson((prev) => ({
      ...(prev as Record<string, JsonValue>),
      [key]: value,
    }));
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(json, null, 2)], {
      type: "application/json",
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = "ikh_nuudel.edited.json";
    a.click();

    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex justify-between border-b border-slate-800 p-4">
        <div>
          <h1 className="text-xl font-bold">IKH_NUUDEL Editor</h1>
          <p className="text-sm text-slate-400">
            Full editable JSON project planner
          </p>
        </div>

        <button onClick={exportJson} className="rounded bg-blue-600 px-4 py-2">
          Export JSON
        </button>
      </header>

      <div className="grid grid-cols-[260px_1fr]">
        <aside className="h-[calc(100vh-73px)] overflow-auto border-r border-slate-800 p-4">
          {tabs.map((key) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`mb-2 w-full rounded px-3 py-2 text-left ${
                tab === key ? "bg-blue-600" : "bg-slate-900 hover:bg-slate-800"
              }`}
            >
              {key}
            </button>
          ))}
        </aside>

        <main className="h-[calc(100vh-73px)] overflow-auto p-6">
          <h2 className="mb-4 text-lg font-bold">{tab}</h2>

          <JsonEditor
            value={root[tab]}
            onChange={(value) => updateRoot(tab, value)}
          />
        </main>
      </div>
    </div>
  );
}

function JsonEditor({
  value,
  onChange,
}: {
  value: JsonValue;
  onChange: (value: JsonValue) => void;
}) {
  if (Array.isArray(value)) {
    return (
      <div className="space-y-4">
        {value.map((item, index) => (
          <div key={index} className="rounded border border-slate-700 p-4">
            <div className="mb-3 flex justify-between">
              <strong>Item #{index + 1}</strong>

              <button
                onClick={() => onChange(value.filter((_, i) => i !== index))}
                className="rounded bg-red-600 px-3 py-1 text-sm"
              >
                Delete
              </button>
            </div>

            <JsonEditor
              value={item}
              onChange={(newItem) => {
                const next = [...value];
                next[index] = newItem;
                onChange(next);
              }}
            />
          </div>
        ))}

        <button
          onClick={() => onChange([...value, {}])}
          className="rounded bg-slate-700 px-4 py-2"
        >
          + Add item
        </button>
      </div>
    );
  }

  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, JsonValue>;

    return (
      <div className="space-y-4">
        {Object.entries(obj).map(([key, val]) => (
          <div key={key} className="rounded bg-slate-900 p-4">
            <div className="mb-2 flex justify-between">
              <label className="font-medium text-slate-300">{key}</label>

              <button
                onClick={() => {
                  const next = { ...obj };
                  delete next[key];
                  onChange(next);
                }}
                className="rounded bg-red-600 px-2 py-1 text-xs"
              >
                Remove
              </button>
            </div>

            <JsonEditor
              value={val}
              onChange={(newVal) =>
                onChange({
                  ...obj,
                  [key]: newVal,
                })
              }
            />
          </div>
        ))}

        <button
          onClick={() => {
            const key = prompt("New field name?");
            if (!key) return;

            onChange({
              ...obj,
              [key]: "",
            });
          }}
          className="rounded bg-slate-700 px-4 py-2"
        >
          + Add field
        </button>
      </div>
    );
  }

  if (typeof value === "number") {
    return (
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
      />
    );
  }

  if (typeof value === "boolean") {
    return (
      <select
        value={String(value)}
        onChange={(e) => onChange(e.target.value === "true")}
        className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
      >
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    );
  }

  return (
    <textarea
      value={value === null ? "" : String(value)}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
      rows={2}
    />
  );
}
