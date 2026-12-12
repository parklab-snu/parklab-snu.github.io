(() => {
    'use strict';

    const $ = id => document.getElementById(id);

    function svg(tag, attributes) {
        const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [key, value] of Object.entries(attributes))
            element.setAttribute(key, value);
        return element;
    }

    const { places, studies } = JSON.parse($('records').textContent);

    const map = $('map'), locations = $('locations'), tray = $('selection-card');

    const marks = studies.flatMap(study => study.records.map((record, index) => {
        const periods = (record.periods || [[record.start, record.until]]).map(([a, b]) => ({
            start: Date.parse(a + 'T00:00:00Z'), end: Date.parse(b + 'T00:00:00Z')
        }));
        return { key: study.id + '-' + index, study, record, place: places[record.place], system: record.system || study.system, periods };
    }));

    let drag = null;

    const timeDay = 86400000;

    // Preserve the 2013–2026 baseline and expand it for studies outside that period.
    const allPeriods = marks.flatMap(m => m.periods);
    const firstYear = Math.min(2013, ...allPeriods.map(p => new Date(p.start).getUTCFullYear()));
    const lastYear = Math.max(2026, ...allPeriods.map(p => new Date(p.end - timeDay).getUTCFullYear()));
    const timeStart = Date.UTC(firstYear, 0, 1);
    const timeEnd = Date.UTC(lastYear + 1, 0, 1);
    let low = timeStart, high = timeEnd;
    const timeFraction = time => (time - timeStart) / (timeEnd - timeStart);
    let selectedSystem = '';
    const systemsFor = mark => mark.record.systems || mark.study.systems || [mark.system];
    let searchTerms = [];

    const aliasesBySystem = {
        'SARS-CoV-2': ['COVID-19', 'COVID19', 'SARSCoV2'],
        'Enterovirus D68': ['EV-D68', 'EV D68', 'EVD68'],
        RSV: ['Respiratory syncytial virus']
    };

    const normalizeSearch = text => text.normalize('NFKD').toLowerCase()
        .replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
    for (const m of marks) {
        const systems = systemsFor(m);
        const aliases = systems.flatMap(system => aliasesBySystem[system] || []).join(' ');
        m.searchText = normalizeSearch([m.system, ...systems, aliases, m.study.short, m.study.topic,
            m.study.title, m.place.name, m.study.note, m.record.note].filter(Boolean).join(' '));
    }

    const intersects = mark => (!selectedSystem || systemsFor(mark).includes(selectedSystem))
        && searchTerms.every(term => mark.searchText.includes(term))
        && mark.periods.some(p => p.start < high && p.end > low);

    const dayFormat = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    });

    let lastReadout = '';

    function renderTimeline() {
        const start = timeFraction(low) * 100, finish = timeFraction(high) * 100;
        const selection = $('selection');
        selection.style.left = start + '%';
        selection.style.width = (finish - start) + '%';
        $('from').style.left = start + '%';
        $('to').style.left = finish + '%';
        // Both labels describe inclusive calendar dates. The filter keeps an
        // exclusive right boundary so a one-day selection still spans an entire day.
        const key = low + '/' + high;
        if (key === lastReadout)
            return;
        lastReadout = key;
        const a = dayFormat.format(low), b = dayFormat.format(high - timeDay);
        const output = $('window-years');
        const caption = a === b ? a : a + ' – ' + b;
        output.title = caption;
        output.setAttribute('aria-label', caption);
        if (low === timeStart && high === timeEnd) {
            output.textContent = new Date(timeStart).getUTCFullYear() + '–' + new Date(timeEnd - timeDay).getUTCFullYear();
        }
        else if (a === b) {
            output.textContent = a;
        }
        else {
            const firstLine = document.createElement('span');
            const secondLine = document.createElement('span');
            firstLine.textContent = a + ' – ';
            secondLine.textContent = b;
            output.replaceChildren(firstLine, secondLine);
        }
        for (const [id, value, min, max, text] of [
            ['from', low, timeStart, high - timeDay, a],
            ['to', high - timeDay, low, timeEnd - timeDay, b]
        ]) {
            const handle = $(id);
            const dayNumber = t => Math.round((t - timeStart) / timeDay);
            handle.setAttribute('aria-valuenow', dayNumber(value));
            handle.setAttribute('aria-valuemin', dayNumber(min));
            handle.setAttribute('aria-valuemax', dayNumber(max));
            handle.setAttribute('aria-valuetext', text);
        }
    }

    function timelineChange(part, value) {
        const date = Math.round(value / timeDay) * timeDay;
        if (part === 'from')
            low = Math.max(timeStart, Math.min(high - timeDay, date));
        else
            high = Math.min(timeEnd, Math.max(low + timeDay, date));
    }

    function monthShift(date, months) {
        const d = new Date(date);
        const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0)).getUTCDate();
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, Math.min(d.getUTCDate(), lastDay));
    }

    function bindSlider() {
        const slider = $('slider');
        for (let i = 0; i <= 4; i++) {
            const year = firstYear + Math.floor((lastYear - firstYear) * i / 4);
            const tick = document.createElement('span');
            tick.className = 'tick';
            tick.textContent = year;
            tick.style.left = timeFraction(Date.UTC(year, 0, 1)) * 100 + '%';
            slider.append(tick);
        }
        const timeAt = clientX => {
            const box = $('rail').getBoundingClientRect();
            return timeStart + (clientX - box.left) * (timeEnd - timeStart) / box.width;
        };
        const nearest = time => Math.abs(time - low) <= Math.abs(time - high) ? 'from' : 'to';
        slider.addEventListener('pointerdown', event => {
            if (event.button !== 0 || drag)
                return;
            const t = timeAt(event.clientX);
            const onHandle = event.target.closest('.handle');
            const onRange = event.target === $('selection');
            const part = onRange ? 'range' : onHandle ? onHandle.id : nearest(t);
            if (!onRange && !onHandle)
                timelineChange(part, t);
            if (!onRange)
                $(part).focus({ preventScroll: true });
            drag = { part, id: event.pointerId, x: event.clientX, t, low, high, moved: false };
            try {
                slider.setPointerCapture(event.pointerId);
            }
            catch (_) { }
            slider.classList.add('dragging');
            event.preventDefault();
            render();
        });
        function move(event) {
            if (!drag || event.pointerId !== drag.id)
                return;
            if (Math.abs(event.clientX - drag.x) > 2)
                drag.moved = true;
            const delta = Math.round((timeAt(event.clientX) - drag.t) / timeDay) * timeDay;
            if (drag.part === 'range') {
                const shift = Math.max(timeStart - drag.low, Math.min(timeEnd - drag.high, delta));
                low = drag.low + shift;
                high = drag.high + shift;
            }
            else {
                timelineChange(drag.part, (drag.part === 'from' ? drag.low : drag.high) + delta);
            }
            render();
        }
        slider.addEventListener('pointermove', move);
        function finish(event) {
            if (!drag || event.pointerId !== drag.id)
                return;
            if (event.type === 'pointerup') {
                move(event);
                if (drag.part === 'range' && !drag.moved) {
                    const time = timeAt(event.clientX);
                    const part = nearest(time);
                    timelineChange(part, time);
                    $(part).focus({ preventScroll: true });
                }
            }
            drag = null;
            slider.classList.remove('dragging');
            render();
        }
        slider.addEventListener('pointerup', finish);
        slider.addEventListener('pointercancel', finish);
        slider.addEventListener('lostpointercapture', finish);
        for (const id of ['from', 'to']) {
            const handle = $(id);
            handle.setAttribute('aria-label', id === 'from' ? 'Start date' : 'End date');
            handle.addEventListener('keydown', event => {
                const rightEnd = id === 'to';
                const date = rightEnd ? high - timeDay : low;
                const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
                let next;
                if (direction)
                    next = event.shiftKey ? monthShift(date, direction) : date + direction * timeDay;
                else if (event.key === 'PageUp' || event.key === 'PageDown')
                    next = monthShift(date, event.key === 'PageUp' ? 12 : -12);
                else if (event.key === 'Home')
                    next = rightEnd ? low : timeStart;
                else if (event.key === 'End')
                    next = rightEnd ? timeEnd - timeDay : high - timeDay;
                else
                    return;
                event.preventDefault();
                timelineChange(id, next + (rightEnd ? timeDay : 0));
                render();
            });
        }
    }

    function horizontalGap(a, b) {
        const difference = b.x - a.x;
        return difference - 1000 * Math.round(difference / 1000);
    }

    function segmentPath(a, b) {
        const dx = horizontalGap(a, b);
        const x = a.x + dx;
        // Curve the long RSV connection to keep the North American markers legible.
        if (a.study.id === 'res' && Math.abs(dx) > 200) {
            const q = dx / Math.abs(dx);
            return 'M' + a.x + ' ' + a.y + ' C' + (a.x + q * 83) + ' ' + (a.y - 62) + ' ' + (x - q * 83) + ' ' + (b.y - 62) + ' ' + x + ' ' + b.y;
        }
        if (x >= 0 && x <= 1000)
            return `M${a.x} ${a.y} L${b.x} ${b.y}`;
        // Cut the straight edge at the Atlantic map seam and resume on its other side.
        const seam = x < 0 ? 0 : 1000;
        const y = a.y + (b.y - a.y) * (seam - a.x) / dx;
        return `M${a.x} ${a.y} L${seam} ${y} M${1000 - seam} ${y} L${b.x} ${b.y}`;
    }

    // Within each study, connect locations by a minimum spanning tree.
    function studyEdges(visibleMarks) {
        const groups = new Map();
        for (const mark of visibleMarks) {
            const key = JSON.stringify([mark.study.id, mark.record.connectionGroup || '']);
            if (!groups.has(key))
                groups.set(key, []);
            groups.get(key).push(mark);
        }
        const edges = [];
        for (const group of groups.values()) {
            let start = group[0];
            const candidates = group.slice(1).map(end => ({ end, best: Infinity, nearest: null }));
            while (candidates.length) {
                let next = 0;
                for (let i = 0; i < candidates.length; i++) {
                    const c = candidates[i], dx = horizontalGap(start, c.end), dy = c.end.y - start.y;
                    const distance = dx * dx + dy * dy;
                    if (distance < c.best) {
                        c.best = distance;
                        c.nearest = start;
                    }
                    if (c.best < candidates[next].best)
                        next = i;
                }
                const { nearest, end } = candidates.splice(next, 1)[0];
                edges.push({ a: nearest, b: end, d: segmentPath(nearest, end) });
                start = end;
            }
        }
        return edges;
    }

    // Camera coordinates and geographic markers share the same projection.
    const nav = {
        box: null, x: 500, y: 180, zoom: 1, maxZoom: 48,
        pointers: new Map(), start: null, moving: false,
        suppressClick: false, clickUntil: 0, quietUntil: 0, safari: null
    };

    function isMapGesture() {
        return nav.moving || Boolean(nav.safari) || performance.now() < nav.quietUntil;
    }

    function navLimit(value, min, max) { return Math.max(min, Math.min(max, value)); }

    function navLayout() {
        const small = map.clientWidth < 615;
        const b = small ? { x: 0, y: -80, w: 1000, h: 520 } : { x: 0, y: 0, w: 1000, h: 360 };
        nav.box = b;
        const boxText = [b.x, b.y, b.w, b.h].join(' ');
        if (map.getAttribute('viewBox') !== boxText)
            map.setAttribute('viewBox', boxText);
        const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        if (nav.zoom === 1) {
            nav.x = cx;
            nav.y = cy;
        }
        else {
            const halfW = b.w / (2 * nav.zoom), halfH = b.h / (2 * nav.zoom);
            nav.x = navLimit(nav.x, halfW, 1000 - halfW);
            nav.y = navLimit(nav.y, Math.min(0, b.y) + halfH, Math.max(360, b.y + b.h) - halfH);
        }
        const transform = 'translate(' + (cx - nav.x * nav.zoom) + ' ' + (cy - nav.y * nav.zoom) + ') scale(' + nav.zoom + ')';
        $('camera').setAttribute('transform', transform);
        $('zoom-in').disabled = nav.zoom >= nav.maxZoom;
        $('zoom-out').disabled = nav.zoom <= 1;
    }

    function navRootPoint(clientX, clientY) {
        const ctm = map.getScreenCTM();
        return { x: (clientX - ctm.e) / ctm.a, y: (clientY - ctm.f) / ctm.d };
    }

    function navCenter() {
        const b = nav.box;
        return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    }

    function navWorld(p) {
        const c = navCenter();
        return { x: nav.x + (p.x - c.x) / nav.zoom, y: nav.y + (p.y - c.y) / nav.zoom };
    }

    // Move the camera so a geographic anchor lands at a given point in the viewport.
    function navPlace(zoom, world, screen) {
        const c = navCenter();
        nav.zoom = navLimit(zoom, 1, nav.maxZoom);
        nav.x = world.x - (screen.x - c.x) / nav.zoom;
        nav.y = world.y - (screen.y - c.y) / nav.zoom;
        layoutMap();
    }

    function navButtonAnchor() {
        const center = navCenter();
        const mark = currentMark();
        if (!mark || !Number.isFinite(mark.x))
            return center;
        const p = { x: center.x + (mark.x - nav.x) * nav.zoom, y: center.y + (mark.y - nav.y) * nav.zoom };
        const b = nav.box;
        return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h ? p : center;
    }

    function navStep(factor, anchor = navButtonAnchor()) {
        const target = navLimit(nav.zoom * factor, 1, nav.maxZoom);
        if (target !== nav.zoom)
            navPlace(target, navWorld(anchor), anchor);
    }

    function navContacts() {
        const [a, b] = nav.pointers.values();
        const center = b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
        return {
            screen: navRootPoint(center.x, center.y),
            center, distance: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
        };
    }

    function navBegin() {
        const contacts = navContacts();
        nav.start = { ...contacts, world: navWorld(contacts.screen), zoom: nav.zoom };
    }

    function setupNavigation() {
        map.setAttribute('tabindex', '0');
        const capture = id => {
            try {
                map.setPointerCapture(id);
            }
            catch (_) { /* The contact may already be up. */ }
        };
        function beginMotion() {
            nav.moving = true;
            nav.suppressClick = true;
            map.classList.add('panning');
            for (const id of nav.pointers.keys())
                capture(id);
        }
        $('zoom-in').addEventListener('click', () => navStep(1.7));
        $('zoom-out').addEventListener('click', () => navStep(1 / 1.7));
        map.addEventListener('wheel', event => {
            if (!event.deltaY || !(event.ctrlKey || event.metaKey || (nav.zoom > 1 && map.contains(document.activeElement))))
                return;
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? map.clientHeight : 1;
            const delta = navLimit(event.deltaY * unit, -360, 360);
            const target = navLimit(nav.zoom * Math.exp(-delta * .0035), 1, nav.maxZoom);
            if (target === nav.zoom && !event.ctrlKey)
                return;
            event.preventDefault();
            if (!nav.safari && target !== nav.zoom) {
                const anchor = navRootPoint(event.clientX, event.clientY);
                navPlace(target, navWorld(anchor), anchor);
            }
        }, { passive: false });
        map.addEventListener('pointerdown', event => {
            if (!nav.box || event.button !== 0 || nav.pointers.size >= 2)
                return;
            if (nav.pointers.size === 0) {
                nav.suppressClick = false;
                nav.quietUntil = 0;
            }
            nav.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (nav.pointers.size === 2)
                beginMotion();
            navBegin();
        });
        window.addEventListener('pointermove', event => {
            if (!nav.pointers.has(event.pointerId))
                return;
            if (event.pointerType === 'touch' && nav.pointers.size === 1 && nav.zoom === 1)
                return;
            nav.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const c = navContacts(), s = nav.start;
            if (!nav.moving) {
                if (Math.hypot(c.center.x - s.center.x, c.center.y - s.center.y) < 4)
                    return;
                beginMotion();
            }
            if (event.cancelable)
                event.preventDefault();
            const zoom = s.distance > 0 ? s.zoom * c.distance / s.distance : s.zoom;
            navPlace(zoom, s.world, c.screen);
        }, { passive: false });
        function finish(event) {
            if (!nav.pointers.delete(event.pointerId))
                return;
            if (nav.pointers.size)
                navBegin();
            else {
                if (nav.moving) {
                    nav.quietUntil = performance.now() + 110;
                    nav.clickUntil = performance.now() + 500;
                }
                nav.start = null;
                nav.moving = false;
                map.classList.remove('panning');
            }
        }
        window.addEventListener('pointerup', finish);
        window.addEventListener('pointercancel', finish);
        window.addEventListener('blur', () => {
            nav.suppressClick = nav.moving;
            nav.moving = false;
            nav.safari = null;
            nav.pointers.clear();
            nav.start = null;
            map.classList.remove('panning');
        });
        map.addEventListener('click', event => {
            if (!nav.suppressClick || (!nav.moving && performance.now() > nav.clickUntil))
                return;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, true);
        // Safari trackpads use GestureEvent. Touchscreen pinch is handled by the pointer pair.
        map.addEventListener('gesturestart', event => {
            event.preventDefault();
            if (nav.pointers.size)
                return;
            const anchor = Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
                ? navRootPoint(event.clientX, event.clientY) : navButtonAnchor();
            nav.safari = { zoom: nav.zoom, anchor, world: navWorld(anchor) };
        }, { passive: false });
        map.addEventListener('gesturechange', event => {
            event.preventDefault();
            if (nav.safari && !nav.pointers.size && event.scale > 0)
                navPlace(nav.safari.zoom * event.scale, nav.safari.world, nav.safari.anchor);
        }, { passive: false });
        map.addEventListener('gestureend', event => {
            event.preventDefault();
            nav.safari = null;
        }, { passive: false });
        map.addEventListener('keydown', event => {
            if (event.metaKey || event.ctrlKey || event.altKey)
                return;
            const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
            if (event.key === '+' || event.key === '=')
                navStep(1.7);
            else if (event.key === '-' || event.key === '_')
                navStep(1 / 1.7);
            else if (event.key === 'Home' || event.key === '0')
                navStep(1 / nav.zoom);
            else if (delta && nav.zoom > 1) {
                nav.x += delta[0] * nav.box.w * .14 / nav.zoom;
                nav.y += delta[1] * nav.box.h * .14 / nav.zoom;
                layoutMap();
            }
            else
                return;
            event.preventDefault();
        });
    }

    // All geographic positions stay in the SVG's own coordinate system.
    // The marker radius and the grouping distance stay in screen pixels.
    // Small display offsets separate the coastal markers at overview scale.
    const anchors = { jp: [138.4, 36.1], hk: [114.11, 22.43], kr: [127.84, 36.49], nl: [5.85, 52.12] };
    for (const m of marks) {
        const [lon, lat] = anchors[m.record.place] || [m.place.lon, m.place.lat];
        m.x = ((lon + 385) % 360) * 1000 / 360;
        m.y = (78 - lat) * 360 / 132;
    }

    let visible = [], chosen = [], hover = null, groups = [], zoomScale = 1, resultKey = '';
    const currentMark = () => chosen[0];
    const distinct = xs => [...new Set(xs)];
    const numPlaces = ms => distinct(ms.map(m => m.record.place)).length;
    const numStudies = ms => distinct(ms.map(m => m.study.id)).length;

    function countsFor(ms) {
        const n = numStudies(ms);
        const p = numPlaces(ms);
        return n + (n === 1 ? ' study' : ' studies') + ' / ' + p + (p === 1 ? ' location' : ' locations');
    }

    function tag(name, cls, text) {
        const el = document.createElement(name);
        if (cls)
            el.className = cls;
        if (text)
            el.textContent = text;
        return el;
    }

    function paperLink(record, text, cls) {
        const a = tag('a', cls, text);
        a.href = 'https://doi.org/' + record.doi;
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        a.title = record.title;
        return a;
    }

    function systemName(m) { return m.study.id === 'awareness' ? 'COVID-19' : systemsFor(m)[0]; }

    function formatPlace(m) { return systemName(m) + ' in ' + m.place.name; }

    function groupForView(ms, scale) {
        const clusters = [];
        const cutoff = ms.length <= 5 ? 0.5 : map.clientWidth < 615 ? 19 : 20;
        for (const m of ms) {
            let found = null, min = cutoff;
            for (const g of clusters) {
                const dist = Math.hypot(g.x - m.x, g.y - m.y) * scale;
                if (dist < min) {
                    min = dist;
                    found = g;
                }
            }
            if (!found) {
                clusters.push({ x: m.x, y: m.y, ms: [m] });
                continue;
            }
            const n = found.ms.length;
            found.x = (found.x * n + m.x) / (n + 1);
            found.y = (found.y * n + m.y) / (n + 1);
            found.ms.push(m);
        }
        return clusters;
    }

    function tooltip(group) {
        const tip = $('tip');
        if (!group) {
            tip.hidden = true;
            return;
        }
        const name = group.ms.length === 1 ? formatPlace(group.ms[0]) : countsFor(group.ms);
        tip.textContent = name;
        tip.hidden = false;
        const box = map.getBoundingClientRect(), dot = group.el.querySelector('.point').getBoundingClientRect();
        const off = dot.top - box.top - 9;
        tip.style.left = Math.max(5, Math.min(box.width - tip.offsetWidth - 5, dot.left + dot.width / 2 - box.left - tip.offsetWidth / 2)) + 'px';
        tip.style.top = (off >= tip.offsetHeight ? off - tip.offsetHeight : dot.bottom - box.top + 9) + 'px';
    }

    function paint() {
        const highlighted = hover ? hover.ms : chosen;
        const studyIds = new Set(highlighted.map(m => m.study.id));
        for (const g of groups) {
            const active = g.ms.some(m => chosen.includes(m));
            g.el.classList.toggle('active', active);
            g.el.classList.toggle('hover', g === hover);
            g.el.classList.toggle('dim', !!hover && !g.ms.some(m => studyIds.has(m.study.id)));
            g.el.setAttribute('aria-pressed', String(active));
        }
        for (const p of $('connections').children) {
            const relevant = studyIds.has(p.getAttribute('data-study'));
            p.classList.toggle('dim', !!hover && !relevant);
            p.classList.toggle('lit', relevant);
        }
        const intervals = [];
        for (const m of highlighted)
            for (const period of m.periods) {
                const start = Math.max(period.start, low), end = Math.min(period.end, high);
                if (start >= end)
                    continue;
                const t = tag('i');
                t.style.left = timeFraction(start) * 100 + '%';
                t.style.width = (timeFraction(end) - timeFraction(start)) * 100 + '%';
                intervals.push(t);
            }
        $('intervals').replaceChildren(...intervals);
        $('period-key').hidden = !intervals.length;
    }

    function setHover(g) {
        if (hover === g)
            return;
        hover = g;
        // Labels on the Japan overview already name the points.
        tooltip(g && !(selectedSystem === 'RSV' && nav.zoom === 1 && map.clientWidth > 800) ? g : null);
        paint();
    }

    function chooseSite(ms) {
        chosen = ms;
        hover = null;
        tooltip(null);
        drawCards();
        paint();
    }

    function drawCards() {
        const cards = [];
        const byStudy = new Map();
        for (const m of chosen) {
            if (!byStudy.has(m.study))
                byStudy.set(m.study, []);
            byStudy.get(m.study).push(m);
        }
        for (const [study, ms] of byStudy) {
            const first = ms[0], row = tag('article', 'study'), meta = tag('div', 'study-meta');
            if (ms.length === 1) {
                meta.append(tag('strong', '', formatPlace(first)), tag('span', '', first.record.label.replace('Reporting years ', '')));
            }
            else {
                meta.append(tag('strong', '', systemName(first) + ' · ' + ms.length + ' locations'));
                const dates = tag('details', 'local-periods');
                dates.append(tag('summary', '', 'Locations and dates'));
                for (const m of ms)
                    dates.append(tag('p', '', m.place.name + ' · ' + m.record.label));
                meta.append(dates);
            }
            const title = tag('p', '', study.topic);
            row.append(meta, title, paperLink(study, 'Read the study', 'action external'));
            cards.push(row);
        }
        tray.replaceChildren(...cards);
        for (const b of $('studies').querySelectorAll('button'))
            b.setAttribute('aria-pressed', String(chosen.some(m => m.key === b.dataset.key)));
    }

    function drawList() {
        const rows = [];
        for (const study of studies) {
            const ms = visible.filter(m => m.study === study);
            if (!ms.length)
                continue;
            const row = tag('article', 'study-choice'), placesBox = tag('div');
            row.append(paperLink(study, study.topic, ''));
            for (const m of ms) {
                const b = tag('button', '', m.place.name);
                b.type = 'button';
                b.dataset.key = m.key;
                b.title = m.record.label;
                b.setAttribute('aria-label', formatPlace(m) + ' · ' + m.record.label);
                b.addEventListener('click', () => {
                    nav.zoom = 1;
                    layoutMap();
                    chooseSite([m]);
                    const rect = $('atlas').getBoundingClientRect();
                    if (rect.top < 0)
                        $('atlas').scrollIntoView({ block: 'start' });
                });
                placesBox.append(b);
            }
            row.append(placesBox);
            rows.push(row);
        }
        $('studies').replaceChildren(...rows);
        $('study-list').hidden = !rows.length;
        $('study-summary').textContent = rows.length === 1 ? 'View study locations' : 'View all ' + rows.length + ' matching studies';
    }

    function drawMarker(g, scale, small, showLabels) {
        const multiple = g.ms.length > 1;
        const m = g.ms[0], id = m.record.place;
        const close = groups.reduce((min, o) => o === g ? min : Math.min(min, Math.hypot(o.x - g.x, o.y - g.y) * scale), 100);
        const radius = multiple ? (small ? 8.3 : 10) : (small ? 3.5 : 4.5);
        const size = small ? 13 : 15;
        const label = multiple ? countsFor(g.ms) + ', ' + distinct(g.ms.map(m => m.place.name)).join(', ') : [formatPlace(m), m.study.topic, m.record.label].join(', ');
        const el = svg('g', { class: 'marker', transform: 'translate(' + g.x + ' ' + g.y + ') scale(' + (1 / scale) + ')', role: 'button', tabindex: '0', 'aria-label': label, 'aria-controls': 'selection-card', 'data-place': id });
        g.el = el;
        el.append(svg('circle', { class: 'hit', r: Math.min(small ? 22 : 16, Math.max(radius, close / 2)) }), svg('circle', { class: 'ring', r: radius + (small ? 3 : 5.75) }), svg('circle', { class: 'point', r: radius }));
        if (multiple) {
            const num = svg('text', { class: 'count', 'font-size': small ? 10.5 : 12, 'text-anchor': 'middle', y: small ? 3.5 : 4 });
            num.textContent = g.ms.length;
            el.append(num);
        }
        else if (showLabels && (id === 'jp' || (!small && map.clientWidth > 800))) {
            const coords = { ca: [14, 5], us: [14, 5], kr: [-19, -17], hk: [-18, 24], jp: small ? [24, 33] : [41, 39] };
            if (coords[id]) {
                const [dx, dy] = coords[id];
                if (id === 'jp')
                    el.append(svg('path', { class: 'guide', d: small ? 'M5 6 L20 28' : 'M8 8 L35 33' }));
                const t = svg('text', { class: 'label', x: dx, y: dy, 'font-size': size, 'text-anchor': dx < 0 ? 'end' : 'start' });
                t.textContent = m.place.name;
                el.append(t);
            }
        }
        el.addEventListener('pointerenter', e => {
            if (e.pointerType !== 'touch' && !drag && !isMapGesture())
                setHover(g);
        });
        el.addEventListener('pointerleave', () => {
            if (hover === g)
                setHover(null);
        });
        el.addEventListener('focus', () => {
            if (el.matches(':focus-visible'))
                setHover(g);
        });
        el.addEventListener('blur', () => {
            if (hover === g)
                setHover(null);
        });
        el.addEventListener('click', () => {
            if (!isMapGesture())
                chooseSite(g.ms);
        });
        el.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                chooseSite(g.ms);
            }
        });
        return el;
    }

    function layoutMap() {
        const w = map.clientWidth;
        if (!w)
            return;
        navLayout();
        const small = w < 615;
        map.style.aspectRatio = '1000 / ' + (small ? 520 : 360);
        map.dataset.zoomed = String(nav.zoom > 1);
        $('home-view').hidden = nav.zoom <= 1;
        zoomScale = w * nav.zoom / 1000;
        const previous = locations.contains(document.activeElement) ? groups.find(g => g.el === document.activeElement)?.ms[0] : null;
        groups = groupForView(visible, zoomScale);
        const showLabels = selectedSystem === 'RSV' && nav.zoom === 1;
        const lines = studyEdges(visible).map(({ a, d }) => svg('path', { d, 'data-study': a.study.id }));
        $('connections').replaceChildren(...lines);
        hover = null;
        tooltip(null);
        locations.replaceChildren(...groups.map(g => drawMarker(g, zoomScale, small, showLabels)));
        for (const g of groups) {
            const b = nav.box;
            const x = b.w / 2 + (g.x - nav.x) * nav.zoom, y = b.h / 2 + (g.y - nav.y) * nav.zoom;
            const onScreen = x >= 0 && x <= b.w && y >= 0 && y <= b.h;
            g.el.setAttribute('tabindex', onScreen ? '0' : '-1');
            if (!onScreen)
                g.el.setAttribute('aria-hidden', 'true');
        }
        paint();
        if (previous) {
            const target = groups.find(g => g.ms.includes(previous) && g.el.getAttribute('tabindex') === '0');
            (target?.el || map).focus({ preventScroll: true });
        }
    }

    function render() {
        renderTimeline();
        const changed = low !== timeStart || high !== timeEnd;
        $('time-reset').hidden = !changed;
        $('clear').hidden = !(changed || $('keywords').value || selectedSystem);
        const next = marks.filter(intersects);
        const key = selectedSystem + '|' + next.map(m => m.key).join(',');
        if (key !== resultKey) {
            resultKey = key;
            visible = next;
            chosen = chosen.filter(m => visible.includes(m));
            if (!chosen.length && visible.length === 1)
                chosen = visible.slice();
            const count = countsFor(visible);
            $('counts').textContent = count;
            $('empty').hidden = !!visible.length;
            $('magnify').hidden = !visible.length;
            nav.zoom = 1;
            drawList();
            drawCards();
            layoutMap();
        }
        else
            paint();
    }

    // Derive the list from the records, including any systems added to multi-system studies.
    const picker = $('system-picker'), trigger = $('system-button'), popover = $('system-popover');
    const options = $('system-options'), finder = $('system-search');

    const systemNames = distinct(marks.flatMap(systemsFor)).sort((a, b) => a.localeCompare(b));
    const systemButtons = [];
    const shownButtons = () => systemButtons.filter(b => !b.hidden);
    const systemKey = text => text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, '');

    // Keep one tab stop in the list even when there are many systems.
    function setOptionTabStop(target) {
        for (const btn of systemButtons)
            btn.tabIndex = btn === target ? 0 : -1;
    }

    function filterSystems() {
        const q = systemKey(finder.value);
        for (const btn of systemButtons)
            btn.hidden = !!q && !btn.dataset.search.includes(q);
        const matches = shownButtons();
        setOptionTabStop(matches.find(btn => btn.value === selectedSystem) || matches[0]);
        $('no-systems').hidden = matches.length > 0;
        options.scrollTop = 0;
    }

    function closePicker(restore = false) {
        popover.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        if (restore)
            trigger.focus({ preventScroll: true });
    }

    function openPicker(focusOption = false) {
        finder.value = '';
        filterSystems();
        popover.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        const rect = trigger.getBoundingClientRect(), below = window.innerHeight - rect.bottom;
        popover.classList.toggle('above', below < 320 && rect.top > below);
        const current = systemButtons.find(btn => btn.value === selectedSystem) || systemButtons[0];
        options.scrollTop = Math.max(0, current.offsetTop - options.clientHeight / 2 + current.offsetHeight / 2);
        if (focusOption)
            current.focus();
        else if (!window.matchMedia?.('(pointer: coarse)').matches)
            finder.focus({ preventScroll: true });
    }

    function pickSystem(system) {
        selectedSystem = system;
        $('system-name').textContent = system || 'All systems';
        trigger.title = system || 'All systems';
        trigger.setAttribute('aria-label', 'Filter by system, ' + trigger.title);
        for (const child of systemButtons)
            child.setAttribute('aria-pressed', String(child.value === system));
        chosen = system === 'RSV' ? marks.filter(m => m.study.id === 'rsv').slice(0, 1) : [];
        resultKey = '';
        nav.zoom = 1;
        render();
    }

    for (const name of ['', ...systemNames]) {
        const label = name || 'All systems';
        const btn = tag('button', 'system-option', label);
        btn.type = 'button';
        btn.value = name;
        btn.dataset.search = [label, ...(aliasesBySystem[name] || [])].map(systemKey).join(' ');
        btn.addEventListener('focus', () => setOptionTabStop(btn));
        btn.addEventListener('click', () => { pickSystem(name); closePicker(true); });
        options.append(btn);
        systemButtons.push(btn);
    }

    trigger.addEventListener('click', () => popover.hidden ? openPicker() : closePicker());
    finder.addEventListener('input', filterSystems);
    picker.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !popover.hidden) {
            e.preventDefault();
            closePicker(true);
            return;
        }
        if (e.isComposing)
            return;
        const arrow = e.key === 'ArrowDown' || e.key === 'ArrowUp';
        if (e.target === trigger && arrow) {
            e.preventDefault();
            openPicker(true);
            return;
        }
        if (popover.hidden)
            return;
        const active = shownButtons();
        if (!active.length)
            return;
        if (e.target === finder && e.key === 'Enter') {
            e.preventDefault();
            active[0].click();
            return;
        }
        if (!arrow && (e.target === finder || !['Home', 'End'].includes(e.key)))
            return;
        e.preventDefault();
        let index = active.indexOf(e.target);
        if (e.key === 'Home')
            index = 0;
        else if (e.key === 'End')
            index = active.length - 1;
        else if (e.key === 'ArrowDown')
            index = (index + 1) % active.length;
        else
            index = index <= 0 ? active.length - 1 : index - 1;
        active[index].focus();
    });

    document.addEventListener('pointerdown', e => {
        if (!popover.hidden && !picker.contains(e.target))
            closePicker();
    });

    document.addEventListener('focusin', e => {
        if (!popover.hidden && !picker.contains(e.target))
            closePicker();
    });

    $('keywords').addEventListener('input', e => {
        searchTerms = normalizeSearch(e.target.value).split(' ').filter(Boolean);
        render();
    });

    function clearAll() {
        low = timeStart;
        high = timeEnd;
        $('keywords').value = '';
        searchTerms = [];
        pickSystem('');
    }

    $('clear-all').addEventListener('click', clearAll);
    $('clear').addEventListener('click', clearAll);
    $('time-reset').addEventListener('click', () => { low = timeStart; high = timeEnd; render(); });
    $('home-view').addEventListener('click', () => { nav.zoom = 1; layoutMap(); });
    map.addEventListener('dblclick', e => {
        if (e.target.closest('.marker'))
            return;
        e.preventDefault();
        navStep(1.8, navRootPoint(e.clientX, e.clientY));
    });

    map.addEventListener('keydown', e => {
        if (e.key === 'Escape')
            chooseSite([]);
    });

    map.addEventListener('click', e => {
        if (!e.target.closest('.marker') && !isMapGesture())
            chooseSite([]);
    });

    $('empirical-map').hidden = false;
    bindSlider();
    setupNavigation();
    pickSystem('');
    let lastWidth = map.clientWidth;

    function resize() {
        if (lastWidth === map.clientWidth)
            return;
        lastWidth = map.clientWidth;
        layoutMap();
    }

    if (typeof ResizeObserver !== 'undefined')
        new ResizeObserver(resize).observe(map);
    window.addEventListener('resize', resize);
})();
