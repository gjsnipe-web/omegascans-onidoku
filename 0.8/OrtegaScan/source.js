// Ortega Scan source for Onidoku / Paperback 0.8
// Reads the series chapter list from Next.js RSC data and chapter images from reader HTML.
"use strict";

var _Sources = (() => {
  const SITE = "https://ortegascans.fr";
  const API = SITE + "/api";

  class OrtegaScan {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 2,
        requestTimeout: 25000,
        interceptor: {
          interceptRequest: async (request) => {
            request.headers = {
              ...request.headers,
              "accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
              "referer": SITE + "/",
              "user-agent": await this.requestManager.getDefaultUserAgent()
            };
            return request;
          },
          interceptResponse: async (response) => response
        }
      });
    }

    async requestText(url) {
      const request = App.createRequest({ url, method: "GET" });
      const response = await this.requestManager.schedule(request, 1);
      if (response.status !== 200) {
        throw new Error("Ortega Scan returned HTTP " + response.status);
      }
      return response.data;
    }

    async requestJSON(url) {
      const text = await this.requestText(url);
      try {
        return JSON.parse(text);
      } catch (_) {
        throw new Error("Ortega Scan returned an invalid JSON response");
      }
    }

    absoluteURL(path) {
      const value = String(path || "");
      if (!value) return "";
      if (/^https?:\/\//i.test(value)) return value;
      if (value.indexOf("//") === 0) return "https:" + value;
      return SITE + (value.charAt(0) === "/" ? "" : "/") + value;
    }

    coverURL(coverImage, slug) {
      const value = String(coverImage || "");
      if (!value) return "";
      // The catalogue API returns storage/covers/<slug>_<hash>.<ext>,
      // while the public image route is /api/covers/<slug>.<ext>?v=<hash>.
      const match = value.match(/(?:^|\/)storage\/covers\/(.+)_([a-f0-9]+)\.(webp|jpe?g|png)$/i);
      if (match) {
        return SITE + "/api/covers/" + match[1] + "." + match[3] + "?v=" + match[2];
      }
      return this.absoluteURL(value);
    }

    encodeId(series) {
      return encodeURIComponent(JSON.stringify({
        id: String(series.id || ""),
        slug: String(series.slug || ""),
        title: String(series.title || series.slug || "Unknown title"),
        coverImage: String(series.coverImage || ""),
        description: String(series.description || ""),
        status: String(series.status || "Unknown"),
        isExplicit: !!series.isExplicit,
        categories: Array.isArray(series.categories) ? series.categories : []
      }));
    }

    decodeId(id) {
      try {
        const data = JSON.parse(decodeURIComponent(String(id)));
        if (data && data.slug) return data;
      } catch (_) {}
      const raw = String(id || "");
      if (raw && !raw.includes("%7B")) return { slug: raw };
      throw new Error("Invalid Ortega Scan series ID");
    }

    async search(query, page) {
      const url = API + "/series?limit=18&page=" + page +
        "&search=" + encodeURIComponent(query || "") +
        "&tags=&status=&sort=popular&minChapters=0&isOrtegaOnly=false&unreadOnly=false&maxChapters=321";
      const payload = await this.requestJSON(url);
      return {
        results: payload && Array.isArray(payload.data) ? payload.data : [],
        hasMore: !!(payload && payload.hasMore)
      };
    }

    tile(series) {
      return App.createPartialSourceManga({
        mangaId: this.encodeId(series),
        title: (series.title || series.slug || "Unknown title") + " [FR]",
        image: this.coverURL(series.coverImage, series.slug)
      });
    }

    async getSearchResults(query, metadata) {
      const page = metadata && Number(metadata.page) > 0 ? Number(metadata.page) : 1;
      const result = await this.search(query && query.title ? query.title : "", page);
      return App.createPagedResults({
        results: result.results.map((series) => this.tile(series)),
        metadata: result.hasMore ? { page: page + 1 } : undefined
      });
    }

    async getMangaDetails(mangaId) {
      const series = this.decodeId(mangaId);
      const tags = (series.categories || []).map((category) =>
        typeof category === "string" ? category : category && category.name
      ).filter(Boolean);

      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [(series.title || series.slug) + " [FR]"],
          image: this.coverURL(series.coverImage, series.slug) || undefined,
          desc: series.description || "",
          status: series.status || "Unknown",
          hentai: true,
          tags: tags
        })
      });
    }

    // Next.js streams the page data through self.__next_f.push([..., "..."]).
    // Decode each streamed string, then parse the balanced initialData JSON object.
    extractBalancedObject(text, start) {
      if (start < 0 || text.charAt(start) !== "{") return null;
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let i = start; i < text.length; i++) {
        const ch = text.charAt(i);
        if (inString) {
          if (escaped) escaped = false;
          else if (ch === "\\") escaped = true;
          else if (ch === "\"") inString = false;
          continue;
        }
        if (ch === "\"") inString = true;
        else if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) return text.slice(start, i + 1);
        }
      }
      return null;
    }

    parseSeriesInitialData(html) {
      const pattern = /self\.__next_f\.push\(\[\d+,"((?:\\.|[^"\\])*)"\]\)/g;
      let match;
      while ((match = pattern.exec(html)) !== null) {
        let chunk;
        try {
          chunk = JSON.parse("\"" + match[1] + "\"");
        } catch (_) {
          continue;
        }
        const marker = "\"initialData\":";
        const markerIndex = chunk.indexOf(marker);
        if (markerIndex < 0) continue;
        const objectStart = chunk.indexOf("{", markerIndex + marker.length);
        const json = this.extractBalancedObject(chunk, objectStart);
        if (!json) continue;
        try {
          const data = JSON.parse(json);
          if (data && data.manga && Array.isArray(data.manga.chapters)) return data;
        } catch (_) {}
      }
      throw new Error("Ortega Scan: impossible de lire la liste des chapitres dans les données de la série");
    }

    async getChapters(mangaId) {
      const series = this.decodeId(mangaId);
      const html = await this.requestText(SITE + "/serie/" + encodeURIComponent(series.slug));
      const initialData = this.parseSeriesInitialData(html);
      const chapters = initialData.manga.chapters;

      return chapters.map((chapter, index) => {
        const number = Number(chapter.number);
        return App.createChapter({
          id: String(chapter.number),
          name: chapter.title ? "Chapitre " + chapter.number + " - " + chapter.title : "Chapitre " + chapter.number,
          chapNum: Number.isFinite(number) ? number : index + 1,
          langCode: "🇫🇷",
          sortingIndex: Number.isFinite(number) ? number : index + 1,
          time: chapter.createdAt ? new Date(chapter.createdAt) : undefined
        });
      });
    }

    async getChapterDetails(mangaId, chapterId) {
      const series = this.decodeId(mangaId);
      const url = SITE + "/serie/" + encodeURIComponent(series.slug) +
        "/chapter/" + encodeURIComponent(String(chapterId));
      const html = await this.requestText(url);
      const pattern = /<img\b[^>]*\bsrc=["']([^"']*\/api\/chapters\/[^"']*\/image\/[^"']*)["'][^>]*>/gi;
      const pages = [];
      const seen = new Set();
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const imageURL = this.absoluteURL(match[1].replace(/&amp;/g, "&"));
        if (imageURL && !seen.has(imageURL)) {
          seen.add(imageURL);
          pages.push(imageURL);
        }
      }
      if (!pages.length) {
        throw new Error("Ortega Scan n'a renvoyé aucune image pour ce chapitre (chapitre verrouillé ou lecteur inaccessible)");
      }
      return App.createChapterDetails({
        id: String(chapterId),
        mangaId,
        pages
      });
    }

    getMangaShareUrl(mangaId) {
      const series = this.decodeId(mangaId);
      return SITE + "/serie/" + encodeURIComponent(series.slug);
    }

    async getHomePageSections(sectionCallback) {
      return;
    }

    async getViewMoreItems() {
      return App.createPagedResults({ results: [] });
    }
  }

  const OrtegaScanInfo = {
    version: "0.1.4",
    name: "Ortega Scan [FR] (Onidoku)",
    author: "Custom community source",
    description: "Search and read Ortega Scan series using its public catalogue API and Next.js page data.",
    contentRating: "ADULT",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };

  return { OrtegaScan, OrtegaScanInfo };
})();

this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
