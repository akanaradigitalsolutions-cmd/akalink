"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import {
  getDb,
  journalEntries,
  journalLines,
  chartOfAccounts,
  approvals,
  employees,
} from "@akalink/db";
import {
  getSessionUser,
  getTenantIdFromUser,
  getRoleFromUser,
} from "@/lib/auth";
import { seedDefaultCoaIfEmpty, ensureExpenseCoa } from "@/lib/coa";
import { postJournal } from "@/lib/journal";

export type FinanceResult =
  | { ok: true; pending?: boolean }
  | { ok: false; error: string };

type FinanceInput = {
  jenis: string;
  jumlah: number | string;
  keterangan?: string;
  tanggal?: string;
  akunBebanKode?: string;
  kasKode?: string;
  dariKode?: string;
  keKode?: string;
};

export async function catatKeuangan(
  input: FinanceInput,
): Promise<FinanceResult> {
  const user = await getSessionUser();
  const tenantId = getTenantIdFromUser(user);
  if (!user || !tenantId)
    return { ok: false, error: "Sesi tidak valid. Silakan masuk lagi." };

  const jumlah = Number(input.jumlah);
  if (!(jumlah > 0)) return { ok: false, error: "Jumlah harus lebih dari 0." };

  const keterangan = String(input.keterangan ?? "").trim();
  const tanggal = input.tanggal ? new Date(String(input.tanggal)) : new Date();
  const jenis = String(input.jenis);
  const isOwner = getRoleFromUser(user) === "owner";

  // Kasir hanya boleh mencatat Pengeluaran (biaya). Setoran modal, prive, dan
  // transfer kas tetap khusus pemilik — dibatasi di sisi server (bukan hanya UI).
  if (!isOwner && jenis !== "pengeluaran") {
    return {
      ok: false,
      error: "Hanya pemilik yang dapat mencatat transaksi ini.",
    };
  }

  await seedDefaultCoaIfEmpty(tenantId);
  if (jenis === "pengeluaran") await ensureExpenseCoa(tenantId);

  let lines: { kode: string; debit?: number; kredit?: number }[];
  let ket: string;
  let refType: string;

  if (jenis === "pengeluaran") {
    const beban = String(input.akunBebanKode ?? "");
    const kas = String(input.kasKode ?? "");
    if (!beban || !kas)
      return { ok: false, error: "Pilih akun beban dan sumber kas." };
    lines = [
      { kode: beban, debit: jumlah },
      { kode: kas, kredit: jumlah },
    ];
    ket = keterangan || "Pengeluaran biaya";
    refType = "pengeluaran";
  } else if (jenis === "modal") {
    const kas = String(input.kasKode ?? "");
    if (!kas) return { ok: false, error: "Pilih kas tujuan." };
    lines = [
      { kode: kas, debit: jumlah },
      { kode: "3.1", kredit: jumlah },
    ];
    ket = keterangan || "Setoran modal";
    refType = "modal";
  } else if (jenis === "prive") {
    const kas = String(input.kasKode ?? "");
    if (!kas) return { ok: false, error: "Pilih sumber kas." };
    lines = [
      { kode: "3.9", debit: jumlah },
      { kode: kas, kredit: jumlah },
    ];
    ket = keterangan || "Prive (pengambilan pemilik)";
    refType = "prive";
  } else if (jenis === "transfer") {
    const dari = String(input.dariKode ?? "");
    const ke = String(input.keKode ?? "");
    if (!dari || !ke || dari === ke)
      return { ok: false, error: "Pilih kas asal & tujuan yang berbeda." };
    lines = [
      { kode: ke, debit: jumlah },
      { kode: dari, kredit: jumlah },
    ];
    ket = keterangan || "Transfer kas";
    refType = "transfer";
  } else {
    return { ok: false, error: "Jenis transaksi tidak dikenal." };
  }

  // Pengeluaran yang diajukan KASIR butuh persetujuan pemilik dulu — tidak
  // langsung tercatat. Simpan sebagai permintaan; dicatat saat disetujui.
  if (jenis === "pengeluaran" && !isOwner) {
    const db = getDb();
    const [emp] = await db
      .select({ id: employees.id, nama: employees.nama })
      .from(employees)
      .where(
        and(eq(employees.authUserId, user.id), eq(employees.tenantId, tenantId)),
      )
      .limit(1);
    await db.insert(approvals).values({
      tenantId,
      tipe: "pengeluaran",
      judul: `Pengeluaran: ${ket}`,
      nominal: Math.round(jumlah),
      payload: {
        akunBebanKode: String(input.akunBebanKode ?? ""),
        kasKode: String(input.kasKode ?? ""),
        jumlah: Math.round(jumlah),
        keterangan: ket,
        tanggal: tanggal.toISOString(),
      },
      status: "pending",
      requestedBy: emp?.id ?? null,
      requestedByNama: emp?.nama ?? user.email ?? null,
    });
    revalidatePath("/dashboard");
    revalidatePath("/pengeluaran");
    return { ok: true, pending: true };
  }

  try {
    const db = getDb();
    await db.transaction(async (tx) => {
      await postJournal(tx, tenantId, {
        tanggal,
        keterangan: ket,
        refType,
        lines,
      });
    });
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Gagal menyimpan.",
    };
  }

  revalidatePath("/keuangan/jurnal");
  revalidatePath("/keuangan/buku-besar");
  revalidatePath("/keuangan/laba-rugi");
  revalidatePath("/keuangan/neraca");
  revalidatePath("/keuangan/catat");
  revalidatePath("/keuangan/rincian");
  revalidatePath("/keuangan/mutasi");
  revalidatePath("/laporan/arus-kas");
  revalidatePath("/pengeluaran");
  // Saldo kas berubah → segarkan tampilan Kas & Setoran dan Beranda.
  revalidatePath("/kas");
  revalidatePath("/dashboard");
  return { ok: true };
}

/** Segarkan seluruh tampilan yang terpengaruh perubahan pengeluaran/kas. */
function revalidateUangViews() {
  revalidatePath("/keuangan/jurnal");
  revalidatePath("/keuangan/buku-besar");
  revalidatePath("/keuangan/laba-rugi");
  revalidatePath("/keuangan/neraca");
  revalidatePath("/keuangan/catat");
  revalidatePath("/keuangan/rincian");
  revalidatePath("/keuangan/mutasi");
  revalidatePath("/laporan/arus-kas");
  revalidatePath("/pengeluaran");
  revalidatePath("/kas");
  revalidatePath("/dashboard");
}

/**
 * Hapus satu pengeluaran (entri jurnal refType="pengeluaran") beserta barisnya.
 * Membalik beban & mengembalikan kas (saldo kembali seperti sebelum dicatat).
 * Hanya pemilik.
 */
export async function deletePengeluaran(
  entryId: string,
): Promise<FinanceResult> {
  const user = await getSessionUser();
  const tenantId = getTenantIdFromUser(user);
  if (!user || !tenantId) return { ok: false, error: "Sesi tidak valid." };
  if (getRoleFromUser(user) !== "owner")
    return {
      ok: false,
      error: "Hanya pemilik yang dapat menghapus pengeluaran.",
    };

  const db = getDb();
  const [entry] = await db
    .select({ id: journalEntries.id, refType: journalEntries.refType })
    .from(journalEntries)
    .where(
      and(eq(journalEntries.id, entryId), eq(journalEntries.tenantId, tenantId)),
    )
    .limit(1);
  if (!entry) return { ok: false, error: "Data pengeluaran tidak ditemukan." };
  if (entry.refType !== "pengeluaran")
    return { ok: false, error: "Entri ini bukan pengeluaran." };

  try {
    // Baris jurnal ikut terhapus (onDelete cascade).
    await db
      .delete(journalEntries)
      .where(
        and(
          eq(journalEntries.id, entryId),
          eq(journalEntries.tenantId, tenantId),
        ),
      );
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Gagal menghapus.",
    };
  }
  revalidateUangViews();
  return { ok: true };
}

/**
 * Revisi jumlah satu pengeluaran: akun beban, kas, tanggal, & keterangan tetap,
 * hanya nominalnya diganti (jurnal lama dihapus → jurnal baru diposting dalam
 * satu transaksi). Kas otomatis menyesuaikan selisihnya. Hanya pemilik.
 */
export async function revisePengeluaran(input: {
  entryId: string;
  jumlah: number | string;
}): Promise<FinanceResult> {
  const user = await getSessionUser();
  const tenantId = getTenantIdFromUser(user);
  if (!user || !tenantId) return { ok: false, error: "Sesi tidak valid." };
  if (getRoleFromUser(user) !== "owner")
    return {
      ok: false,
      error: "Hanya pemilik yang dapat merevisi pengeluaran.",
    };

  const jumlah = Math.floor(Number(input.jumlah) || 0);
  if (jumlah <= 0) return { ok: false, error: "Jumlah harus lebih dari 0." };

  const db = getDb();
  const [entry] = await db
    .select({
      id: journalEntries.id,
      tanggal: journalEntries.tanggal,
      keterangan: journalEntries.keterangan,
      refType: journalEntries.refType,
    })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.id, input.entryId),
        eq(journalEntries.tenantId, tenantId),
      ),
    )
    .limit(1);
  if (!entry) return { ok: false, error: "Data pengeluaran tidak ditemukan." };
  if (entry.refType !== "pengeluaran")
    return { ok: false, error: "Entri ini bukan pengeluaran." };

  // Akun beban (debit) & kas (kredit) diambil dari jurnal lama agar konsisten.
  const ls = await db
    .select({
      kode: chartOfAccounts.kode,
      debit: journalLines.debit,
      kredit: journalLines.kredit,
    })
    .from(journalLines)
    .innerJoin(chartOfAccounts, eq(journalLines.accountId, chartOfAccounts.id))
    .where(
      and(
        eq(journalLines.entryId, entry.id),
        eq(journalLines.tenantId, tenantId),
      ),
    );
  const beban = ls.find((l) => Number(l.debit) > 0)?.kode;
  const kas = ls.find((l) => Number(l.kredit) > 0)?.kode;
  if (!beban || !kas)
    return { ok: false, error: "Struktur jurnal pengeluaran tidak lengkap." };

  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(journalEntries)
        .where(
          and(
            eq(journalEntries.id, entry.id),
            eq(journalEntries.tenantId, tenantId),
          ),
        );
      await postJournal(tx, tenantId, {
        tanggal: entry.tanggal,
        keterangan: entry.keterangan,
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
      error: e instanceof Error ? e.message : "Gagal merevisi.",
    };
  }
  revalidateUangViews();
  return { ok: true };
}
