// Mangas Origines source for Onidoku / Paperback 0.8
"use strict";

var _Sources = (() => {
  const SITE = "https://mangas-origines.fr";

  function decode(value) {
    return String(value || "")
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
      .replace(/&nbsp;/g, " ").replace(/&#8217;/g, "’").replace(/&#8211;/g, "–")
      .replace(/&#8212;/g, "—").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  }
  function clean(value) {
    return decode(String(value || "").replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")).trim();
  }
  function attr(tag, name) {
    const m = String(tag || "").match(new RegExp("\\b" + name + "\\s*=\\s*['\"]([^'\"]*)['\"]", "i"));
    return m ? decode(m[1]) : "";
  }
  function absolute(url) {
    const value = decode(url).trim();
    if (!value) return "";
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith("//")) return "https:" + value;
    return SITE + (value.startsWith("/") ? "" : "/") + value;
  }
  function slugFromURL(url) {
    const path = String(url || "").split("?")[0].replace(/\/+$/, "");
    const parts = path.split("/").filter(Boolean);
    return parts.length ? decode(parts[parts.length - 1]) : "";
  }
  function classBlock(html, className, tagName) {
    const tag = tagName || "[a-z0-9]+";
    const re = new RegExp("<(" + tag + ")\\b[^>]*class=['\"][^'\"]*\\b" + className + "\\b[^'\"]*['\"][^>]*>([\\s\\S]*?)<\\/\\1>", "i");
    const m = String(html || "").match(re);
    return m ? m[2] : "";
  }
  function imageFrom(block) {
    const tags = String(block || "").match(/<img\b[^>]*>/gi) || [];
    for (const tag of tags) {
      const url = attr(tag, "data-src") || attr(tag, "data-lazy-src") || attr(tag, "src") || attr(tag, "srcset").split(",")[0].trim().split(/\s+/)[0];
      if (url && !/data:image/i.test(url)) return absolute(url);
    }
    return "";
  }
  function parseDate(value) {
    const m = String(value || "").trim().match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
    return m ? new Date(2000 + Number(m[3]), Number(m[2]) - 1, Number(m[1])) : undefined;
  }
  function status(value) {
    const s = String(value || "").toLowerCase();
    if (s.includes("en cours")) return "ONGOING";
    if (s.includes("termin")) return "COMPLETED";
    if (s.includes("pause")) return "HIATUS";
    if (s.includes("annul")) return "CANCELLED";
    return "UNKNOWN";
  }

  class MangasOrigines {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 3,
        requestTimeout: 25000,
        interceptor: {
          interceptRequest: async request => {
            request.headers = {
              ...(request.headers || {}),
              "accept": request.headers?.accept || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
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
        throw new Error("Mangas Origines : réponse HTTP " + response.status);
      }
      return String(response.data || "");
    }

    async getSearchResults(query, metadata) {
      const title = String(query && query.title || "").trim();
      if (!title) return App.createPagedResults({ results: [] });
      const searchRequest = App.createRequest({
        url: SITE + "/wp-admin/admin-ajax.php",
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
          "accept": "application/json, text/javascript, */*; q=0.01",
          "x-requested-with": "XMLHttpRequest",
          "origin": SITE,
          "referer": SITE + "/"
        },
        body: "action=madara_child_search&term=" + encodeURIComponent(title)
      });
      const response = await this.requestManager.schedule(searchRequest, 1);
      if (response.status < 200 || response.status >= 300) {
        throw new Error("Mangas Origines : réponse HTTP " + response.status);
      }
      const raw = String(response.data || "");
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch (_) {
        throw new Error("Mangas Origines : réponse de recherche JSON invalide.");
      }
      if (!payload || payload.success !== true || !Array.isArray(payload.data)) {
        throw new Error("Mangas Origines : réponse de recherche inattendue.");
      }
      const results = [];
      for (const item of payload.data) {
        const name = String(item && item.title || "").trim();
        const url = absolute(item && item.url || "");
        const mangaId = slugFromURL(url);
        if (!name || !mangaId) continue;
        results.push(App.createPartialSourceManga({
          mangaId,
          title: name + " [FR]",
          image: absolute(item.thumb || "") || undefined
        }));
      }
      return App.createPagedResults({ results, metadata: undefined });
    }

    async getMangaDetails(mangaId) {
      const slug = String(mangaId || "").replace(/^\/+|\/+$/g, "");
      if (!/^[a-z0-9-]+$/i.test(slug)) throw new Error("Mangas Origines : identifiant invalide.");
      const html = await this.request(SITE + "/oeuvre/" + encodeURIComponent(slug) + "/");
      const title = clean(classBlock(html, "ori-sr-title", "h1")) || clean((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]);
      if (!title) throw new Error("Mangas Origines : titre introuvable.");
      const cover = classBlock(html, "ori-sr-cover", "div|figure");
      const signature = [];
      const signatureBlock = classBlock(html, "ori-sr-signature", "div|p");
      const sigLinks = signatureBlock.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
      for (const a of sigLinks) { const t = clean(a); if (t) signature.push(t); }
      const genres = [];
      const genreLinks = html.match(/<a\b[^>]*class=['"][^'"]*\bori-sr-genre\b[^'"]*['"][^>]*>[\s\S]*?<\/a>/gi) || [];
      for (const a of genreLinks) { const t = clean(a); if (t) genres.push(t); }
      const synopsis = clean(classBlock(html, "ori-sr-syn-texte", "div|p"));
      const statusText = clean(classBlock(html, "ori-sr-badge-statut", "span|div"));
      return App.createSourceManga({
        id: slug,
        mangaInfo: App.createMangaInfo({
          titles: [title + " [FR]"],
          image: imageFrom(cover) || undefined,
          author: signature[0] || undefined,
          artist: signature[1] || undefined,
          desc: synopsis,
          status: status(statusText),
          hentai: false,
          tags: genres
        })
      });
    }

    async getChapters(mangaId) {
      const slug = String(mangaId || "").replace(/^\/+|\/+$/g, "");
      const html = await this.request(SITE + "/oeuvre/" + encodeURIComponent(slug) + "/");
      const rows = [];
      const re = /<div\b[^>]*class=['"][^'"]*\bori-chl-row\b[^'"]*['"][^>]*>/gi;
      const starts = [];
      let match;
      while ((match = re.exec(html)) !== null) starts.push(match.index);
      for (let i = 0; i < starts.length; i++) {
        const block = html.slice(starts[i], starts[i + 1] || html.length);
        const anchor = (block.match(/<a\b[^>]*class=['"][^'"]*\bori-chl-corps\b[^'"]*['"][^>]*>[\s\S]*?<\/a>/i) || [])[0];
        if (!anchor) continue;
        const href = attr(anchor.match(/^<a\b[^>]*>/i)?.[0], "href");
        const chapterId = slugFromURL(href);
        if (!chapterId) continue;
        const opening = block.match(/^<div\b[^>]*>/i)?.[0] || "";
        const rawNum = attr(opening, "data-num");
        const number = Number.parseFloat(rawNum);
        const name = clean(classBlock(block, "ori-chl-nom-long", "span|div")) ||
          clean(classBlock(block, "ori-chl-nom", "span|div")) || ("Chapitre " + (Number.isFinite(number) ? number : ""));
        const date = clean(classBlock(block, "ori-chl-date", "span|div"));
        rows.push(App.createChapter({
          id: chapterId,
          name,
          chapNum: Number.isFinite(number) ? number : 0,
          langCode: "fr",
          sortingIndex: Number.isFinite(number) ? number : 0,
          time: parseDate(date)
        }));
      }
      if (!rows.length) throw new Error("Mangas Origines : aucun chapitre trouvé.");
      return rows.sort((a, b) => b.sortingIndex - a.sortingIndex);
    }

    async getChapterDetails(mangaId, chapterId) {
      const manga = String(mangaId || "").replace(/^\/+|\/+$/g, "");
      const chapter = String(chapterId || "").replace(/^\/+|\/+$/g, "");
      const html = await this.request(SITE + "/oeuvre/" + encodeURIComponent(manga) + "/" + encodeURIComponent(chapter) + "/");
      const pages = [];
      const blocks = html.match(/<div\b[^>]*class=['"][^'"]*\bpage-break\b[^'"]*['"][^>]*>[\s\S]*?<\/div>/gi) || [];
      for (const block of blocks) {
        const url = imageFrom(block);
        if (url && !pages.includes(url)) pages.push(url);
      }
      if (!pages.length) {
        const imgs = html.match(/<img\b[^>]*>/gi) || [];
        for (const tag of imgs) {
          const url = absolute(attr(tag, "data-src") || attr(tag, "data-lazy-src") || attr(tag, "src"));
          if (url && /\/uploads\/|\/chapters?\//i.test(url) && !pages.includes(url)) pages.push(url);
        }
      }
      if (!pages.length) throw new Error("Mangas Origines : impossible de détecter les pages du chapitre.");
      return App.createChapterDetails({ id: chapter, mangaId: manga, pages });
    }

    getMangaShareUrl(mangaId) {
      return SITE + "/oeuvre/" + encodeURIComponent(String(mangaId || "")) + "/";
    }

    async getHomePageSections() { return; }
    async getViewMoreItems() { return App.createPagedResults({ results: [] }); }
    async getCloudflareBypassRequestAsync() {
      return App.createRequest({ url: SITE, method: "GET" });
    }
  }

  const MangasOriginesInfo = {
    version: "0.1.2",
    name: "Mangas Origines [FR] (Onidoku)",
    author: "Custom community source",
    description: "Recherche, fiches, chapitres et lecture de Mangas Origines.",
    contentRating: "EVERYONE",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };
  return { MangasOrigines, MangasOriginesInfo };
})();
this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") module.exports.Sources = this.Sources;
