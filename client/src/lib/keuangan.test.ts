import { describe, expect, it } from 'vitest';
import type { JenisTransaksi, KategoriKeuangan, Transaksi } from '../types';
import { barisLaporan, budgetVsRealisasi, capaian, isMetodeTunai, margin, perKategori, ringkas, ringkasKategori, ringkasMetode } from './keuangan';

const KATEGORI: KategoriKeuangan[] = [
  { id: 1, nama: 'Tiket', jenis: 'masuk' },
  { id: 2, nama: 'Sponsorship', jenis: 'masuk' },
  { id: 3, nama: 'Venue', jenis: 'keluar' },
  { id: 4, nama: 'Konsumsi', jenis: 'keluar' },
];

let seq = 0;
function tx(tanggal: string, kategoriId: number, nominal: number): Transaksi {
  const k = KATEGORI.find((x) => x.id === kategoriId)!;
  return {
    id: ++seq,
    eventId: 1,
    tanggal,
    keterangan: `${k.nama} ${tanggal}`,
    jenis: k.jenis as JenisTransaksi,
    nominal,
    kategori: { id: k.id, nama: k.nama },
    metode: { id: 1, nama: 'Transfer Bank' },
    catatan: null,
    pihak: null,
    pihakKeterangan: null,
    bank: null,
    nomorRekening: null,
    nomorReferensi: null,
    nomorBukti: null,
    bukti: null,
    dibuatOleh: { id: 1, nama: 'Penguji', jabatan: null, peran: 'admin', tandaTangan: null },
    dibuatPada: `${tanggal}T03:00:00.000Z`,
  };
}

const LIST = [
  tx('2025-04-02', 1, 3_000_000),
  tx('2025-02-20', 2, 5_000_000),
  tx('2025-03-01', 3, 2_500_000),
  tx('2025-04-11', 4, 2_300_000),
  tx('2025-03-10', 1, 4_500_000),
];

describe('ringkas', () => {
  it('menjumlah pemasukan, pengeluaran, saldo dan mengurutkan per tanggal', () => {
    const r = ringkas(LIST);
    expect(r).toMatchObject({ masuk: 12_500_000, keluar: 4_800_000, saldo: 7_700_000 });
    expect(r.list.map((x) => x.tanggal)).toEqual(['2025-02-20', '2025-03-01', '2025-03-10', '2025-04-02', '2025-04-11']);
    expect(margin(r)).toBe(62);
  });

  it('mengembalikan nol tanpa transaksi', () => {
    const r = ringkas([]);
    expect(r).toMatchObject({ masuk: 0, keluar: 0, saldo: 0 });
    expect(margin(r)).toBe(0);
  });
});

describe('perKategori', () => {
  it('mengelompokkan dan mengurutkan dari nilai terbesar', () => {
    const bars = perKategori(LIST, 'masuk');
    expect(bars.map((b) => b.label)).toEqual(['Tiket', 'Sponsorship']);
    expect(bars[0]).toMatchObject({ nilai: 7_500_000, lebar: 100, porsi: 60 });
    expect(bars[1]).toMatchObject({ nilai: 5_000_000, lebar: 67, porsi: 40 });
  });
});

describe('budgetVsRealisasi', () => {
  it('menandai kategori yang melebihi budget dan pengeluaran tanpa budget', () => {
    const b = budgetVsRealisasi([{ kategoriId: 3, nominal: 3_000_000 }], KATEGORI, LIST);
    expect(b.rows).toEqual([
      expect.objectContaining({ kat: 'Venue', budget: 3_000_000, realisasi: 2_500_000, melebihi: false, pct: 83 }),
      expect.objectContaining({ kat: 'Konsumsi', budget: 0, realisasi: 2_300_000, melebihi: true, pct: null }),
    ]);
    expect(b.totalBudget).toBe(3_000_000);
    expect(b.totalRealisasi).toBe(4_800_000);
  });

  it('tidak mengarang budget bila belum diatur', () => {
    const b = budgetVsRealisasi([], KATEGORI, []);
    expect(b.rows).toEqual([]);
  });
});

describe('barisLaporan', () => {
  it('menghitung saldo berjalan', () => {
    const { rows, saldoAkhir } = barisLaporan(ringkas(LIST).list, null);
    expect(rows.map((r) => r.saldo)).toEqual([5_000_000, 2_500_000, 7_000_000, 10_000_000, 7_700_000]);
    expect(saldoAkhir).toBe(7_700_000);
  });

  it('hanya memuat jenis yang diminta', () => {
    const { rows, saldoAkhir } = barisLaporan(ringkas(LIST).list, 'keluar');
    expect(rows.every((r) => r.tx.jenis === 'keluar')).toBe(true);
    expect(saldoAkhir).toBe(-4_800_000);
  });
});

describe('capaian', () => {
  it('membandingkan pemasukan dengan target dan pengeluaran dengan budget', () => {
    const [masuk, keluar] = capaian({ masuk: 12_750_000, keluar: 8_230_000 }, 12_000_000, 8_600_000);
    expect(masuk).toMatchObject({ pct: 106, lebar: 100 });
    expect(keluar).toMatchObject({ pct: 96, lebar: 96 });
  });
});

describe('ringkasKategori', () => {
  it('mengelompokkan pemasukan dan pengeluaran per kategori beserta porsi dan total', () => {
    const rk = ringkasKategori([
      { kategori: { id: 2, nama: 'Sponsorship', jenis: 'masuk' }, total: 5_000_000, jumlahTransaksi: 1 },
      { kategori: { id: 1, nama: 'Tiket', jenis: 'masuk' }, total: 7_500_000, jumlahTransaksi: 2 },
      { kategori: { id: 4, nama: 'Konsumsi', jenis: 'keluar' }, total: 1_500_000, jumlahTransaksi: 3 },
      { kategori: { id: 3, nama: 'Venue', jenis: 'keluar' }, total: 3_500_000, jumlahTransaksi: 1 },
    ]);
    expect(rk.totalMasuk).toBe(12_500_000);
    expect(rk.totalKeluar).toBe(5_000_000);
    expect(rk.saldo).toBe(7_500_000);
    expect(rk.jumlahTransaksiMasuk).toBe(3);
    expect(rk.jumlahTransaksiKeluar).toBe(4);
    expect(rk.masuk.map((b) => [b.nama, b.porsi, b.lebar])).toEqual([
      ['Tiket', 60, 100],
      ['Sponsorship', 40, 67],
    ]);
    expect(rk.keluar.map((b) => [b.nama, b.porsi, b.lebar])).toEqual([
      ['Venue', 70, 100],
      ['Konsumsi', 30, 43],
    ]);
  });

  it('mengembalikan nilai nol saat tidak ada data kategori', () => {
    const rk = ringkasKategori([]);
    expect(rk).toEqual({
      masuk: [],
      keluar: [],
      totalMasuk: 0,
      totalKeluar: 0,
      saldo: 0,
      jumlahTransaksiMasuk: 0,
      jumlahTransaksiKeluar: 0,
    });
  });
});

describe('ringkasMetode', () => {
  const ROWS = [
    { metode: { id: 1, nama: 'Transfer Bank' }, masuk: 5_000_000, keluar: 2_000_000, jumlahTransaksi: 3 },
    { metode: { id: 2, nama: 'QRIS' }, masuk: 1_500_000, keluar: 0, jumlahTransaksi: 2 },
    { metode: { id: 3, nama: 'Tunai' }, masuk: 1_000_000, keluar: 400_000, jumlahTransaksi: 4 },
    { metode: { id: 4, nama: 'E-Wallet' }, masuk: 500_000, keluar: 200_000, jumlahTransaksi: 2 },
  ];

  it('mengenali metode tunai secara case-insensitive', () => {
    expect(isMetodeTunai('Tunai')).toBe(true);
    expect(isMetodeTunai('  tunai ')).toBe(true);
    expect(isMetodeTunai('Transfer Bank')).toBe(false);
  });

  it('merekap Tunai vs semua Non-Tunai secara bawaan dan saat difilter sebagian', () => {
    const semua = ringkasMetode(ROWS);
    expect(semua.tunai).toMatchObject({ masuk: 1_000_000, keluar: 400_000, saldo: 600_000, jumlahTransaksi: 4 });
    expect(semua.nonTunai).toMatchObject({ masuk: 7_000_000, keluar: 2_200_000, saldo: 4_800_000, jumlahTransaksi: 7 });
    expect(semua.totalMasuk).toBe(8_000_000);
    expect(semua.totalKeluar).toBe(2_600_000);
    expect(semua.saldo).toBe(5_400_000);
    expect(semua.semuaNonTunai).toHaveLength(3);

    const sebagian = ringkasMetode(ROWS, [1, 2]);
    expect(sebagian.tunai.saldo).toBe(600_000);
    expect(sebagian.nonTunai).toMatchObject({ masuk: 6_500_000, keluar: 2_000_000, saldo: 4_500_000, jumlahTransaksi: 5 });
    expect(sebagian.nonTunai.rows.map((r) => r.nama)).toEqual(['Transfer Bank', 'QRIS']);

    const kosongNonTunai = ringkasMetode(ROWS, []);
    expect(kosongNonTunai.nonTunai).toMatchObject({ masuk: 0, keluar: 0, saldo: 0, jumlahTransaksi: 0 });
    expect(kosongNonTunai.saldo).toBe(600_000);
  });
});
