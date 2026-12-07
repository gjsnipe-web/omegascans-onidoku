// OmegaScans source for Onidoku / Paperback 0.8
// Development source based on observed public API responses.
// API endpoints:
//   GET https://api.omegascans.org/query?adult=true&query_string=...
//   GET https://api.omegascans.org/chapter/query?page=1&perPage=10000&series_id=...
//   GET https://api.omegascans.org/chapter/{seriesSlug}/{chapterSlug}

"use strict";
var _Sources = (() => {
  const API = "https://api.omegascans.org";
  const SITE = "https://omegascans.org";
  const MEDIA = "https://media.omegascans.org";

  class OmegaScans {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 3,
        requestTimeout: 20000,
        interceptor: {
          interceptRequest: async (request) => {
            request.headers = {
              ...request.headers,
              "accept": "application/json, text/plain, */*",
              "referer": SITE + "/",
              "user-agent": await this.requestManager.getDefaultUserAgent()
            };
            return request;
          },
          interceptResponse: async (response) => response
        }
      });
    }

    // Store slug and numeric series id together; both are needed by the API.
    encodeId(series) {
      return `${series.series_slug}::${series.id}`;
    }

    decodeId(id) {
      const parts = String(id).split("::");
      if (parts.length !== 2) throw new Error("Invalid OmegaScans series ID");
      return { slug: parts[0], seriesId: parts[1] };
    }

    async requestJSON(url) {
      const request = App.createRequest({ url, method: "GET" });
      const response = await this.requestManager.schedule(request, 1);
      if (response.status !== 200) {
        throw new Error(`OmegaScans API returned HTTP ${response.status}`);
      }
      return JSON.parse(response.data);
    }

    async search(query) {
      const url = `${API}/query?adult=true&query_string=${encodeURIComponent(query)}`;
      const payload = await this.requestJSON(url);
      return Array.isArray(payload.data) ? payload.data : [];
    }

    tile(series) {
      return App.createPartialSourceManga({
        mangaId: this.encodeId(series),
        title: series.title,
        image: series.thumbnail
      });
    }

    async getSearchResults(query, metadata) {
      const results = await this.search(query.title || "");
      return App.createPagedResults({
        results: results.map((series) => this.tile(series)),
        metadata
      });
    }

    async getMangaDetails(mangaId) {
      const { slug } = this.decodeId(mangaId);
      // The search endpoint is the confirmed way to resolve a slug to its metadata.
      const matches = await this.search(slug.replace(/-/g, " "));
      const series = matches.find((item) => item.series_slug === slug);
      if (!series) throw new Error("OmegaScans series not found in search results");
      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [series.title],
          image: series.thumbnail,
          desc: series.description || "",
          status: series.status || "Unknown",
          hentai: !!series.adult,
          tags: []
        })
      });
    }

    async getChapters(mangaId) {
      const { seriesId } = this.decodeId(mangaId);
      const url = `${API}/chapter/query?page=1&perPage=10000&series_id=${encodeURIComponent(seriesId)}`;
      const payload = await this.requestJSON(url);
      const chapters = Array.isArray(payload.data) ? payload.data : [];
      return chapters.map((chapter, index) => App.createChapter({
        id: chapter.chapter_slug || String(chapter.id),
        name: chapter.chapter_name || `Chapter ${chapter.index || ""}`,
        chapNum: Number.parseFloat(chapter.index) || index + 1,
        langCode: "🇬🇧",
        sortingIndex: Number.parseFloat(chapter.index) || index + 1,
        time: chapter.created_at ? new Date(chapter.created_at) : undefined
      }));
    }

    async getChapterDetails(mangaId, chapterId) {
      const { slug } = this.decodeId(mangaId);
      const url = `${API}/chapter/${encodeURIComponent(slug)}/${encodeURIComponent(chapterId)}`;
      const payload = await this.requestJSON(url);
      const chapter = payload.chapter || {};
      const images = chapter.chapter_data && Array.isArray(chapter.chapter_data.images)
        ? chapter.chapter_data.images
        : [];
      if (!images.length) throw new Error("No readable page images returned by OmegaScans");
      return App.createChapterDetails({
        id: chapterId,
        mangaId,
        pages: images
      });
    }

    getMangaShareUrl(mangaId) {
      const { slug } = this.decodeId(mangaId);
      return `${SITE}/series/${slug}`;
    }

    async getHomePageSections(sectionCallback) {
      // Search is supported; homepage discovery is intentionally omitted in this first build.
      return;
    }

    async getViewMoreItems() {
      return App.createPagedResults({ results: [] });
    }
  }

  const OmegaScansInfo = {
    version: "0.1.0",
    name: "OmegaScans (Onidoku)",
    author: "Custom community source",
    description: "Search and read public OmegaScans chapters using its JSON API.",
    contentRating: "ADULT",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };

  return { OmegaScans, OmegaScansInfo };
})();
this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
