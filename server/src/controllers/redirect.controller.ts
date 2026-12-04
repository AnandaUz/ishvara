import { Request, Response } from "express";
import Redirect from "../models/Redirect.js";
import Guest from "../models/Guest.js";
import { CLIENT_EVENTS } from "../../../shared/types/ClientEvents.js";
import { TAGS } from "../../../shared/types/Tags.js";
import {
  isEdgeConfigConfigured,
  patchEdgeConfigItems,
} from "../services/edgeConfig.service.js";

const SLUG_REGEX = /^[a-z0-9_-]{1,64}$/;

function normalizeSlug(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase();
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

type ValidatedPayload =
  | { ok: true; slug: string; targetUrl: string; projectId: number; title?: string }
  | { ok: false; error: string };

function validateRedirectPayload(body: Record<string, unknown>): ValidatedPayload {
  const slug = normalizeSlug(body.slug);
  if (!SLUG_REGEX.test(slug)) {
    return { ok: false, error: "Некорректный slug (допустимы a-z, 0-9, -, _)" };
  }

  const targetUrl = String(body.targetUrl ?? "").trim();
  if (!isValidHttpUrl(targetUrl)) {
    return { ok: false, error: "Некорректный URL назначения (нужен http:// или https://)" };
  }

  const projectId = Number(body.projectId);
  if (!Number.isFinite(projectId) || projectId <= 0) {
    return { ok: false, error: "Необходимо выбрать проект" };
  }

  const title = typeof body.title === "string" ? body.title.trim() : undefined;
  return { ok: true, slug, targetUrl, projectId, ...(title && { title }) };
}

function extractAttributionParams(queryString: string | undefined): {
  companyId?: number;
  adsetId?: number;
  adId?: number;
  name?: string;
} {
  if (!queryString) return {};
  const params = new URLSearchParams(queryString.startsWith("?") ? queryString.slice(1) : queryString);
  const k = params.get("k")?.split("-");
  const out: { companyId?: number; adsetId?: number; adId?: number; name?: string } = {};

  const companyId = k?.[0] ? Number(k[0]) : NaN;
  const adsetId = k?.[1] ? Number(k[1]) : NaN;
  const adId = k?.[2] ? Number(k[2]) : NaN;
  const name = (params.get("n") || params.get("name"))?.trim();

  if (Number.isFinite(companyId)) out.companyId = companyId;
  if (Number.isFinite(adsetId)) out.adsetId = adsetId;
  if (Number.isFinite(adId)) out.adId = adId;
  if (name) out.name = name;

  return out;
}

export const RedirectController = {
  async getAll(_req: Request, res: Response) {
    try {
      const items = await Redirect.find().sort({ createdAt: -1 }).lean();
      res.json({
        items,
        edgeConfigConfigured: isEdgeConfigConfigured(),
      });
    } catch (error) {
      console.error("Redirect getAll error:", error);
      res.status(500).json({ error: "Не удалось загрузить пересылки" });
    }
  },

  async create(req: Request, res: Response) {
    try {
      const parsed = validateRedirectPayload(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const existing = await Redirect.exists({ slug: parsed.slug });
      if (existing) {
        res.status(409).json({ error: "Ссылка с таким slug уже существует" });
        return;
      }

      const created = await Redirect.create({
        slug: parsed.slug,
        targetUrl: parsed.targetUrl,
        projectId: parsed.projectId,
        ...(parsed.title && { title: parsed.title }),
      });

      const sync = await patchEdgeConfigItems([
        {
          operation: "upsert",
          key: created.slug,
          value: { targetUrl: created.targetUrl, projectId: created.projectId },
        },
      ]);

      res.status(201).json({ item: created, sync });
    } catch (error: any) {
      console.error("Redirect create error:", error);
      res.status(500).json({ error: error.message || "Ошибка создания пересылки" });
    }
  },

  async update(req: Request, res: Response) {
    try {
      const id = String(req.params.id ?? "");
      const existing = await Redirect.findById(id);
      if (!existing) {
        res.status(404).json({ error: "Пересылка не найдена" });
        return;
      }

      const parsed = validateRedirectPayload(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      if (parsed.slug !== existing.slug) {
        const duplicate = await Redirect.exists({ slug: parsed.slug, _id: { $ne: id } });
        if (duplicate) {
          res.status(409).json({ error: "Ссылка с таким slug уже существует" });
          return;
        }
      }

      const oldSlug = existing.slug;
      existing.slug = parsed.slug;
      existing.targetUrl = parsed.targetUrl;
      existing.projectId = parsed.projectId;
      if (parsed.title !== undefined) existing.title = parsed.title;
      await existing.save();

      const ops: Parameters<typeof patchEdgeConfigItems>[0] = [];
      if (oldSlug !== existing.slug) {
        ops.push({ operation: "delete", key: oldSlug });
      }
      ops.push({
        operation: "upsert",
        key: existing.slug,
        value: { targetUrl: existing.targetUrl, projectId: existing.projectId },
      });

      const sync = await patchEdgeConfigItems(ops);
      res.json({ item: existing, sync });
    } catch (error: any) {
      console.error("Redirect update error:", error);
      res.status(500).json({ error: error.message || "Ошибка обновления пересылки" });
    }
  },

  async remove(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const deleted = await Redirect.findByIdAndDelete(id);
      if (!deleted) {
        res.status(404).json({ error: "Пересылка не найдена" });
        return;
      }

      const sync = await patchEdgeConfigItems([
        { operation: "delete", key: deleted.slug },
      ]);
      res.json({ ok: true, sync });
    } catch (error: any) {
      console.error("Redirect delete error:", error);
      res.status(500).json({ error: error.message || "Ошибка удаления пересылки" });
    }
  },

  async syncAll(_req: Request, res: Response) {
    try {
      const items = await Redirect.find().lean();
      const sync = await patchEdgeConfigItems(
        items.map((item) => ({
          operation: "upsert" as const,
          key: item.slug,
          value: { targetUrl: item.targetUrl, projectId: item.projectId },
        })),
      );
      res.json({ count: items.length, sync });
    } catch (error: any) {
      console.error("Redirect syncAll error:", error);
      res.status(500).json({ error: error.message || "Ошибка синхронизации Edge Config" });
    }
  },

  /**
   * Records a redirect click from Vercel Edge and creates a Guest in the target project
   * with a page visit event (/r/<slug>) and one scroll event so archiving keeps it.
   */
  async trackClick(req: Request, res: Response) {
    try {
      const expectedSecret = process.env.REDIRECT_TRACK_SECRET?.trim();
      if (expectedSecret && req.headers["x-redirect-secret"] !== expectedSecret) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }

      const slug = normalizeSlug(req.body?.slug);
      if (!slug) {
        res.status(400).json({ error: "Missing slug" });
        return;
      }

      const now = new Date();
      const redirect = await Redirect.findOneAndUpdate(
        { slug },
        { $inc: { clicks: 1 }, $set: { lastClickAt: now } },
        { new: true },
      );

      const projectId = redirect?.projectId ?? Number(req.body?.projectId);
      if (!Number.isFinite(projectId) || projectId <= 0) {
        res.status(404).json({ error: "Redirect project not found" });
        return;
      }

      const userAgentString =
        typeof req.body?.userAgent === "string" ? req.body.userAgent.slice(0, 500) : undefined;
      const referrer =
        typeof req.body?.referer === "string" ? req.body.referer.slice(0, 500) : undefined;
      const ip =
        typeof req.body?.ip === "string" ? req.body.ip.slice(0, 100) : undefined;
      const query =
        typeof req.body?.query === "string" ? req.body.query.slice(0, 500) : undefined;

      const attribution = extractAttributionParams(query);

      const guest = await Guest.create({
        ca: now,
        lc: now,
        pid: projectId,
        ...(userAgentString && { userAgentString }),
        ...(referrer && { referrer }),
        ...(ip && { ip }),
        ...(query && { paramsString: query }),
        ...attribution,
        events: [
          [`t${now.getTime()}`, `/r/${slug}`],
          [0, CLIENT_EVENTS.scroll.scroll1.oldCode],
        ],
        tags: [TAGS.scroll.was.code],
      });

      res.status(200).json({ ok: true, guestId: guest._id });
    } catch (error) {
      console.error("Redirect trackClick error:", error);
      res.status(500).json({ error: "Server error" });
    }
  },
};
