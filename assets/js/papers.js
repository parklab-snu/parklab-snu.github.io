import { batchAbstractLookups, loadAbstract } from './paper-abstracts.mjs';

const input = document.getElementById('paper-query');
const count = document.getElementById('paper-count');
const decoder = document.createElement('textarea');
const missing = [];
let indexState = 'idle';

function normalize(text) {
    return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const groups = Array.from(document.querySelectorAll('.paper-group'), section => {
    const papers = Array.from(section.querySelectorAll('.paper-entry'), element => {
        const citation = normalize(element.querySelector('.paper-citation').textContent);
        const details = element.querySelector('.paper-abstract');
        const paragraphs = Array.from(details.querySelectorAll('.abstract-paragraph'), p => p.textContent);
        const paper = {
            element, details, citation, doi: details.dataset.doi,
            abstract: normalize(paragraphs.join(' ')),
            year: citation.match(/\b(?:19|20)\d{2}\b/)?.[0]
        };
        if (details.dataset.doi) {
            missing.push(paper);
            details.addEventListener('toggle', () => {
                if (details.open) ensureAbstract(paper);
            });
        }
        return paper;
    });
    return { section, papers };
});

async function renderAbstract(paper, indexed) {
    const { doi, server, version } = paper.details.dataset;
    const output = paper.details.querySelector('.abstract-text');
    output.textContent = 'Loading abstract…';
    try {
        const abstract = await loadAbstract(doi, server, version, indexed);
        const paragraphs = abstract.map(text => {
            const p = document.createElement('p');
            p.textContent = text.replace(/&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]+);/gi, entity => {
                decoder.innerHTML = entity;
                return decoder.value;
            });
            return p;
        });
        paper.abstract = normalize(paragraphs.map(p => p.textContent).join(' '));
        output.replaceChildren(...paragraphs);
        if (!paragraphs.length) output.textContent = 'No abstract is listed for this publication.';
        delete paper.details.dataset.doi;
    } catch {
        output.textContent = 'Could not load the abstract. Reopen to retry, or ';
        const link = document.createElement('a');
        link.href = 'https://doi.org/' + doi;
        link.textContent = 'read the article';
        output.append(link, '.');
    }
}

function ensureAbstract(paper, indexed) {
    if (!paper.details.dataset.doi) return;
    if (!paper.pending) {
        paper.pending = renderAbstract(paper, indexed).finally(() => {
            delete paper.pending;
            if (input?.value) filterPapers();
        });
    }
    return paper.pending;
}

async function indexMissingAbstracts() {
    indexState = 'loading';
    await batchAbstractLookups(missing.filter(p => p.details.dataset.doi), ensureAbstract);
    indexState = 'done';
    filterPapers();
}

function filterPapers() {
    const terms = normalize(input.value).match(/\S+/g) || [];
    const yearTerms = terms.filter(term => /^(?:19|20)\d{2}$/.test(term));
    const words = terms.filter(term => !yearTerms.includes(term));
    let matches = 0;
    for (const { section, papers } of groups) {
        let groupMatches = 0;
        for (const paper of papers) {
            const visible = yearTerms.every(term => term === paper.year) &&
                words.every(word => paper.citation.includes(word) || paper.abstract.includes(word));
            paper.element.hidden = !visible;
            if (visible) groupMatches++;
        }
        section.hidden = groupMatches === 0 && terms.length > 0;
        matches += groupMatches;
    }
    if (!terms.length) {
        count.textContent = '';
        return;
    }
    let status = matches === 1 ? '1 matching paper' : matches + ' matching papers';
    if (!matches) status = 'No matching papers.';
    if (words.length && missing.some(p => p.details.dataset.doi)) {
        if (indexState === 'idle') indexMissingAbstracts();
        if (indexState === 'loading') status = (matches ? status + ' · ' : '') + 'Searching remaining abstracts…';
        else status += (matches ? ' · ' : ' ') + 'Some abstracts are unavailable.';
    }
    count.textContent = status;
}

if (input) {
    input.addEventListener('input', filterPapers);
    window.addEventListener('pageshow', filterPapers);
    input.closest('.paper-search').hidden = false;
    filterPapers();
}
