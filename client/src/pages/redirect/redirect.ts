import type { Page } from "../../types";
import type { IProjectEntity } from "@shared/types/IProjectEntity";
import type { IRedirect } from "@shared/types/IRedirect";
import { api } from "@/services/api";
import { render as renderRoute } from "@/features/router";
import html from "./redirect.html?raw";
import "./redirect.scss";

const PUBLIC_ORIGIN = "https://i.esho.uz";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const redirectPage: Page = () => ({
  html,
  title: "Редиректы",
  pageClass: "redirect-page",

  async init() {
    const btnBack = document.getElementById("btn-redirect-back") as HTMLButtonElement;
    const btnSync = document.getElementById("btn-sync-edge") as HTMLButtonElement;
    const edgeBadge = document.getElementById("edge-status-badge") as HTMLSpanElement;
    const form = document.getElementById("redirect-form") as HTMLFormElement;
    const formTitle = document.getElementById("redirect-form-title") as HTMLHeadingElement;
    const selectProject = document.getElementById("redirect-project") as HTMLSelectElement;
    const inputSlug = document.getElementById("redirect-slug") as HTMLInputElement;
    const inputTarget = document.getElementById("redirect-target") as HTMLInputElement;
    const inputTitle = document.getElementById("redirect-title") as HTMLInputElement;
    const btnSubmit = document.getElementById("btn-redirect-submit") as HTMLButtonElement;
    const btnCancel = document.getElementById("btn-redirect-cancel") as HTMLButtonElement;
    const formMessage = document.getElementById("redirect-form-message") as HTMLSpanElement;
    const totalCountEl = document.getElementById("redirect-total-count") as HTMLSpanElement;
    const tableWrap = document.getElementById("redirect-table-wrap") as HTMLDivElement;

    let projects: IProjectEntity[] = [];
    let redirects: IRedirect[] = [];
    let editingId: string | null = null;

    const setMessage = (text: string, kind: "ok" | "error" | "" = "") => {
      formMessage.textContent = text;
      formMessage.className = "form-message" + (kind ? ` is-${kind}` : "");
    };

    const resetForm = () => {
      editingId = null;
      formTitle.textContent = "Новая пересылка";
      btnSubmit.textContent = "Создать ссылку";
      btnCancel.hidden = true;
      inputSlug.value = "";
      inputTarget.value = "";
      inputTitle.value = "";
    };

    const getProjectName = (projectId: number): string => {
      const found = projects.find((p) => p.projectId === projectId);
      return found ? `${found.name} (#${projectId})` : `Проект #${projectId}`;
    };

    const renderProjectsSelect = () => {
      selectProject.innerHTML = projects
        .map(
          (p) =>
            `<option value="${p.projectId}">${escapeHtml(p.name)} (#${p.projectId})</option>`,
        )
        .join("");
    };

    const renderTable = () => {
      totalCountEl.textContent = `Всего: ${redirects.length}`;
      if (redirects.length === 0) {
        tableWrap.innerHTML = `<div class="empty-state">Пересылок пока нет. Создайте первую выше.</div>`;
        return;
      }

      const rows = redirects
        .map((item) => {
          const shortUrl = `${PUBLIC_ORIGIN}/r/${item.slug}`;
          const id = item._id || "";
          return `
            <tr data-id="${escapeHtml(id)}">
              <td>
                <a class="short-url-link" href="${escapeHtml(shortUrl)}" target="_blank" rel="noopener">${escapeHtml(shortUrl)}</a>
                ${item.title ? `<div class="redirect-subtext">${escapeHtml(item.title)}</div>` : ""}
              </td>
              <td>${escapeHtml(getProjectName(item.projectId))}</td>
              <td class="col-url" title="${escapeHtml(item.targetUrl)}">
                <a href="${escapeHtml(item.targetUrl)}" target="_blank" rel="noopener">${escapeHtml(item.targetUrl)}</a>
              </td>
              <td class="col-clicks">${item.clicks ?? 0}</td>
              <td>
                <div class="col-actions">
                  <button class="btn-sm js-copy" data-url="${escapeHtml(shortUrl)}" type="button">Копировать</button>
                  <button class="btn-sm js-edit" data-id="${escapeHtml(id)}" type="button">Изменить</button>
                  <button class="btn-danger-sm js-delete" data-id="${escapeHtml(id)}" type="button">Удалить</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join("");

      tableWrap.innerHTML = `
        <table class="redirect-table">
          <thead>
            <tr>
              <th>Короткая ссылка</th>
              <th>Проект</th>
              <th>Куда ведёт</th>
              <th>Клики</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    };

    const loadData = async () => {
      const [projList, redirRes] = await Promise.all([
        api.project.getAll(),
        api.redirect.getAll(),
      ]);
      projects = projList;
      redirects = redirRes.items || [];

      if (redirRes.edgeConfigConfigured) {
        edgeBadge.textContent = "Edge Config: подключён";
        edgeBadge.className = "edge-badge is-ok";
      } else {
        edgeBadge.textContent = "Edge Config: не настроен на сервере";
        edgeBadge.className = "edge-badge is-warn";
      }

      renderProjectsSelect();
      renderTable();
    };

    btnBack?.addEventListener("click", () => {
      history.pushState({}, "", "/");
      renderRoute();
    });

    btnCancel?.addEventListener("click", () => {
      resetForm();
      setMessage("");
    });

    btnSync?.addEventListener("click", async () => {
      setMessage("Синхронизация...");
      try {
        const res = await api.redirect.syncAll();
        if (res.error) {
          setMessage(res.error, "error");
        } else if (res.sync?.synced) {
          setMessage(`Синхронизировано ссылок: ${res.count ?? 0}`, "ok");
        } else {
          setMessage("На сервере не заданы VERCEL_EDGE_CONFIG_ID / VERCEL_API_TOKEN", "error");
        }
      } catch {
        setMessage("Ошибка синхронизации", "error");
      }
    });

    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      setMessage("");

      const payload = {
        projectId: Number(selectProject.value),
        slug: inputSlug.value.trim().toLowerCase(),
        targetUrl: inputTarget.value.trim(),
        title: inputTitle.value.trim(),
      };

      const res = editingId
        ? await api.redirect.update(editingId, payload)
        : await api.redirect.create(payload);

      if (res.error) {
        setMessage(res.error, "error");
        return;
      }

      const syncNote = res.sync?.synced
        ? "и синхронизировано с Edge Config"
        : "(в БД сохранено, Edge Config пока не настроен)";

      setMessage(
        `${editingId ? "Обновлено" : "Создано"} ${syncNote}`,
        "ok",
      );
      resetForm();
      await loadData();
    });

    tableWrap?.addEventListener("click", async (e) => {
      const target = e.target as HTMLElement;
      const copyBtn = target.closest(".js-copy") as HTMLButtonElement | null;
      if (copyBtn) {
        const url = copyBtn.dataset.url || "";
        await navigator.clipboard.writeText(url);
        const prev = copyBtn.textContent;
        copyBtn.textContent = "Скопировано";
        setTimeout(() => {
          copyBtn.textContent = prev;
        }, 1200);
        return;
      }

      const editBtn = target.closest(".js-edit") as HTMLButtonElement | null;
      if (editBtn) {
        const id = editBtn.dataset.id;
        const item = redirects.find((r) => r._id === id);
        if (!item) return;
        editingId = item._id || null;
        formTitle.textContent = `Редактирование /r/${item.slug}`;
        btnSubmit.textContent = "Сохранить изменения";
        btnCancel.hidden = false;
        selectProject.value = String(item.projectId);
        inputSlug.value = item.slug;
        inputTarget.value = item.targetUrl;
        inputTitle.value = item.title || "";
        setMessage("");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const deleteBtn = target.closest(".js-delete") as HTMLButtonElement | null;
      if (deleteBtn) {
        const id = deleteBtn.dataset.id;
        if (!id || !confirm("Удалить эту пересылку?")) return;
        const res = await api.redirect.delete(id);
        if (res.error) {
          setMessage(res.error, "error");
          return;
        }
        if (editingId === id) resetForm();
        await loadData();
      }
    });

    await loadData();
  },
});
