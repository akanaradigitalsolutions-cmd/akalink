"use client";

import { useState, useTransition } from "react";

type Res = { ok: true } | { ok: false; error: string };

/**
 * Tombol hapus/batalkan dengan konfirmasi DALAM halaman (dua langkah), bukan
 * window.confirm() — karena dialog confirm() sering diblokir di in-app browser
 * / webview sehingga tombol "tidak berfungsi". Menampilkan error di tempat.
 *
 * Pakai: <DeleteInline action={() => deleteX(id)} onDone={() => router.refresh()} />
 */
export function DeleteInline({
  action,
  onDone,
  label = "Hapus",
  question = "Hapus data ini?",
  confirmLabel = "Ya, hapus",
  pendingLabel = "Menghapus…",
  doneLabel = "Berhasil dihapus ✓",
}: {
  action: () => Promise<Res>;
  onDone?: () => void;
  label?: string;
  question?: string;
  confirmLabel?: string;
  pendingLabel?: string;
  doneLabel?: string;
}) {
  const [ask, setAsk] = useState(false);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string>();
  const [done, setDone] = useState(false);

  function run() {
    setErr(undefined);
    start(async () => {
      const res = await action();
      if (res.ok) {
        // Tampilkan notifikasi sukses sejenak, lalu segarkan daftar
        // (item akan hilang setelah refresh).
        setDone(true);
        setTimeout(() => onDone?.(), 1200);
      } else {
        setAsk(false);
        setErr(res.error);
      }
    });
  }

  if (done) {
    return (
      <span className="text-xs font-semibold text-green-600 dark:text-green-400">
        {doneLabel}
      </span>
    );
  }

  if (!ask) {
    return (
      <span className="inline-flex flex-col items-start">
        <button
          type="button"
          onClick={() => {
            setErr(undefined);
            setAsk(true);
          }}
          className="text-xs font-medium text-slate-400 transition hover:text-red-600"
        >
          {label}
        </button>
        {err && <span className="mt-1 text-[11px] text-red-600">{err}</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs">
      <span className="text-slate-500 dark:text-slate-400">{question}</span>
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="rounded-md bg-red-600 px-2 py-1 font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
      >
        {pending ? pendingLabel : confirmLabel}
      </button>
      <button
        type="button"
        onClick={() => setAsk(false)}
        disabled={pending}
        className="rounded-md px-2 py-1 font-medium text-slate-500 transition hover:text-slate-800 disabled:opacity-60 dark:hover:text-slate-200"
      >
        Batal
      </button>
    </span>
  );
}
