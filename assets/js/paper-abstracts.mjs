// Europe PMC and Crossref return author abstracts as HTML or JATS fragments.
function paragraphs(markup) {
    return (markup || '')
        .replace(/<(?:[\w-]+:)?title\b[^>]*>\s*abstract\s*<\/(?:[\w-]+:)?title>/gi, '')
        .replace(/<\/(?:[\w-]+:)?(?:p|sec|h[1-6]|title)>|<br\s*\/?\s*>/gi, '\n\n')
        .replace(/<[^>]+>/g, '')
        .split(/\n\s*\n/)
        .map(part => part.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
}

async function getResponse(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Metadata service returned ' + response.status);
    return response;
}

async function getJSON(url) {
    return (await getResponse(url)).json();
}

export function usesPubMed(doi) {
    return /^(?:10\.1073\/pnas\.|10\.1093\/pnasnexus\/)/i.test(doi);
}

async function pnasAbstract(doi) {
    // PubMed stores the article abstract in AB. Other metadata can also include
    // the PNAS significance statement, sometimes without a section heading.
    const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
    const query = new URLSearchParams({ db: 'pubmed', term: '"' + doi + '"[aid]', retmode: 'json' });
    const search = await getJSON(base + 'esearch.fcgi?' + query);
    const ids = search.esearchresult.idlist;
    if (ids.length !== 1) throw new Error('Could not identify a unique PubMed record for ' + doi);

    const params = new URLSearchParams({ db: 'pubmed', id: ids[0], rettype: 'medline', retmode: 'text' });
    const response = await getResponse(base + 'efetch.fcgi?' + params);
    // In MEDLINE text, six leading spaces continue the preceding field.
    const fields = (await response.text()).replace(/\r\n/g, '\n').replace(/\n {6}/g, ' ').split('\n');
    const doiField = doi.toLowerCase() + ' [doi]';
    if (!fields.includes('PMID- ' + ids[0]) ||
        !fields.some(line => /^(AID|LID) - /.test(line) && line.slice(6).toLowerCase() === doiField)) {
        throw new Error('PubMed returned an unexpected record for ' + doi);
    }
    return fields.filter(line => line.startsWith('AB  - ')).map(line => line.slice(6).trim()).filter(Boolean);
}

export async function europePMC(dois) {
    const query = dois.map(doi => 'DOI:"' + doi + '"').join(' OR ');
    const params = new URLSearchParams({ query, resultType: 'core', format: 'json', pageSize: '100' });
    const data = await getJSON('https://www.ebi.ac.uk/europepmc/webservices/rest/search?' + params);
    const byDoi = new Map();
    for (const record of data.resultList.result) {
        if (!record.doi) continue;
        const abstract = paragraphs(record.abstractText);
        const key = record.doi.toLowerCase();
        if (!byDoi.has(key) || abstract.length) byDoi.set(key, abstract);
    }
    return byDoi;
}

// Use the same batch sizes and fallback behavior in the build and the search UI.
export async function batchAbstractLookups(papers, lookup) {
    for (let start = 0; start < papers.length; start += 10) {
        const batch = papers.slice(start, start + 10);
        const dois = batch.map(paper => paper.doi).filter(doi => !usesPubMed(doi));
        let indexed;
        if (dois.length) {
            try {
                indexed = await europePMC(dois);
            } catch {
                // A failed batch request can still be retried by the individual lookups.
            }
        }
        for (let i = 0; i < batch.length; i += 3) {
            await Promise.all(batch.slice(i, i + 3).map(paper => lookup(paper, indexed)));
        }
    }
}

export async function loadAbstract(doi, server, version, indexed) {
    if (usesPubMed(doi)) return pnasAbstract(doi);
    const sources = [];
    if (server && version) {
        sources.push(async () => {
            const data = await getJSON('https://api.biorxiv.org/details/' + server + '/' + doi + '/na/json');
            const record = data.collection.find(item =>
                item.doi.toLowerCase() === doi.toLowerCase() && String(item.version) === String(version));
            return paragraphs(record?.abstract);
        });
    }
    sources.push(async () => {
        const records = indexed ?? await europePMC([doi]);
        return records.get(doi.toLowerCase()) || [];
    });
    sources.push(async () => {
        const path = doi.split('/').map(encodeURIComponent).join('/');
        const data = await getJSON('https://api.crossref.org/works/' + path);
        return paragraphs(data.message.abstract);
    });

    let failure;
    for (const source of sources) {
        try {
            const abstract = await source();
            if (abstract.length) return abstract;
        } catch (error) {
            failure = error;
        }
    }
    if (failure) throw failure;
    return [];
}
