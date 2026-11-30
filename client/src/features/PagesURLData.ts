import { api } from "@/services/api";
import type { IPages } from "@shared/types/IPages";

export class PagesURLData {
  pagesMap = new Map<string, number>();
  allPages: Map<number, IPages> = new Map();

  async init() {
    const r = await api.pages.getAll();
    const text = await r.text();
    this.allPages = new Map(
      JSON.parse(text).map((page: IPages) => [page._id, page]),
    );
  }
  getPathById(id: number) {
    return this.allPages.get(id)?.path;
  }
  getUrlStrById(id: number) {
    let path = this.getPathById(id);
    if (!path) return "";
    try {
      path = decodeURI(path);
    } catch {
      // keep as is
    }
    const [pathOnly = "", searchOnly] = path.split("?");
    let segments = pathOnly.split("/").filter(Boolean);
    if (segments.length == 0) segments = ["🏠"];
    let html = segments
      .map((segment, i) => {
        let cls = `s${i + 1}`;
        return `<b class="${cls}">${segment}</b>`;
      })
      .join("");
    if (searchOnly) {
      html += `<b class="s-param">?${searchOnly}</b>`;
    }
    return html;
  }
}
