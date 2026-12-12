(() => {
    const byId = id => document.getElementById(id);
    const section = byId('research');
    const narrow = matchMedia('(max-width: 47rem)');
    const questions = Array.from(section.querySelectorAll('.question'));
    const panels = questions.map(link => byId(link.getAttribute('aria-controls')));
    const featured = panels.findIndex(panel => !panel.hidden);
    let selected = narrow.matches ? -1 : featured;

    function show(index) {
        selected = index;
        panels.forEach((panel, i) => {
            panel.hidden = i !== index;
            questions[i].setAttribute('aria-expanded', String(i === index));
        });
    }

    // Keep one copy of each figure, placing it under its question on small screens.
    function arrange() {
        panels.forEach((panel, i) => {
            const parent = narrow.matches ? byId('row-' + i) : byId('figures');
            parent.append(panel);
        });
        show(!narrow.matches && selected < 0 ? featured : selected);
    }

    // The links still lead to the original research sections and images without JS.
    function enhanceLink(link, onClick) {
        link.setAttribute('role', 'button');
        link.addEventListener('keydown', event => {
            if (event.key === ' ') {
                event.preventDefault();
                if (!event.repeat) link.click();
            }
        });
        link.addEventListener('click', event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onClick();
        });
    }

    questions.forEach((link, i) => {
        enhanceLink(link, () => {
            show(narrow.matches && selected === i ? -1 : i);
            if (narrow.matches && selected >= 0) {
                const top = link.getBoundingClientRect().top;
                if (top < 0 || top > innerHeight * 0.42) link.scrollIntoView({block: 'start'});
            }
        });
        link.addEventListener('keydown', event => {
            const count = questions.length;
            const next = {
                ArrowDown: (i + 1) % count,
                ArrowUp: (i + count - 1) % count,
                Home: 0,
                End: count - 1,
            }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            questions[next].focus();
            if (!narrow.matches) show(next);
        });
    });
    narrow.addEventListener('change', arrange);
    arrange();

    const viewer = byId('viewer');
    if (!viewer.showModal) return;
    const box = viewer.querySelector('.view-img');
    const image = byId('full');
    const zoomButton = byId('resize-img');

    function zoom(enlarged, fx = 0.5, fy = 0.5) {
        box.classList.toggle('large', enlarged);
        zoomButton.textContent = enlarged ? 'Fit figure' : 'Zoom in';
        box.scrollLeft = enlarged ? box.scrollWidth * fx - box.clientWidth / 2 : 0;
        box.scrollTop = enlarged ? box.scrollHeight * fy - box.clientHeight / 2 : 0;
    }

    section.querySelectorAll('.expand').forEach(link => {
        link.setAttribute('aria-haspopup', 'dialog');
        enhanceLink(link, () => {
            const panel = panels[link.dataset.i];
            image.src = link.href;
            image.alt = panel.querySelector('img').alt;
            byId('viewer-title').textContent = panel.querySelector('h3').textContent;
            byId('view-caption').textContent = panel.querySelector('.finding p').textContent;
            byId('fig-study').href = panel.querySelector('.finding a').href;
            viewer.showModal();
            zoom(false);
        });
    });
    zoomButton.addEventListener('click', () => zoom(!box.classList.contains('large')));
    box.addEventListener('click', event => {
        if (box.classList.contains('large')) return zoom(false);
        if (!image.naturalHeight) return;
        const rect = box.getBoundingClientRect();
        const ratio = image.naturalWidth / image.naturalHeight;
        const width = Math.min(rect.width, rect.height * ratio);
        const height = Math.min(rect.height, rect.width / ratio);
        zoom(true, 0.5 + (event.clientX - rect.left - rect.width / 2) / width,
            0.5 + (event.clientY - rect.top - rect.height / 2) / height);
    });
    byId('close-fig').addEventListener('click', () => viewer.close());
    viewer.addEventListener('click', event => {
        if (event.target === viewer) viewer.close();
    });
})();
