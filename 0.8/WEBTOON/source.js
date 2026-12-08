// WEBTOON source for Onidoku / Paperback 0.8
// Supports WEBTOON Originals and CANVAS across language paths (fr, en, etc.).
"use strict";

var _Sources = (() => {
  const SITE = "https://www.webtoons.com";
  const MOBILE_API = "https://m.webtoons.com";

  class WEBTOON {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 2,
        requestTimeout: 25000,
        interceptor: {
          interceptRequest: async (request) => {
            request.headers = {
              ...request.headers,
              "accept": "text/html,application/json,application/xhtml+xml,*/*",
              "referer": SITE + "/",
              "user-agent": await this.requestManager.getDefaultUserAgent()
            };
            return request;
          },
          interceptResponse: async (response) => response
        }
      });
    }

    async request(url, accept = "text/html") {
      const req = App.createRequest({ url, method: "GET", headers: {
        "accept": accept,
        "referer": SITE + "/"
      }});
      const response = await this.requestManager.schedule(req, 1);
      if (response.status !== 200) {
        throw new Error(`WEBTOON returned HTTP ${response.status}`);
      }
      return response.data;
    }

    decodeHTML(value) {
      return String(value || "")
        .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'").replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
    }

    absoluteURL(url) {
      if (!url) return "";
      const value = this.decodeHTML(url).replace(/\\u002F/g, "/");
      if (value.startsWith("//")) return "https:" + value;
      if (value.startsWith("/")) return SITE + value;
      return value;
    }

    mangaPath(id) {
      return String(id).replace(/^https?:\/\/www\.webtoons\.com\//, "").replace(/^\//, "");
    }

    parseMangaId(url) {
      try {
        const parsed = new URL(url, SITE);
        const path = parsed.pathname.replace(/^\//, "");
        const titleNo = parsed.searchParams.get("title_no");
        if (!titleNo || !path) return null;
        return path + "?title_no=" + titleNo;
      } catch (_) {
        return null;
      }
    }

    tile(path, title, image) {
      return App.createPartialSourceManga({
        mangaId: path,
        title: this.decodeHTML(title).trim() + " [" + (String(path).split("/")[0].toLowerCase() === "fr" ? "FR" : "EN") + "]",
        image: this.absoluteURL(image)
      });
    }

    async getSearchResults(query, metadata) {
      const languages = (metadata && metadata.languages && metadata.languages.length)
        ? metadata.languages : ["fr", "en"];
      const results = [];
      const seen = new Set();

      for (const language of languages) {
        const html = await this.request(`${SITE}/${language}/search?keyword=${encodeURIComponent(query.title || "")}`);
        const anchorRegex = /<a\b[^>]*class=["'][^"']*_card_item[^"']*["'][^>]*>[\s\S]*?<\/a>/gi;
        let match;
        while ((match = anchorRegex.exec(html)) !== null) {
          const block = match[0];
          const href = (block.match(/href=["']([^"']+)["']/i) || [])[1];
          const title = (block.match(/<(?:strong|p)[^>]*class=["'][^"']*(?:title|subj)[^"']*["'][^>]*>([\s\S]*?)<\/(?:strong|p)>/i) || [])[1]
            || (block.match(/data-title=["']([^"']+)["']/i) || [])[1];
          const image = (block.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i) || [])[1];
          const path = href && this.parseMangaId(href);
          if (!path || !title || seen.has(path)) continue;
          seen.add(path);
          results.push(this.tile(path, title.replace(/<[^>]+>/g, ""), image));
        }
      }

      return App.createPagedResults({ results, metadata });
    }

    extractMeta(html, property) {
      const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const patterns = [
        new RegExp(`<meta[^>]+property=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`, "i"),
        new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+property=["']${escaped}["'][^>]*>`, "i")
      ];
      for (const re of patterns) {
        const value = (html.match(re) || [])[1];
        if (value) return this.decodeHTML(value);
      }
      return "";
    }

    async getMangaDetails(mangaId) {
      const path = this.mangaPath(mangaId);
      const html = await this.request(SITE + "/" + path);
      const title = this.extractMeta(html, "og:title")
        || this.decodeHTML((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "").replace(/<[^>]+>/g, "");
      const image = this.extractMeta(html, "og:image");
      const description = this.extractMeta(html, "og:description")
        || this.extractMeta(html, "description");
      const status = (html.match(/class=["'][^"']*day_info[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) || [])[1] || "Unknown";

      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [(title || path) + " [" + (path.split("/")[0].toLowerCase() === "fr" ? "FR" : "EN") + "]"],
          image: image || undefined,
          desc: description,
          status: this.decodeHTML(status.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim(),
          hentai: false,
          tags: []
        })
      });
    }

    async getChapters(mangaId) {
      const path = this.mangaPath(mangaId);
      const parsed = new URL(SITE + "/" + path);
      const titleNo = parsed.searchParams.get("title_no");
      if (!titleNo) throw new Error("WEBTOON URL is missing title_no");
      const language = path.split("/")[0] || "en";
      const type = path.includes("/canvas/") ? "canvas" : "webtoon";
      const url = `${MOBILE_API}/api/v1/${type}/${titleNo}/episodes?pageSize=99999&readingLanguageCode=${encodeURIComponent(language)}`;
      const payload = JSON.parse(await this.request(url, "application/json"));
      if (!payload || payload.success !== true || !payload.result) {
        throw new Error("WEBTOON episode API returned an unexpected response");
      }
      const episodes = Array.isArray(payload.result.episodeList) ? payload.result.episodeList : [];
      return episodes.map((episode, index) => {
        const chapterPath = String(episode.viewerLink || "").replace(/^\//, "");
        return App.createChapter({
          id: chapterPath,
          name: episode.episodeTitle || `Episode ${episode.episodeNo || index + 1}`,
          chapNum: Number(episode.episodeNo) || index + 1,
          langCode: language,
          sortingIndex: Number(episode.episodeNo) || index + 1,
          time: episode.exposureDateMillis ? new Date(Number(episode.exposureDateMillis)) : undefined
        });
      });
    }

    async getChapterDetails(mangaId, chapterId) {
      const viewerURL = new URL(String(chapterId || "").replace(/^\//, ""), SITE);
      if (viewerURL.origin !== SITE) {
        throw new Error("WEBTOON chapter URL points to an unexpected host");
      }
      const html = await this.request(viewerURL.href);
      const pages = [];
      const imageTagRegex = /<img\b[^>]*>/gi;
      let match;
      while ((match = imageTagRegex.exec(html)) !== null) {
        const tag = match[0];
        const className = (tag.match(/\bclass=["']([^"']*)["']/i) || [])[1] || "";
        if (!className.split(/\s+/).includes("_images")) continue;

        const rawURL = (tag.match(/\bdata-url=["']([^"']+)["']/i) || [])[1];
        if (!rawURL) continue;

        const url = this.absoluteURL(rawURL);
        if (!/^https?:\/\//i.test(url) || pages.includes(url)) continue;
        pages.push(url);
      }

      if (!pages.length) {
        throw new Error("WEBTOON: aucune vraie page trouvée dans #_imageList (img._images[data-url]); la page reçue ne contient peut-être que des images temporaires");
      }
      return App.createChapterDetails({ id: chapterId, mangaId, pages });
    }
    getMangaShareUrl(mangaId) {
      return SITE + "/" + this.mangaPath(mangaId);
    }

    async getHomePageSections() { return; }
    async getViewMoreItems() { return App.createPagedResults({ results: [] }); }
  }

  const WEBTOONInfo = {
    version: "0.1.3",
    name: "WEBTOON [FR/EN] (Onidoku)",
    author: "Custom community source",
    description: "Search and read WEBTOON Originals and CANVAS in French and English.",
    contentRating: "SAFE",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };

  return { WEBTOON, WEBTOONInfo };
})();
this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
