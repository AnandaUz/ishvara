import { Request, Response } from "express";
import rateLimit from "express-rate-limit";
import Guest from "../models/Guest.js";
import Project from "../models/Project.js";
import mongoose from "mongoose";
import { IGuest } from "../../../shared/types/IGuest.js";
import { normalizeEvents } from "../../../shared/utils/eventCodec.js";

// 1. Ограничиваем создание сессий: 10 штук в час с одного IP
export const idCreateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10000,
  message: "Too many sessions created from this IP",
  standardHeaders: true,
  legacyHeaders: false,
});

async function checkOrigin(origin: string | undefined): Promise<boolean> {
  if (!origin) return false;
  const allowedOrigin = process.env.CLIENT_URL?.split(",") || [];
  if (allowedOrigin.includes(origin)) return true;
  const exists = await Project.exists({ allowedOrigins: origin });
  return Boolean(exists);
}
// interface IInstagram {
//   comp_name?: number;
//   adset_name?: number;
//   ad_name?: number;
// }
export const start = async (req: Request, res: Response) => {
  const origin = req.headers.origin;

  // 2. Проверка Origin
  if (!(await checkOrigin(origin))) {
    return res.status(403).json({ error: "Forbidden" });
  }

  try {
    const {
      _id,
      // referrer,
      createdAt,
      urlParamsString,
      projectId,
      userAgentString,
      name,
    } = req.body;

    let _idGuest;
    let isNew = false;
    let oldGuest: IGuest | null = null;
    if (_id) {
      _idGuest = new mongoose.Types.ObjectId(_id);
      oldGuest = await Guest.findById(_idGuest);
    } else {
      _idGuest = new mongoose.Types.ObjectId();
      isNew = true;
    }

    // let instagram: IInstagram | undefined = undefined;
    let paramsString: string | undefined = undefined;

    let f = false;

    let companyId: number | undefined = undefined;
    let adsetId: number | undefined = undefined;
    let adId: number | undefined = undefined;

    let guestName: string | undefined = undefined;

    if (urlParamsString) {
      const urlParams = new URLSearchParams(urlParamsString);

      const mainKey = urlParams.get("k");
      //k=3-1-1
      const fMainKey = mainKey?.split("-");
      const c = fMainKey?.[0];
      if (c) companyId = Number(c);
      const a = fMainKey?.[1];
      if (a) adsetId = Number(a);
      const b = fMainKey?.[2];
      if (b) adId = Number(b);

      guestName = (urlParams.get("n") || urlParams.get("name") || name)?.toString();
    } else if (name) {
      guestName = name.toString();
    }

    if (f) {
      paramsString = urlParamsString;
    }

    let oldEvents: IGuest["events"] | undefined = undefined;
    if (oldGuest) {
      if (companyId && companyId !== oldGuest.companyId) {
        isNew = true;
        oldEvents = oldGuest.events ? normalizeEvents(oldGuest.events) : undefined;
      }
    } else {
      isNew = true;
    }

    if (isNew) {
      const ip = getClientIp(req);
      const guestData: IGuest = {
        createdAt,
        projectId,
        ...(companyId !== undefined && { companyId }),
        ...(adsetId !== undefined && { adsetId }),
        ...(adId !== undefined && { adId }),
        // referrer,
        userAgentString,
        ...(oldGuest?._id && { oldId: oldGuest._id.toString() }),
        ...(ip && { ip }),
        // ...(instagram && { instagram }),
        ...(paramsString && { paramsString }),
        ...(oldEvents && { events: oldEvents }),
        ...(guestName && { name: guestName }),
      };
      const guest = await Guest.create(guestData);
      res.status(200).json({ _id: guest._id });
    } else {
      const updatePayload: Partial<IGuest> = {};

      if (guestName && guestName !== oldGuest?.name) {
        updatePayload.name = guestName;
      }
      if (companyId && companyId !== oldGuest?.companyId) {
        updatePayload.companyId = companyId;
      }
      if (adsetId && adsetId !== oldGuest?.adsetId) {
        updatePayload.adsetId = adsetId;
      }
      if (adId && adId !== oldGuest?.adId) {
        updatePayload.adId = adId;
      }

      if (Object.keys(updatePayload).length > 0) {
        await Guest.updateOne({ _id }, { $set: updatePayload });
      }
      res.status(200).json({ _id: _idGuest.toString() });
    }
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
};
export async function pushEvents(req: Request, res: Response) {
  const origin = req.headers.origin;

  // 2. Проверка Origin
  if (!(await checkOrigin(origin))) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const { _id, events } = req.body;

  if (!_id || !Array.isArray(events) || events.length === 0) {
    return res.status(400).json({ error: "Bad request" });
  }

  const lastChange = req.body.lastChange || new Date();

  try {
    const result = await Guest.updateOne(
      {
        _id,
        $or: [{ events: { $type: "array" } }, { events: { $exists: false } }],
      },
      { $push: { events: { $each: events } }, $set: { lc: lastChange } },
    );

    if (result.matchedCount === 0) {
      const guest = await Guest.findById(_id, "events");
      if (!guest) {
        return res.status(404).json({ error: "Guest not found" });
      }

      const decoded = normalizeEvents(guest.events);
      const merged = [...decoded, ...events];
      await Guest.updateOne(
        { _id },
        { $set: { events: merged, lc: lastChange } },
      );
    }

    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("pushEvents error:", error);
    res.status(500).json({ error: "Server error" });
  }
}
export async function saveCookies(req: Request, res: Response) {
  const origin = req.headers.origin;

  // 2. Проверка Origin
  if (!(await checkOrigin(origin))) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const { _id, result } = req.body;

  if (!_id) {
    return res.status(400).json({ error: "Bad request" });
  }

  const fbp = result.fbp || undefined;
  const fbc = result.fbc || undefined;

  await Guest.updateOne(
    { _id },
    {
      $set: {
        "instagram.fbp": fbp,
        "instagram.fbc": fbc,
      },
    },
  );
  res.status(200).json({ ok: true });
}

function getClientIp(req: Request): string | undefined {
  const forwarded = req.headers["x-forwarded-for"];
  if (!forwarded) return undefined;

  const ip = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(",")[0];

  return ip?.trim();
}
