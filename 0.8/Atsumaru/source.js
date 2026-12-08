// Atsumaru source for Onidoku / Paperback 0.8
"use strict";
var _Sources = (() => {
  const SITE = "https://atsu.moe", CDN = "https://cdn.atsu.moe", PAGE_SIZE = 20, USER_AGENT = "AtsuAndroid/1.0.61 (Google Pixel 9; Android 16)";
  class Atsumaru {
    constructor() {
      this.requestManager = App.createRequestManager({requestsPerSecond:2,requestTimeout:25000,interceptor:{
        interceptRequest:async(request)=>{request.headers={...request.headers,accept:"application/json, text/plain, */*",referer:SITE+"/",origin:SITE,"user-agent":USER_AGENT};return request;},
        interceptResponse:async(response)=>response
      }});
    }
    async request(url){const response=await this.requestManager.schedule(App.createRequest({url,method:"GET"}),1);if(response.status!==200)throw new Error("Atsumaru returned HTTP "+response.status+" for "+url);return response.data;}
    // Onidoku calls this separately when it installs image-host request rules.
    requestHeaders(url){return {referer:SITE+"/",origin:SITE};}
    async requestJSON(url){const body=await this.request(url);try{return typeof body==="string"?JSON.parse(body):body;}catch(_){throw new Error("Atsumaru: réponse JSON invalide.");}}
    imageURL(value,pageImage=false){
      if(!value)return "";
      let raw=typeof value==="object"?(value.largeImage||value.large_image||value.mediumImage||value.medium_image||value.image||value.url||value.src||value.poster||""):String(value);
      if(!raw)return "";
      const cdnBase=CDN+"/static/";
      if(/^https?:\/\//i.test(raw)){
        if(/(^|\.)cdn\.atsu\.moe\//i.test(raw)){
          if(pageImage)return raw;
          return raw.replace(/\.avif(?=([?#]|$))/i,".webp");
        }
        if(/(^|\.)atsu\.moe\/static\//i.test(raw)){
          raw=raw.replace(/^https?:\/\/(?:www\.)?atsu\.moe\/static\//i,"");
          return cdnBase+(pageImage?raw:raw.replace(/\.avif(?=([?#]|$))/i,".webp"));
        }
        return raw;
      }
      if(raw.startsWith("//"))raw="https:"+raw;
      if(/^https?:\/\//i.test(raw))return this.imageURL(raw,pageImage);
      raw=raw.replace(/^\/+/, "").replace(/^static\//,"");
      if(!pageImage)raw=raw.replace(/\.avif(?=([?#]|$))/i,".webp");
      return cdnBase+raw;
    }
    safeId(value){return String(value||"").trim();}
    parseNames(value){if(!Array.isArray(value))return [];return value.map(item=>typeof item==="string"?item:(item&&item.name?item.name:"")).filter(Boolean);}
    async getSearchResults(query,metadata){
      const page=metadata&&Number(metadata.page)>0?Number(metadata.page):1,title=String((query&&query.title)||"").trim();
      const params=["q="+encodeURIComponent(title||"*"),"query_by="+encodeURIComponent("title,englishTitle,otherNames,authors"),"query_by_weights="+encodeURIComponent("4,3,2,1"),"num_typos="+encodeURIComponent("4,3,2,1"),"include_fields="+encodeURIComponent("id,title,englishTitle,poster,posterSmall,posterMedium,type"),"page="+page,"per_page="+PAGE_SIZE].join("&");
      const data=await this.requestJSON(SITE+"/collections/manga/documents/search?"+params),hits=Array.isArray(data.hits)?data.hits:[];
      const results=hits.map(hit=>{const m=hit.document||{};return App.createPartialSourceManga({mangaId:this.safeId(m.id),title:(m.title||m.englishTitle||"Sans titre")+" [EN]",image:this.imageURL(m.posterMedium||m.posterSmall||m.poster),subtitle:m.type||undefined});}).filter(item=>item.mangaId);
      return App.createPagedResults({results,metadata:page*PAGE_SIZE<Number(data.found||0)&&results.length?{page:page+1}:undefined});
    }
    async getMangaDetails(mangaId){
      const id=this.safeId(mangaId),data=await this.requestJSON(SITE+"/api/manga/page?id="+encodeURIComponent(id)),m=data&&data.mangaPage;
      if(!m)throw new Error("Atsumaru: manga introuvable ("+id+").");
      const titles=[m.title,m.englishTitle,...(Array.isArray(m.otherNames)?m.otherNames:[])].filter(t=>typeof t==="string"&&t.trim()).filter((t,i,a)=>a.indexOf(t)===i);
      const status=String(m.status||"Unknown").toLowerCase(),normalized=status.includes("ongoing")?"ONGOING":status.includes("complet")?"COMPLETED":status.includes("hiatus")?"HIATUS":status.includes("cancel")||status.includes("dropped")?"ABANDONED":"UNKNOWN";
      return App.createSourceManga({id,mangaInfo:App.createMangaInfo({titles:(titles.length?titles:[id]).map((title,index)=>index===0?title+" [EN]":title),image:this.imageURL(m.poster||m.image)||undefined,author:this.parseNames(m.authors).join(", ")||undefined,desc:String(m.synopsis||""),status:normalized,hentai:false,tags:[...this.parseNames(m.genres),...this.parseNames(m.tags)]})});
    }
    async getChapters(mangaId){
      const id=this.safeId(mangaId),data=await this.requestJSON(SITE+"/api/manga/allChapters?mangaId="+encodeURIComponent(id)),rows=Array.isArray(data.chapters)?data.chapters:[];
      if(!rows.length)throw new Error("Atsumaru: aucun chapitre trouvé pour ce manga.");
      return rows.map((c,i)=>{const n=Number(c.number);return App.createChapter({id:this.safeId(c.id),name:String(c.title||"").trim(),chapNum:Number.isFinite(n)?n:i+1,langCode:"en",sortingIndex:Number.isFinite(n)?n:i+1,time:c.createdAt?new Date(c.createdAt):undefined});}).sort((a,b)=>b.sortingIndex-a.sortingIndex);
    }
    async getChapterDetails(mangaId,chapterId){
      const id=this.safeId(mangaId),chapter=this.safeId(chapterId);
      const readURL=SITE+"/api/read/chapter?mangaId="+encodeURIComponent(id)+"&chapterId="+encodeURIComponent(chapter);
      let data=await this.requestJSON(readURL);
      let rows=data&&data.readChapter&&Array.isArray(data.readChapter.pages)?data.readChapter.pages.slice():[];
      // Atsumaru can return a single promo placeholder instead of the real chapter.
      // The official Android client requests this endpoint before retrying the reader.
      if(rows.length===1&&String(rows[0].image||"").startsWith("/static/promo/")){
        await this.requestManager.schedule(App.createRequest({url:SITE+"/api/android/download",method:"HEAD",headers:{"cache-control":"no-cache"}}),1);
        data=await this.requestJSON(readURL);
        rows=data&&data.readChapter&&Array.isArray(data.readChapter.pages)?data.readChapter.pages.slice():[];
      }
      rows.sort((a,b)=>Number(a.number||0)-Number(b.number||0));
      const pages=rows.map(p=>this.imageURL(p.image,true)).filter(Boolean);
      if(!pages.length)throw new Error("Atsumaru: aucune page trouvée pour ce chapitre.");
      if(pages.length===1&&/\/static\/promo\//i.test(pages[0]))throw new Error("Atsumaru: le serveur renvoie une page promotionnelle au lieu du chapitre. Réessaie plus tard.");
      return App.createChapterDetails({id:chapter,mangaId:id,pages});
    }
    getMangaShareUrl(mangaId){return SITE+"/manga/"+encodeURIComponent(this.safeId(mangaId));}
    async getHomePageSections(){return;}
    async getViewMoreItems(){return App.createPagedResults({results:[]});}
  }
  const AtsumaruInfo={version: "0.1.7",name:"Atsumaru [EN] (Onidoku)",author:"Custom community source",description:"Search and read manga, manhwa and manhua from Atsumaru.",contentRating:"ADULT",websiteBaseURL:SITE,sourceTags:[],intents:5};
  return {Atsumaru,AtsumaruInfo};
})();
this.Sources=_Sources;
if(typeof exports==="object"&&typeof module!=="undefined")module.exports.Sources=this.Sources;
