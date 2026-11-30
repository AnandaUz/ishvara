import { IGuest } from "../../../shared/types/IGuest.js";
import { normalizeEvents } from "../../../shared/utils/eventCodec.js";
import Guest from "../models/Guest.js";
import { ServerTools } from "../utils/ServerTools.js";

import {
  CLIENT_EVENTS,
  CLIENT_EVENTS_TOOLS,
} from "../../../shared/types/ClientEvents.js";
import { TAGS } from "../../../shared/types/Tags.js";

import { Request, Response } from "express";
import { IPages } from "../../../shared/types/IPages.js";

import Pages from "../models/Pages.js";
import Company from "../models/Company.js";
import { safeDecodeURI } from "../../../shared/utils/pathUtils.js";

// const ToolsForBase = {
//   arhivGuest: async (guest: IGuest) => {
//     if (!guest.lastChange && guest.createdAt)
//       guest.lastChange = guest.createdAt;
//     Object.keys(guest).forEach((key) => {
//       if (
//         key !== "_id" &&
//         key !== "projectId" &&
//         key !== "lastChange" &&
//         key !== "tg" &&
//         key !== "companyId" &&
//         key !== "adsetId"
//         // key !== "adId"
//       ) {
//         (guest as any)[key] = null;
//       }
//     });
//     // await Guest.updateOne({ _id: guest._id }, guest);
//     return guest;
//   },
// };

class PagesStatistics {
  pagesMap = new Map<string, number>();
  maxId = 0;
  newPages: IPages[] = [];
  // загружаем один раз
  allPages: IPages[] = [];
  res?: Response;
  req?: Request;

  async init(res: Response) {
    this.res = res;
    this.allPages = await Pages.find();

    this.allPages.forEach((p) => {
      this.pagesMap.set(p.path || "", (p._id as number) || 1);
      if ((p._id as number) > this.maxId) this.maxId = p._id as number;
    });
  }

  findOrCreatePage(rawPath: string) {
    const path = safeDecodeURI(rawPath);
    if (this.pagesMap.has(path)) return this.pagesMap.get(path)!;

    this.maxId++;
    this.pagesMap.set(path, this.maxId);
    this.newPages.push({ _id: this.maxId, path }); // копим новые
    return this.maxId;
  }

  async saveNewPages() {
    await Pages.bulkWrite(
      this.newPages.map((p) => ({
        insertOne: { document: p },
      })),
    );
  }
}

async function getCompanyPageIds(
  companyId?: any,
  pageIds?: any,
): Promise<number[] | null> {
  if (pageIds && typeof pageIds === "string") {
    const ids = pageIds
      .split(",")
      .map(Number)
      .filter((n) => !isNaN(n));
    if (ids.length > 0) return ids;
  }
  if (
    companyId &&
    typeof companyId === "string" &&
    companyId !== "all" &&
    companyId !== "-1" &&
    companyId !== "-2"
  ) {
    try {
      const comp = await Company.findById(companyId);
      if (comp && comp.pageIds && comp.pageIds.length > 0) {
        return comp.pageIds;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export const StatisticsController = {
  findUnregistredEvents: async (req: Request, res: Response) => {
    // Allow cross‑origin requests for SSE (development only)
    // 1. Отключаем таймаут для этого запроса
    req.setTimeout(0);

    // Также можно отключить таймаут на уровне сокета (для надежности)
    req.socket.setTimeout(0);

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    // Flush headers to ensure SSE starts immediately
    if (res.flushHeaders) {
      res.flushHeaders();
    }
    res.write(`data: Загружаю данные ...\n\n`);
    res.flush();

    const guests = await Guest.find().sort({ createdAt: -1 }); //.limit(100);

    res.write(`data: ${guests.length} ...\n\n`);
    res.flush();

    // Optional heartbeat to keep connection alive (every 15 seconds)
    // const heartbeat = setInterval(() => {
    //   res.write(`:heartbeat\n\n`);
    // }, 15000);

    // let t = 50;
    for (let i = 0; i < guests.length; i++) {
      // if (t-- < 0) break;
      const guest = guests[i] as unknown as IGuest;
      if (!guest) continue;
      const e = normalizeEvents(guest.events);
      let newEventsStr = "";
      let events: Array<number | string> = [];
      if (e && e.length > 0) {
        //{"events":[["t1782360861713","/tours"],[8.9,2],[49,3],[86.9,4],[113.8,5],[158.3,"c"],[160.2,"open-tour-details"],[160.2,"c"],[160.4,"open-tour-details"],[160.4,"c"],[160.6,9],

        e.forEach((val) => {
          // const v0 = val[0];
          const v1 = val[1];

          const ex = events.find((el) => {
            return el === v1;
          });
          if (!ex) {
            if (!v1) {
              console.log("###");
            } else if (!/\//.test(v1.toString())) {
              events.push(v1);
            }
          }
        });

        events.forEach((ev) => {
          const name = CLIENT_EVENTS_TOOLS.oldCodeToName.get(ev);
          if (name) {
            // newEventsStr += `<span class="ev_name"> ${name} </span>`;
          } else {
            newEventsStr += `<span class="ev_code"> ${ev} </span>`;
          }
        });
        // newEventsStr += "<br/>";
        if (newEventsStr.length) {
          // res.write(`data: ${events.join(",")}\n\n`);
          // res.write(`data: --- ${JSON.stringify({ events: e })}\n\n`);
          res.write(`data: ${newEventsStr} \n\n`);
          res.flush();
        }
        // res.write(`data: ${i} \n\n`);
        // res.flush();

        // 🔥 КРИТИЧЕСКИЙ МОМЕНТ ДЛЯ БОЛЬШИХ ОБЪЕМОВ:
        // Каждые 100 итераций даем Node.js паузу в 1 миллисекунду.
        // Это освобождает Event Loop и позволяет серверу физически отправить буфер в сеть.
        if (i % 100 === 0) {
          await new Promise((resolve) => setTimeout(resolve, 1));
        }
      }
    }

    // clearInterval(heartbeat);

    res.write(`data: "КОНЕЦ ПОТОКА" \n\n`);

    res.write(`event: end\n`);
    res.write(`data: stream_finished\n\n`);
    res.end();
  },
  setTags: async (req: Request, res: Response) => {
    // Allow cross‑origin requests for SSE (development only)
    // 1. Отключаем таймаут для этого запроса
    req.setTimeout(0);

    // Также можно отключить таймаут на уровне сокета (для надежности)
    req.socket.setTimeout(0);

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    // Flush headers to ensure SSE starts immediately
    if (res.flushHeaders) {
      res.flushHeaders();
    }
    res.write(`data: Установить теги, загружаю данные...\n\n`);
    res.flush();

    const totalCount = await Guest.countDocuments({ b: { $exists: false } });

    const pagesStatistics = new PagesStatistics();
    await pagesStatistics.init(res);

    res.write(`data: Найдено записей: ${totalCount} ...\n\n`);
    res.flush();

    const cursor = Guest.find({ b: { $exists: false } })
      .select("_id events tags pages")
      .sort({ createdAt: -1 })
      .lean()
      .cursor({ batchSize: 500 });

    let i = 0;
    let ttt = 0;
    const bulkOps: any[] = [];

    for await (const guestDoc of cursor) {
      i++;
      const guest = guestDoc as unknown as IGuest;
      if (!guest) continue;
      const e = normalizeEvents(guest.events);

      let fRefEventString = false;
      const pageIds: number[] = [];
      const events: Array<number | string> = [];

      if (e && e.length > 0) {
        e.forEach((val) => {
          const v0 = val[0];
          const v1 = val[1];

          // собираю информацию о страницах, чтобы потом сохранить их отдельно
          if (v0 && typeof v0 === "string" && v0.startsWith("t")) {
            let ind: number | null = null;
            if (v1 && typeof v1 === "string") {
              fRefEventString = true;
              ind = pagesStatistics.findOrCreatePage(v1 as string);
              val[1] = ind;
            } else {
              ind = v1 as number;
            }
            if (ind !== null && typeof ind === "number") {
              const ex = pageIds.find((el) => el === ind);
              if (!ex) {
                pageIds.push(ind);
              }
            }
          } else {
            const isExists = events.find((el) => el === v1);
            if (!isExists) {
              if (!v1) {
                console.log("Не нашёл объект");
              } else if (!/\//.test(v1.toString())) {
                events.push(v1);
              }
            }
          }
        });

        // назначение всех тегов
        const tags: Set<number> = new Set();

        events.forEach((ev) => {
          const code = CLIENT_EVENTS_TOOLS.oldCodeToCode.get(ev);

          // групповые теги
          switch (code) {
            case CLIENT_EVENTS.scroll.scroll1.code:
            case CLIENT_EVENTS.scroll.scroll2.code:
            case CLIENT_EVENTS.scroll.scroll3.code:
            case CLIENT_EVENTS.scroll.scroll4.code:
            case CLIENT_EVENTS.scroll.scroll5.code:
            case CLIENT_EVENTS.scroll.scroll6.code:
            case CLIENT_EVENTS.scroll.scroll7.code:
            case CLIENT_EVENTS.scroll.up.code:
            case CLIENT_EVENTS.scroll.down.code:
              tags.add(TAGS.scroll.was.code);
              break;
            case CLIENT_EVENTS.page.showTours.code:
              tags.add(TAGS.page.tours.code);
              break;
            case CLIENT_EVENTS.click.bookingForm.code:
              tags.add(TAGS.goals.middle.code);
              break;
            case CLIENT_EVENTS.click.topBaner.code:
            case CLIENT_EVENTS.click.copyBookingPhone.code:
              tags.add(TAGS.goals.top.code);
              break;
          }
          // events tags
          switch (code) {
            case CLIENT_EVENTS.click.topBaner.code:
              tags.add(TAGS.events.click_topBaner.code);
              break;
            case CLIENT_EVENTS.click.bookingForm.code:
              tags.add(TAGS.events.click_bronirivat.code);
              break;
            case CLIENT_EVENTS.click.copyBookingPhone.code:
              tags.add(TAGS.events.click_copyPhone.code);
              break;
            case CLIENT_EVENTS.click.tourFilter.code:
              tags.add(TAGS.events.tourFilter.code);
              break;
            case CLIENT_EVENTS.click.smallSearchTours.code:
              tags.add(TAGS.events.smallSearchTours.code);
              break;
            case CLIENT_EVENTS.page.openTourDetails.code:
              tags.add(TAGS.page.openTourDetails.code);
              break;
            case CLIENT_EVENTS.click.advTourClick.code:
              tags.add(TAGS.events.advTourClick.code);
              break;
          }
        });

        let t = Array.from(tags);
        let isHasSameTags = true;
        if (t.length > 0) {
          /** Фикс: Есть гости что заходят только на туры, но ничего не делали, если так
           * то им я задаю emptyTours
           */
          if (t.includes(TAGS.page.tours.code) && t.length === 1) {
            t = [TAGS.page.emptyTours.code];
          }

          isHasSameTags = ServerTools.arrays.isSubset(
            t,
            guest.tags || [],
          );
        }

        const isHasSameEvents = ServerTools.arrays.isSubset(
          pageIds,
          guest.pages || [],
        );

        const toSet: Record<string, any> = {};

        if (t.length > 0 && !isHasSameTags) {
          toSet.tags = t;
        }

        if (fRefEventString || !isHasSameEvents) {
          if (!isHasSameEvents) {
            toSet.pages = pageIds;
          }
          toSet.events = guest.events ?? [];
        }

        if (Object.keys(toSet).length > 0 && guest._id) {
          bulkOps.push({
            updateOne: {
              filter: { _id: guest._id },
              update: { $set: toSet },
            },
          });
          ttt++;
        }
      }

      if (bulkOps.length >= 500) {
        await Guest.bulkWrite(bulkOps, { ordered: false });
        bulkOps.length = 0;
      }

      if (i % 250 === 0) {
        const percent = totalCount > 0 ? ((i / totalCount) * 100).toFixed(1) : "0";
        res.write(`data: ${percent}% (обработано ${i}/${totalCount}, изменений: ${ttt})\n\n`);
        res.flush();
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
    }

    if (bulkOps.length > 0) {
      await Guest.bulkWrite(bulkOps, { ordered: false });
      bulkOps.length = 0;
    }

    // clearInterval(heartbeat);
    if (pagesStatistics.newPages.length) {
      pagesStatistics.newPages.forEach((p) => {
        res.write(`data: ${JSON.stringify(p.path)} \n\n`);
      });

      res.write(
        `data: <b style="color:#ff4400"> Всего новых страниц ${pagesStatistics.newPages.length}</b> \n\n`,
      );

      res.flush();
      await pagesStatistics.saveNewPages();
    }

    res.write(`data: КОНЕЦ ПОТОКА. Изменений ${ttt} \n\n`);

    res.write(`event: end\n`);
    res.write(`data: stream_finished\n\n`);
    console.log("event: end");
    res.end();
  },
  stat_countTags: async (req: Request, res: Response) => {
    const { tags, projectId, companyId, pageIds } = req.query;

    if (!tags) {
      res.status(400).send("Не переданы теги");
      return;
    }
    if (!projectId) {
      res.status(400).send("Не переданы projectId или companyId");
      return;
    }

    console.log(projectId, companyId);

    const tagsData = (tags as string).split(",").map((tag) => parseInt(tag));
    const targetPageIds = await getCompanyPageIds(companyId, pageIds);

    const matchStage: any = {
      $or: [{ pid: Number(projectId) }, { projectId: Number(projectId) }],
    };
    if (targetPageIds && targetPageIds.length > 0) {
      matchStage.pages = { $in: targetPageIds };
    }

    const stats = await Guest.aggregate([
      {
        $match: {
          ...matchStage,
        },
      },
      { $match: { tags: { $exists: true, $ne: [] } } },
      { $unwind: "$tags" },
      { $match: { tags: { $in: tagsData } } },
      {
        $group: {
          _id: {
            date: {
              $dateToString: {
                format: "%Y-%m-%d",
                date: { $ifNull: ["$ca", "$createdAt"] },
                timezone: "+05:00", // Ташкент
              },
            },
            tag: "$tags",
          },
          count: { $sum: 1 },
        },
      },
      {
        $group: {
          _id: "$_id.date",
          data: { $push: { tagId: "$_id.tag", count: "$count" } },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json(stats);
  },
  stat_countBots: async (req: Request, res: Response) => {
    const { projectId, companyId, pageIds } = req.query;

    if (!projectId) {
      res.status(400).send("Не переданы projectId или companyId");
      return;
    }


    const targetPageIds = await getCompanyPageIds(companyId, pageIds);
    const matchStage: any = {
      $or: [{ pid: Number(projectId) }, { projectId: Number(projectId) }],
      b: true,
    };
    if (targetPageIds && targetPageIds.length > 0) {
      matchStage.pages = { $in: targetPageIds };
    }

    const bStats = await Guest.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m-%d",
              date: {
                $ifNull: [
                  "$lc",
                  { $ifNull: ["$lastChange", { $ifNull: ["$ca", "$createdAt"] }] },
                ],
              },
              timezone: "+05:00",
            },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json(bStats);
  },
  stat_pageVisitsForMonth: async (req: Request, res: Response) => {

    const { projectId, companyId, pageIds } = req.query;
    const now = new Date();
    const startOfMonth = new Date();
    startOfMonth.setMonth(now.getMonth() - 1);


    const targetPageIds = await getCompanyPageIds(companyId, pageIds);
    const includeTags: number[] = [];
    const excludeTags: number[] = [TAGS.page.emptyTours.code];

    const matchStage: any = {
      $or: [{ pid: Number(projectId) }, { projectId: Number(projectId) }],
    };

    if (includeTags.length > 0) {
      matchStage.tags = { $in: includeTags }; // или
    }

    if (excludeTags.length > 0) {
      matchStage.tags = {
        ...matchStage.tags,
        $nin: excludeTags, // не должно быть НИ ОДНОГО из этих тегов
      };

    }
    if (targetPageIds && targetPageIds.length > 0) {
      matchStage.pages = { $in: targetPageIds };

    }

    const stats = await Guest.aggregate([
      { $match: matchStage },
      { $match: { pages: { $exists: true, $ne: [] } } },
      { $unwind: "$pages" },
      {
        $group: {
          _id: "$pages",
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
    ]);

    res.json(stats);
  },
  stat_pageVisitsForWeeks: async (req: Request, res: Response) => {

    const { projectId, companyId, pageIds } = req.query;

    const now = new Date();

    const targetPageIds = await getCompanyPageIds(companyId, pageIds);
    const includeTags: number[] = [];
    const excludeTags: number[] = [TAGS.page.emptyTours.code];

    const matchStage: any = {
      $or: [{ pid: Number(projectId) }, { projectId: Number(projectId) }],
    };

    if (includeTags.length > 0) {
      matchStage.tags = { $in: includeTags }; // или
    }

    if (excludeTags.length > 0) {
      matchStage.tags = {
        ...matchStage.tags,
        $nin: excludeTags, // не должно быть НИ ОДНОГО из этих тегов
      };

    }
    if (targetPageIds && targetPageIds.length > 0) {
      matchStage.pages = { $in: targetPageIds };

    }

    const getStats = async (weeksAgo: number) => {
      const from = new Date(now.getTime() - weeksAgo * 7 * 24 * 60 * 60 * 1000);
      const to = new Date(
        now.getTime() - (weeksAgo - 1) * 7 * 24 * 60 * 60 * 1000,
      );

      return Guest.aggregate([
        { $match: matchStage },
        { $match: { pages: { $exists: true, $ne: [] } } },
        {
          $match: {
            $or: [
              { ca: { $gte: from, $lt: to } },
              { createdAt: { $gte: from, $lt: to } },
            ],
          },
        },
        { $unwind: "$pages" },
        { $group: { _id: "$pages", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]);
    };

    const [week1, week2, week3, week4] = await Promise.all([
      getStats(1),
      getStats(2),
      getStats(3),
      getStats(4),
    ]);
    res.json({ week1, week2, week3, week4 });
  },
};
