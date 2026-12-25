import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  getSessionUser,
  getTenantIdFromUser,
  getRoleFromUser,
} from "@/lib/auth";
import { getExpensePicker } from "@/lib/expense";
import { getPengeluaran } from "@/lib/journal";
import { getPendingExpenseApprovals } from "@/lib/approvals";
import { currentMonth, monthRange } from "@/lib/laporan";
import { formatDateTime } from "@/lib/format";
import { MonthNav } from "@/components/month-nav";
import { ApprovalsPanel } from "../dashboard/approvals-panel";
import { PengeluaranForm } from "./pengeluaran-form";
import { PengeluaranList } from "./pengeluaran-list";

export const metadata: Metadata = { title: "Pengeluaran — AkaLink" };

export default async function PengeluaranPage({
  searchParams,
}: {
  searchParams: Promise<{ bulan?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/masuk");
  const tenantId = getTenantIdFromUser(user);
  if (!tenantId) redirect("/masuk");

  const sp = await searchParams;
  const mr = monthRange(sp.bulan ?? "");
  const canNext = mr.ym < currentMonth();

  const { groups, kas } = await getExpensePicker(tenantId);
  const canAdd = getRoleFromUser(user) === "owner";

  const [terbaru, pendingApprovals] = await Promise.all([
    getPengeluaran(tenantId, 500, mr.dari, mr.sampai),
    getPendingExpenseApprovals(tenantId),
  ]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Pengeluaran / Biaya
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Catat setiap pembelian atau biaya operasional — mis. deterjen,
          plastik, token listrik. Setiap entri otomatis masuk pembukuan.
        </p>
      </div>

      <PengeluaranForm kas={kas} groups={groups} canAdd={canAdd} />

      {pendingApprovals.length > 0 && (
        <ApprovalsPanel
          approvals={pendingApprovals}
          isOwner={canAdd}
          title={`Pengeluaran Menunggu Persetujuan (${pendingApprovals.length})`}
          subtitle={
            canAdd
              ? "Diajukan staf — setujui agar tercatat ke pembukuan, atau tolak."
              : "Pengajuan Anda menunggu persetujuan pemilik."
          }
        />
      )}

      <div>
        <h2 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
          Pengeluaran — {mr.label}
        </h2>
        <div className="mb-3">
          <MonthNav
            basePath="/pengeluaran"
            label={mr.label}
            prev={mr.prev}
            next={mr.next}
            canNext={canNext}
          />
        </div>
        <PengeluaranList
          items={terbaru.map((p) => ({
            id: p.id,
            keterangan: p.keterangan,
            kategori: p.kategori,
            kas: p.kas,
            jumlah: p.jumlah,
            tanggalLabel: formatDateTime(p.tanggal),
          }))}
          canManage={canAdd}
        />
        {canAdd && (
          <p className="mt-2 text-xs text-slate-400">
            Sebagai pemilik, Anda bisa <b>Revisi jumlah</b> atau <b>Hapus</b>{" "}
            pengeluaran yang salah input — saldo kas otomatis dikoreksi.
          </p>
        )}
      </div>
    </div>
  );
}
