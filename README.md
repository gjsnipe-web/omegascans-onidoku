# OmegaScans source for Onidoku

This is a Paperback 0.8-compatible repository layout intended for Onidoku on Chromium browsers (Chrome / Edge / Arc with the extension installed).

## Install in Onidoku

1. Publish the contents of this folder at the root of a public HTTPS repository/site (for example, GitHub Pages).
2. In Onidoku, open **Sources → Add source → Paperback repo**.
3. Paste the published repository's base URL — the URL of the folder containing `versioning.json` (not the URL of `source.js`).
4. Install **OmegaScans** from the source list.

The expected layout is:

```text
versioning.json
OmegaScans/
  source.js
```

## Implemented

- Search through `GET https://api.omegascans.org/query?adult=true&query_string=...`
- Chapter listing through `GET https://api.omegascans.org/chapter/query?page=1&perPage=10000&series_id=...`
- Chapter pages through `GET https://api.omegascans.org/chapter/{seriesSlug}/{chapterSlug}`
- Reader pages from `chapter.chapter_data.images`

## Verification status and limitations

The endpoint shapes above were observed from user-provided browser Network responses. This source has **not** been installed and tested end-to-end in the user's Onidoku instance. It is therefore a first repository package, not a guarantee that every title or chapter will load.

- Search pagination is not implemented.
- Series details are resolved by searching the slug as text; this may fail for titles with punctuation or alternate names.
- The chapter listing assumes the API returns all chapters in the requested page size.
- The source does not bypass paywalls, access controls, or locked chapters. It can only display content the site's API makes available to the browser.
- The source is marked `ADULT`; install and use it only where lawful and age-appropriate.

If Onidoku rejects the repository, first check that the URL you entered points to the directory containing `versioning.json`, and that the published files are publicly accessible over HTTPS.
