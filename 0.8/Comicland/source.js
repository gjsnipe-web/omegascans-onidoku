// Comicland source for Onidoku / Paperback 0.8
// Uses Comicland's public JSON API. Search metadata is embedded in mangaId.

"use strict";

var _Sources = (() => {

const API = "https://api.comicland.org/api";
const SITE = "https://comicland.org";

class Comicland {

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

  encodeId(comic) {
    return encodeURIComponent(JSON.stringify({
      slug: String(comic.slug || ""),
      comicId: String(comic.id || ""),
      title: String(comic.title || comic.slug || "Unknown title"),
      cover: String(comic.cover_url || comic.cover || ""),
      description: String(comic.description || "")
    }));
  }

  decodeId(id) {
    try {
      const data = JSON.parse(decodeURIComponent(String(id)));
      if (data && data.slug) return data;
    } catch (_) {}
    // Backward-compatible fallback for simple slug IDs.
    const raw = String(id);
    if (raw && !raw.includes("::")) return { slug: raw };
    throw new Error("Invalid Comicland series ID");
  }

  async requestJSON(url) {
    const request = App.createRequest({ url, method: "GET" });
    const response = await this.requestManager.schedule(request, 1);
    if (response.status !== 200) {
      throw new Error(`Comicland API returned HTTP ${response.status}`);
    }
    const payload = JSON.parse(response.data);
    if (payload && typeof payload.code === "number" && payload.code !== 0) {
      throw new Error(payload.message || "Comicland API returned an error");
    }
    return payload;
  }

  unwrap(payload) {
    return payload && payload.data !== undefined ? payload.data : payload;
  }

  async search(query, offset = 0) {
    const url = `${API}/comic/search?q=${encodeURIComponent(query)}&offset=${offset}&limit=20`;
    const payload = await this.requestJSON(url);
    const data = this.unwrap(payload);
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.comics)) return data.comics;
    if (data && Array.isArray(data.items)) return data.items;
    if (data && Array.isArray(data.results)) return data.results;
    return [];
  }

  tile(comic) {
    return App.createPartialSourceManga({
      mangaId: this.encodeId(comic),
      title: (comic.title || comic.name || comic.slug || "Unknown title") + " [EN]",
      image: comic.cover_url || comic.cover || comic.thumbnail || ""
    });
  }

  async getSearchResults(query, metadata) {
    const results = await this.search(query.title || "");
    return App.createPagedResults({
      results: results.map((comic) => this.tile(comic)),
      metadata
    });
  }

  async getMangaDetails(mangaId) {
    const comic = this.decodeId(mangaId);
    const payload = await this.requestJSON(
      `${API}/comic/detail?slug=${encodeURIComponent(comic.slug)}`
    );
    const detail = this.unwrap(payload) || {};

    return App.createSourceManga({
      id: mangaId,
      mangaInfo: App.createMangaInfo({
        titles: [(detail.title || comic.title || comic.slug) + " [EN]"],
        image: detail.cover_url || comic.cover || undefined,
        desc: detail.description || comic.description || "",
        status: detail.status || "Unknown",
        hentai: true,
        tags: []
      })
    });
  }

  async getChapters(mangaId) {
    const comic = this.decodeId(mangaId);
    const payload = await this.requestJSON(
      `${API}/comic/detail?slug=${encodeURIComponent(comic.slug)}`
    );
    const detail = this.unwrap(payload) || {};
    const chapters = Array.isArray(detail.chapters) ? detail.chapters : [];

    return chapters.map((chapter, index) => {
      const chapterIndex = Number(chapter.chapter_index ?? index + 1);
      return App.createChapter({
        // The pages endpoint takes chapter_index, not the database chapter id.
        id: String(chapter.chapter_index ?? index + 1),
        name: chapter.title || `Chapter ${chapterIndex}`,
        chapNum: chapterIndex,
        langCode: "🇬🇧",
        sortingIndex: chapterIndex
      });
    });
  }

  async getChapterDetails(mangaId, chapterId) {
    const comic = this.decodeId(mangaId);
    const url = `${API}/chapter/pages_by_index?slug=${encodeURIComponent(comic.slug)}&index=${encodeURIComponent(chapterId)}`;
    const payload = await this.requestJSON(url);
    const detail = this.unwrap(payload) || {};
    const pages = Array.isArray(detail.pages) ? detail.pages : [];

    if (!pages.length) {
      throw new Error("Comicland did not return any page images for this chapter");
    }

    return App.createChapterDetails({
      id: chapterId,
      mangaId,
      pages
    });
  }

  getMangaShareUrl(mangaId) {
    const comic = this.decodeId(mangaId);
    return `${SITE}/comic/${comic.slug}`;
  }

  async getHomePageSections(sectionCallback) {
    return;
  }

  async getViewMoreItems() {
    return App.createPagedResults({ results: [] });
  }
}

const ComiclandInfo = {
  version: "0.1.2",
  name: "Comicland [EN] (Onidoku)",
  author: "Custom community source",
  description: "Search and read Comicland chapters using its JSON API.",
  contentRating: "ADULT",
  websiteBaseURL: SITE,
  sourceTags: [],
  intents: 5
};

return { Comicland, ComiclandInfo };

})();

this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
