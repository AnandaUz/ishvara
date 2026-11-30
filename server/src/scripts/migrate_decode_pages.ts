import "../../../_base/server/config.js";
import { connectDB } from "../../../_base/server/db.js";
import Pages from "../models/Pages.js";
import Guest from "../models/Guest.js";
import Company from "../models/Company.js";
import { safeDecodeURI } from "../../../shared/utils/pathUtils.js";
import mongoose from "mongoose";

function remapBuffer(buf: Buffer, dupMap: Map<number, number>): boolean {
  let changed = false;
  let offset = 0;
  const len = buf.length;

  while (offset + 1 < len) {
    const word = (buf[offset] << 8) | buf[offset + 1];
    const code = (word >> 10) & 0x3f;

    if (code === 0) {
      if (offset + 10 <= len) {
        const pageId = (buf[offset + 8] << 8) | buf[offset + 9];
        if (dupMap.has(pageId)) {
          const target = dupMap.get(pageId)!;
          buf[offset + 8] = (target >> 8) & 0xff;
          buf[offset + 9] = target & 0xff;
          changed = true;
        }
        offset += 10;
        continue;
      } else {
        break;
      }
    }
    offset += 2;
  }

  return changed;
}

export async function runMigration() {
  console.log("=== Старт миграции декодирования URL страниц ===");
  const startTime = Date.now();

  await connectDB();

  const allPages = await Pages.find().lean();
  console.log(`Всего страниц в базе: ${allPages.length}`);

  // 1. Группируем по декодированному пути
  const groups = new Map<string, number[]>();
  const pageMap = new Map<number, string>();

  for (const p of allPages) {
    if (!p.path) continue;
    pageMap.set(p._id as number, p.path);
    const decoded = safeDecodeURI(p.path);
    if (!groups.has(decoded)) {
      groups.set(decoded, []);
    }
    groups.get(decoded)!.push(p._id as number);
  }

  const dupMap = new Map<number, number>(); // duplicateId -> primaryId
  const pagesToUpdate: Array<{ id: number; newPath: string }> = [];

  for (const [decodedPath, ids] of groups.entries()) {
    // Сортируем ID по возрастанию, первый — основной
    ids.sort((a, b) => a - b);
    const primaryId = ids[0];
    const primaryCurrentPath = pageMap.get(primaryId);

    if (primaryCurrentPath !== decodedPath) {
      pagesToUpdate.push({ id: primaryId, newPath: decodedPath });
    }

    if (ids.length > 1) {
      for (let i = 1; i < ids.length; i++) {
        dupMap.set(ids[i], primaryId);
      }
    }
  }

  console.log(`Страниц для переименования: ${pagesToUpdate.length}`);
  console.log(`Дубликатов для слияния: ${dupMap.size}`);

  // 2. Обновляем ссылки на дубликаты в Guest и Company
  if (dupMap.size > 0) {
    console.log("\n[1/4] Переназначение дубликатов в Guest и Company...");
    const dupIds = Array.from(dupMap.keys());

    // Обновляем Company.pageIds
    for (const [dupId, primaryId] of dupMap.entries()) {
      await Company.updateMany(
        { pageIds: dupId },
        { $addToSet: { pageIds: primaryId } }
      );
      await Company.updateMany(
        { pageIds: dupId },
        { $pull: { pageIds: dupId } }
      );
    }

    // Обновляем Guest.pages
    for (const [dupId, primaryId] of dupMap.entries()) {
      await Guest.updateMany(
        { pages: dupId },
        { $addToSet: { pages: primaryId } }
      );
      await Guest.updateMany(
        { pages: dupId },
        { $pull: { pages: dupId } }
      );
    }

    // Обновляем упакованные события в Guest.events (2-байтовый Buffer)
    const guestsWithDup = await Guest.find(
      { pages: { $in: Array.from(dupMap.values()) } },
      { _id: 1, events: 1 }
    ).lean();

    let remappedGuests = 0;
    for (const g of guestsWithDup) {
      let rawBuf: Buffer | null = null;
      if (Buffer.isBuffer(g.events)) {
        rawBuf = g.events;
      } else if (g.events && (g.events as any).buffer) {
        rawBuf = (g.events as any).buffer;
      }

      if (rawBuf) {
        const buf = Buffer.from(rawBuf);
        const changed = remapBuffer(buf, dupMap);
        if (changed) {
          await Guest.updateOne({ _id: g._id }, { $set: { events: buf } });
          remappedGuests++;
        }
      }
    }
    console.log(`[1/4] Обновлено гостей с переназначенными событиями: ${remappedGuests}`);

    // Удаляем документы дубликатов из Pages
    console.log("\n[2/4] Удаление дубликатов из Pages...");
    const delRes = await Pages.deleteMany({ _id: { $in: dupIds } });
    console.log(`[2/4] Удалено дубликатов: ${delRes.deletedCount}`);
  }

  // 3. Обновляем оставшиеся страницы с закодированными путями
  console.log("\n[3/4] Обновление путей на декодированные в Pages...");
  let updatedCount = 0;
  const BATCH_SIZE = 500;
  for (let i = 0; i < pagesToUpdate.length; i += BATCH_SIZE) {
    const chunk = pagesToUpdate.slice(i, i + BATCH_SIZE);
    const ops = chunk.map((item) => ({
      updateOne: {
        filter: { _id: item.id },
        update: { $set: { path: item.newPath } },
      },
    }));
    const res = await Pages.bulkWrite(ops);
    updatedCount += res.modifiedCount;
  }
  console.log(`[3/4] Успешно обновлено документов Pages: ${updatedCount}`);

  // 4. Проверка результата
  console.log("\n[4/4] Итоговая валидация...");
  const remainingEncoded = await Pages.countDocuments({ path: /%[0-9a-fA-F]{2}/ });
  const totalAfter = await Pages.countDocuments();
  console.log(`Осталось страниц с %: ${remainingEncoded}`);
  console.log(`Всего страниц после миграции: ${totalAfter}`);
  console.log(`Миграция завершена за ${Date.now() - startTime} мс.`);
}

runMigration()
  .then(async () => {
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("Ошибка миграции:", err);
    await mongoose.disconnect();
    process.exit(1);
  });
