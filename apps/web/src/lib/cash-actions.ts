"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb, cashMovements, employees, journalEntries } from "@akalink/db";
import {
  getSessionUser,
  getTenantIdFromUser,
  getRoleFromUser,
} from "@/lib/auth";
import { getActiveOutlet } from "@/lib/outlets";
import { seedDefaultCoaIfEmpty } from "@/lib/coa";
import { postJournal } from "@/lib/journal";
import { getBankAccount } from "@/lib/cash";

export type CashResult = { ok: true } | { ok: false; error: string };

/**
 * Catat pemindahan kas laundry.
 *  - setor_bank : Kas Outlet → Bank      (Dr 1.1.04 / Cr 1.1.02)
 *  - ambil_owner: Kas Outlet → Pemilik   (Dr 3.9 Prive / Cr 1.1.02)
 *  - kas_masuk  : tambahan kas dari pemilik (Dr 1.1.02 / Cr 3.1 Modal)
 */
export async function recordCashMovement(input: {
  tipe: "setor_bank" | "ambil_owner" | "kas_masuk";
  jumlah: number | string;
  tujuan?: string;
  catatan?: string;
}): Promise<CashResult> {
  const user = await getSessionUser();
  const tenantId = getTenantIdFromUser(user);
  if (!user || !tenantId) return { ok: false, error: "Sesi tidak valid." };

  const jumlah = Math.floor(Number(input.jumlah) || 0);
  if (jumlah <= 0) return { ok: false, error: "Nominal tidak valid." };
  const tipe =
    input.tipe === "ambil_owner"
      ? "ambil_owner"
      : input.tipe === "kas_masuk"
        ? "kas_masuk"
        : "setor_bank";

  // Setor ke Bank: tujuan WAJIB memakai rekening tetap dari pemilik
  // (tidak boleh diubah staf). Ambil dari pengaturan, abaikan input klien.
  let tujuanFinal = input.tujuan?.trim() || null;
  if (tipe === "setor_bank") {
    const bank = await getBankAccount(tenantId);
    if (!bank.lengkap)
      return {
        ok: false,
        error:
          "Rekening bank setoran belum diatur pemilik (Pengaturan → Rekening Bank Setoran).",
      };
    tujuanFinal = `${bank.nama} ${bank.rekening}${bank.atasNama ? ` a.n. ${bank.atasNama}` : ""}`;
  }

  await seedDefaultCoaIfEmpty(tenantId);
  const db = getDb();
  const outlet = await getActiveOutlet(tenantId);
  const [me] = await db
    .select({ id: employees.id, nama: employees.nama })
    .from(employees)
    .where(and(eq(employees.authUserId, user.id), eq(employees.tenantId, tenantId)))
    .limit(1);

  const lines =
    tipe === "setor_bank"
      ? [
          { kode: "1.1.04", debit: jumlah }, // Dr Bank
          { kode: "1.1.02", kredit: jumlah }, // Cr Kas Outlet
        ]
      : tipe === "ambil_owner"
        ? [
            { kode: "3.9", debit: jumlah }, // Dr Prive
            { kode: "1.1.02", kredit: jumlah }, // Cr Kas Outlet
          ]
        : [
            { kode: "1.1.02", debit: jumlah }, // Dr Kas Outlet
            { kode: "3.1", kredit: jumlah }, // Cr Modal Pemilik
          ];

  const ket =
    tipe === "setor_bank"
      ? `Setoran kas ke bank${tujuanFinal ? ` (${tujuanFinal})` : ""}`
      : tipe === "ambil_owner"
        ? `Kas diserahkan ke pemilik${tujuanFinal ? ` (${tujuanFinal})` : ""}`
        : `Kas masuk dari pemilik${tujuanFinal ? ` (${tujuanFinal})` : ""}`;

  try {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(cashMovements)
        .values({
          tenantId,
          outletId: outlet?.id ?? null,
          tipe,
          jumlah,
          tujuan: tujuanFinal,
          catatan: input.catatan?.trim() || null,
          createdBy: me?.id ?? null,
          createdByNama: me?.nama ?? user.email ?? null,
        })
        .returning({ id: cashMovements.id });
      await postJournal(tx, tenantId, {
        keterangan: ket,
        refType: "kas_movement",
        refId: row.id,
        lines,
      });
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal mencatat." };
  }

  revalidatePath("/kas");
  revalidatePath("/dashboard");
  return { ok: true };
}

/**
 * Hapus/koreksi satu pemindahan kas (setor_bank / ambil_owner / kas_masuk).
 * Membalik jurnalnya → saldo kas (& bank/prive/modal) kembali seperti sebelum
 * dicatat, lalu hapus barisnya. Hanya pemilik.
 */
export async function deleteCashMovement(id: string): Promise<CashResult> {
  const user = await getSessionUser();
  const tenantId = getTenantIdFromUser(user);
  if (!user || !tenantId) return { ok: false, error: "Sesi tidak valid." };
  if (getRoleFromUser(user) !== "owner")
    return {
      ok: false,
      error: "Hanya pemilik yang dapat menghapus pemindahan kas.",
    };

  const db = getDb();
  const [mv] = await db
    .select({ id: cashMovements.id })
    .from(cashMovements)
    .where(and(eq(cashMovements.id, id), eq(cashMovements.tenantId, tenantId)))
    .limit(1);
  if (!mv) return { ok: false, error: "Data pemindahan tidak ditemukan." };

  try {
    await db.transaction(async (tx) => {
      // Balik jurnal (refType="kas_movement", refId=id) → saldo kas kembali.
      await tx
        .delete(journalEntries)
        .where(
          and(
            eq(journalEntries.tenantId, tenantId),
            eq(journalEntries.refType, "kas_movement"),
            eq(journalEntries.refId, id),
          ),
        );
      await tx
        .delete(cashMovements)
        .where(
          and(eq(cashMovements.id, id), eq(cashMovements.tenantId, tenantId)),
        );
    });
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Gagal menghapus.",
    };
  }

  revalidatePath("/kas");
  revalidatePath("/dashboard");
  revalidatePath("/keuangan/mutasi");
  revalidatePath("/keuangan/buku-besar");
  revalidatePath("/keuangan/neraca");
  revalidatePath("/laporan/arus-kas");
  return { ok: true };
}
