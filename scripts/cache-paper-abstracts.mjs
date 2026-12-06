// Cache abstracts in the Hugo build so the published page works without JavaScript
// or requests to bibliographic services. Local previews can also run this script.
import { readFile, writeFile } from 'node:fs/promises';
import { batchAbstractLookups, loadAbstract } from '../assets/js/paper-abstracts.mjs';

const root = new URL('../data/', import.meta.url);
const groups = JSON.parse(await readFile(new URL('publications.json', root), 'utf8'));
const cacheFile = new URL('paper_abstracts.json', root);
let cached = {};
try {
    cached = JSON.parse(await readFile(cacheFile, 'utf8'));
} catch (error) {
    if (error.code !== 'ENOENT') throw error;
}
function cacheKey(paper) {
    return paper.preprint_version ? paper.doi + 'v' + paper.preprint_version : paper.doi;
}
const papers = groups.flatMap(group => group.papers).filter(paper => !(cacheKey(paper) in cached));
await batchAbstractLookups(papers, async (paper, indexed) => {
    try {
        cached[cacheKey(paper)] = await loadAbstract(paper.doi, paper.preprint_server, paper.preprint_version, indexed);
    } catch (error) {
        console.warn('Abstract will be fetched on demand for', paper.doi, error.message);
    }
});
await writeFile(cacheFile, JSON.stringify(cached, null, 2) + '\n');
