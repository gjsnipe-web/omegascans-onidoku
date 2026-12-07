// Toonz source for Onidoku / Paperback 0.8
// Uses Toonz's public catalogue pages, chapter API and embedded reader image data.
"use strict";

var _Sources = (() => {
  const SITE = "https://toonz.to";

  class Toonz {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 2,
        requestTimeout: 30000,
        interceptor: {
          interceptRequest: async (request) => {
            request.headers = {
              ...request.headers,
              "accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
              "accept-language": "en-US,en;q=0.9",
              "referer": SITE + "/",
              "user-agent": await this.requestManager.getDefaultUserAgent()
            };
            return request;
          },
          interceptResponse: async (response) => response
        }
      });
    }

    async request(url) {
      const req = App.createRequest({ url, method: "GET" });
      const response = await this.requestManager.schedule(req, 1);
      if (response.status !== 200) {
        throw new Error("Toonz returned HTTP " + response.status + " for " + url);
      }
      return response.data;
    }

    decodeHTML(value) {
      return String(value || "")
        .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
    }

    attribute(tag, name) {
      const key = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = String(tag || "").match(new RegExp("\\b" + key + "\\s*=\\s*([\\"'])(.*?)\\1", "i"));
      return match ? this.decodeHTML(match[2]) : "";
    }

    textContent(html) {
      return this.decodeHTML(String(html || "")
        .replace(/<script\\b[\\s\\S]*?<\\/script>/gi, " ")
        .replace(/<style\\b[\\s\\S]*?<\\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ")).trim();
    }

    absoluteURL(value) {
      const url = this.decodeHTML(String(value || "").trim());
      if (!url) return "";
      if (/^https?:\\/\\//i.test(url)) return url;
      if (url.startsWith("//")) return "https:" + url;
      return SITE + (url.startsWith("/") ? "" : "/") + url;
    }

    slugFromPath(path) {
      return String(path || "").split("?")[0].split("/").filter(Boolean).pop() || "";
    }

    encodeSeries(series) {
      return encodeURIComponent(JSON.stringify({
        slug: series.slug,
        path: series.path,
        title: series.title,
        cover: series.cover,
        description: series.description || "",
        status: series.status || "Unknown",
        comicId: series.comicId || ""
      }));
    }

    decodeSeries(mangaId) {
      try {
        const data = JSON.parse(decodeURIComponent(String(mangaId)));
        if (data && data.slug) return data;
      } catch (_) {}
      const slug = String(mangaId || "");
      if (slug) return { slug, path: "/manhwa/" + slug };
      throw new Error("Invalid Toonz series ID");
    }

    extractSeries(html, fallbackSlug) {
      const title = this.textContent((html.match(/<main\\b[\\s\\S]*?<h1\\b[^>]*>([\\s\\S]*?)<\\/h1>/i) || html.match(/<h1\\b[^>]*>([\\s\\S]*?)<\\/h1>/i) || [])[1] || "")
        || fallbackSlug.replace(/-/g, " ");
      const marker = html.match(/data-comic-id=["']([^"']+)["']/i);
      const canonical = this.attribute((html.match(/<link\\b[^>]*rel=["']canonical["'][^>]*>/i) || [])[0], "href");
      const path = canonical && canonical.indexOf(SITE) === 0 ? canonical.slice(SITE.length) : "/manhwa/" + fallbackSlug;
      const coverTag = (html.match(/<img\\b[^>]*data-cover[^>]*>/i) || [])[0] || "";
      const cover = this.attribute(coverTag, "src") || this.attribute((html.match(/<meta\\b[^>]*property=["']og:image["'][^>]*>/i) || [])[0], "content");
      const description = this.textContent((html.match(/<meta\\b[^>]*name=["']description["'][^>]*>/i) || [])[0]
        ? this.attribute((html.match(/<meta\\b[^>]*name=["']description["'][^>]*>/i) || [])[0], "content") : "");
      const statusMatch = html.match(/<dt[^>]*>\\s*Status\\s*<\\/dt>\\s*<dd[^>]*>([\\s\\S]*?)<\\/dd>/i);
      const genres = [];
      const genreRegex = /<a\\b[^>]*href=["']\\/genre\\/([^"']+)["'][^>]*>([\\s\\S]*?)<\\/a>/gi;
      let gm;
      while ((gm = genreRegex.exec(html)) !== null) genres.push(this.textContent(gm[2]));
      return {
        slug: fallbackSlug, path, title, cover: this.absoluteURL(cover),
        description, status: statusMatch ? this.textContent(statusMatch[1]) : "Unknown",
        comicId: marker ? marker[1] : "", genres
      };
    }

    async getSearchResults(query, metadata) {
      const page = metadata && Number(metadata.page) > 0 ? Number(metadata.page) : 1;
      const term = String((query && query.title) || "").trim();
      const url = SITE + "/comics?search=" + encodeURIComponent(term) +
        "&sort=popular" + (page > 1 ? "&page=" + page : "");
      const html = await this.request(url);
      const found = new Map();
      const anchorRegex = /<a\\b[^>]*href=["'](\\/(?:manhwa|manga|manhua)\\/[^"'?#]+)["'][^>]*>[\\s\\S]*?<\\/a>/gi;
      let match;
      while ((match = anchorRegex.exec(html)) !== null) {
        const block = match[0];
        const path = match[1];
        const slug = this.slugFromPath(path);
        if (!slug || found.has(slug)) continue;
        const img = (block.match(/<img\\b[^>]*>/i) || [])[0] || "";
        const title = this.textContent((block.match(/<h[1-6]\\b[^>]*>[\\s\\S]*?<\\/h[1-6]>/i) || [])[0] || "")
          || this.attribute(img, "alt") || slug.replace(/-/g, " ");
        const image = this.absoluteURL(this.attribute(img, "src") || this.attribute(img, "data-src"));
        found.set(slug, { slug, path, title, image });
      }
      const results = Array.from(found.values()).map((item) => App.createPartialSourceManga({
        mangaId: this.encodeSeries(item), title: item.title, image: item.image || undefined
      }));
      const hasNext = /aria-label=["']Go to next page["']/.test(html);
      return App.createPagedResults({ results, metadata: hasNext ? { page: page + 1 } : undefined });
    }

    async getMangaDetails(mangaId) {
      const series = this.decodeSeries(mangaId);
      const html = await this.request(SITE + series.path);
      const data = this.extractSeries(html, series.slug);
      if (!data.comicId) data.comicId = series.comicId || "";
      if (!data.cover) data.cover = series.cover || "";
      if (!data.title || data.title === data.slug) data.title = series.title || data.title;
      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [data.title],
          image: data.cover || undefined,
          desc: data.description || "",
          status: data.status || "Unknown",
          hentai: data.genres.some((g) => /adult|hentai|smut|erotica|ecchi/i.test(g)),
          tags: data.genres
        })
      });
    }

    async getChapters(mangaId) {
      const series = this.decodeSeries(mangaId);
      const html = await this.request(SITE + series.path);
      const data = this.extractSeries(html, series.slug);
      const comicId = data.comicId || series.comicId;
      if (!comicId) throw new Error("Toonz: identifiant de série introuvable dans la page.");
      const body = await this.request(SITE + "/api/comics/" + encodeURIComponent(comicId) + "/chapters");
      let payload;
      try { payload = JSON.parse(body); }
      catch (_) { throw new Error("Toonz: réponse API des chapitres invalide."); }
      const rows = payload && Array.isArray(payload.chapters) ? payload.chapters : [];
      if (!rows.length) throw new Error("Toonz n'a renvoyé aucun chapitre.");
      return rows.map((row, index) => {
        const chapterId = String(row.slug || "").replace(/^chapter-/, "");
        const number = Number(row.chapterNumber);
        return App.createChapter({
          id: chapterId || String(row.id),
          name: row.title && !/^chapter\\s*[\\d.]*$/i.test(row.title) ? row.title : "Chapitre " + (Number.isFinite(number) ? number : index + 1),
          chapNum: Number.isFinite(number) ? number : index + 1,
          langCode: "🇬🇧",
          sortingIndex: Number.isFinite(number) ? number : index + 1,
          time: row.date ? new Date(row.date) : undefined
        });
      }).sort((a, b) => b.sortingIndex - a.sortingIndex);
    }

    parseChapterImages(html) {
      const marker = '\\\"images\\\":[';
      const start = html.indexOf(marker);
      if (start < 0) throw new Error("Toonz: liste d'images introuvable dans le lecteur.");
      const open = html.indexOf("[", start);
      let depth = 0, inString = false, escaped = false, close = -1;
      for (let i = open; i < html.length; i++) {
        const ch = html.charAt(i);
        if (inString) {
          if (escaped) escaped = false;
          else if (ch === "\\\\") escaped = true;
          else if (ch === '"') inString = false;
        } else if (ch === '"') inString = true;
        else if (ch === "[") depth++;
        else if (ch === "]" && --depth === 0) { close = i; break; }
      }
      if (close < 0) throw new Error("Toonz: données des images incomplètes.");
      const raw = html.slice(open, close + 1).replace(/\\\\"/g, '"').replace(/\\\\\\\\/g, "\\\\");
      let images;
      try { images = JSON.parse(raw); }
      catch (_) { throw new Error("Toonz: format des images non reconnu."); }
      return images.filter((img) => img && img.filename)
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
        .map((img) => SITE + "/uploads/" + img.filename);
    }

    async getChapterDetails(mangaId, chapterId) {
      const series = this.decodeSeries(mangaId);
      const url = SITE + series.path + "/chapter/" + encodeURIComponent(String(chapterId));
      const html = await this.request(url);
      const pages = this.parseChapterImages(html);
      if (!pages.length) throw new Error("Toonz: aucune page trouvée pour ce chapitre.");
      return App.createChapterDetails({ id: String(chapterId), mangaId, pages });
    }

    getMangaShareUrl(mangaId) {
      const series = this.decodeSeries(mangaId);
      return SITE + series.path;
    }

    async getHomePageSections() { return; }
    async getViewMoreItems() { return App.createPagedResults({ results: [] }); }
  }

  const ToonzInfo = {
    version: "0.1.0",
    name: "Toonz (Onidoku)",
    author: "Custom community source",
    description: "Search and read Toonz manga and manhwa using its catalogue and chapter API.",
    contentRating: "ADULT",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };

  return { Toonz, ToonzInfo };
})();

this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
