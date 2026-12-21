/* The chart and the run list share the same ordered point objects. */
(function () {
    'use strict';
    const model = window.PerformanceModel;
    const svg = document.getElementById('perf-chart');
    const tooltip = document.getElementById('perf-tooltip');
    const colors = ['#2563eb', '#b45309', '#7c3aed', '#047857', '#be185d', '#087e8b', '#a54616', '#54697b'];
    const number = value => new Intl.NumberFormat('en', { maximumSignificantDigits: 4 }).format(value);
    let plot, selected;

    function shape(tag, attrs, text, parent = svg) {
        const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
        if (text !== undefined) node.textContent = text;
        parent.append(node);
        return node;
    }

    function drawScale(width, maximum, unit) {
        const rough = (maximum || 1) / 4;
        const magnitude = 10 ** Math.floor(Math.log10(rough));
        const step = Math.max(unit.label === 'event reads' ? 1 : 0,
            [1, 2, 2.5, 5, 10].find(value => value * magnitude >= rough) * magnitude);
        const ticks = Math.ceil((maximum || 1) / step);
        const y = value => 218 - value / (ticks * step) * 196;
        for (let i = 0; i <= ticks; i++) {
            const height = y(step * i);
            shape('line', { x1: 48, x2: width - 12, y1: height, y2: height, class: 'perf-grid' });
            shape('text', { x: 42, y: height + 4, 'text-anchor': 'end' }, number(step * i / unit.divisor));
        }
        return y;
    }

    function drawLabels(positions, width) {
        const labels = new Map();
        for (const { point, x } of positions) {
            const key = model.sourceKey(point.run);
            if (!labels.has(key)) labels.set(key, { point, first: x });
            labels.get(key).last = x;
        }
        // Keep the newest label and prefer versions to PR numbers in crowded views.
        const ordered = [...labels.values()].reverse();
        if (ordered.length <= 8) {
            for (const [i, label] of ordered.entries()) {
                if (i === 0) continue;
                const x = (label.last + ordered[i - 1].first) / 2;
                shape('line', { x1: x, x2: x, y1: 22, y2: 218, class: 'perf-grid', 'stroke-dasharray': '3 5' });
            }
        }
        const priority = item => item.point.revision.type === 'release' ? 0 : 1;
        const used = [];
        const [last, ...rest] = ordered;
        for (const { point, first, last: end } of [last, ...rest.sort((a, b) => priority(a) - priority(b))]) {
            const x = Math.max(52, Math.min((first + end) / 2, width - 42));
            if (used.some(value => Math.abs(value - x) < 94)) continue;
            used.push(x);
            const label = point.revision.label;
            shape('text', { x, y: 244, 'text-anchor': 'middle', 'font-weight': '600' }, label.length > 12 ? label.slice(0, 11) + '…' : label);
            shape('text', { x, y: 262, 'text-anchor': 'middle' }, model.sourceDate(point.run)?.slice(0, 10) || 'Undated');
        }
    }

    function drawLines(positions, palette) {
        const lines = new Map();
        for (const { point, x, y } of positions) {
            if (!lines.has(point.series)) lines.set(point.series, new Map());
            const line = lines.get(point.series);
            const key = model.sourceKey(point.run);
            if (!line.has(key)) line.set(key, { x, y, processor: point.processor });
        }
        for (const line of lines.values()) {
            if (line.size < 2) continue;
            const values = [...line.values()];
            shape('polyline', {
                points: values.map(p => p.x + ',' + p.y).join(' '),
                class: 'perf-line', stroke: palette.get(values[0].processor)
            });
        }
    }

    function draw() {
        const width = svg.clientWidth;
        if (!plot || !width || width === plot.width) return;
        const { points, unit, palette } = plot;
        plot.width = width;
        tooltip.hidden = true;
        const hadFocus = svg.contains(document.activeElement);
        svg.setAttribute('viewBox', '0 0 ' + width + ' 276');
        svg.replaceChildren();
        shape('title', { id: 'perf-svg-title' }, document.getElementById('perf-chart-title').textContent);
        shape('desc', { id: 'perf-svg-description' }, points.length + ' runs in ' + unit.label + '. Use left and right arrows to inspect each run. Values also appear in the table.');
        const maximum = Math.max(...points.map(p => p.measurement.upper ?? p.measurement.median));
        const y = drawScale(width, maximum, unit);
        const spacing = (width - 84) / Math.max(points.length - 1, 1);
        // One slot per run keeps repeated measurements individually addressable.
        plot.positions = points.map((point, i) => ({
            point, x: points.length === 1 ? (width + 36) / 2 : 60 + i * spacing,
            y: y(point.measurement.median)
        }));
        drawLabels(plot.positions, width);
        drawLines(plot.positions, palette);
        for (const { point, x } of plot.positions) {
            const m = point.measurement;
            if (m.unit !== 'ns') continue;
            const attrs = { class: 'perf-interval', stroke: palette.get(point.processor) };
            shape('line', { ...attrs, x1: x, x2: x, y1: y(m.lower), y2: y(m.upper) });
            if (spacing > 10) for (const value of [m.lower, m.upper]) {
                shape('line', { ...attrs, x1: x - 3, x2: x + 3, y1: y(value), y2: y(value) });
            }
        }
        for (const position of plot.positions) {
            const { point, x, y } = position;
            const label = [point.revision.label, point.processor, number(point.measurement.median / unit.divisor) + ' ' + unit.label, point.run.recorded_at].join(' · ');
            const node = shape('g', {
                class: 'perf-point', role: 'button', tabindex: -1, 'aria-pressed': 'false',
                'aria-label': label, transform: 'translate(' + x + ' ' + y + ')'
            });
            position.node = node;
            node.onfocus = () => preview(position);
            node.onblur = () => preview();
            shape('circle', { r: 15, fill: 'transparent' }, undefined, node);
            shape('circle', { r: 7, class: 'perf-ring' }, undefined, node);
            const fill = palette.get(point.processor);
            if (point.revision.type === 'release') shape('path', { d: 'M0 -4 L4 0 L0 4 L-4 0 Z', fill }, undefined, node);
            else shape('circle', { r: spacing < 5 ? 1.8 : 2.8, fill }, undefined, node);
            node.onkeydown = event => {
                const index = points.indexOf(point);
                const commands = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: points.length - 1, Enter: index, ' ': index };
                if (!Object.hasOwn(commands, event.key)) return;
                event.preventDefault();
                const target = plot.positions[commands[event.key]];
                if (target) {
                    plot.select(target.point);
                    target.node.focus({ preventScroll: true });
                }
            };
            node.onclick = event => { if (event.detail === 0) plot.select(point); };
        }
        highlight(selected);
        if (hadFocus) plot.positions.find(p => p.point === selected)?.node.focus({ preventScroll: true });
    }

    // Overlapping transparent hit areas must resolve to the closest point,
    // even when another SVG element is later in paint order.
    function nearest(event) {
        const bounds = svg.getBoundingClientRect();
        const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
        let target, distance = 16;
        for (const item of plot.positions) {
            const next = Math.hypot(item.x - x, item.y - y);
            if (next < distance) { target = item; distance = next; }
        }
        return target;
    }
    function preview(target) {
        tooltip.hidden = !target;
        if (!target) return;
        const { point, x, y } = target;
        const { unit } = plot;
        const value = number(point.measurement.median / unit.divisor) + ' ' + unit.label;
        tooltip.textContent = [point.revision.label, value, point.processor].join(' · ');
        const left = Math.min(x - tooltip.offsetWidth / 2, plot.width - tooltip.offsetWidth);
        tooltip.style.left = Math.max(left, 0) + 'px';
        tooltip.style.top = (y < tooltip.offsetHeight + 12 ? y + 12 : y - tooltip.offsetHeight - 12) + 'px';
    }

    svg.onpointermove = event => preview(nearest(event));
    svg.onpointerleave = () => preview();
    svg.onclick = event => {
        if (event.detail === 0) return;
        const target = nearest(event);
        if (target) {
            preview(target);
            plot.select(target.point);
            target.node.focus({ preventScroll: true });
        }
    };

    function highlight(point) {
        selected = point;
        for (const { point: item, node } of plot.positions) {
            node.setAttribute('tabindex', item === point ? '0' : '-1');
            node.setAttribute('aria-pressed', String(item === point));
        }
    }

    function render(points, unit, select) {
        const processors = [...new Set(points.map(p => p.processor))].sort();
        const palette = new Map(processors.map((cpu, i) => [cpu, colors[i % colors.length]]));
        const legend = document.getElementById('perf-series-legend');
        legend.replaceChildren();
        for (const [cpu, color] of palette) {
            const entry = document.createElement('li');
            entry.style.setProperty('--series-color', color);
            entry.textContent = cpu;
            legend.append(entry);
        }
        plot = { points, unit, select, palette, positions: [] };
        selected = undefined;
        draw();
    }
    new ResizeObserver(draw).observe(svg);
    window.PerformancePlot = { render, highlight };
})();
