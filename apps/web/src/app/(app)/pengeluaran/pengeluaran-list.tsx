"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatRupiah } from "@/lib/format";
import { deletePengeluaran, revisePengeluaran } from "@/lib/finance-actions";

export type PengeluaranItem = {
  id: string;
  keterangan: string;
  kategori: string;
  kas: string;
  jumlah: number;
  tanggalLabel: string;
};

export function PengeluaranList({
  items,
  canManage,
}: {
  items: PengeluaranItem[];
  canManage: boolean;
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
        Belum ada pengeluaran. Catat pengeluaran pertama di atas.
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {items.map((p) => (
        <Row key={p.id} p={p} canManage={canManage} />
      ))}
    </ul>
  );
}

function Row({ p, canManage }: { p: PengeluaranItem; canManage: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(p.jumlah));
  const [err, setErr] = useState<string>();

  function hapus() {
    if (
      !confirm(
        `Hapus pengeluaran "${p.keterangan}" (${formatRupiah(
          p.jumlah,
        )})? Beban dibatalkan dan saldo ${p.kas} dikembalikan.`,
      )
    )
      return;
    setErr(undefined);
    start(async () => {
      const res = await deletePengeluaran(p.id);
      if (res.ok) router.refresh();
      else setErr(res.error);
    });
  }

  function simpanRevisi() {
    const n = Number(val) || 0;
    if (n <= 0) return setErr("Jumlah harus lebih dari 0.");
    setErr(undefined);
    start(async () => {
      const res = await revisePengeluaran({ entryId: p.id, jumlah: n });
      if (res.ok) {
        setEditing(false);
        router.refresh();
      } else setErr(res.error);
    });
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
            {p.keterangan}
          </p>
          <p className="truncate text-xs text-slate-400">
            {p.kategori} · {p.kas} · {p.tanggalLabel}
          </p>
        </div>
        {!editing && (
          <span className="shrink-0 text-sm font-semibold text-slate-900 dark:text-white">
            {formatRupiah(p.jumlah)}
          </span>
        )}
      </div>

      {editing ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">Jumlah baru (Rp)</span>
          <input
            value={val}
            onChange={(e) => setVal(e.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
            className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-right text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            onClick={simpanRevisi}
            disabled={pending}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {pending ? "Menyimpan…" : "Simpan"}
          </button>
          <button
            onClick={() => {
              setEditing(false);
              setVal(String(p.jumlah));
              setErr(undefined);
            }}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            Batal
          </button>
        </div>
      ) : (
        canManage && (
          <div className="mt-2 flex items-center gap-3">
            <button
              onClick={() => setEditing(true)}
              disabled={pending}
              className="text-xs font-medium text-brand-600 hover:underline disabled:opacity-60 dark:text-brand-400"
            >
              Revisi jumlah
            </button>
            <button
              onClick={hapus}
              disabled={pending}
              className="text-xs font-medium text-slate-400 hover:text-red-600 disabled:opacity-60"
            >
              {pending ? "…" : "Hapus"}
            </button>
          </div>
        )
      )}
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </li>
  );
}
