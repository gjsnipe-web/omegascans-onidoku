// Anime-Sama Scans VF source for Onidoku / Paperback 0.8
"use strict";

var _Sources = (() => {
  const SITE = "https://anime-sama.to";
  const CATALOGUE = SITE + "/catalogue/";
  const SEARCH = SITE + "/catalogue/fragment.php";
  const SCAN_API = SITE + "/s2/scans/get_nb_chap_et_img.php";

  function clean(value) {
    return String(value || "")
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/\s+/g, " ")
      .trim();
  }

  function attr(tag, name) {
    const match = String(tag || "").match(new RegExp(name + "=[\\\"']([^\\\"']*)[\\\"']", "i"));
    return match ? match[1].replace(/&amp;/g, "&") : "";
  }

  function absolute(path) {
    const value = String(path || "").trim();
    if (!value) return "";
    if (/^https?:\/\//i.test(value)) return value;
    if (value.indexOf("//") === 0) return "https:" + value;
    return SITE + (value.charAt(0) === "/" ? "" : "/") + value;
  }

  function elementById(html, id) {
    const re = new RegExp("<([a-z0-9]+)\\b[^>]*\\bid=[\\\"']" + id + "[\\\"'][^>]*>([\\s\\S]*?)<\\/\\1>", "i");
    const match = String(html || "").match(re);
    return match ? clean(match[2]) : "";
  }

  function metaContent(html, property) {
    const tags = String(html || "").match(/<meta\b[^>]*>/gi) || [];
    for (const tag of tags) {
      const key = attr(tag, "property") || attr(tag, "name");
      if (key.toLowerCase() === property.toLowerCase()) return attr(tag, "content");
    }
    return "";
  }

  function parseCards(html) {
    const source = String(html || "");
    const starts = [];
    const re = /<div\b[^>]*class=[\"'][^\"']*\bas-carte-oeuvre\b[^\"']*[\"'][^>]*>/gi;
    let match;
    while ((match = re.exec(source)) !== null) starts.push(match.index);
    const results = [];

    for (let i = 0; i < starts.length; i++) {
      const block = source.slice(starts[i], starts[i + 1] || source.length);
      // Keep only actual scan works with an explicit French-language badge.
      if (!/as-badge-scan/i.test(block)) continue;
      if (!/(?:alt|title)=[\"']VF[\"']/i.test(block)) continue;

      const opening = (block.match(/<div\b[^>]*class=[\"'][^\"']*\bas-carte-oeuvre\b[^\"']*[\"'][^>]*>/i) || [])[0] || "";
      const slugPath = attr(opening, "data-url");
      const slugMatch = slugPath.match(/\/catalogue\/([^/?#]+)\/?/i);
      if (!slugMatch) continue;

      const name = attr(opening, "data-nom") ||
        clean((block.match(/<h[1-6]\b[^>]*class=[\"'][^\"']*as-carte-titre[^\"']*[\"'][^>]*>([\s\S]*?)<\/h[1-6]>/i) || [])[1]);
      const image = attr(opening, "data-img") ||
        attr((block.match(/<img\b[^>]*>/i) || [])[0], "src");
      if (!name) continue;

      results.push({
        slug: slugMatch[1],
        title: name,
        image: absolute(image)
      });
    }
    return results;
  }

  function decodeJSONId(id) {
    try {
      const data = JSON.parse(decodeURIComponent(String(id)));
      if (data && data.slug) return data;
    } catch (_) {}
    const slug = String(id || "").replace(/^\/+|\/+$/g, "");
    if (/^[a-z0-9-]+$/i.test(slug)) return { slug: slug };
    throw new Error("Anime-Sama : identifiant de série invalide.");
  }

  function encodeJSONId(data) {
    return encodeURIComponent(JSON.stringify(data));
  }

  function numericChapterKeys(data) {
    return Object.keys(data || {})
      .filter(key => key !== "title" && key !== "max_chapter" && key !== "maxChapter" &&
        key.trim() !== "" && Number.isFinite(Number(key)) && Number(data[key]) > 0)
      .sort((a, b) => Number(a) - Number(b));
  }

  // Anime-Sama's reader labels chapters by option text, while image folders
  // are selected by option position + 1. Keep this mapping separate.
  function chapterLabelsByFolder(html) {
    const select = String(html || "").match(/<select\\b[^>]*\\bid=["']selectChapitres["'][^>]*>([\\s\\S]*?)<\\/select>/i);
    if (!select) return {};
    const options = select[1].match(/<option\\b[^>]*>[\\s\\S]*?<\\/option>/gi) || [];
    const labels = {};
    options.forEach((option, index) => {
      const label = clean(option.replace(/^<option\\b[^>]*>/i, "").replace(/<\\/option>$/i, ""));
      if (label) labels[String(index + 1)] = label;
    });
    return labels;
  }

  class AnimeSamaScans {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 2,
        requestTimeout: 30000,
        interceptor: {
          interceptRequest: async request => {
            request.headers = {
              ...(request.headers || {}),
              "accept": "text/html,application/json,application/xhtml+xml,*/*",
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
      const response = await this.requestManager.schedule(
        App.createRequest({ url: url, method: "GET" }), 1
      );
      if (response.status < 200 || response.status >= 300) {
        throw new Error("Anime-Sama : réponse HTTP " + response.status + ".");
      }
      return typeof response.data === "string" ? response.data : JSON.stringify(response.data);
    }

    async requestJSON(url) {
      const body = await this.request(url);
      try {
        return JSON.parse(body);
      } catch (_) {
        throw new Error("Anime-Sama : réponse JSON invalide.");
      }
    }

    async getReaderData(series) {
      const readerURL = CATALOGUE + encodeURIComponent(series.slug) + "/scan/vf/";
      const html = await this.request(readerURL);
      const workName = elementById(html, "titreOeuvre") || series.workName || series.title;
      if (!workName) throw new Error("Anime-Sama : nom exact de l'œuvre introuvable dans le lecteur VF.");

      const data = await this.requestJSON(SCAN_API + "?oeuvre=" + encodeURIComponent(workName));
      const keys = numericChapterKeys(data);
      if (!keys.length) throw new Error("Anime-Sama : aucun chapitre VF trouvé pour cette œuvre.");
      return {
        workName: workName,
        data: data,
        chapterKeys: keys,
        chapterLabels: chapterLabelsByFolder(html)
      };
    }

    async getSearchResults(query, metadata) {
      const title = String(query && query.title || "").trim();
      if (!title) return App.createPagedResults({ results: [] });

      const page = metadata && Number(metadata.page) > 0 ? Number(metadata.page) : 1;
      const params = "listes_src%5B%5D=watch&listes_src%5B%5D=fav&listes_src%5B%5D=vu&listes_src%5B%5D=histo" +
        "&type%5B%5D=Scans&langue%5B%5D=VF&search=" + encodeURIComponent(title) +
        "&tri=pertinence&page=" + page;
      const payload = await this.requestJSON(SEARCH + "?" + params);
      const rows = parseCards(payload && payload.liste);
      const results = rows.map(item => App.createPartialSourceManga({
        mangaId: encodeJSONId({
          slug: item.slug,
          title: item.title,
          image: item.image,
          workName: item.title
        }),
        title: item.title + " [VF]",
        image: item.image || undefined
      }));

      const pagination = String(payload && payload.pagination || "");
      const hasNext = /(?:page[=:\"']+\s*"?\s*[2-9]\d*|rel=[\"']next[\"']|suivant)/i.test(pagination) ||
        (Number(payload && payload.total) > rows.length * page);
      return App.createPagedResults({
        results: results,
        metadata: hasNext ? { page: page + 1 } : undefined
      });
    }

    async getMangaDetails(mangaId) {
      const series = decodeJSONId(mangaId);
      const url = CATALOGUE + encodeURIComponent(series.slug) + "/";
      const html = await this.request(url);
      const title = elementById(html, "titreOeuvre") ||
        clean((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]) ||
        series.title || series.slug;
      const image = metaContent(html, "og:image") || series.image || "";
      const description = metaContent(html, "description") || "";
      const data = {
        slug: series.slug,
        title: title,
        image: absolute(image),
        workName: title
      };

      return App.createSourceManga({
        id: encodeJSONId(data),
        mangaInfo: App.createMangaInfo({
          titles: [title + " [VF]"],
          image: absolute(image) || undefined,
          desc: description,
          status: "UNKNOWN",
          hentai: false,
          tags: ["Scans", "VF"]
        })
      });
    }

    async getChapters(mangaId) {
      const series = decodeJSONId(mangaId);
      const reader = await this.getReaderData(series);
      return reader.chapterKeys.map((key, index) => {
        const number = Number(key);
        const chapterLabel = reader.chapterLabels[key] || ("Chapitre " + key);
        const displayedNumber = Number((chapterLabel.match(/\\d+(?:\\.\\d+)?/) || [])[0]);
        const chapterId = encodeJSONId({
          slug: series.slug,
          workName: reader.workName,
          chapter: key,
          pageCount: Number(reader.data[key])
        });
        return App.createChapter({
          id: chapterId,
          name: chapterLabel,
          chapNum: Number.isFinite(displayedNumber) ? displayedNumber : (Number.isFinite(number) ? number : index + 1),
          langCode: "fr",
          sortingIndex: Number.isFinite(displayedNumber) ? displayedNumber : (Number.isFinite(number) ? number : index + 1)
        });
      }).sort((a, b) => b.sortingIndex - a.sortingIndex);
    }

    async getChapterDetails(mangaId, chapterId) {
      const series = decodeJSONId(mangaId);
      let chapter;
      try {
        chapter = JSON.parse(decodeURIComponent(String(chapterId)));
      } catch (_) {
        throw new Error("Anime-Sama : identifiant de chapitre invalide.");
      }

      const workName = chapter.workName || series.workName || series.title;
      const chapterNumber = String(chapter.chapter || "");
      const pageCount = Number(chapter.pageCount);
      if (!workName || !/^\d+(?:\.\d+)?$/.test(chapterNumber) ||
          !Number.isInteger(pageCount) || pageCount < 1 || pageCount > 500) {
        throw new Error("Anime-Sama : informations de chapitre incomplètes ou invalides.");
      }

      const pages = [];
      const encodedWork = encodeURIComponent(workName);
      const encodedChapter = encodeURIComponent(chapterNumber);
      for (let i = 1; i <= pageCount; i++) {
        pages.push(SITE + "/s2/scans/" + encodedWork + "/" + encodedChapter + "/" + i + ".jpg");
      }
      return App.createChapterDetails({
        id: chapterId,
        mangaId: mangaId,
        pages: pages
      });
    }

    getMangaShareUrl(mangaId) {
      const series = decodeJSONId(mangaId);
      return CATALOGUE + encodeURIComponent(series.slug) + "/scan/vf/";
    }

    async getHomePageSections() { return; }
    async getViewMoreItems() { return App.createPagedResults({ results: [] }); }
  }

  const AnimeSamaScansInfo = {
    version: "0.1.2",
    name: "Anime-Sama Scans [VF] (Onidoku)",
    author: "Custom community source",
    description: "Recherche et lecture des mangas en scans français (VF) sur Anime-Sama.",
    contentRating: "EVERYONE",
    websiteBaseURL: SITE,
    sourceTags: [],
    intents: 5
  };

  return { AnimeSamaScans, AnimeSamaScansInfo };
})();

this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") {
  module.exports.Sources = this.Sources;
}
