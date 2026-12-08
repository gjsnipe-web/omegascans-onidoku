// MangaFire source for Onidoku / Paperback 0.8
// The request-signing routine is adapted from keiyoushi/extensions-source.
// See NOTICE.md and Apache-2.0.txt in this directory.
"use strict";

var _Sources = (() => {
  const SITE = "https://mangafire.to";
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const TABLES = [
    "yINlmUNho8VYJT+ibTIP+9ESiULpVEtMOoD6U6lRE0R/xwXo/Xp9NrUgC4cw/Lmo33vUyjUE40kUoEWIr/fxfNNcq2s79ShQ5NhNrFnJ4hXPwOu/SuXzIbuTQKGFvfm08E9jvCfqAtoDqvQq3dVWPQFmJjgvkISBeXY3BgANR+yVnjGbcxZ47d6kLNfZPIayTq3/YGySb1KuVZodWp/WGNAO5pfMcpaK53Hhs0allBszaMaxuouOwdxbwgxIw6YunSsXjI05Yi0j9j4eHKfSXR8Ifo/Od+8iamRfCXTyvm7NGRGYdcQ0ywcK/u6RXhrbcCm4t2eCtrDgQVecJGkQ+A==",
    "IUFltCxD3Oc2cwCgkJffthaOg9cgPUb0LgW6H/VtfcF0kc5F25t+aWj6JH9VOhOaY0rAFdUxlDnl5BLNvwEJvQtP5qcw7vdb/K+chnbwnspSHT8mz5lqwz41TezG0hkO06FTjJZhsyNuFLDpD2ZZxQj/QIRcF90zpmQ7Byu483WsQqUE0C342HL+JXngRB6fRzxRyVTaKu83h7UYTJ0QMt6ixFh6S3F8gqkKwrGTL3jHNBsD45UnifK8+RGtishQV2K3rujLKEkiZxpr2dYcudFW4oFsDKhad3CLBvuyTqsCo4B7mL5IKQ1vXo/MOOvq1I1d8ar9X6Ttu5KF4fZgiA==",
    "NQHlu1/wVO5EmkwQymF810qqY2xG1k2obcas4Z9mCsPEIFl9pRIjFxbJ7ybMHbBckT5Ton85E0FOeHezbh/mjlEYpmpnlXOS8dgrqeq2KfxImTh1YK9y0PeMNhzA1OQzSY9brYOJq/l2QnE/hwOeZIhPixVSKIUlDb5vLcH6RWKxkIEMuP0bDwIqQ71AJJaEaMJL7A6YtyIwoRT+L5v4aZzodN/0+3nOGsfblFjgxSfPzVDjNFeNl5P26+kEC/8AHgdrpAbt3hHz3HrRN1Y6e+JHgF7ncFWnoF0y3THL1S71WgWGCa6KtSzTCCG58n68nTyj2T3Sshk7utqCtMi/ZQ=="
  ];
  const KEYS = ["0Ec58JOY3uBzJK9m3zqIOpdlF7UFiax9DmA=", "AAdjb1iPY8CiDmq9H34tKTBF8a3oDQ==", "DELOJgPsVaCcblDtTGMdHzM="];
  function fromBase64(value) {
    const out = []; let bits = 0, count = 0;
    for (const ch of value.replace(/=+$/, "")) {
      const digit = ALPHABET.indexOf(ch);
      if (digit < 0) throw new Error("MangaFire: invalid signing table");
      bits = (bits << 6) | digit; count += 6;
      if (count >= 8) { count -= 8; out.push((bits >>> count) & 255); }
    }
    return out;
  }
  const stages = TABLES.map((table, i) => ({ table: fromBase64(table), key: fromBase64(KEYS[i]), initial: [90, 53, 186][i] }));
  function sign(pathAndQuery) {
    // Match MangaFire's current URL-based VRF algorithm: UTF-8 bytes of
    // the normalized path plus the URL-encoded, sorted query string.
    // MangaFire signs encodeURIComponent(path + raw sorted query), not raw UTF-8 bytes.
    const encoded = encodeURIComponent(pathAndQuery);
    const bytes = [];
    for (let i = 0; i < encoded.length; i++) {
      if (encoded[i] === "%") {
        bytes.push(parseInt(encoded.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        bytes.push(encoded.charCodeAt(i));
      }
    }
    for (const stage of stages) {
      let previous = stage.initial;
      bytes = bytes.map((byte, index) => {
        previous = stage.table[byte ^ stage.key[index % stage.key.length] ^ previous];
        return previous;
      });
    }
    let output = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const value = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      output += ALPHABET[(value >>> 18) & 63] + ALPHABET[(value >>> 12) & 63];
      if (i + 1 < bytes.length) output += ALPHABET[(value >>> 6) & 63];
      if (i + 2 < bytes.length) output += ALPHABET[value & 63];
    }
    return output.replace(/\+/g, "-").replace(/\//g, "_");
  }
  function apiURL(path, params) {
    if (!/^\/(?:titles(?:\/[a-z0-9]+(?:\/chapters)?)?|chapters\/\d+|top-titles|filter-options)$/i.test(path)) throw new Error("MangaFire: invalid API path");
    const entries = Object.entries(params || {}).map(([key, value]) => [key, String(value)]);
    entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    const rawQuery = entries.map(([key, value]) => key + "=" + value).join("&");
    const token = sign(path + (rawQuery ? "?" + rawQuery : ""));
    const query = entries.map(([key, value]) => encodeURIComponent(key) + "=" + encodeURIComponent(value));
    query.push("vrf=" + token);
    return SITE + "/api" + path + "?" + query.join("&");
  }
  function obj(value, label) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("MangaFire: invalid " + label);
    return value;
  }
  function txt(value) { return typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : ""; }
  function abs(value) {
    const s = txt(value);
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return s;
    if (s.startsWith("//")) return "https:" + s;
    return SITE + (s.startsWith("/") ? "" : "/") + s;
  }
  function hidFromId(id) {
    const raw = String(id || "");
    let path = raw;
    try { if (/^https?:\/\//i.test(raw)) path = new URL(raw).pathname; } catch (_) {}
    const match = path.match(/^\/title\/([a-z0-9]+)(?:-[^/]+)?\/?$/i);
    if (match) return match[1];
    if (/^[a-z0-9]+$/i.test(raw)) return raw;
    throw new Error("MangaFire: identifiant de série invalide. Actualise la fiche.");
  }
  function chapterIdFromId(id) {
    const match = String(id || "").match(/^\/title\/[^/]+\/chapter\/(\d+)$/i);
    if (match) return match[1];
    if (/^\d+$/.test(String(id || ""))) return String(id);
    throw new Error("MangaFire: identifiant de chapitre invalide. Actualise la liste.");
  }
  function list(value) {
    const data = obj(value, "list response");
    if (!Array.isArray(data.items)) throw new Error("MangaFire: liste absente");
    const meta = obj(data.meta, "pagination");
    if (typeof meta.hasNext !== "boolean") throw new Error("MangaFire: pagination absente");
    return { items: data.items, page: Number(meta.page), lastPage: Number(meta.lastPage), total: Number(meta.total), hasNext: meta.hasNext };
  }
  function poster(value, size) {
    const p = obj(value, "cover");
    const url = abs(p[size]);
    if (!url) throw new Error("MangaFire: couverture absente");
    return url;
  }
  function card(value) {
    const item = obj(value, "catalogue item");
    const mangaId = new URL(abs(item.url)).pathname;
    hidFromId(mangaId);
    return App.createPartialSourceManga({ mangaId, title: (txt(item.title) || "Sans titre") + " [EN]", image: poster(item.poster, "medium") });
  }
  class MangaFire {
    constructor() {
      this.requestManager = App.createRequestManager({
        requestsPerSecond: 4, requestTimeout: 25000,
        interceptor: {
          interceptRequest: async request => {
            request.headers = { ...(request.headers || {}), "accept": "application/json", "referer": SITE + "/", "x-requested-with": "XMLHttpRequest", "user-agent": await this.requestManager.getDefaultUserAgent() };
            return request;
          },
          interceptResponse: async response => response
        }
      });
    }
    async getCloudflareBypassRequestAsync() { return App.createRequest({ url: SITE, method: "GET" }); }
    async api(path, params) {
      const request = App.createRequest({ url: apiURL(path, params), method: "GET" });
      const response = await this.requestManager.schedule(request, 1);
      if (response.status === 403) throw new Error("MangaFire refuse la requête (HTTP 403) : la signature vrf ou les exigences d'accès du site ont peut-être changé.");
      if (response.status < 200 || response.status >= 300) throw new Error("MangaFire API HTTP " + response.status);
      if (typeof response.data !== "string") return response.data;
      try { return JSON.parse(response.data); }
      catch (_) { throw new Error("MangaFire a renvoyé une page de protection ou une réponse JSON invalide."); }
    }
    async getSearchResults(query, metadata) {
      const page = Math.max(1, Number(metadata && metadata.page) || 1);
      const params = { page, limit: 30, "order[chapter_updated_at]": "desc" };
      const title = String(query && query.title || "").trim();
      if (title) { params.keyword = title; delete params["order[chapter_updated_at]"]; params["order[relevance]"] = "desc"; }
      const result = list(await this.api("/titles", params));
      if (result.page !== page) throw new Error("MangaFire: pagination du catalogue incohérente");
      const results = result.items.map(card);
      return App.createPagedResults({ results, metadata: result.hasNext ? { page: page + 1 } : undefined });
    }
    async getMangaDetails(mangaId) {
      const response = obj(await this.api("/titles/" + hidFromId(mangaId)), "details response");
      const data = obj(response.data, "manga details");
      const title = txt(data.title);
      if (!title) throw new Error("MangaFire: titre de série absent");
      const names = items => Array.isArray(items) ? items.map(item => txt(obj(item, "creator").title)).filter(Boolean).join(", ") : "";
      const titles = [title].concat(Array.isArray(data.altTitles) ? data.altTitles.map(txt).filter(Boolean) : []);
      const synopsis = txt(data.synopsisHtml);
      const statusMap = { releasing: "ONGOING", completed: "COMPLETED", finished: "COMPLETED", on_hiatus: "HIATUS", discontinued: "CANCELLED" };
      const genres = Array.isArray(data.genres) ? data.genres.map(g => txt(obj(g, "genre").title)).filter(Boolean) : [];
      return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
          titles: [...new Set(titles)].map((title, index) => index === 0 ? title + " [EN]" : title), image: poster(data.poster, "large"), desc: synopsis,
          status: statusMap[txt(data.status)] || "UNKNOWN",
          author: names(data.authors), artist: names(data.artists),
          tags: genres
        })
      });
    }
    async getChapters(mangaId) {
      const hid = hidFromId(mangaId), found = new Map();
      for (let page = 1; page <= 250; page++) {
        const response = list(await this.api("/titles/" + hid + "/chapters", { sort: "number", order: "desc", limit: 200, page }));
        if (response.page !== page) throw new Error("MangaFire: pagination des chapitres incohérente");
        for (const item of response.items) {
          const chapter = obj(item, "chapter");
          const language = String(chapter.language || "").toLowerCase();
          const languageLabels = { en: "EN", fr: "FR", es: "ES", "es-la": "ES-LA", ja: "JA", pt: "PT", "pt-br": "PT-BR" };
          const languageLabel = languageLabels[language] || language.toUpperCase() || "LANG";
          const number = Number(chapter.number);
          const id = "/title/" + hid + "/chapter/" + Number(chapter.id);
          if (!Number.isFinite(number) || !Number.isFinite(Number(chapter.id))) continue;
          if (!found.has(id)) found.set(id, App.createChapter({
            id, name: ["Chapter " + number, txt(chapter.name), "[" + languageLabel + "]"].filter(Boolean).join(": "),
            chapNum: number, langCode: language || "en", sortingIndex: number,
            time: chapter.createdAt ? new Date(Number(chapter.createdAt) * 1000) : undefined
          }));
        }
        if (!response.hasNext) return Array.from(found.values()).sort((a, b) => b.chapNum - a.chapNum);
        if (!response.items.length) throw new Error("MangaFire: page de chapitres vide avant la fin");
      }
      throw new Error("MangaFire: pagination des chapitres trop longue");
    }
    async getChapterDetails(mangaId, chapterId) {
      const response = obj(await this.api("/chapters/" + chapterIdFromId(chapterId)), "reader response");
      const data = obj(response.data, "reader");
      if (!Array.isArray(data.pages) || !data.pages.length) throw new Error("MangaFire: aucune page trouvée dans le lecteur");
      const pages = data.pages.map(page => {
        const url = abs(obj(page, "reader page").url);
        if (!/^https?:\/\//i.test(url) || /\.(?:svg|gif|ico)(?:[?#]|$)/i.test(url) || !(/\.(?:jpe?g|png|webp|avif|bmp)(?:[?#]|$)/i.test(url) || /\/(?:page|image|media|chapter|cdn)\//i.test(url))) throw new Error("MangaFire: URL d'image invalide dans le lecteur");
        return url;
      });
      return App.createChapterDetails({ id: chapterId, mangaId, pages });
    }
    getMangaShareUrl(mangaId) { return SITE + String(mangaId || ""); }
    async getHomePageSections() { return; }
    async getViewMoreItems() { return App.createPagedResults({ results: [] }); }
  }
  const MangaFireInfo = {
    version: "0.1.4", name: "MangaFire [MULTI] (Onidoku)", author: "Custom community source",
    description: "Recherche et lecture MangaFire via son API publique signée.",
    contentRating: "ADULT", websiteBaseURL: SITE, sourceTags: [], intents: 5
  };
  return { MangaFire, MangaFireInfo };
})();
this.Sources = _Sources;
if (typeof exports === "object" && typeof module !== "undefined") module.exports.Sources = this.Sources;
