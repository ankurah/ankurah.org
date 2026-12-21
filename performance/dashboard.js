(function () {
    'use strict';
    const root = document.getElementById('performance-dashboard');
    if (!root) return;
    const model = window.PerformanceModel;
    const get = id => document.getElementById(id);
    const controls = Object.fromEntries(['family', 'workload', 'unit', 'revisions', 'processor', 'month']
        .map(key => [key, get('perf-' + key)]));
    const pageSize = 8;
    let history, versions, runs, current, unit, matched, interacted;
    let zoomed = false, preferredRevisions = 'release';
    const number = value => new Intl.NumberFormat('en', { maximumSignificantDigits: 5 }).format(value);
    const element = (tag, text, parent) => {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (parent) parent.append(node);
        return node;
    };
    function link(parent, label, url) {
        const href = model.safeURL(url, document.baseURI);
        const node = element(href ? 'a' : 'span', label, parent);
        if (href) node.href = href;
        return node;
    }
    function optionList(select, values, preferred) {
        const old = select.value;
        select.replaceChildren();
        for (const [value, label] of values) {
            const option = element('option', label, select);
            option.value = value;
        }
        const allowed = values.map(item => item[0]);
        select.value = allowed.includes(old) ? old : allowed.includes(preferred) ? preferred : (allowed[0] || '');
    }
    function chooseWorkload(changed) {
        const rows = workloadRows(), families = model.suggestedFamilies(rows);
        if (changed === 'history') {
            optionList(controls.family, [...families.map(family => [family.id, family.label]), ['all', 'All benchmarks']], 'compare/diamond_chain');
        }
        const family = families.find(family => family.id === controls.family.value);
        if (changed === 'history' || changed === 'family') {
            const variants = family?.variants || rows;
            optionList(controls.workload, variants.map(row => [row.id, family ? workloadLabel(row) : row.id]), family?.preferred);
            get('perf-workload-label').textContent = family ? 'Size / workload' : 'Workload';
            controls.workload.parentElement.hidden = variants.length < 2;
        }
        const row = rows.find(row => row.id === controls.workload.value);
        if (['history', 'family', 'workload'].includes(changed)) {
            optionList(controls.unit, (row?.units || []).map(value => [value, value === 'ns' ? 'Time' : 'Event reads']), 'ns');
            controls.unit.parentElement.hidden = controls.unit.options.length < 2;
        }
        for (const button of get('perf-workload-nav').querySelectorAll('button')) {
            button.setAttribute('aria-current', button.dataset.family === controls.family.value ? 'true' : 'false');
        }
        return row;
    }

    function filterChoices(select, points, key, label) {
        const counts = new Map();
        for (const point of points) counts.set(point[key], (counts.get(point[key]) || 0) + 1);
        const choices = [...counts.keys()].sort();
        if (key === 'month') choices.reverse();
        optionList(select, [['', label], ...choices.map(value => [value, value + ' (' + counts.get(value) + ')'])]);
        select.parentElement.hidden = counts.size < 2;
        if (select.parentElement.hidden) select.value = '';
        return points.filter(point => !select.value || point[key] === select.value);
    }

    function filterRuns(changed) {
        const candidates = model.points(history, { workload: controls.workload.value, unit: controls.unit.value });
        for (const point of candidates) {
            point.revision = model.revision(point.run, versions);
            point.processor = model.processor(point.run);
            point.month = model.sourceDate(point.run)?.slice(0, 7) || 'Undated';
        }
        const choices = [['release', 'Releases'], ['prerelease', 'Pre-releases'], ['other', 'Other commits & patches']]
            .filter(([key]) => candidates.some(point => point.revision.type === key));
        const hasReleases = choices[0]?.[0] === 'release';
        if (choices.length > 1) choices.push(['all', 'All revisions']);
        if (changed === 'revisions') preferredRevisions = controls.revisions.value;
        controls.revisions.value = '';
        optionList(controls.revisions, choices, choices.some(([type]) => type === preferredRevisions) ? preferredRevisions : hasReleases ? 'release' : 'all');
        controls.revisions.parentElement.hidden = choices.length < 2;
        const context = get('perf-context');
        context.hidden = !candidates.length || hasReleases;
        context.textContent = 'No release measurements for this workload. Showing the available revisions.';
        if (!['processor', 'month', 'match', 'history'].includes(changed)) controls.processor.value = '';
        if (!['month', 'match', 'history'].includes(changed)) controls.month.value = '';
        const revisions = candidates.filter(point => controls.revisions.value === 'all' || point.revision.type === controls.revisions.value);
        const processors = filterChoices(controls.processor, revisions, 'processor', 'All processors');
        const filtered = filterChoices(controls.month, processors, 'month', 'All months');
        if (!['match', 'history'].includes(changed) || !filtered.some(point => point.series === matched)) matched = null;
        return model.orderPoints(filtered.filter(point => !matched || matched === point.series));
    }

    function update(changed = 'history') {
        const row = chooseWorkload(changed);
        const points = filterRuns(changed);
        get('perf-results').hidden = !points.length;
        get('perf-empty').hidden = !!points.length;
        get('perf-empty').textContent = row?.targetOnly
            ? row.target.id + ' is a registered Cargo benchmark target (' + row.target.status + '). ' + (row.target.reason || 'Waiting for workload discovery.')
            : 'No measurements are available for this workload yet.';
        if (!points.length) return;
        const previous = current;
        runs = points.slice().reverse();
        const maximum = Math.max(...points.map(p => p.measurement.upper ?? p.measurement.median));
        unit = model.displayUnit(controls.unit.value, maximum);
        const exact = controls.unit.value === 'reads';
        get('perf-chart-title').textContent = workloadLabel(row);
        get('perf-series-notes').textContent = (exact ? 'Exact event reads' : 'Median time (' + unit.label + ') with confidence intervals') + ' · Lower is better';
        get('perf-chart-note').textContent = 'Runs in source order. Diamonds mark releases. Lines connect compatible setups only. Select a point or use ← and → to inspect runs.';
        get('perf-value').textContent = exact ? 'Reads' : 'Median (' + unit.label + ')';
        zoomed = false;
        drawChart(0);
        const keep = (changed === 'match' || (changed === 'history' && interacted)) && previous
            && runs.find(point => point.run.id === previous.run.id && point.series === previous.series);
        selectRun(keep || runs[0], false);
    }

    function drawChart(page) {
        const start = page * pageSize;
        const visible = zoomed ? runs.slice(start, start + pageSize) : runs.slice();
        const revisions = new Set(visible.map(p => model.sourceKey(p.run)));
        get('perf-count').textContent = zoomed
            ? 'Runs ' + (start + 1) + '–' + (start + visible.length) + ' of ' + runs.length
            : visible.length + (visible.length === 1 ? ' run' : ' runs') + ' · ' + revisions.size + (revisions.size === 1 ? ' revision' : ' revisions');
        const methods = new Set(visible.map(point => point.run.harness.workload_semantics?.[point.measurement.workload]));
        const warning = get('perf-method-change');
        warning.hidden = !methods.has('dag-cloned-compare-assert-v1') || !methods.has('dag-borrowed-compare-assert-v1');
        warning.textContent = 'Timing changed. Older runs include fixture cloning. Newer runs borrow the fixture, so their times are not directly comparable.';
        const zoom = get('perf-zoom');
        zoom.hidden = runs.length <= pageSize;
        zoom.textContent = zoomed ? 'Show full chart' : 'Zoom to selected page';
        window.PerformancePlot.render(visible.reverse(), unit, selectRun);
    }

    get('perf-zoom').onclick = () => {
        zoomed = !zoomed;
        drawChart(Math.floor(runs.indexOf(current) / pageSize));
        window.PerformancePlot.highlight(current);
    };

    function renderAttempts() {
        const attempts = history.attempts;
        get('perf-attempts').hidden = !attempts.length;
        const list = get('perf-attempts').querySelector('ul');
        list.replaceChildren();
        for (const attempt of attempts) {
            const item = element('li', `${attempt.source?.sha?.slice(0, 8) || attempt.id}: ${attempt.status} — ${attempt.reason} `, list);
            if (attempt.run_url) link(item, 'Run log', attempt.run_url);
            if (attempt.raw_url) { item.append(' '); link(item, 'Diagnostic evidence', attempt.raw_url); }
        }
    }
    function workloadRows() { return model.benchmarkRows(history); }
    function workloadLabel(row) {
        if (row.targetOnly) return row.target.target + ' · ' + row.target.status;
        const workload = model.workloadName(row);
        const [group, name, size] = workload.split('/');
        if (group === 'compare') return ({ diamond_chain: 'Shared history', linear_deep: 'Linear history', wide_antichain: 'Wide frontier', disjoint: 'Disjoint histories' }[name] || name) + ' · ' + size;
        if (group === 'layers') return (name === 'diamond_chain_prepare' ? 'Prepare batch' : 'Drain layers') + ' · ' + size;
        if (group === 'bridge_catchup') return 'Bridge catch-up · ' + name;
        if (group === 'single_writer_commit') return 'Durable LWW overwrite';
        if (group === 'commit_to_subscriber_latency') return 'Subscriber notification';
        const prefix = row.target ? row.target.id + '/' : '';
        const nameWithoutTarget = prefix && workload.startsWith(prefix) ? workload.slice(prefix.length) : workload;
        return row.description || nameWithoutTarget.replaceAll('_', ' ').replaceAll('/', ' · ');
    }
    function renderNavigation() {
        const nav = get('perf-workload-nav');
        nav.replaceChildren();
        const rows = workloadRows();
        const targets = rows.filter(row => row.targetOnly).length;
        get('perf-workload-count').textContent = `${rows.length - targets} workload${rows.length - targets === 1 ? '' : 's'}` + (targets ? ` · ${targets} target${targets === 1 ? '' : 's'}` : '');
        for (const [label, families] of [['Suggested', model.suggestedFamilies(rows)], ['Full catalog', [{ id: 'all', label: 'All benchmarks' }]]]) {
            const section = element('section', undefined, nav);
            section.className = 'benchmark-group';
            element('h3', label, section);
            for (const family of families) {
                const button = element('button', family.label, section);
                button.type = 'button';
                button.dataset.family = family.id;
                button.addEventListener('click', () => {
                    controls.family.value = family.id;
                    controls.family.dispatchEvent(new Event('change', { bubbles: true }));
                });
            }
        }
    }
    function renderCoverage() {
        const entries = history.coverage || [];
        get('perf-coverage').hidden = !entries.length;
        const counts = new Map();
        for (const entry of entries) counts.set(entry.status, (counts.get(entry.status) || 0) + 1);
        get('perf-coverage-summary').textContent = `${entries.length} source/collection entries · ${[...counts].map(([status, count]) => `${count} ${status}`).join(' · ')}. This inventory includes all collection sources, independently of the chart filters.`;
        const list = get('perf-coverage').querySelector('ul');
        list.replaceChildren();
        for (const entry of entries) {
            const item = element('li', `${entry.source.sha ? entry.source.sha.slice(0, 8) : entry.source.label} · ${entry.status}${entry.reason ? ' — ' + entry.reason : ''} · `, list);
            entry.markers.forEach((marker, i) => { if (i) item.append(' · '); link(item, marker.label, marker.url); });
        }
    }
    function selectRun(point, userSelected = true) {
        if (userSelected) interacted = true;
        const page = Math.floor(runs.indexOf(point) / pageSize);
        if (zoomed && Math.floor(runs.indexOf(current) / pageSize) !== page) drawChart(page);
        current = point;
        window.PerformancePlot.highlight(point);
        const { run, measurement: m } = point;
        const value = number(m.median / unit.divisor) + ' ' + unit.label;
        const interval = m.unit === 'reads' ? 'Exact count' :
            number(m.confidence_level * 100) + '% interval ' + number(m.lower / unit.divisor) + '–' + number(m.upper / unit.divisor) + ' ' + unit.label;
        get('perf-selected').textContent = point.revision.label + ' · ' + value + ' · ' + point.processor;
        get('perf-summary').textContent = interval + ' · ' + (model.sourceDate(run)?.slice(0, 10) || 'Undated') + ' · ' + run.source.sha.slice(0, 8)
            + (point.revision.type === 'other' ? ' · No release identified' : '');
        const match = get('perf-match');
        const matches = runs.filter(p => p.series === point.series).length;
        match.hidden = !matched && matches === runs.length;
        match.textContent = matched ? 'Show all setups' : (matches === 1 ? 'Isolate this run' : 'Match this setup (' + matches + ')');
        match.onclick = () => {
            matched = matched ? null : point.series;
            interacted = true;
            update('match');
        };
        showProvenance(point);
        showPage(page);
    }

    function showProvenance(point) {
        const { run, measurement: m } = point;
        const detail = get('perf-provenance');
        detail.replaceChildren();
        const metadata = element('dl', undefined, detail);
        const rows = [
            ['Environment', model.environmentLabel(run)],
            ['Workload', m.workload],
            ['Run', run.id],
            ['Samples', m.samples || 'Not recorded'],
            ['Source date', (model.sourceDate(run) || 'Not recorded') + (run.source.patch_sha256 ? ' · study date (uncommitted patch)' : '')],
            ['Source', run.source.sha + (run.source.patch_sha256 ? ` + patch ${run.source.patch_sha256}` : '')],
            ['Harness', `${run.harness.id} · SHA-256 ${run.harness.sha256}`],
            ['Compiler', `${run.compiler.version}${run.compiler.target ? ` · ${run.compiler.target}` : ''} · profile ${run.profile}`],
            ['Runner', `${run.runner.label} · ${run.runner.os || 'OS not recorded'} · ${run.runner.hardware || run.runner.id}`],
            ['Lockfile', run.lockfile_sha256 || 'Not recorded'],
            ['Settings', JSON.stringify(m.unit === 'reads' ? m.parameters : { ...run.parameters, ...m.parameters })],
            ['Measured', run.recorded_at],
            ['Collection', run.kind],
            ['Series', m.series]
        ];
        if (run.source.merged_tree_equivalent) rows.push(['Merged equivalent', `${run.source.merged_tree_equivalent.sha} · identical source tree; measured SHA remains ${run.source.sha.slice(0, 8)}`]);
        if (m.original_workload) rows.push(['Raw workload', m.original_workload]);
        for (const [name, value] of rows) { element('dt', name, metadata); element('dd', value, metadata); }
        const links = element('p', undefined, detail);
        const targets = [['Source', `https://github.com/ankurah/ankurah/commit/${run.source.sha}`], ['Raw measurements', run.raw_url], ['Harness source', run.harness.source_url], ['Source patch', run.source.patch_url], ['CI run', run.run_url]];
        if (run.source.merged_tree_equivalent) targets.push(['Merged equivalent', run.source.merged_tree_equivalent.url]);
        for (const [label, url] of targets.filter(([, url]) => url)) { if (links.childNodes.length) links.append(' · '); link(links, label, url); }
        if (run.markers.length) {
            const markers = element(run.markers.length > 3 ? 'details' : 'p', undefined, detail);
            if (run.markers.length > 3) element('summary', run.markers.length + ' source markers', markers);
            else markers.append('Markers: ');
            run.markers.forEach((marker, i) => { if (i) markers.append(' · '); link(markers, marker.label, marker.url); });
        }
    }
    function showPage(index) {
        const start = index * pageSize;
        const end = Math.min(start + pageSize, runs.length);
        const body = get('perf-table').querySelector('tbody');
        get('perf-range').textContent = (start + 1) + '–' + end + ' of ' + runs.length;
        get('perf-newer').disabled = start === 0;
        get('perf-older').disabled = end === runs.length;
        for (const id of ['perf-newer', 'perf-older']) get(id).hidden = runs.length <= pageSize;
        get('perf-newer').onclick = () => selectRun(runs[start - pageSize]);
        get('perf-older').onclick = () => selectRun(runs[end]);
        const focusIndex = body.contains(document.activeElement) ? document.activeElement.closest('tr').sectionRowIndex : -1;
        body.replaceChildren();
        for (const point of runs.slice(start, end)) {
            const { run, measurement: m } = point;
            const row = element('tr', undefined, body);
            row.setAttribute('aria-current', String(point === current));
            const source = element('td', undefined, row);
            const button = element('button', point.revision.label, source);
            button.setAttribute('aria-label', 'Inspect ' + point.revision.label + ' on ' + point.processor + ' measured ' + run.recorded_at);
            button.setAttribute('aria-pressed', String(point === current));
            row.onclick = () => selectRun(point);
            element('td', model.sourceDate(run)?.slice(0, 10) || 'Undated', row);
            element('td', point.processor, row);
            element('td', number(m.median / unit.divisor), row);
            element('td', run.recorded_at.slice(0, 10), row);
        }
        if (focusIndex >= 0) body.rows[focusIndex]?.querySelector('button').focus({ preventScroll: true });
    }

    async function load(url) {
        const response = await fetch(url, { signal: AbortSignal.timeout(30000), cache: 'no-cache' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return model.validateHistory(await response.json());
    }

    function show(histories) {
        history = model.mergeHistories(histories);
        versions = model.releaseVersions(history);
        renderNavigation();
        renderCoverage();
        renderAttempts();
        root.querySelector('.perf-controls').hidden = false;
        update();
    }

    async function start() {
        const status = get('performance-status');
        const retry = get('perf-retry');
        const remote = load(root.dataset.remote).then(value => ({ value }), error => ({ error }));
        retry.hidden = true;
        status.textContent = 'Checking live benchmark history…';
        const bundled = await Promise.allSettled([root.dataset.local, root.dataset.backfill, root.dataset.releases].map(load));
        const snapshots = bundled.filter(r => r.status === 'fulfilled').map(r => r.value);
        if (snapshots.length && !history) show(snapshots);
        const result = await remote;
        if (result.value) {
            show([...snapshots, result.value]);
            const latest = result.value.runs.map(run => new Date(run.recorded_at).toISOString().slice(0, 10)).sort().at(-1);
            status.textContent = latest ? 'Live history · Last measured ' + latest : 'Live history has no recorded runs.';
        } else {
            const error = result.error;
            const reason = error.name === 'TimeoutError' ? 'request timed out' : error.message;
            status.textContent = 'Live history unavailable (' + reason + '). ' + (snapshots.length ? 'Showing saved measurements only.' : 'No saved measurements available.');
        }
        if (snapshots.length < bundled.length) status.textContent += ' Some saved files could not be loaded.';
        retry.hidden = !result.error && snapshots.length === bundled.length;
    }

    for (const [key, control] of Object.entries(controls)) control.addEventListener('change', () => {
        interacted = true;
        update(key);
    });
    function refresh() {
        start().catch(error => {
            get('performance-status').textContent = 'Unable to combine benchmark history. ' + error.message;
            get('perf-retry').hidden = false;
        });
    }
    get('perf-retry').onclick = refresh;
    refresh();
})();
