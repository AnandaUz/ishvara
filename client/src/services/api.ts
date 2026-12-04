import type { IGuest } from "@shared/types/IGuest";
import type { IMessage } from "@shared/types/IMessage";
import type { IPixelEventData } from "@shared/types/Is";
import type { ICompanyEntity } from "@shared/types/ICompanyEntity";
import type { IProjectEntity } from "@shared/types/IProjectEntity";
import type { IRedirect } from "@shared/types/IRedirect";

export const api = {
  /**
   * Открывает постоянное соединение
   * @param url
   * @param boxEl
   */
  eventSourceAsync(url: string, boxEl: HTMLElement): Promise<void> {
    return new Promise((resolve, reject) => {
      const baseUrl = import.meta.env.VITE_API_URL?.trim() + url;
      const sse = new EventSource(baseUrl);

      sse.onopen = () => {
        console.log("[SSE] соединение открыто");
      };

      sse.onmessage = (e) => {
        if (boxEl) {
          boxEl.innerHTML = e.data + "<br/>" + boxEl.innerHTML;
        }
      };

      sse.onerror = (err) => {
        console.error("[SSE] ошибка соединения:", err);
        sse.close();
        reject(err);
      };

      sse.addEventListener("end", () => {
        sse.close();
        resolve();
      });
    });
  },
  project: {
    getAll: async (): Promise<IProjectEntity[]> => {
      const res = await fetch(import.meta.env.VITE_API_URL + "/api/projects");
      if (!res.ok) return [];
      return await res.json();
    },
    create: async (data: Partial<IProjectEntity>): Promise<IProjectEntity> => {
      const res = await fetch(import.meta.env.VITE_API_URL + "/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return await res.json();
    },
    update: async (
      id: string,
      data: Partial<IProjectEntity>,
    ): Promise<IProjectEntity> => {
      const res = await fetch(
        import.meta.env.VITE_API_URL + `/api/projects/${id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      );
      return await res.json();
    },
    delete: async (id: string): Promise<{ ok: boolean }> => {
      const res = await fetch(
        import.meta.env.VITE_API_URL + `/api/projects/${id}`,
        {
          method: "DELETE",
        },
      );
      return await res.json();
    },
  },
  redirect: {
    getAll: async (): Promise<{ items: IRedirect[]; edgeConfigConfigured: boolean }> => {
      const res = await fetch(import.meta.env.VITE_API_URL + "/api/redirects");
      if (!res.ok) return { items: [], edgeConfigConfigured: false };
      return await res.json();
    },
    create: async (
      data: Pick<IRedirect, "slug" | "targetUrl" | "projectId" | "title">,
    ): Promise<{ item?: IRedirect; sync?: { synced: boolean; reason?: string }; error?: string }> => {
      const res = await fetch(import.meta.env.VITE_API_URL + "/api/redirects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return await res.json();
    },
    update: async (
      id: string,
      data: Pick<IRedirect, "slug" | "targetUrl" | "projectId" | "title">,
    ): Promise<{ item?: IRedirect; sync?: { synced: boolean; reason?: string }; error?: string }> => {
      const res = await fetch(import.meta.env.VITE_API_URL + `/api/redirects/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return await res.json();
    },
    delete: async (id: string): Promise<{ ok?: boolean; error?: string }> => {
      const res = await fetch(import.meta.env.VITE_API_URL + `/api/redirects/${id}`, {
        method: "DELETE",
      });
      return await res.json();
    },
    syncAll: async (): Promise<{ count?: number; sync?: { synced: boolean; reason?: string }; error?: string }> => {
      const res = await fetch(import.meta.env.VITE_API_URL + "/api/redirects/sync", {
        method: "POST",
      });
      return await res.json();
    },
  },
  company: {
    getByProject: async (projectId: number): Promise<ICompanyEntity[]> => {
      const res = await fetch(
        import.meta.env.VITE_API_URL + `/api/companies?projectId=${projectId}`,
      );
      if (!res.ok) return [];
      return await res.json();
    },
    create: async (data: Partial<ICompanyEntity>): Promise<ICompanyEntity> => {
      const res = await fetch(import.meta.env.VITE_API_URL + "/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return await res.json();
    },
    update: async (
      id: string,
      data: Partial<ICompanyEntity>,
    ): Promise<ICompanyEntity> => {
      const res = await fetch(
        import.meta.env.VITE_API_URL + `/api/companies/${id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      );
      return await res.json();
    },
    delete: async (id: string): Promise<{ ok: boolean }> => {
      const res = await fetch(
        import.meta.env.VITE_API_URL + `/api/companies/${id}`,
        {
          method: "DELETE",
        },
      );
      return await res.json();
    },
  },
  pages: {
    getAll: async () => {
      return fetch(import.meta.env.VITE_API_URL + "/api/pages/get");
    },
  },
  server: {
    arhive1: async () => {
      return fetch(import.meta.env.VITE_API_URL + "/api/server/arhive1");
    },
    runDailyArchive: async () => {
      const res = await fetch(
        import.meta.env.VITE_API_URL + "/api/server/run-daily-archive",
        {
          method: "POST",
        },
      );
      return await res.json();
    },
  },
  statistics: {
    doFormatingData: async () => {
      return fetch(
        import.meta.env.VITE_API_URL + "/api/statistics/do-formating-data",
      );
    },
    countTags: async ({
      projectId,
      companyId,
      tags,
    }: {
      projectId: number;
      companyId?: string | number | undefined;
      tags: number[];
    }) => {
      const result = await fetch(
        import.meta.env.VITE_API_URL +
          `/api/statistics/stat-count-tags?projectId=${projectId}&companyId=${companyId}&tags=${tags.join(",")}`,
      );
      const data = await result.json();
      return data;
    },
    countBots: async ({
      projectId,
      companyId,
    }: {
      projectId: number;
      companyId?: string | number | undefined;
    }) => {
      const result = await fetch(
        import.meta.env.VITE_API_URL +
          `/api/statistics/stat-count-bots?projectId=${projectId}&companyId=${companyId}`,
      );
      const data = await result.json();
      return data;
    },
    pageVisitsForMonth: async ({
      projectId,
      companyId,
    }: {
      projectId: number;
      companyId?: string | number | undefined;
    }) => {
      const result = await fetch(
        import.meta.env.VITE_API_URL +
          `/api/statistics/stat-page-visits-for-month?projectId=${projectId}&companyId=${companyId}`,
      );
      const data = await result.json();
      return data;
    },
    pageVisitsForWeeks: async ({
      projectId,
      companyId,
    }: {
      projectId: number;
      companyId?: string | number | undefined;
    }) => {
      const result = await fetch(
        import.meta.env.VITE_API_URL +
          `/api/statistics/stat-page-visits-for-weeks?projectId=${projectId}&companyId=${companyId}`,
      );
      const data = await result.json();
      return data;
    },
  },
  guest: {
    loadNext: async (
      projectId: string,
      limit: number = 20,
      skip: number = 0,
      tags: number[] = [],
      companyId?: string | undefined,
    ) => {
      const response = await fetch(
        import.meta.env.VITE_API_URL +
          `/api/guests/get?skip=${skip}&limit=${limit}&projectId=${projectId}&tags=${tags.join(",")}${companyId ? `&companyId=${companyId}` : ""}`,
      );
      const text = await response.text();
      console.log(
        `Размер загрузки ${(new Blob([text]).size / 1024).toFixed(2)} KB`,
      );
      // console.log(text);
      const data = JSON.parse(text);
      return data;
    },
    delete: async (id: string) => {
      return fetch(import.meta.env.VITE_API_URL + "/api/guests/delete", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ _id: id }),
      });
    },
    clearEvents: async (id: string) => {
      return fetch(import.meta.env.VITE_API_URL + "/api/guests/clear-events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ _id: id }),
      });
    },
    addTag: async (id: string, tag: number) => {
      return fetch(import.meta.env.VITE_API_URL + "/api/guests/add-tag", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ _id: id, tag: tag }),
      });
    },
    sendMetaEvent: async (eventData: IPixelEventData[], pixelData: any) => {
      return fetch(
        import.meta.env.VITE_API_URL + "/api/guests/send-meta-event",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ data: eventData, pixelData }),
        },
      );
    },
    getOne: async (id: string) => {
      return fetch(import.meta.env.VITE_API_URL + "/api/guests/one/" + id);
    },
    patchOne: async (id: string, data: Partial<IGuest>) => {
      return fetch(import.meta.env.VITE_API_URL + "/api/guests/one/" + id, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });
    },
  },

  chats: {
    getMessages: async (chatId: number): Promise<IMessage[]> => {
      const response = await fetch(
        import.meta.env.VITE_API_URL + "/api/chats/messages/" + chatId,
      );
      return response.json();
    },
    sendMessage: async (chatId: number, text: string): Promise<IMessage> => {
      const response = await fetch(
        import.meta.env.VITE_API_URL + "/api/chats/message/" + chatId,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text }),
        },
      );
      const res = await response.json();
      return res.message as IMessage;
    },
    createNewChatFor: async (guestId: string, tgbotName: string) => {
      const res = await fetch(
        import.meta.env.VITE_API_URL + "/api/chats/create/" + guestId,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ tgbotName }),
        },
      );
      const data = await res.json();
      return data;
    },
  },
};
