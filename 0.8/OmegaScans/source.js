// OmegaScans source for Onidoku / Paperback 0.8
// Search metadata is embedded in mangaId so details do not depend on a second search.
"use strict";
var _Sources = (() => {
  const API = "https://api.omegascans.org";
  const SITE = "https://omegascans.org";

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

    // Keep the series metadata returned by search inside the Paperback manga ID.
    // This avoids searching again by slug, which is unreliable for some titles.
    encodeId(series) {
      return encodeURIComponent(JSON.stringify({
        slug: String(series.series_slug || ""),
        seriesId: String(series.id || ""),
        title: String(series.title || series.series_slug || "Unknown title"),
        thumbnail: String(series.thumbnail || ""),
        description: String(series.description || ""),
        status: String(series.status || "Unknown"),
        adult: !!series.adult
      }));
    }

    decodeId(id) {
      const raw = String(id);
      try {
        const data = JSON.parse(decodeURIComponent(raw));
        if (data && data.slug && data.seriesId) return data;
      } catch (_) {
        // Support older library entries using the previous "slug::id" format.
      }
      const parts = raw.split("::");
      if (parts.length === 2 && parts[0] && parts[1]) {
        return { slug: parts[0], seriesId: parts[1] };
      }
      throw new Error("Invalid OmegaScans series ID");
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
        title: series.title + " [EN]",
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
      const series = this.decodeId(mangaId);

      // New IDs already contain the complete metadata from search.
      if (series.title) {
        return App.createSourceManga({
          id: mangaId,
          mangaInfo: App.createMangaInfo({
            titles: [series.title + " [EN]"],
            image: series.thumbnail || undefined,
            desc: series.description || "",
            status: series.status || "Unknown",
            hentai: !!series.adult,
            tags: []
          })
        });
      }

      // Backward compatibility for titles saved with the older slug::id format.
      const matches = await this.search(series.slug.replace(/-/g, " "));
      const match = matches.find((item) => item.series_slug === series.slug);
      if (!match) throw new Error("OmegaScans series not found; search for it again to refresh its entry");
      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [match.title + " [EN]"],
          image: match.thumbnail,
          desc: match.description || "",
          status: match.status || "Unknown",
          hentai: !!match.adult,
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
      return;
    }

    async getViewMoreItems() {
      return App.createPagedResults({ results: [] });
    }
  }

  const OmegaScansInfo = {
    version: "0.1.3",
    name: "OmegaScans [EN] (Onidoku)",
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
