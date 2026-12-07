import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser, getTenantIdFromUser } from "@/lib/auth";
import { getCashLedger } from "@/lib/laporan";
import { formatRupiah } from "@/lib/format";
import { KeuanganTabs } from "../tabs";

export const metadata: Metadata = { title: "Mutasi Kas — AkaLink" };

const AKUN = [
  { kode: "1.1.02", label: "Kas Outlet (tunai)" },
  { kode: "1.1.04", label: "Bank" },
  { kode: "1.1.01", label: "Kas Besar" },
  { kode: "1.1.03", label: "Kas Kurir" },
];

function fmt(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Makassar",
  }).format(new Date(iso));
}

export default async function MutasiKasPage({
  searchParams,
}: {
  searchParams: Promise<{ akun?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/masuk");
  const tenantId = getTenantIdFromUser(user);
  if (!tenantId) redirect("/masuk");

  const sp = await searchParams;
  const kode = sp.akun && /^1\.1\.\d{2}$/.test(sp.akun) ? sp.akun : "1.1.02";
  const ledger = await getCashLedger(tenantId, kode);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Keuangan — Mutasi Kas (Audit)
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Rincian setiap pergerakan satu akun kas dengan saldo berjalan, untuk
          menelusuri kapan &amp; kenapa saldo berubah (termasuk di baris mana
          saldo menjadi minus).
        </p>
      </div>
      <KeuanganTabs />

      <div className="flex flex-wrap gap-2">
        {AKUN.map((a) => {
          const active = a.kode === kode;
          return (
            <Link
              key={a.kode}
              href={`/keuangan/mutasi?akun=${a.kode}`}
              className={
                active
                  ? "rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white"
                  : "rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }
            >
              {a.label}
            </Link>
          );
        })}
      </div>

      {!ledger ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
          Akun {kode} belum ada / belum dipakai pada tenant ini.
        </div>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-4">
            <Kpi
              label="Total Masuk (debit)"
              value={formatRupiah(ledger.totalDebit)}
              tone="in"
            />
            <Kpi
              label="Total Keluar (kredit)"
              value={formatRupiah(ledger.totalKredit)}
              tone="out"
            />
            <Kpi
              label="Saldo Akhir"
              value={formatRupiah(ledger.saldo)}
              tone={ledger.saldo < 0 ? "out" : "strong"}
            />
            <Kpi
              label="Saldo Terendah"
              value={formatRupiah(ledger.minSaldo)}
              tone={ledger.minSaldo < 0 ? "out" : "muted"}
            />
          </section>

          {ledger.minSaldo < 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              ⚠ Saldo <b>{ledger.nama}</b> pernah/menjadi MINUS. Baris dengan
              saldo merah menandai titik di mana pengeluaran/pemindahan melebihi
              uang yang tercatat masuk — biasanya karena <i>Setor Bank</i>{" "}
              mencatat uang yang sebenarnya diterima lewat Transfer/QRIS (sudah
              langsung masuk Bank), atau nominal setor melebihi kas di laci.
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium">Tanggal</th>
                    <th className="px-4 py-2 text-left font-medium">Keterangan</th>
                    <th className="px-4 py-2 text-right font-medium">Masuk</th>
                    <th className="px-4 py-2 text-right font-medium">Keluar</th>
                    <th className="px-4 py-2 text-right font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ledger.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-slate-400"
                      >
                        Belum ada mutasi pada akun ini.
                      </td>
                    </tr>
                  ) : (
                    ledger.rows.map((r, i) => (
                      <tr key={i} className="bg-white dark:bg-slate-900">
                        <td className="whitespace-nowrap px-4 py-2 text-slate-500">
                          {fmt(r.tanggal)}
                        </td>
                        <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                          {r.keterangan}
                        </td>
                        <td className="px-4 py-2 text-right text-green-600">
                          {r.debit ? formatRupiah(r.debit) : "—"}
                        </td>
                        <td className="px-4 py-2 text-right text-red-600">
                          {r.kredit ? formatRupiah(r.kredit) : "—"}
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-2 text-right font-semibold ${
                            r.saldo < 0
                              ? "text-red-600"
                              : "text-slate-900 dark:text-white"
                          }`}
                        >
                          {formatRupiah(r.saldo)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-center text-xs text-slate-400">
            Saldo akhir = total masuk − total keluar. Cocokkan dengan uang nyata:
            Kas Outlet = uang tunai di laci, Bank = saldo rekening.
          </p>
        </>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "in" | "out" | "strong" | "muted";
}) {
  const color =
    tone === "in"
      ? "text-green-600 dark:text-green-400"
      : tone === "out"
        ? "text-red-600 dark:text-red-400"
        : tone === "muted"
          ? "text-slate-400"
          : "text-brand-700 dark:text-brand-300";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1 text-lg font-bold ${color}`}>{value}</p>
    </div>
  );
}
