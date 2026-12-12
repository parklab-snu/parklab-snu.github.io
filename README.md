# Park Lab

This repository contains the code for maintaining the Park Lab website. The template was taken from https://github.com/pmichaillat/hugo-website.

## Updating the homepage

- Edit the introduction, research questions, and figure filenames in `content/research/_index.md`. The order follows the Research page headings. In `data/home_figures.yaml`, each filename has its caption, alt text, paper title, journal, year, and DOI. Set `featured: true` on the figure to show initially.
- Add News entries at the top of the relevant year in `content/news/_index.md`. Start each paragraph with a bold date such as `**2026.11**`. The homepage shows the first four entries in page order, including their links.
- Edit study locations and periods in `assets/maps/empirical-systems.json`. Each record refers to a key in `places`. Its start date is inclusive and its `until` date is exclusive. The system picker is generated automatically from `system`, or from the `systems` array when several descriptions share one filter.

## Styling the site

The shared fonts, colors, and type scale live in `assets/css/core/theme-vars.css`. Shared page elements are styled in `assets/css/common/` and section-specific layouts in `assets/css/extended/`. Use `hugo server` to check changes locally.

## Updating the Papers page

Add each paper to the appropriate group in `data/publications.json`, newest first. Include its formatted citation, DOI, and BibTeX. Add `code` for a public GitHub repository and, for versioned preprints, specify `preprint_server` and `preprint_version`. The homepage shows the first four published papers.

The Pages build runs `node scripts/cache-paper-abstracts.mjs` to embed abstracts before Hugo renders the site. Run the same command before a local build to refresh missing abstracts. An uncached entry can also retrieve its abstract when a visitor opens it.

## AI disclosure

We used OpenAI’s Codex throughout the redesign of this website. We used it to adapt the Hugo template, write and test code for features such as the interactive map and paper search, and edit text across the site.
