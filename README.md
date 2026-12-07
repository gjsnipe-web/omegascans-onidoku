# Onidoku Community Sources

A small collection of community-made manga and comic sources for [Onidoku](https://github.com/gjsnipe-web/onidoku), using the **Paperback 0.8 source format**.

These sources connect to the websites' publicly accessible endpoints. They are independent projects, not official integrations, and may stop working if a website changes its API or page structure.

## Install the repository in Onidoku

1. Open **Sources** in Onidoku.
2. Choose **Add source** → **Paperback repo**.
3. Paste this repository URL:

   `https://gjsnipe-web.github.io/onidoku-sources/0.8/`

4. Confirm the repository. Its available sources should appear in the source list.
5. Install the source you want to use.

**Important:** use the URL above, which points to the directory containing `versioning.json`. Do not paste a GitHub URL ending in `source.js`, or the repository's top-level URL.

## Sources

### Hentai18

- Website: https://hentai18.net
- Content rating: **Adult**
- Search: public HTML search page (`/search?s=`).
- Series information and chapter list: series-page HTML.
- Chapter reader: image URLs extracted from the chapter page HTML. This supports the different JPG and WEBP filename patterns without constructing image URLs.

### Ortega Scan

- Website: https://ortegascans.fr
- Content rating: **Adult**
- Search: Ortega Scan's public series-search API.
- Covers: converts the catalogue API's storage path to the public `/api/covers/` image route.
- Series information and chapter list: series-page Next.js data (`initialData.manga.chapters`).
- Chapter reader: image URLs extracted from the chapter page HTML.

### Comicland

- Website: https://comicland.org
- Content rating: **Adult**
- Search: Comicland's JSON search API.
- Series information and chapter list: Comicland's comic-detail API.
- Chapter reader: page images returned by the chapter-pages API.

### OmegaScans

- Website: https://omegascans.org
- Content rating: **Adult**
- Search: OmegaScans' JSON search API.
- Series information: metadata returned by search is retained in the source entry.
- Chapter list: OmegaScans' chapter-query API.
- Chapter reader: image URLs returned by the chapter API.

### Girl Mafia Boss

- Website: https://girlxmafiabosscomic.com
- Comic: *The Daily Life Of A Girl And The Mafia Boss She Kidnapped*
- Search: dedicated entry for this single comic.
- Episode list: Toocheke episode navigation carousel.
- Chapter reader: page image URLs extracted from the public `#spliced-comic` reader area.

### WEBTOON

A WEBTOON source package is still present in the repository, but it is **not considered a supported or maintained source**. Its chapter-page results have proved unreliable. It is not recommended for use.

## Repository structure

The published Paperback 0.8 repository is organised as follows:

```text
0.8/
├── versioning.json
├── Comicland/
│   └── source.js
├── GirlMafiaBoss/
│   └── source.js
├── Hentai18/
│   └── source.js
├── OmegaScans/
│   └── source.js
├── OrtegaScan/
│   └── source.js
└── WEBTOON/
    └── source.js
```

Each source has its own directory and `source.js` file. The `versioning.json` file registers the sources and their versions for Onidoku.

## Compatibility

- Source format: **Paperback 0.8**
- Intended reader: **Onidoku**
- Published repository: GitHub Pages, under `/0.8/`

This repository contains source definitions; it is not a reader application and does not host the comics or manga themselves.

## Limitations and reliability

- These are community-made integrations. They are not affiliated with or endorsed by the websites they access.
- Website APIs and page structures can change without notice. A source that installs successfully may still have incomplete search results or fail to load some series, chapters, or pages.
- Search pagination and other advanced features may not be implemented by every source.
- Sources can only retrieve content made available by the corresponding website and the source's requests. They do not bypass authentication, paywalls, access restrictions, or locked chapters.
- Comicland, OmegaScans, Ortega Scan and Hentai18 are marked **Adult**. Use them only where lawful and age-appropriate.

## Troubleshooting installation

If Onidoku cannot add the repository:

1. Check that the repository URL is exactly `https://gjsnipe-web.github.io/onidoku-sources/0.8/`.
2. Make sure the URL opens publicly over HTTPS.
3. Check that `versioning.json` is available at that URL.
4. If the repository installs but a source does not work, the issue may be with that website's API rather than repository installation.

## Disclaimer

This project is provided as-is for personal use and experimentation. Website names and content remain the property of their respective owners. Please respect each website's terms, copyright rules, and local laws.
