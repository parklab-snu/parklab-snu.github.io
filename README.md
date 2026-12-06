# Park Lab

This repository contains the code for maintaining the Park Lab website. The template was taken from https://github.com/pmichaillat/hugo-website.

## Updating the Papers page

Add each paper to the appropriate group in `data/publications.json`, newest first. Include its formatted citation, DOI, and BibTeX. Add `code` for a public GitHub repository and, for versioned preprints, specify `preprint_server` and `preprint_version`. The homepage shows the first four published papers.

The Pages build runs `node scripts/cache-paper-abstracts.mjs` to embed abstracts before Hugo renders the site. Run the same command before a local build to refresh missing abstracts. An uncached entry can also retrieve its abstract when a visitor opens it.

## AI disclosure

We used OpenAI’s Codex throughout the redesign of this website. We used it to adapt the Hugo template, write and test code for features such as the interactive map and paper search, and edit text across the site.
