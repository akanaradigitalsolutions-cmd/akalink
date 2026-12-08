import Link from "next/link";

/**
 * Navigasi bulan untuk laporan bulanan: ‹ Sebelumnya · <Bulan Tahun> · Berikutnya ›
 * Server component (hanya Link). `canNext` dimatikan agar tidak melangkah ke
 * bulan depan yang kosong.
 */
export function MonthNav({
  basePath,
  label,
  prev,
  next,
  canNext,
}: {
  basePath: string;
  label: string;
  prev: string;
  next: string;
  canNext: boolean;
}) {
  const linkCls =
    "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800";
  return (
    <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-2 py-2 dark:border-slate-800 dark:bg-slate-900">
      <Link href={`${basePath}?bulan=${prev}`} className={linkCls}>
        ‹ Sebelumnya
      </Link>
      <span className="text-sm font-bold text-slate-900 dark:text-white">
        {label}
      </span>
      {canNext ? (
        <Link href={`${basePath}?bulan=${next}`} className={linkCls}>
          Berikutnya ›
        </Link>
      ) : (
        <span className="px-3 py-1.5 text-sm text-slate-300 dark:text-slate-600">
          Berikutnya ›
        </span>
      )}
    </div>
  );
}
