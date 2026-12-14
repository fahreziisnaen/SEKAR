import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Icon, type NamaIkon } from '../components/icons';
import { GagalMemuat, Memuat } from '../components/Status';
import { useToast } from '../components/Toast';
import { Button, cx } from '../components/ui';
import { useEventAktif } from '../hooks/eventAktif';
import {
  useDokumen,
  useEventDetail,
  useEvents,
  useHariIni,
  useLaporanKategori,
  useLaporanMetode,
  useMaster,
  useOrganisasiPublik,
  usePeserta,
  useRekap,
  useTransaksi,
  useTugas,
  useVendor,
} from '../hooks/queries';
import { namaFileCsv, unduhCsv, type Sel } from '../lib/ekspor';
import { formatTanggalPanjang } from '../lib/format';
import { barisLaporan, isMetodeTunai, margin, ringkas, ringkasKategori, ringkasMetode } from '../lib/keuangan';
import { LABEL_STATUS_EVENT, STATUS_EVENT } from '../lib/label';
import { daftarPeriode, queryPeriode } from '../lib/tanggal';
import type { EventDetail, EventRingkas, StatusEvent } from '../types';
import { EventOverview } from '../features/event/EventOverview';
import { LaporanAdministrasi, LaporanKategori, LaporanKeuangan, LaporanMetode, RekapEvent, barisAdministrasi } from '../features/laporan/Seksi';

type Jenis = 'ringkasan' | 'keuangan' | 'pemasukan' | 'pengeluaran' | 'kategori' | 'metode' | 'profit' | 'rekap' | 'administrasi';

const JENIS: [Jenis, string, string, NamaIkon][] = [
  ['ringkasan', 'Ringkasan Event', 'Informasi & status event', 'cal'],
  ['keuangan', 'Laporan Keuangan', 'Semua transaksi & saldo', 'wallet'],
  ['pemasukan', 'Laporan Pemasukan', 'Rincian dana masuk', 'up'],
  ['pengeluaran', 'Laporan Pengeluaran', 'Rincian dana keluar', 'down'],
  ['kategori', 'Per Kategori', 'Total masuk & keluar per kategori', 'chart'],
  ['metode', 'Per Metode', 'Rekap tunai vs non-tunai', 'card'],
  ['profit', 'Keuntungan / Kerugian', 'Perbandingan antar event', 'trend'],
  ['rekap', 'Rekap Event', 'Semua event dalam satu tabel', 'list'],
  ['administrasi', 'Administrasi', 'Dokumen, peserta, vendor', 'file'],
];

const kelasFilter = 'flex flex-col gap-1.5 text-xs font-semibold text-ink-muted';
const kelasSelect = 'rounded-[10px] border border-line-input bg-white px-3 py-2.5 text-[13px] font-semibold text-navy disabled:cursor-not-allowed disabled:opacity-55';

/** Isi laporan; setiap jenis hanya memuat data yang ia butuhkan. */
function useDataLaporan(
  jenis: Jenis,
  event: EventRingkas,
  rentang: { dari: string | null; sampai: string | null },
  qsRekap: string,
  qsKategori: string | null,
  qsMetode: string | null,
) {
  const perTransaksi = jenis === 'keuangan' || jenis === 'pemasukan' || jenis === 'pengeluaran';
  const antarEvent = jenis === 'profit' || jenis === 'rekap';
  const perAdministrasi = jenis === 'administrasi';
  return {
    tx: useTransaksi(perTransaksi ? event.id : undefined, rentang),
    rekap: useRekap(antarEvent ? qsRekap : null),
    kategori: useLaporanKategori(qsKategori),
    metode: useLaporanMetode(qsMetode),
    detail: useEventDetail(jenis === 'ringkasan' || perAdministrasi ? event.id : undefined),
    dokumen: useDokumen(perAdministrasi ? event.id : undefined),
    peserta: usePeserta(perAdministrasi ? event.id : undefined),
    vendor: useVendor(perAdministrasi ? event.id : undefined),
    tugas: useTugas(perAdministrasi ? event.id : undefined),
  };
}

function Ringkasan({ event }: { event: EventDetail | undefined }) {
  return event ? <EventOverview event={event} /> : <Memuat varian="tabel" baris={6} className="rounded-[20px] border border-line bg-white" />;
}

export function LaporanPage() {
  const { event, pilih } = useEventAktif();
  const events = useEvents().data ?? [];
  const master = useMaster().data;
  const org = useOrganisasiPublik().data;
  const toast = useToast();
  const hari = useHariIni();
  const [params, setParams] = useSearchParams();

  const jenis: Jenis = JENIS.find(([k]) => k === params.get('jenis'))?.[0] ?? 'keuangan';
  const periodeList = daftarPeriode(hari);
  const periode = periodeList.find((p) => p.kunci === params.get('periode')) ?? periodeList[0];
  const status: StatusEvent | 'semua' = STATUS_EVENT.find((s) => s === params.get('status')) ?? 'semua';
  const isKategori = jenis === 'kategori';
  const isMetode = jenis === 'metode';
  const pakaiCakupanSemua = isKategori || isMetode;
  const pakaiKategori = jenis === 'keuangan' || jenis === 'pemasukan' || jenis === 'pengeluaran';
  const semuaEvent = pakaiCakupanSemua && params.get('cakupan') === 'semua';
  const antarEvent = jenis === 'profit' || jenis === 'rekap';
  const pakaiStatus = antarEvent || semuaEvent;
  const pakaiPeriode = jenis !== 'ringkasan' && jenis !== 'administrasi';
  const rentang = pakaiPeriode ? periode : periodeList[0];
  const qsRekap = queryPeriode(rentang, { status: status === 'semua' ? undefined : status });
  const qsCakupan = (aktif: boolean) =>
    aktif && (semuaEvent || event)
      ? queryPeriode(rentang, semuaEvent ? { status: status === 'semua' ? undefined : status } : { eventId: String(event!.id) })
      : null;
  const qsKategori = qsCakupan(isKategori);
  const qsMetode = qsCakupan(isMetode);

  // `null` = seluruh pilihan non-tunai aktif secara bawaan.
  const [nonTunaiDipilih, setNonTunaiDipilih] = useState<number[] | null>(null);

  const kategoriMaster = master?.kategori ?? [];
  const kategoriMasuk = kategoriMaster.filter((k) => k.jenis === 'masuk');
  const kategoriKeluar = kategoriMaster.filter((k) => k.jenis === 'keluar');
  const kategoriOpsi = jenis === 'pemasukan' ? kategoriMasuk : jenis === 'pengeluaran' ? kategoriKeluar : kategoriMaster;
  const kategoriParam = Number(params.get('kategori'));
  const kategoriId = pakaiKategori && Number.isInteger(kategoriParam) && kategoriParam > 0 ? kategoriParam : null;
  const kategoriTerpilih = kategoriId && master ? (kategoriOpsi.find((k) => k.id === kategoriId) ?? null) : null;
  const filterKategoriId = master ? (kategoriTerpilih?.id ?? null) : kategoriId;

  const ubah = (k: string, v: string, bawaan: string) =>
    setParams(
      (p) => {
        if (v === bawaan) p.delete(k);
        else p.set(k, v);
        if (k === 'jenis') {
          if (v !== 'kategori' && v !== 'metode') p.delete('cakupan');
          if (v !== 'keuangan' && v !== 'pemasukan' && v !== 'pengeluaran') p.delete('kategori');
          else if (v !== 'keuangan') {
            const ada = kategoriMaster.find((x) => x.id === Number(p.get('kategori')));
            if (ada && ada.jenis !== (v === 'pemasukan' ? 'masuk' : 'keluar')) p.delete('kategori');
          }
        }
        return p;
      },
      { replace: true },
    );

  // Hook dipanggil tanpa syarat; tanpa event, AppShell sudah menampilkan keadaan kosong.
  const data = useDataLaporan(jenis, event ?? ({ id: 0 } as EventRingkas), rentang, qsRekap, qsKategori, qsMetode);
  if (!event) return null;
  const label = JENIS.find(([k]) => k === jenis)![1];
  const txTersaring = filterKategoriId ? (data.tx.data ?? []).filter((x) => x.kategori.id === filterKategoriId) : (data.tx.data ?? []);
  const r = ringkas(txTersaring);
  const sumberMetode = master?.metode ?? (data.metode.data ?? []).map((m) => m.metode);
  const nonTunaiMetode = sumberMetode.filter((m) => !isMetodeTunai(m.nama));
  const toggleNonTunai = (id: number) => {
    const semuaIds = nonTunaiMetode.map((m) => m.id);
    setNonTunaiDipilih((prev) => {
      const saatIni = prev ?? semuaIds;
      const lanjut = saatIni.includes(id) ? saatIni.filter((x) => x !== id) : [...saatIni, id];
      return lanjut.length === semuaIds.length ? null : lanjut;
    });
  };

  const barisCsv = (): Sel[][] | null => {
    if (jenis === 'keuangan' || jenis === 'pemasukan' || jenis === 'pengeluaran') {
      if (!data.tx.data) return null;
      const f = jenis === 'pemasukan' ? 'masuk' : jenis === 'pengeluaran' ? 'keluar' : null;
      return [
        ['Tanggal', 'Keterangan', 'Kategori', 'Metode', 'Pemasukan', 'Pengeluaran', 'Saldo'],
        ...barisLaporan(r.list, f).rows.map(({ tx, saldo }) => [tx.tanggal, tx.keterangan, tx.kategori.nama, tx.metode.nama, tx.jenis === 'masuk' ? tx.nominal : '', tx.jenis === 'keluar' ? tx.nominal : '', saldo]),
      ];
    }
    if (isKategori) {
      if (!data.kategori.data) return null;
      const rk = ringkasKategori(data.kategori.data);
      const barisJenis = (labelJenis: string, list: typeof rk.masuk) => list.map((b) => [labelJenis, b.nama, b.jumlahTransaksi, b.porsi, b.total]);
      return [
        ['Jenis', 'Kategori', 'Jumlah Transaksi', 'Porsi (%)', 'Total'],
        ...barisJenis('Pemasukan', rk.masuk),
        ['Total Pemasukan', '', rk.jumlahTransaksiMasuk, rk.masuk.length ? 100 : 0, rk.totalMasuk],
        ...barisJenis('Pengeluaran', rk.keluar),
        ['Total Pengeluaran', '', rk.jumlahTransaksiKeluar, rk.keluar.length ? 100 : 0, rk.totalKeluar],
        ['Selisih (Keuntungan/Kerugian)', '', rk.jumlahTransaksiMasuk + rk.jumlahTransaksiKeluar, '', rk.saldo],
      ];
    }
    if (isMetode) {
      if (!data.metode.data) return null;
      const rm = ringkasMetode(data.metode.data, nonTunaiDipilih);
      return [
        ['Kelompok', 'Metode', 'Jumlah Transaksi', 'Pemasukan', 'Pengeluaran', 'Saldo'],
        ['Tunai', 'Semua metode tunai', rm.tunai.jumlahTransaksi, rm.tunai.masuk, rm.tunai.keluar, rm.tunai.saldo],
        ['Non-Tunai', rm.nonTunai.rows.map((x) => x.nama).join(', ') || '-', rm.nonTunai.jumlahTransaksi, rm.nonTunai.masuk, rm.nonTunai.keluar, rm.nonTunai.saldo],
        ...[...rm.tunai.rows, ...rm.nonTunai.rows].map((row) => [
          row.kelompok === 'tunai' ? 'Tunai' : 'Non-Tunai',
          row.nama,
          row.jumlahTransaksi,
          row.masuk,
          row.keluar,
          row.saldo,
        ]),
        ['Total', '', rm.totalTransaksi, rm.totalMasuk, rm.totalKeluar, rm.saldo],
      ];
    }
    if (antarEvent) {
      if (!data.rekap.data) return null;
      return [
        ['Event', 'Tanggal', 'Status', 'Pemasukan', 'Pengeluaran', 'Untung/Rugi', 'Margin (%)'],
        ...data.rekap.data.map(({ event: x, masuk, keluar, jumlahTransaksi }) => [
          x.nama,
          x.tanggal,
          LABEL_STATUS_EVENT[x.status],
          masuk,
          keluar,
          masuk - keluar,
          jumlahTransaksi ? margin({ masuk, saldo: masuk - keluar }) : '',
        ]),
      ];
    }
    if (jenis === 'administrasi') {
      const { detail, dokumen, peserta, vendor, tugas } = data;
      if (!detail.data || !dokumen.data || !peserta.data || !vendor.data || !tugas.data) return null;
      return [['Aspek', 'Ringkasan', 'Catatan'], ...barisAdministrasi(detail.data, { dokumen: dokumen.data, peserta: peserta.data, vendor: vendor.data, tugas: tugas.data })];
    }
    return [
      ['Informasi', 'Nilai'],
      ['Nama event', event.nama],
      ['Tanggal', formatTanggalPanjang(event.tanggal)],
      ['Jam', event.waktu ?? '-'],
      ['Lokasi', [event.venue, event.lokasi].filter(Boolean).join(', ')],
      ['PIC', event.pic.nama],
      ['Status', LABEL_STATUS_EVENT[event.status]],
      ['Progres (%)', event.progress],
      ['Total pemasukan', event.masuk],
      ['Total pengeluaran', event.keluar],
      ['Saldo', event.masuk - event.keluar],
    ];
  };

  const eksporExcel = () => {
    const baris = barisCsv();
    if (!baris) return toast('Data laporan masih dimuat. Coba lagi sebentar.');
    unduhCsv(namaFileCsv(label, antarEvent || semuaEvent ? 'semua event' : event.nama, ...(kategoriTerpilih ? [kategoriTerpilih.nama] : [])), baris);
    toast(`Menyiapkan ${label} (Excel)…`);
  };

  const eksporPdf = () => {
    toast(`Menyiapkan ${label} (PDF)…`);
    // Beri waktu toast tampil sebelum dialog cetak memblokir halaman.
    setTimeout(() => window.print(), 300);
  };

  const { tx, rekap, kategori, metode, detail, dokumen, peserta, vendor, tugas } = data;
  let isi: ReactNode;
  if (jenis === 'ringkasan') isi = detail.isError ? <GagalMemuat error={detail.error} onRetry={() => void detail.refetch()} /> : <Ringkasan event={detail.data} />;
  else if (isKategori)
    isi = kategori.isPending ? (
      <Memuat varian="tabel" baris={6} className="rounded-[20px] border border-line bg-white" />
    ) : kategori.isError ? (
      <GagalMemuat error={kategori.error} onRetry={() => void kategori.refetch()} />
    ) : (
      <LaporanKategori
        event={semuaEvent ? null : event}
        rows={kategori.data}
        periodeLabel={periode.label}
        statusLabel={semuaEvent && status !== 'semua' ? LABEL_STATUS_EVENT[status] : null}
      />
    );
  else if (isMetode)
    isi = metode.isPending ? (
      <Memuat varian="tabel" baris={6} className="rounded-[20px] border border-line bg-white" />
    ) : metode.isError ? (
      <GagalMemuat error={metode.error} onRetry={() => void metode.refetch()} />
    ) : (
      <LaporanMetode
        event={semuaEvent ? null : event}
        rows={metode.data}
        nonTunaiDipilih={nonTunaiDipilih}
        periodeLabel={periode.label}
        statusLabel={semuaEvent && status !== 'semua' ? LABEL_STATUS_EVENT[status] : null}
      />
    );
  else if (antarEvent)
    isi = rekap.isPending ? <Memuat varian="tabel" baris={6} className="rounded-[20px] border border-line bg-white" /> : rekap.isError ? <GagalMemuat error={rekap.error} onRetry={() => void rekap.refetch()} /> : <RekapEvent rows={rekap.data} organisasi={org?.nama ?? null} />;
  else if (jenis === 'administrasi') {
    const qs = [detail, dokumen, peserta, vendor, tugas];
    const gagal = qs.find((q) => q.isError);
    isi = gagal ? (
      <GagalMemuat error={gagal.error} onRetry={() => qs.forEach((q) => void q.refetch())} />
    ) : detail.data && dokumen.data && peserta.data && vendor.data && tugas.data ? (
      <LaporanAdministrasi event={detail.data} data={{ dokumen: dokumen.data, peserta: peserta.data, vendor: vendor.data, tugas: tugas.data }} />
    ) : (
      <Memuat varian="tabel" baris={6} className="rounded-[20px] border border-line bg-white" />
    );
  } else isi = tx.isPending ? <Memuat varian="tabel" baris={6} className="rounded-[20px] border border-line bg-white" /> : tx.isError ? <GagalMemuat error={tx.error} onRetry={() => void tx.refetch()} /> : <LaporanKeuangan event={event} r={r} jenis={jenis} kategoriNama={kategoriTerpilih?.nama} />;

  return (
    <div className="flex animate-fade-up flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="m-0 font-display text-[26px] sm:text-[32px] font-bold tracking-[-.02em] text-navy">Laporan</h1>
          <div className="mt-1 text-xs sm:text-sm text-ink-slate">Susun laporan resmi event untuk tim dan mitra{org?.nama ? ` ${org.nama}` : ''}.</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={eksporExcel} className="flex items-center gap-1.5 border-success-line px-3.5 sm:px-4 py-2 sm:py-[11px] text-xs sm:text-[13px] font-bold text-success-ink hover:border-success-line hover:bg-success-pale">
            Export Excel
          </Button>
          <Button variant="navy" onClick={eksporPdf} className="flex items-center gap-1.5 px-3.5 sm:px-4 py-2 sm:py-[11px] text-xs sm:text-[13px]">
            Export PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3 rounded-[18px] border border-line bg-white p-3.5 sm:p-4 print:hidden">
        <label className={kelasFilter}>
          Event
          <select
            value={antarEvent || semuaEvent ? '' : event.id}
            disabled={antarEvent}
            onChange={(ev) => {
              const v = ev.target.value;
              if (v === '') ubah('cakupan', 'semua', '');
              else {
                if (semuaEvent) ubah('cakupan', '', '');
                pilih(Number(v));
              }
            }}
            className={kelasSelect}
          >
            {(antarEvent || pakaiCakupanSemua) && <option value="">Seluruh event</option>}
            {events.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nama}
              </option>
            ))}
          </select>
        </label>
        <label className={kelasFilter}>
          Periode
          <select value={pakaiPeriode ? periode.kunci : periodeList[0].kunci} disabled={!pakaiPeriode} onChange={(ev) => ubah('periode', ev.target.value, periodeList[0].kunci)} className={kelasSelect}>
            {periodeList.map((p) => (
              <option key={p.kunci} value={p.kunci}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className={kelasFilter}>
          Status
          <select value={pakaiStatus ? status : 'semua'} disabled={!pakaiStatus} onChange={(ev) => ubah('status', ev.target.value, 'semua')} className={kelasSelect}>
            <option value="semua">Semua status</option>
            {STATUS_EVENT.map((s) => (
              <option key={s} value={s}>
                {LABEL_STATUS_EVENT[s]}
              </option>
            ))}
          </select>
        </label>
        <label className={kelasFilter}>
          Kategori
          <select
            value={pakaiKategori && filterKategoriId ? String(filterKategoriId) : ''}
            disabled={!pakaiKategori}
            onChange={(ev) => ubah('kategori', ev.target.value, '')}
            className={kelasSelect}
          >
            <option value="">Semua kategori</option>
            {jenis === 'keuangan' ? (
              <>
                {kategoriMasuk.length > 0 && (
                  <optgroup label="Pemasukan">
                    {kategoriMasuk.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama}
                      </option>
                    ))}
                  </optgroup>
                )}
                {kategoriKeluar.length > 0 && (
                  <optgroup label="Pengeluaran">
                    {kategoriKeluar.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama}
                      </option>
                    ))}
                  </optgroup>
                )}
              </>
            ) : (
              kategoriOpsi.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ))
            )}
          </select>
        </label>
      </div>

      {isMetode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-line bg-white px-4 py-3.5 print:hidden">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
            <span className="text-xs font-semibold text-ink-muted">Pilihan Non-Tunai:</span>
            {nonTunaiMetode.length === 0 ? (
              <span className="text-xs text-ink-muted">Belum ada metode non-tunai.</span>
            ) : (
              <div role="group" aria-label="Pilihan metode non-tunai" className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {nonTunaiMetode.map((m) => {
                  const checked = nonTunaiDipilih === null || nonTunaiDipilih.includes(m.id);
                  return (
                    <label key={m.id} className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-navy select-none">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleNonTunai(m.id)}
                        className="size-4 cursor-pointer rounded accent-primary"
                      />
                      <span>{m.nama}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          {nonTunaiMetode.length > 1 && (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setNonTunaiDipilih(null)}
                className="cursor-pointer border-none bg-transparent p-0 font-semibold text-primary hover:underline"
              >
                Pilih semua
              </button>
              <span className="text-line-strong">·</span>
              <button
                type="button"
                onClick={() => setNonTunaiDipilih([])}
                className="cursor-pointer border-none bg-transparent p-0 font-semibold text-ink-muted hover:text-navy hover:underline"
              >
                Kosongkan
              </button>
            </div>
          )}
        </div>
      )}

      <div role="tablist" aria-label="Jenis laporan" className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2.5 sm:gap-3 print:hidden">
        {JENIS.map(([k, l, desc, icon]) => {
          const on = k === jenis;
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => ubah('jenis', k, 'keuangan')}
              className={cx(
                'group flex cursor-pointer flex-col items-start gap-2.5 sm:gap-3 rounded-2xl border p-3 sm:p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-card active:scale-[0.98]',
                on ? 'border-navy bg-navy' : 'border-line bg-white hover:border-line-dash',
              )}
            >
              <span className={cx('flex size-8 sm:size-[34px] items-center justify-center rounded-[10px]', on ? 'bg-accent/18 text-accent' : 'bg-canvas text-navy')}>
                <Icon name={icon} size={17} />
              </span>
              <span className="flex flex-col gap-0.5 sm:gap-[3px]">
                <span className={cx('truncate max-w-full text-xs sm:text-[13px] font-bold', on ? 'text-white' : 'text-navy')}>{l}</span>
                <span className={cx('line-clamp-2 text-[10px] sm:text-[11px]', on ? 'text-on-navy-soft' : 'text-ink-muted')}>{desc}</span>
              </span>
            </button>
          );
        })}
      </div>

      {isi}
    </div>
  );
}
