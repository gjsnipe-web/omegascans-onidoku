// The Daily Life Of A Girl And The Mafia Boss She Kidnapped
// Dedicated Onidoku / Paperback 0.8 source for the public Toocheke comic pages.
"use strict";

var _Sources = (() => {
  const SITE = "https://girlxmafiabosscomic.com";
  const SERIES_TITLE = "The Daily Life Of A Girl And The Mafia Boss She Kidnapped";
  const SERIES_URL = SITE + "/comic/episode-1/";
  const COVER = SITE + "/wp-content/uploads/2025/12/Page-wan-scaled.png";

  class GirlMafiaBoss {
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
        throw new Error("Girl Mafia Boss returned HTTP " + response.status + " for " + url);
      }
      return response.data;
    }

    decodeHTML(value) {
      return String(value || "")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");
    }

    absoluteURL(value) {
      const url = this.decodeHTML(String(value || "").trim());
      if (!url) return "";
      if (/^https?:\/\//i.test(url)) return url;
      if (url.startsWith("//")) return "https:" + url;
      return SITE + (url.startsWith("/") ? "" : "/") + url;
    }

    attribute(tag, name) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = tag.match(new RegExp("\\b" + escaped + "\\s*=\\s*([\"'])(.*?)\\1", "i"));
      return match ? this.decodeHTML(match[2]) : "";
    }

    textContent(html) {
      return this.decodeHTML(String(html || "")
        .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")).trim();
    }

    tile() {
      return App.createPartialSourceManga({
        mangaId: "girl-mafia-boss",
        title: SERIES_TITLE + " [EN]",
        image: COVER
      });
    }

    async getSearchResults(query, metadata) {
      const term = String((query && query.title) || "").trim().toLowerCase();
      const keywords = ["girl", "mafia", "boss", "kidnapped", "daily life"];
      const matches = !term || keywords.some((word) => term.includes(word)) ||
        SERIES_TITLE.toLowerCase().includes(term);
      return App.createPagedResults({
        results: matches ? [this.tile()] : [],
        metadata: undefined
      });
    }

    async getMangaDetails(mangaId) {
      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [SERIES_TITLE + " [EN]"],
          image: COVER,
          desc: "Read the publicly available episodes of this Toocheke webcomic.",
          status: "Unknown",
          hentai: false,
          tags: ["Webcomic"]
        })
      });
    }

    // Toocheke places the episode navigation carousel on each episode page.
    // Read its links from Episode 1 and sort them by the episode number.
    async getChapters(mangaId) {
      const html = await this.requestText(SERIES_URL);
      const chaptersByURL = new Map();
      const anchorRegex = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
      let match;

      while ((match = anchorRegex.exec(html)) !== null) {
        const block = match[0];
        const openingTag = block.slice(0, block.indexOf(">") + 1);
        const href = this.attribute(openingTag, "href");
        if (!href || !/girlxmafiabosscomic\.com\/comic\//i.test(href)) continue;

        const url = this.absoluteURL(href).replace(/#.*$/, "");
        const title = this.attribute(openingTag, "title") ||
          this.attribute(openingTag, "aria-label") ||
          this.textContent(block);
        const numberMatch = (title + " " + url).match(/episode[\s-]*(\d+)/i);
        if (!numberMatch) continue;

        const number = Number(numberMatch[1]);
        if (!Number.isFinite(number) || chaptersByURL.has(url)) continue;
        chaptersByURL.set(url, { url, number, title: title || ("Episode " + number) });
      }

      const chapters = Array.from(chaptersByURL.values())
        .sort((a, b) => a.number - b.number);

      if (!chapters.length) {
        throw new Error("Girl Mafia Boss: impossible de récupérer la liste des épisodes depuis le carrousel Toocheke");
      }

      return chapters.map((chapter) => App.createChapter({
        id: chapter.url,
        name: chapter.title,
        chapNum: chapter.number,
        langCode: "🇬🇧",
        sortingIndex: chapter.number
      }));
    }

    // Extract the balanced #spliced-comic element so carousel thumbnails and
    // unrelated WordPress images are never mistaken for reader pages.
    extractReaderHTML(html) {
      const marker = html.search(/<div\b[^>]*\bid=["']spliced-comic["']/i);
      if (marker < 0) return "";

      const openingEnd = html.indexOf(">", marker);
      if (openingEnd < 0) return "";
      const divRegex = /<\/?div\b[^>]*>/gi;
      divRegex.lastIndex = marker;
      let depth = 0;
      let match;
      while ((match = divRegex.exec(html)) !== null) {
        if (/^<\s*div\b/i.test(match[0])) depth++;
        else depth--;
        if (depth === 0) return html.slice(openingEnd + 1, match.index);
      }
      return html.slice(openingEnd + 1);
    }

    async getChapterDetails(mangaId, chapterId) {
      const html = await this.requestText(String(chapterId));
      const readerHTML = this.extractReaderHTML(html);
      if (!readerHTML) {
        throw new Error("Girl Mafia Boss: zone #spliced-comic introuvable sur cette page");
      }

      const pages = [];
      const seen = new Set();
      const imageRegex = /<img\b[^>]*>/gi;
      let match;

      while ((match = imageRegex.exec(readerHTML)) !== null) {
        const tag = match[0];
        const value = this.attribute(tag, "src") ||
          this.attribute(tag, "data-src") ||
          this.attribute(tag, "data-lazy-src");
        const image = this.absoluteURL(value);
        if (!image || !/\/wp-content\/uploads\//i.test(image)) continue;
        if (!/\.(?:jpe?g|png|webp)(?:\?|$)/i.test(image)) continue;
        if (/\/themes\/toocheke\/.*blank\.gif/i.test(image)) continue;
        if (seen.has(image)) continue;
        seen.add(image);
        pages.push(image);
      }

      if (!pages.length) {
        throw new Error("Girl Mafia Boss: aucune page d'image trouvée dans #spliced-comic (épisode potentiellement indisponible)");
      }

      return App.createChapterDetails({
        id: chapterId,
        mangaId,
        pages
      });
    }

    getMangaShareUrl(mangaId) {
      return SERIES_URL;
    }

    async getHomePageSections(sectionCallback) {
      return;
    }

    async getViewMoreItems() {
      return App.createPagedResults({ results: [] });
    }
  }

  const GirlMafiaBossInfo = {
    version: "0.1.2",
    name: "Girl Mafia Boss [EN] (Onidoku)",
    author: "Custom community source",
    description: "Reads public Toocheke comic episodes and their page images.",
    contentRating: "EVERYONE",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };

  return { GirlMafiaBoss, GirlMafiaBossInfo };
})();

this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
