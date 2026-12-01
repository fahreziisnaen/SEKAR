import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, StatusEvent } from '../generated/prisma/client.js';
import { keAngka } from '../lib/angka.js';
import { prisma } from '../lib/prisma.js';
import { keIso } from '../lib/tanggal.js';
import { requireAuth } from '../middleware/auth.js';
import { pastikanEvent } from '../services/event.js';
import { STATUS_EVENT } from './event.js';
import { filterRentang } from './transaksi.js';

export const laporanRouter = Router();
laporanRouter.use(requireAuth);

const rekapSchema = z.object({ status: z.enum(STATUS_EVENT).optional() });
const kategoriSchema = z.object({
  eventId: z.coerce.number().int().positive().optional(),
  status: z.enum(STATUS_EVENT).optional(),
});

/** Untung/rugi per event; `dari`/`sampai` membatasi transaksi yang dihitung, `status` membatasi event. */
laporanRouter.get('/rekap', async (req, res) => {
  const { status } = rekapSchema.parse(req.query);
  const tanggal = filterRentang(req.query);
  const events = await prisma.event.findMany({
    where: status ? { status: status as StatusEvent } : {},
    orderBy: [{ tanggal: 'desc' }, { id: 'desc' }],
    select: { id: true, nama: true, tanggal: true, status: true },
  });
  const sums = events.length
    ? await prisma.transaksi.groupBy({
        by: ['eventId', 'jenis'],
        where: { eventId: { in: events.map((e) => e.id) }, tanggal },
        _sum: { nominal: true },
        _count: { _all: true },
      })
    : [];
  const rows = events.map((e) => {
    const milik = sums.filter((s) => s.eventId === e.id);
    const total = (jenis: 'masuk' | 'keluar') => keAngka(milik.find((s) => s.jenis === jenis)?._sum.nominal);
    return {
      event: { ...e, tanggal: keIso(e.tanggal) },
      masuk: total('masuk'),
      keluar: total('keluar'),
      jumlahTransaksi: milik.reduce((n, s) => n + s._count._all, 0),
    };
  });
  res.json({ rekap: rows });
});

/** Total pemasukan dan pengeluaran per kategori; dapat difilter per event, status event, dan periode tanggal. */
laporanRouter.get('/kategori', async (req, res) => {
  const { eventId, status } = kategoriSchema.parse(req.query);
  const tanggal = filterRentang(req.query);
  if (eventId) await pastikanEvent(eventId);
  const where: Prisma.TransaksiWhereInput = {
    ...(eventId ? { eventId } : status ? { event: { status: status as StatusEvent } } : {}),
    tanggal,
  };
  const [kategoris, sums] = await Promise.all([
    prisma.kategoriKeuangan.findMany({ select: { id: true, nama: true } }),
    prisma.transaksi.groupBy({
      by: ['kategoriId', 'jenis'],
      where,
      _sum: { nominal: true },
      _count: { _all: true },
    }),
  ]);
  const namaMap = new Map(kategoris.map((k) => [k.id, k.nama]));
  const rows = sums
    .map((s) => ({
      kategori: {
        id: s.kategoriId,
        nama: namaMap.get(s.kategoriId) ?? '—',
        jenis: s.jenis as 'masuk' | 'keluar',
      },
      total: keAngka(s._sum.nominal),
      jumlahTransaksi: s._count._all,
    }))
    .sort((a, b) => b.total - a.total || a.kategori.nama.localeCompare(b.kategori.nama));
  res.json({ kategori: rows });
});
