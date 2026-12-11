// SushiScan source for Onidoku / Paperback 0.8
"use strict";

var _Sources = (() => {
  const SITE = "https://sushiscan.net";

  function decode(value) {
    return String(value || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/&#8217;/g, "’")
      .replace(/&#8211;/g, "–").replace(/&#8212;/g, "—").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  }
  function clean(value) {
    return decode(String(value || "").replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
  }
  function attr(tag, name) {
    const m = String(tag || "").match(new RegExp("\\b" + name + "\\s*=\\s*['\"]([^'\"]*)['\"]", "i"));
    return m ? decode(m[1]) : "";
  }
  function absolute(url) {
    const value = decode(url).trim();
    if (!value) return "";
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith("//")) return "https:" + value;
    return SITE + (value.startsWith("/") ? "" : "/") + value;
  }
  function slugFromURL(url) {
    const parts = String(url || "").split("?")[0].replace(/\/+$/, "").split("/").filter(Boolean);
    return parts.length ? decode(parts[parts.length - 1]) : "";
  }
  function blocksByClass(html, className) {
    const source = String(html || "");
    const opening = new RegExp("<([a-z0-9]+)\\b(?=[^>]*\\bclass\\s*=\\s*['\"][^'\"]*\\b" + className + "\\b[^'\"]*['\"])[^>]*>", "gi");
    const blocks = [];
    let match;
    while ((match = opening.exec(source)) !== null) {
      const tagName = match[1];
      const token = new RegExp("<\\/?"+ tagName + "\\b[^>]*>", "gi");
      token.lastIndex = opening.lastIndex;
      let depth = 1, end = -1, part;
      while ((part = token.exec(source)) !== null) {
        if (/^<\//.test(part[0])) depth--;
        else if (!/\/>$/.test(part[0])) depth++;
        if (depth === 0) { end = token.lastIndex; break; }
      }
      if (end < 0) continue;
      blocks.push(source.slice(match.index, end));
      opening.lastIndex = end;
    }
    return blocks;
  }
  function tags(html, tagName) {
    return String(html || "").match(new RegExp("<" + tagName + "\\b[^>]*>[\\s\\S]*?<\\/" + tagName + "\\s*>", "gi")) || [];
  }
  function imageFrom(block) {
    const imgs = String(block || "").match(/<img\b[^>]*>/gi) || [];
    for (const tag of imgs) {
      const url = attr(tag, "data-src") || attr(tag, "data-lazy-src") || attr(tag, "src") || attr(tag, "data-original");
      if (url && !/^data:image/i.test(url)) return absolute(url);
    }
    return "";
  }
  function status(value) {
    const s = String(value || "").toLowerCase();
    if (s.includes("en cours")) return "ONGOING";
    if (s.includes("termin")) return "COMPLETED";
    if (s.includes("pause")) return "HIATUS";
    if (s.includes("annul")) return "CANCELLED";
    return "UNKNOWN";
  }
  function parseFrenchDate(value) {
    const months = { janvier:0, février:1, fevrier:1, mars:2, avril:3, mai:4, juin:5, juillet:6, août:7, aout:7, septembre:8, octobre:9, novembre:10, décembre:11, decembre:11 };
    const m = String(value || "").toLowerCase().match(/(\d{1,2})\s+([a-zéû]+)\s+(\d{4})/i);
    return m && months[m[2]] !== undefined ? new Date(Number(m[3]), months[m[2]], Number(m[1])) : undefined;
  }
  function parseSearchCards(html) {
    const results = [];
    for (const card of blocksByClass(html, "bsx")) {
      const anchor = (card.match(/<a\b[^>]*>[\s\S]*?<\/a>/i) || [])[0];
      if (!anchor) continue;
      const opening = (anchor.match(/^<a\b[^>]*>/i) || [])[0] || "";
      const url = absolute(attr(opening, "href"));
      const id = slugFromURL(url);
      const title = clean(blocksByClass(anchor, "tt")[0] || "") || clean(attr(opening, "title"));
      const image = imageFrom(anchor);
      if (id && title && /\/catalogue\//i.test(url)) results.push({ id, title, image: image || undefined });
    }
    return results;
  }
  function parseInfoTable(html) {
    const values = {};
    const table = blocksByClass(html, "infotable")[0] || "";
    for (const row of blocksByClass(table, "tr")) {
      const cells = tags(row, "td");
      if (cells.length >= 2) values[clean(cells[0]).toLowerCase()] = clean(cells[1]);
    }
    return values;
  }
  function parseChapterRows(html) {
    const rows = [];
    for (const block of blocksByClass(html, "eph-num")) {
      const anchor = (block.match(/<a\b[^>]*>[\s\S]*?<\/a>/i) || [])[0];
      if (!anchor) continue;
      const opening = (anchor.match(/^<a\b[^>]*>/i) || [])[0] || "";
      const url = absolute(attr(opening, "href"));
      const label = clean(anchor);
      const m = label.match(/^(Chapitre|Volume)\s+([0-9]+(?:\.[0-9]+)?)/i);
      if (!url || !m) continue;
      const date = label.match(/(\d{1,2}\s+[a-zéû]+\s+\d{4})/i);
      rows.push({ id: url, name: m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() + " " + m[2],
        number: Number(m[2]), date: date ? parseFrenchDate(date[1]) : undefined });
    }
    return rows;
  }

  class SushiScan {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 3, requestTimeout: 30000,
        interceptor: {
          interceptRequest: async request => {
            request.headers = { ...(request.headers || {}),
              "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "referer": SITE + "/", "user-agent": await this.requestManager.getDefaultUserAgent() };
            return request;
          },
          interceptResponse: async response => response
        }
      });
    }
    async request(url) {
      const response = await this.requestManager.schedule(App.createRequest({ url, method: "GET" }), 1);
      if (response.status < 200 || response.status >= 300) throw new Error("SushiScan : réponse HTTP " + response.status + ".");
      return String(response.data || "");
    }
    async getSearchResults(query, metadata) {
      const title = String(query && query.title || "").trim();
      if (!title) return App.createPagedResults({ results: [] });
      const html = await this.request(SITE + "/?s=" + encodeURIComponent(title));
      const results = parseSearchCards(html).map(item => App.createPartialSourceManga({
        mangaId: item.id, title: item.title + " [FR]", image: item.image
      }));
      return App.createPagedResults({ results });
    }
    async getMangaDetails(mangaId) {
      const slug = String(mangaId || "").replace(/^\/+|\/+$/g, "");
      if (!/^[a-z0-9-]+$/i.test(slug)) throw new Error("SushiScan : identifiant de série invalide.");
      const html = await this.request(SITE + "/catalogue/" + encodeURIComponent(slug) + "/");
      const title = clean((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]);
      if (!title) throw new Error("SushiScan : titre de la série introuvable.");
      const synopsis = clean(blocksByClass(html, "entry-content")[0] || "");
      const info = parseInfoTable(html);
      const series = blocksByClass(html, "seriestu")[0] || "";
      const image = imageFrom(series);
      const genres = [];
      for (const block of blocksByClass(series, "seriestugenre")) {
        for (const a of tags(block, "a")) {
          const genre = clean(a);
          if (genre && !genres.includes(genre)) genres.push(genre);
        }
      }
      return App.createSourceManga({ id: slug, mangaInfo: App.createMangaInfo({
        titles: [title + " [FR]"], image: image || undefined, author: info["auteur"] || undefined,
        artist: info["artiste"] || undefined, desc: synopsis, status: status(info["statut"]),
        hentai: false, tags: genres.concat(info["type"] ? [info["type"]] : [])
      }) });
    }
    async getChapters(mangaId) {
      const slug = String(mangaId || "").replace(/^\/+|\/+$/g, "");
      const html = await this.request(SITE + "/catalogue/" + encodeURIComponent(slug) + "/");
      const rows = parseChapterRows(html);
      if (!rows.length) throw new Error("SushiScan : aucun chapitre ou volume trouvé.");
      return rows.map((row, index) => App.createChapter({
        id: row.id, name: row.name, chapNum: row.number, langCode: "fr",
        sortingIndex: rows.length - index, time: row.date
      })).sort((a, b) => b.sortingIndex - a.sortingIndex);
    }
    async getChapterDetails(mangaId, chapterId) {
      const url = /^https?:\/\//i.test(String(chapterId || "")) ? String(chapterId) :
        absolute("/" + String(chapterId || "").replace(/^\/+/, ""));
      const html = await this.request(url);
      const pages = [];

      // SushiScan injecte la liste complète des images dans ts_reader.run(...).
      // Les balises img.ts-main-image ne sont créées qu'ensuite par JavaScript.
      const marker = "ts_reader.run(";
      const markerIndex = html.indexOf(marker);
      if (markerIndex >= 0) {
        const start = html.indexOf("{", markerIndex + marker.length);
        if (start >= 0) {
          let depth = 0, inString = false, escaped = false, end = -1;
          for (let i = start; i < html.length; i++) {
            const ch = html[i];
            if (inString) {
              if (escaped) escaped = false;
              else if (ch === "\\\\") escaped = true;
              else if (ch === '"') inString = false;
            } else if (ch === '"') inString = true;
            else if (ch === "{") depth++;
            else if (ch === "}") {
              depth--;
              if (depth === 0) { end = i + 1; break; }
            }
          }
          if (end > start) {
            try {
              const config = JSON.parse(html.slice(start, end));
              for (const source of (config.sources || [])) {
                for (const image of (source.images || [])) {
                  const normalized = absolute(image);
                  if (normalized && !/^data:image/i.test(normalized) && !pages.includes(normalized)) pages.push(normalized);
                }
              }
            } catch (_) {
              // Si le format du script change, on tente aussi les balises image classiques.
            }
          }
        }
      }

      // Repli pour les pages qui exposent déjà leurs images dans le HTML.
      if (!pages.length) {
        for (const tag of (html.match(/<img\\b[^>]*>/gi) || [])) {
          if (!/\\bts-main-image\\b/i.test(attr(tag, "class"))) continue;
          const image = absolute(attr(tag, "data-src") || attr(tag, "data-lazy-src") || attr(tag, "src") || attr(tag, "data-original"));
          if (image && !/^data:image/i.test(image) && !pages.includes(image)) pages.push(image);
        }
      }
      if (!pages.length) throw new Error("SushiScan : impossible de détecter les pages de ce chapitre ou volume.");
      return App.createChapterDetails({ id: chapterId, mangaId, pages });
    }
    getMangaShareUrl(mangaId) {
      return SITE + "/catalogue/" + encodeURIComponent(String(mangaId || "")) + "/";
    }
    async getHomePageSections() { return; }
    async getViewMoreItems() { return App.createPagedResults({ results: [] }); }
    async getCloudflareBypassRequestAsync() { return App.createRequest({ url: SITE, method: "GET" }); }
  }

  const SushiScanInfo = {
    version: "0.1.0", name: "SushiScan [FR] (Onidoku)", author: "Custom community source",
    description: "Recherche et lecture des mangas, chapitres et volumes en français sur SushiScan.",
    contentRating: "EVERYONE", websiteBaseURL: SITE, sourceTags: [], intents: 5
  };
  return { SushiScan, SushiScanInfo };
})();
this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") module.exports.Sources = this.Sources;
