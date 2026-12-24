import "server-only";

import { getDb } from "@akalink/db";
import { seedDefaultCoaIfEmpty, ensureExpenseCoa } from "@/lib/coa";
import { postJournal } from "@/lib/journal";

export type ExpensePayload = {
  akunBebanKode: string;
  kasKode: string;
  jumlah: number | string;
  keterangan?: string | null;
  tanggal?: string | null;
};

export type ExpenseResult = { ok: true } | { ok: false; error: string };

/**
 * Catat pengeluaran ke jurnal: Dr Beban / Cr Kas (refType="pengeluaran").
 *
 * Modul ini BUKAN "use server" (server-only), jadi fungsi ini TIDAK bisa
 * dipanggil dari klien — penting agar pengeluaran kasir hanya tercatat lewat
 * persetujuan pemilik, bukan dipanggil langsung. Pemanggil yang revalidate.
 */
export async function executePengeluaran(
  tenantId: string,
  p: ExpensePayload,
): Promise<ExpenseResult> {
  const jumlah = Math.floor(Number(p.jumlah) || 0);
  if (!(jumlah > 0)) return { ok: false, error: "Jumlah tidak valid." };
  const beban = String(p.akunBebanKode ?? "");
  const kas = String(p.kasKode ?? "");
  if (!beban || !kas)
    return { ok: false, error: "Akun beban/sumber kas tidak lengkap." };

  await seedDefaultCoaIfEmpty(tenantId);
  await ensureExpenseCoa(tenantId);
  const tanggal = p.tanggal ? new Date(p.tanggal) : new Date();

  try {
    const db = getDb();
    await db.transaction(async (tx) => {
      await postJournal(tx, tenantId, {
        tanggal,
        keterangan: (p.keterangan ?? "").trim() || "Pengeluaran biaya",
        refType: "pengeluaran",
        lines: [
          { kode: beban, debit: jumlah },
          { kode: kas, kredit: jumlah },
        ],
      });
    });
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Gagal menyimpan.",
    };
  }
  return { ok: true };
}
