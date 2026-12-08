// Anime-Sama scans VF source for Onidoku / Paperback 0.8
// Uses Anime-Sama's catalogue fragment response and scan chapter-count endpoint.
"use strict";

var _Sources = (() => {
  const SITE = "https://anime-sama.to";
  const CATALOGUE = SITE + "/catalogue/";
  const SCAN_API = SITE + "/s2/scans/get_nb_chap_et_img.php";

  function decode(value) {
    return String(value || "")
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ")
      .replace(/&#8217;/g, "’").replace(/&#8211;/g, "–")
      .replace(/&#8212;/g, "—").replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  }

  function clean(value) {
    return decode(String(value || "")
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")).trim();
  }

  function attr(tag, name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = String(tag || "").match(new RegExp("\\b" + escaped + "\\s*=\\s*(['\\x22])([\\s\\S]*?)\\1", "i"));
    return match ? decode(match[2]) : "";
  }

  function absolute(value) {
    const url = decode(value).trim();
    if (!url) return "";
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith("//")) return "https:" + url;
    return SITE + (url.startsWith("/") ? "" : "/") + url;
  }

  function slugFromURL(url) {
    const path = String(url || "").split("?")[0].replace(/\/+$/, "");
    const parts = path.split("/").filter(Boolean);
    return parts.length ? decode(parts[parts.length - 1]) : "";
  }

  function encodeSeries(series) {
    return encodeURIComponent(JSON.stringify({
      slug: String(series.slug || ""),
      title: String(series.title || ""),
      scanName: String(series.scanName || series.title || ""),
      cover: String(series.cover || ""),
      url: String(series.url || "")
    }));
  }

  function decodeSeries(id) {
    try {
      const data = JSON.parse(decodeURIComponent(String(id || "")));
      if (data && data.scanName) return data;
    } catch (_) {}
    throw new Error("Anime-Sama : identifiant de série invalide.");
  }

  function parseCards(html) {
    const source = String(html || "");
    const starts = [];
    const opening = /<div\b[^>]*class=['"][^'"]*\bas-carte-oeuvre\b[^'"]*['"][^>]*>/gi;
    let match;
    while ((match = opening.exec(source)) !== null) {
      starts.push({ index: match.index, tag: match[0] });
    }

    const results = [];
    for (let i = 0; i < starts.length; i++) {
      const block = source.slice(starts[i].index, starts[i + 1] ? starts[i + 1].index : source.length);
      const tag = starts[i].tag;
      const linkTag = (block.match(/<a\b[^>]*class=['"][^'"]*\bas-carte-lien\b[^'"]*['"][^>]*>/i) || block.match(/<a\b[^>]*href=['"][^'"]*\/catalogue\/[^'"]*['"][^>]*>/i) || [])[0] || "";
      const href = attr(linkTag, "href") || attr(tag, "data-url");
      const titleTag = (block.match(/<h[1-6]\b[^>]*class=['"][^'"]*\bas-carte-titre\b[^'"]*['"][^>]*>[\s\S]*?<\/h[1-6]>/i) || [])[0] || "";
      const imageTag = (block.match(/<img\b[^>]*>/i) || [])[0] || "";
      const title = clean(titleTag) || attr(titleTag.match(/^<h[1-6]\b[^>]*>/i)?.[0], "title") || attr(tag, "data-nom");
      const url = absolute(href);
      const slug = slugFromURL(url);
      const scanName = attr(tag, "data-nom") || title;
      const cover = absolute(attr(tag, "data-img") || attr(imageTag, "src") || attr(imageTag, "data-src"));
      if (slug && title && scanName) results.push({ slug, title, scanName, cover, url });
    }
    return results;
  }

  function extractScanData(payload) {
    let data = payload;
    if (data && data.data && typeof data.data === "object") data = data.data;
    if (data && data.chapters && typeof data.chapters === "object") data = data.chapters;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Anime-Sama : réponse de la liste des chapitres invalide.");
    }
    const chapters = Object.keys(data)
      .filter(key => /^\d+(?:\.\d+)?$/.test(key) && Number(data[key]) > 0)
      .sort((a, b) => Number(a) - Number(b));
    if (!chapters.length) throw new Error("Anime-Sama : aucun chapitre VF trouvé pour cette série.");
    return { data, chapters };
  }

  class AnimeSamaVF {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 2,
        requestTimeout: 30000,
        interceptor: {
          interceptRequest: async request => {
            request.headers = {
              ...(request.headers || {}),
              "accept": "text/html,application/json, text/javascript, */*;q=0.8",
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
        throw new Error("Anime-Sama : réponse HTTP " + response.status + ".");
      }
      return response.data;
    }

    async requestJSON(url) {
      const body = await this.request(url);
      if (body && typeof body === "object") return body;
      try {
        return JSON.parse(String(body || ""));
      } catch (_) {
        throw new Error("Anime-Sama : réponse JSON invalide.");
      }
    }

    searchURL(query, page) {
      const params =
        "listes_src%5B%5D=watch" +
        "&listes_src%5B%5D=fav" +
        "&listes_src%5B%5D=vu" +
        "&listes_src%5B%5D=histo" +
        "&type%5B%5D=Scans" +
        "&langue%5B%5D=VF" +
        "&search=" + encodeURIComponent(query) +
        "&tri=pertinence";
      return CATALOGUE + "fragment.php?" + params + (page > 1 ? "&page=" + page : "");
    }

    async getSearchResults(query, metadata) {
      const title = String(query && query.title || "").trim();
      if (!title) return App.createPagedResults({ results: [] });
      const page = metadata && Number(metadata.page) > 0 ? Number(metadata.page) : 1;
      const payload = await this.requestJSON(this.searchURL(title, page));
      if (!payload || typeof payload.liste !== "string") {
        throw new Error("Anime-Sama : format inattendu pour les résultats de recherche.");
      }

      const series = parseCards(payload.liste);
      const results = series.map(item => App.createPartialSourceManga({
        mangaId: encodeSeries(item),
        title: item.title + " [VF]",
        image: item.cover || undefined
      }));

      let nextPage;
      const pagination = String(payload.pagination || "");
      const pageMatches = Array.from(pagination.matchAll(/[?&](?:page|p)=([0-9]+)/gi))
        .map(m => Number(m[1])).filter(n => Number.isFinite(n) && n > page);
      if (pageMatches.length) nextPage = Math.min(...pageMatches);

      return App.createPagedResults({
        results,
        metadata: nextPage ? { page: nextPage } : undefined
      });
    }

    async getMangaDetails(mangaId) {
      const series = decodeSeries(mangaId);
      let description = "";
      try {
        const html = String(await this.request(series.url || CATALOGUE + series.slug + "/"));
        const meta = html.match(/<meta\b[^>]*(?:name|property)=['"](?:description|og:description)['"][^>]*>/i);
        description = attr(meta && meta[0], "content");
      } catch (_) {}

      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [series.title + " [VF]"],
          image: series.cover || undefined,
          desc: description,
          status: "UNKNOWN",
          hentai: false,
          tags: ["Manga", "Scans", "VF"]
        })
      });
    }

    async getChapters(mangaId) {
      const series = decodeSeries(mangaId);
      const url = SCAN_API + "?oeuvre=" + encodeURIComponent(series.scanName);
      const payload = await this.requestJSON(url);
      const parsed = extractScanData(payload);

      return parsed.chapters.map(key => {
        const number = Number(key);
        return App.createChapter({
          id: key,
          name: "Chapitre " + key,
          chapNum: number,
          langCode: "fr",
          sortingIndex: number
        });
      }).sort((a, b) => b.sortingIndex - a.sortingIndex);
    }

    async getChapterDetails(mangaId, chapterId) {
      const series = decodeSeries(mangaId);
      const url = SCAN_API + "?oeuvre=" + encodeURIComponent(series.scanName);
      const payload = await this.requestJSON(url);
      const parsed = extractScanData(payload);
      const key = String(chapterId);
      const count = Number(parsed.data[key]);
      if (!Number.isInteger(count) || count < 1 || count > 500) {
        throw new Error("Anime-Sama : nombre de pages invalide pour le chapitre " + key + ".");
      }

      const folder = encodeURIComponent(series.scanName);
      const chapter = encodeURIComponent(key);
      const pages = Array.from({ length: count }, (_, index) =>
        SITE + "/s2/scans/" + folder + "/" + chapter + "/" + (index + 1) + ".jpg"
      );

      return App.createChapterDetails({ id: key, mangaId, pages });
    }

    getMangaShareUrl(mangaId) {
      const series = decodeSeries(mangaId);
      return absolute(series.url || ("/catalogue/" + encodeURIComponent(series.slug) + "/scan/vf/"));
    }

    async getHomePageSections() { return; }
    async getViewMoreItems() { return App.createPagedResults({ results: [] }); }
  }

  const AnimeSamaVFInfo = {
    version: "0.1.0",
    name: "Anime-Sama Scans [VF]",
    author: "Community source",
    description: "Recherche et lecture des mangas disponibles en scans VF sur Anime-Sama.",
    contentRating: "EVERYONE",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };

  return { AnimeSamaVF, AnimeSamaVFInfo };
})();

this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
