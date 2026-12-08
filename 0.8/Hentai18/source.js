// Hentai18 source for Onidoku / Paperback 0.8
// Parses the site's public HTML pages. Chapter image URLs are read directly
// from the reader page, so JPG and WEBP naming conventions are both supported.
"use strict";

var _Sources = (() => {
  const SITE = "https://hentai18.net";
  const CDN = "https://cdn.hentai18.net";

  class Hentai18 {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 2,
        requestTimeout: 25000,
        interceptor: {
          interceptRequest: async (request) => {
            request.headers = {
              ...request.headers,
              "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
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
        throw new Error(`Hentai18 returned HTTP ${response.status} for ${url}`);
      }
      return response.data;
    }

    decodeHTML(value) {
      return String(value || "")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)));
    }

    absoluteURL(value) {
      if (!value) return "";
      const url = this.decodeHTML(value.trim()).replace(/\\u002F/g, "/");
      if (url.startsWith("//")) return "https:" + url;
      if (url.startsWith("/")) return SITE + url;
      return url;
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

    slugFromURL(url) {
      try {
        const parsed = new URL(this.absoluteURL(url), SITE);
        const match = parsed.pathname.match(/\/read-hentai\/([^/]+)/i);
        return match ? match[1] : "";
      } catch (_) {
        return "";
      }
    }

    extractMeta(html, key) {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const patterns = [
        new RegExp("<meta[^>]+property=[\"']" + escaped + "[\"'][^>]+content=[\"']([^\"']*)[\"'][^>]*>", "i"),
        new RegExp("<meta[^>]+content=[\"']([^\"']*)[\"'][^>]+property=[\"']" + escaped + "[\"'][^>]*>", "i"),
        new RegExp("<meta[^>]+name=[\"']" + escaped + "[\"'][^>]+content=[\"']([^\"']*)[\"'][^>]*>", "i")
      ];
      for (const pattern of patterns) {
        const match = html.match(pattern);
        if (match && match[1]) return this.decodeHTML(match[1]);
      }
      return "";
    }

    async getSearchResults(query, metadata) {
      const term = String((query && query.title) || "").trim();
      if (!term) return App.createPagedResults({ results: [], metadata });

      const html = await this.request(SITE + "/search?s=" + encodeURIComponent(term));
      const resultsBySlug = new Map();
      const anchorRegex = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
      let match;

      while ((match = anchorRegex.exec(html)) !== null) {
        const block = match[0];
        const href = this.attribute(block.slice(0, block.indexOf(">") + 1), "href");
        if (!href || !/\/read-hentai\//i.test(href)) continue;

        const slug = this.slugFromURL(href);
        if (!slug || /-chapter-/i.test(slug)) continue;

        const openingTag = block.slice(0, block.indexOf(">") + 1);
        const imgTag = (block.match(/<img\b[^>]*>/i) || [])[0] || "";
        const titleFromText = this.textContent(block.replace(/<img\b[^>]*>/gi, " "));
        const titleFromAlt = this.attribute(imgTag, "alt");
        const titleFromTitle = this.attribute(openingTag, "title");
        const title = titleFromText || titleFromAlt || titleFromTitle || "";
        const imageValue = this.attribute(imgTag, "data-src")
          || this.attribute(imgTag, "data-lazy-src")
          || this.attribute(imgTag, "data-original")
          || this.attribute(imgTag, "src");
        const image = this.absoluteURL(imageValue);

        const existing = resultsBySlug.get(slug) || { slug, title: "", image: "" };
        if (title && (!existing.title || title.length > existing.title.length)) existing.title = title;
        if (image && !existing.image) existing.image = image;
        resultsBySlug.set(slug, existing);
      }

      const results = [];
      for (const item of resultsBySlug.values()) {
        const title = item.title || item.slug.replace(/-/g, " ");
        results.push(App.createPartialSourceManga({
          mangaId: item.slug,
          title: title + " [EN]",
          image: item.image || undefined
        }));
      }

      return App.createPagedResults({ results, metadata });
    }

    async getMangaDetails(mangaId) {
      const slug = String(mangaId || "").replace(/^\/+|\/+$/g, "");
      const html = await this.request(SITE + "/read-hentai/" + encodeURIComponent(slug));
      const title = this.textContent((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "")
        || this.extractMeta(html, "og:title")
        || slug.replace(/-/g, " ");
      const image = this.extractMeta(html, "og:image");
      const description = this.extractMeta(html, "og:description")
        || this.extractMeta(html, "description");
      const statusMatch = html.match(/\b(Ongoing|Completed|Hiatus|Cancelled)\b/i);
      const status = statusMatch ? statusMatch[1] : "Unknown";

      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [title.replace(/\s*[-|]\s*Hentai18\s*$/i, "").trim() + " [EN]"],
          image: image ? this.absoluteURL(image) : undefined,
          desc: description,
          status,
          hentai: true,
          tags: []
        })
      });
    }

    async getChapters(mangaId) {
      const slug = String(mangaId || "").replace(/^\/+|\/+$/g, "");
      const html = await this.request(SITE + "/read-hentai/" + encodeURIComponent(slug));
      const chaptersByPath = new Map();
      const anchorRegex = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
      let match;

      while ((match = anchorRegex.exec(html)) !== null) {
        const block = match[0];
        const openingTag = block.slice(0, block.indexOf(">") + 1);
        const href = this.attribute(openingTag, "href");
        if (!href || !/\/read-hentai\//i.test(href)) continue;

        let path;
        try {
          path = new URL(this.absoluteURL(href), SITE).pathname;
        } catch (_) {
          continue;
        }
        const chapterSlug = path.split("/").filter(Boolean).pop().toLowerCase();
        const mangaSlug = slug.toLowerCase();
        if (!(chapterSlug.startsWith(mangaSlug + "-chapter-") || chapterSlug.startsWith(mangaSlug + "-oneshot"))) continue;
        if (chaptersByPath.has(path)) continue;

        const name = this.textContent(block) || "Chapter";
        const numberMatch = (path + " " + name).match(/chapter[-\s]+(\d+(?:\.\d+)?)/i);
        const chapNum = numberMatch ? Number(numberMatch[1]) : chaptersByPath.size + 1;
        chaptersByPath.set(path, App.createChapter({
          id: path,
          name,
          chapNum,
          langCode: "🇬🇧",
          sortingIndex: chapNum
        }));
      }

      return Array.from(chaptersByPath.values());
    }

    async getChapterDetails(mangaId, chapterId) {
      const path = String(chapterId || "");
      const url = path.startsWith("http") ? path : SITE + (path.startsWith("/") ? path : "/" + path);
      const html = await this.request(url);
      const pages = [];
      const imageRegex = /<img\b[^>]*>/gi;
      let match;

      while ((match = imageRegex.exec(html)) !== null) {
        const tag = match[0];
        const value = this.attribute(tag, "data-src")
          || this.attribute(tag, "data-lazy-src")
          || this.attribute(tag, "data-original")
          || this.attribute(tag, "src");
        const image = this.absoluteURL(value);
        if (!image || !/^https?:\/\/cdn\.hentai18\.net\/images\/manga\//i.test(image)) continue;
        if (!/\/(?:chapter-[^/]+|oneshot)\//i.test(image)) continue;
        if (!pages.includes(image)) pages.push(image);
      }

      if (!pages.length) {
        throw new Error("Hentai18 did not return any chapter page images");
      }

      return App.createChapterDetails({
        id: chapterId,
        mangaId,
        pages
      });
    }

    getMangaShareUrl(mangaId) {
      return SITE + "/read-hentai/" + String(mangaId || "");
    }


    extractHomepageSection(html, wantedTitle) {
      const headingRegex = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
      const headings = [];
      let match;
      while ((match = headingRegex.exec(html)) !== null) {
        headings.push({
          level: Number(match[1]),
          title: this.textContent(match[2]).toLowerCase(),
          start: match.index,
          end: headingRegex.lastIndex
        });
      }

      const target = headings.find((heading) => heading.title === wantedTitle.toLowerCase());
      if (!target) return "";
      const next = headings.find((heading) => heading.start > target.start && heading.level <= target.level);
      return html.slice(target.end, next ? next.start : html.length);
    }

    extractHomepageItems(sectionHtml) {
      const itemsBySlug = new Map();
      const anchorRegex = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
      let match;

      while ((match = anchorRegex.exec(sectionHtml)) !== null) {
        const block = match[0];
        const openingTag = block.slice(0, block.indexOf(">") + 1);
        const href = this.attribute(openingTag, "href");
        if (!href || !/\/read-hentai\//i.test(href)) continue;

        const slug = this.slugFromURL(href);
        if (!slug || /-chapter-/i.test(slug) || /-oneshot(?:-|$)/i.test(slug)) continue;

        const imgTag = (block.match(/<img\b[^>]*>/i) || [])[0] || "";
        const rawTitle = this.textContent(block.replace(/<img\b[^>]*>/gi, " "));
        const titleFromAlt = this.attribute(imgTag, "alt");
        const titleFromTitle = this.attribute(openingTag, "title");
        const candidateTitle = rawTitle || titleFromAlt || titleFromTitle || "";
        const title = /^(oneshot|read now|details|chapter\s*\d+)$/i.test(candidateTitle) ? "" : candidateTitle;
        const imageValue = this.attribute(imgTag, "data-src")
          || this.attribute(imgTag, "data-lazy-src")
          || this.attribute(imgTag, "data-original")
          || this.attribute(imgTag, "src");
        const image = this.absoluteURL(imageValue);

        const existing = itemsBySlug.get(slug) || { slug, title: "", image: "" };
        if (title && (!existing.title || title.length > existing.title.length)) existing.title = title;
        if (image && !existing.image) existing.image = image;
        itemsBySlug.set(slug, existing);
      }

      return Array.from(itemsBySlug.values())
        .filter((item) => item.title)
        .map((item) => App.createMangaTile({
          mangaId: item.slug,
          title: App.createIconText({ text: item.title }),
          image: item.image || "",
          subtitleText: App.createIconText({ text: "" })
        }));
    }

    async getHomePageSections(sectionCallback) {
      const html = await this.request(SITE + "/");
      const sections = [
        { id: "popular-hentai", title: "Popular Hentai" },
        { id: "latest-hentai-updates", title: "Latest Hentai Updates" },
        { id: "new-hentai-releases", title: "New Hentai Releases" }
      ];

      for (const section of sections) {
        const sectionHtml = this.extractHomepageSection(html, section.title);
        const items = this.extractHomepageItems(sectionHtml);
        if (!items.length) continue;
        sectionCallback(App.createHomeSection({
          id: section.id,
          title: section.title,
          type: "singleRowNormal",
          items,
          containsMoreItems: false
        }));
      }
    }
    async getViewMoreItems() {
      return App.createPagedResults({ results: [] });
    }
  }

  const Hentai18Info = {
    version: "0.1.6",
    name: "Hentai18 [EN] (Onidoku)",
    author: "Custom community source",
    description: "Search and read Hentai18 manga and manhwa using its public HTML pages.",
    contentRating: "ADULT",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 7
  };

  return { Hentai18, Hentai18Info };
})();
this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
