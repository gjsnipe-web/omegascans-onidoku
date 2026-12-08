// Blossom Scans source for Onidoku / Paperback 0.8
"use strict";

var _Sources = (() => {
  const SITE = "https://blossom-scans.com";
  const STORAGE = "https://storage1.blossom-scans.com";

  function text(value) {
    return typeof value === "string"
      ? value.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim()
      : "";
  }
  function absolute(value) {
    const raw = text(value);
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith("//")) return "https:" + raw;
    return SITE + (raw.startsWith("/") ? "" : "/") + raw;
  }
  function status(value) {
    const s = String(value || "").toLowerCase();
    if (s.includes("ongoing") || s.includes("en cours")) return "ONGOING";
    if (s.includes("completed") || s.includes("termin")) return "COMPLETED";
    if (s.includes("hiatus") || s.includes("pause")) return "HIATUS";
    if (s.includes("cancel") || s.includes("abandon")) return "CANCELLED";
    return "UNKNOWN";
  }
  function array(value) { return Array.isArray(value) ? value : []; }
  function chapterNumber(chapter) {
    const n = Number(chapter && chapter.number);
    return Number.isFinite(n) ? n : 0;
  }
  function pageCountFromHTML(html) {
    const indexed = Array.from(html.matchAll(/data-page-index=["'](\d+)["']/gi))
      .map(m => Number(m[1])).filter(Number.isFinite);
    if (indexed.length) return Math.max(...indexed) + 1;
    const desc = html.match(/(?:\(|,|\s)(\d+)\s+pages?(?:\)|,|\s)/i);
    if (desc) return Number(desc[1]);
    return 0;
  }
  function imageURLsFromHTML(html) {
    // The Next.js reader may serialize image URLs in data attributes or
    // escaped JSON rather than ordinary <img src="..."> attributes.
    const normalized = String(html || "")
      .replace(/\\\\u002f/gi, "/")
      .replace(/\\\\\//g, "/")
      .replace(/&amp;/g, "&");
    const found = [];
    const add = value => {
      let url = String(value || "").trim().replace(/[\\\\]+$/g, "");
      if (!url) return;
      if (url.startsWith("//")) url = "https:" + url;
      else if (url.startsWith("/")) url = SITE + url;
      if (!/^https?:\\/\\//i.test(url)) return;
      if (!/storage\\d*\\.blossom-scans\\.com\\/api\\/uploads\\/chapters\\//i.test(url)) return;
      if (!found.includes(url)) found.push(url);
    };
    const attrs = /<(?:img|source)\\b[^>]*>/gi;
    let tag;
    while ((tag = attrs.exec(normalized)) !== null) {
      const values = tag[0].matchAll(/(?:src|data-src|data-original|data-lazy-src|srcset)=[\"']([^\"']+)[\"']/gi);
      for (const value of values) {
        const first = String(value[1]).split(",")[0].trim().split(/\\s+/)[0];
        add(first);
      }
    }
    const raw = /(?:https?:\\/\\/storage\\d*\\.blossom-scans\\.com|\\/api\\/uploads\\/chapters\\/)\\/api?[^\\"'<>\\s]*|(?:https?:\\/\\/storage\\d*\\.blossom-scans\\.com)?\\/api\\/uploads\\/chapters\\/[^\\"'<>\\s]+/gi;
    let match;
    while ((match = raw.exec(normalized)) !== null) add(match[0]);
    return found;
  }
  class BlossomScans {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 2,
        requestTimeout: 30000,
        interceptor: {
          interceptRequest: async request => {
            request.headers = {
              ...(request.headers || {}),
              "accept": "text/html,application/json,application/xhtml+xml,*/*",
              "referer": SITE + "/",
              "user-agent": await this.requestManager.getDefaultUserAgent()
            };
            return request;
          },
          interceptResponse: async response => response
        }
      });
    }

    async request(url) {
      const response = await this.requestManager.schedule(App.createRequest({ url, method: "GET" }), 1);
      if (response.status < 200 || response.status >= 300) {
        throw new Error("Blossom Scans : réponse HTTP " + response.status + " pour " + url);
      }
      return response.data;
    }

    async json(url) {
      const body = await this.request(url);
      if (body && typeof body === "object") return body;
      try { return JSON.parse(String(body)); }
      catch (_) { throw new Error("Blossom Scans : réponse JSON invalide."); }
    }

    async getSearchResults(query, metadata) {
      const title = text(query && query.title);
      if (!title) return App.createPagedResults({ results: [] });
      const url = SITE + "/api/series?search=" + encodeURIComponent(title) + "&limit=24";
      const response = await this.json(url);
      const rows = Array.isArray(response) ? response : array(response && response.data);
      const results = rows.map(item => {
        const slug = text(item.slug);
        if (!slug) return null;
        return App.createPartialSourceManga({
          mangaId: slug,
          title: text(item.title) || slug,
          image: absolute(item.coverImage || item.cover || item.thumbnail),
          subtitle: text(item.type || item.siteCategory || "Manhwa")
        });
      }).filter(Boolean);
      return App.createPagedResults({ results });
    }

    async getMangaDetails(mangaId) {
      const slug = String(mangaId || "").trim().replace(/^\/+|\/+$/g, "");
      if (!/^[a-z0-9-]+$/i.test(slug)) throw new Error("Blossom Scans : identifiant de série invalide.");
      const response = await this.json(SITE + "/api/series/" + encodeURIComponent(slug));
      const data = response && response.data ? response.data : response;
      if (!data || !data.slug) throw new Error("Blossom Scans : série introuvable.");
      const genres = array(data.genres).map(g => text(typeof g === "string" ? g : g && g.name)).filter(Boolean);
      const chapters = array(data.chapters);
      const titles = [text(data.title), text(data.altTitle), text(data.originalName)].filter(Boolean);
      return App.createSourceManga({
        id: slug,
        mangaInfo: App.createMangaInfo({
          titles: titles.length ? titles : [slug],
          image: absolute(data.coverImage || data.cover || data.thumbnail) || undefined,
          desc: text(data.synopsis || data.description),
          author: text(data.author) || undefined,
          artist: text(data.artist) || undefined,
          status: status(data.status),
          hentai: !!data.adultContent,
          tags: genres,
        })
      });
    }

    async getChapters(mangaId) {
      const slug = String(mangaId || "").trim().replace(/^\/+|\/+$/g, "");
      const response = await this.json(SITE + "/api/series/" + encodeURIComponent(slug));
      const data = response && response.data ? response.data : response;
      const rows = array(data && data.chapters);
      if (!rows.length) throw new Error("Blossom Scans : aucun chapitre trouvé.");
      return rows.map(ch => {
        const number = chapterNumber(ch);
        const chapterId = text(ch.chapterId) || String(number || ch.id || "");
        return App.createChapter({
          id: chapterId,
          name: text(ch.title) || "Chapitre " + (number || chapterId),
          chapNum: number,
          langCode: "fr",
          sortingIndex: number,
          time: ch.publishedAt ? new Date(ch.publishedAt) : undefined
        });
      }).filter(ch => !!ch.id).sort((a, b) => b.sortingIndex - a.sortingIndex);
    }

    async getChapterDetails(mangaId, chapterId) {
      const slug = String(mangaId || "").trim().replace(/^\/+|\/+$/g, "");
      const chapter = String(chapterId || "").trim();
      if (!/^[a-z0-9-]+$/i.test(slug) || !/^[a-z0-9._-]+$/i.test(chapter)) {
        throw new Error("Blossom Scans : identifiant de chapitre invalide.");
      }
      const url = SITE + "/serie/" + encodeURIComponent(slug) + "/chapitre/" + encodeURIComponent(chapter);
      const body = await this.request(url);
      const html = typeof body === "string" ? body : String(body);
      let pages = imageURLsFromHTML(html);
      if (!pages.length) {
        const count = pageCountFromHTML(html);
        if (count > 0 && count <= 300) {
          // Blossom Scans uses both JPG and WebP depending on the chapter.
          // Prefer the extension actually referenced by the reader HTML.
          const extension = /\\.webp(?:[?"'\\s]|$)/i.test(html) ? "webp" : "jpg";
          pages = Array.from({ length: count }, (_, i) =>
            STORAGE + "/api/uploads/chapters/" + slug + "/" + chapter + "/" + String(i + 1).padStart(3, "0") + "." + extension + "?v=s1"
          );
        }
      }
      if (!pages.length) {
        throw new Error("Blossom Scans : impossible de détecter les pages du chapitre. Le lecteur du site a peut-être changé.");
      }
      return App.createChapterDetails({ id: chapter, mangaId: slug, pages });
    }

    getMangaShareUrl(mangaId) {
      return SITE + "/serie/" + encodeURIComponent(String(mangaId || ""));
    }
    async getHomePageSections() { return; }
    async getViewMoreItems() { return App.createPagedResults({ results: [] }); }
  }

  const BlossomScansInfo = {
    version: "0.1.2",
    name: "Blossom Scans",
    author: "Custom community source",
    description: "Recherche, fiches, chapitres et lecture de Blossom Scans.",
    contentRating: "EVERYONE",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };
  return { BlossomScans, BlossomScansInfo };
})();
this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") module.exports.Sources = this.Sources;
