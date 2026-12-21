const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const model = require('../performance/model.js');
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, '../performance/history.json')));
const copy = value => JSON.parse(JSON.stringify(value));

// Synthetic test-only records: never loaded by the published page.
function fixture(id = 'fixture-1') {
    const run = copy(seed.runs[0]);
    run.id = id;
    run.measurements = [run.measurements[0]];
    return { schema_version: 1, runs: [run], attempts: [] };
}

test('checked-in evidence has eight actual runs and exact raw medians/intervals', () => {
    model.validateHistory(seed);
    assert.equal(seed.runs.length, 8);
    for (const run of seed.runs) {
        const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../performance', run.raw_url)));
        assert.match(run.harness.sha256, /^[a-f0-9]{64}$/);
        assert.ok(fs.existsSync(path.join(__dirname, '../performance', run.harness.source_url)));
        for (const m of run.measurements) {
            if (m.unit === 'reads') continue;
            const original = raw.measurements[m.original_workload || m.workload];
            assert.equal(m.median, original.estimates.median.point_estimate);
            assert.equal(m.lower, original.estimates.median.confidence_interval.lower_bound);
            assert.equal(m.upper, original.estimates.median.confidence_interval.upper_bound);
            assert.equal(m.samples, original.sample.times.length);
        }
    }
});

test('republication is idempotent; repeat attempts remain; markers are merged', () => {
    const first = fixture(), tagged = copy(first), repeat = fixture('fixture-repeat');
    tagged.runs[0].markers.push({ kind: 'release', label: 'TEST release', url: 'https://example.com/test' });
    const merged = model.mergeHistories([first, tagged, repeat]);
    assert.equal(merged.runs.length, 2);
    assert.equal(merged.runs[0].markers.length, 2);
    assert.equal(model.mergeHistories([merged, merged]).runs.length, 2);
});

test('different values cannot reuse an immutable run ID', () => {
    const a = fixture(), b = copy(a);
    b.runs[0].measurements[0].median += 1;
    assert.throws(() => model.mergeHistories([a, b]), /Conflicting/);
});

test('environment, recorded settings and explicit semantics separate lines', () => {
    const a = fixture().runs[0];
    for (const change of [
        r => r.runner.id = 'other', r => r.runner.hardware = 'Other CPU', r => r.runner.os = 'Other OS',
        r => r.compiler.target = 'other-architecture', r => r.compiler.version = 'other', r => r.profile = 'other',
        r => r.parameters.network_latency_ms = 100, r => r.measurements[0].parameters.network_latency_ms = 100,
        r => r.measurements[0].series = 'new-semantics'
    ]) {
        const b = copy(a); change(b);
        assert.notEqual(model.seriesKey(a, a.measurements[0]), model.seriesKey(b, b.measurements[0]));
    }
    const layer = seed.runs.flatMap(run => run.measurements.filter(m => m.workload.startsWith('layers/')).map(m => ({ run, m })));
    assert.ok(layer.some(p => p.m.workload.includes('drain')));
    assert.ok(layer.some(p => p.m.workload.includes('prepare') && p.m.original_workload.includes('drain')));
    assert.equal(new Set(layer.filter(p => p.m.workload.includes('prepare')).map(p => p.run.source.patch_sha256)).size, 1);
});

test('all environments are visible by default, with compatible runs grouped independently of collection source', () => {
    const local = fixture('local').runs[0];
    local.measurements[0].parameters.network_latency_ms = 0;
    const ci = copy(local); ci.id = 'ci'; ci.kind = 'hosted'; ci.source.sha = 'b'.repeat(40);
    const otherCPU = copy(local); otherCPU.id = 'other-cpu'; otherCPU.kind = 'stable';
    otherCPU.runner.id = 'other-machine'; otherCPU.runner.hardware = 'AMD EPYC';
    const latency = copy(local); latency.id = 'latency'; latency.measurements[0].parameters.network_latency_ms = 100;
    const history = model.validateHistory({ schema_version: 1, runs: [local, ci, otherCPU, latency] });
    const selection = { workload: local.measurements[0].workload, unit: 'ns' };
    const all = model.points(history, selection);
    assert.deepEqual(all.map(p => p.run.id), ['local', 'ci', 'other-cpu', 'latency']);
    assert.deepEqual([...model.groupSeries(all).values()].map(group => group.map(p => p.run.id)), [['local', 'ci'], ['other-cpu'], ['latency']]);
    assert.deepEqual(model.points(history, { ...selection, environment: model.environmentKey(local) }).map(p => p.run.id), ['local', 'ci', 'latency']);
    assert.deepEqual(model.points(history, { ...selection, series: all[0].series }).map(p => p.run.id), ['local', 'ci']);
    assert.match(model.environmentLabel(otherCPU), /AMD EPYC/);
});

test('missing source dates do not hide measurements or pretend their measurement date is a source date', () => {
    const dated = fixture('dated').runs[0], undated = fixture('undated').runs[0];
    undated.source.sha = 'b'.repeat(40); delete undated.source.committed_at;
    const history = model.validateHistory({ schema_version: 1, runs: [undated, dated] });
    const points = model.points(history, { workload: dated.measurements[0].workload, unit: 'ns' });
    assert.deepEqual(model.orderPoints(points).map(p => p.run.id), ['dated', 'undated']);
    assert.equal(model.sourceDate(undated), undefined);
});

test('historical source date sorts backfills independently of measurement date', () => {
    const a = fixture('old').runs[0], b = fixture('new').runs[0];
    a.recorded_at = '2030-01-01'; a.source.committed_at = '2025-01-01';
    b.recorded_at = '2026-01-01'; b.source.committed_at = '2026-01-01'; b.source.sha = 'b'.repeat(40);
    const sorted = model.orderPoints([b, a].map(run => ({ run, measurement: run.measurements[0] })));
    assert.equal(sorted[0].run.id, 'old');
    assert.equal(model.sourceDate(a), '2025-01-01');
});

test('invalid intervals, nonfinite medians, duplicate workloads and schema drift fail closed', () => {
    for (const change of [h => h.schema_version = 2, h => h.runs[0].measurements[0].median = Infinity, h => h.runs[0].measurements[0].lower = -1, h => h.runs[0].measurements.push(h.runs[0].measurements[0])]) {
        const h = fixture(); change(h); assert.throws(() => model.validateHistory(h));
    }
});

test('units scale from nanoseconds; read counts never acquire time units', () => {
    assert.deepEqual(model.displayUnit('ns', 125000), { label: 'µs', divisor: 1000 });
    assert.deepEqual(model.displayUnit('ns', 12500000), { label: 'ms', divisor: 1000000 });
    assert.deepEqual(model.displayUnit('reads', 12500000), { label: 'event reads', divisor: 1 });
});

test('untrusted data cannot create script or cross-origin http links', () => {
    assert.equal(model.safeURL('javascript:alert(1)', 'https://ankurah.org/performance/'), null);
    assert.equal(model.safeURL('data:text/html,x', 'https://ankurah.org/performance/'), null);
    assert.equal(model.safeURL('http://evil.example/x', 'https://ankurah.org/performance/'), null);
    assert.equal(model.safeURL('history.json', 'https://ankurah.org/performance/'), 'https://ankurah.org/performance/history.json');
});

test('empty histories and explicit unmeasured coverage are accepted without fabricated points', () => {
    const h = { schema_version: 1, runs: [], attempts: [], coverage: [{source: {sha: 'a'.repeat(40)}, markers: [], status: 'unsupported', reason: 'Old API'}] };
    const merged = model.mergeHistories([h]);
    assert.equal(merged.runs.length, 0);
    assert.equal(merged.coverage[0].status, 'unsupported');
});


test('separate unmapped Cargo publications and evidence classes remain visible', () => {
    const entries = [
        { source: { sha: null, label: 'ankurah@0.1.0' }, kind: 'hosted', markers: [], status: 'unsupported' },
        { source: { sha: null, label: 'ankurah@0.2.0' }, kind: 'hosted', markers: [], status: 'unsupported' },
        { source: { sha: null, label: 'ankurah@0.1.0' }, kind: 'stable', markers: [], status: 'unsupported' },
    ];
    const h = { schema_version: 1, runs: [], coverage: entries };
    assert.equal(model.mergeHistories([h, h]).coverage.length, 3);
});

test('source dates are ordered by instant across timezone offsets', () => {
    const a = fixture('later').runs[0], b = fixture('earlier').runs[0];
    a.source.committed_at = '2026-10-07T23:00:00-07:00';
    b.source.committed_at = '2026-10-08T01:00:00+00:00'; b.source.sha = 'b'.repeat(40);
    const sorted = model.orderPoints([a, b].map(run => ({ run, measurement: run.measurements[0] })));
    assert.equal(sorted[0].run.id, 'earlier');
});

// Local backfill is a real snapshot; failed setup attempts never become points.
test('backfill snapshot retains local provenance and exact raw Criterion medians', () => {
    const history = JSON.parse(fs.readFileSync(path.join(__dirname, '../performance/backfill/history.json')));
    model.validateHistory(history);
    for (const run of history.runs) {
        assert.equal(run.kind, 'local');
        assert.ok(run.source.committed_at);
        assert.match(run.raw_url, /^backfill\/runs\/[A-Za-z0-9_-]+\/raw.json$/);
        const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../performance', run.raw_url)));
        assert.ok(fs.existsSync(path.join(__dirname, '../performance', run.harness.source_url)));
        for (const m of run.measurements) {
            const original = raw[m.workload];
            assert.equal(m.median, original.estimates.median.point_estimate);
            assert.equal(m.lower, original.estimates.median.confidence_interval.lower_bound);
            assert.equal(m.upper, original.estimates.median.confidence_interval.upper_bound);
            assert.equal(m.samples, original.sample.times.length);
        }
    }
    for (const attempt of history.attempts || []) assert.ok(!attempt.measurements);
});

function catalog(workloads = [], status = 'registered') {
    return { schema_version: 1, runs: [], benchmarks: [{ id: 'future-package/new-target', package: 'future-package', target: 'new-target', status, workloads }] };
}

test('a newly registered Cargo target is navigable before enumeration or samples', () => {
    const history = model.mergeHistories([catalog()]);
    const rows = model.benchmarkRows(history);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, 'target:future-package/new-target');
    assert.equal(rows[0].targetOnly, true);
    assert.equal(history.runs.length, 0);
});

test('unknown catalog workloads appear without samples and their first sample fills the same row', () => {
    const workload = 'future-package/new-target/a-new-operation/2048';
    const registered = catalog([{ id: workload, unit: 'ns' }], 'discovered');
    const before = model.mergeHistories([registered]);
    assert.equal(model.benchmarkRows(before)[0].id, workload);
    assert.equal(model.points(before, { workload, unit: 'ns' }).length, 0);
    const measured = fixture(); measured.runs[0].measurements[0].workload = workload;
    const after = model.mergeHistories([before, measured]);
    assert.equal(model.benchmarkRows(after).length, 1);
    assert.equal(model.points(after, { workload, unit: 'ns' }).length, 1);
});

test('failed targets stay visible and an empty or renamed catalog never hides measured history', () => {
    const failed = catalog([], 'unsupported'); failed.benchmarks[0].reason = 'Requires a service';
    const history = model.mergeHistories([fixture(), failed, { schema_version: 1, runs: [], benchmarks: [] }]);
    assert.equal(model.benchmarkRows(history).length, 2);
    assert.equal(model.benchmarkRows(history).find(row => row.targetOnly).target.reason, 'Requires a service');
    assert.ok(model.benchmarkRows(history).some(row => row.id === fixture().runs[0].measurements[0].workload));
});

test('same named Criterion workloads in different package/target namespaces remain independent', () => {
    const a = catalog([{ id: 'future-package/new-target/repeated-name', unit: 'ns' }], 'discovered');
    const b = catalog([{ id: 'other-package/other-target/repeated-name', unit: 'ns' }], 'discovered');
    Object.assign(b.benchmarks[0], { id: 'other-package/other-target', package: 'other-package', target: 'other-target' });
    assert.equal(model.benchmarkRows(model.mergeHistories([a, b])).length, 2);
});

test('suggested families combine legacy and qualified size variants without hiding the full catalog', () => {
    const discovered = {
        schema_version: 1, runs: [], benchmarks: [{
            id: 'ankurah-tests/lane_perf', package: 'ankurah-tests', target: 'lane_perf', status: 'discovered',
            workloads: ['fresh_fetch_snapshot/100', 'fresh_fetch_snapshot/1000', 'fresh_fetch_snapshot/5000', 'bridge_catchup/5000', 'subscription_establishment/100']
                .map(name => ({ id: 'ankurah-tests/lane_perf/' + name, unit: 'ns' }))
        }]
    };
    const rows = model.benchmarkRows(model.mergeHistories([seed, discovered, catalog()]));
    const original = structuredClone(rows), families = model.suggestedFamilies(rows);
    assert.equal(families.length, 8);
    assert.equal(families[0].id, 'single_writer_commit');
    const bridge = families.find(family => family.id === 'bridge_catchup');
    assert.deepEqual(bridge.variants.map(row => row.id), ['bridge_catchup/100', 'bridge_catchup/1000', 'ankurah-tests/lane_perf/bridge_catchup/5000']);
    assert.equal(bridge.preferred, 'bridge_catchup/1000');
    const snapshot = families.find(family => family.id === 'fresh_fetch_snapshot');
    assert.equal(snapshot.variants.length, 3);
    assert.equal(snapshot.preferred, 'ankurah-tests/lane_perf/fresh_fetch_snapshot/100');
    assert.ok(rows.some(row => row.targetOnly));
    assert.ok(rows.some(row => row.id === 'layers/diamond_chain_drain/64'));
    assert.deepEqual(rows, original);
});

test('a future target with a familiar operation name stays independent in the full catalog', () => {
    const history = model.mergeHistories([catalog([{ id: 'future-package/new-target/bridge_catchup/1000', unit: 'ns' }], 'discovered')]);
    const rows = model.benchmarkRows(history);
    assert.equal(rows.length, 1);
    assert.equal(model.suggestedFamilies(rows).length, 0);
    assert.equal(model.points(history, { workload: rows[0].id, unit: 'ns' }).length, 0);
});

test('duplicate IDs cannot silently replace provenance, while object key ordering is immaterial', () => {
    const original = fixture(), changed = copy(original);
    changed.runs[0].runner.id = 'different-machine';
    assert.throws(() => model.mergeHistories([original, changed]), /Conflicting/);
    const reordered = copy(original);
    reordered.runs[0] = Object.fromEntries(Object.entries(reordered.runs[0]).reverse());
    assert.equal(model.mergeHistories([original, reordered]).runs.length, 1);
    const invalidDate = copy(original); invalidDate.runs[0].source.committed_at = 'unknown';
    assert.throws(() => model.validateHistory(invalidDate), /source date/);
});

test('root versions follow exact clean commits across runs and coverage, never dates or component tags', () => {
    const first = fixture().runs[0];
    const repeat = copy(first), patched = copy(first), nearby = copy(first);
    repeat.id = 'repeat';
    patched.id = 'patched';
    patched.source.patch_sha256 = 'a'.repeat(64);
    nearby.id = 'nearby';
    nearby.source.sha = 'b'.repeat(40);
    first.markers = [{ kind: 'pr', label: '#550' }, { kind: 'release', label: 'ankurah-core-v9.9.9' }];
    nearby.markers = [...first.markers];
    patched.markers = [{ kind: 'release', label: 'ankurah-v1.2.3' }];
    repeat.markers = [{ kind: 'release', label: 'ankurah-v0.10.0' }];
    const history = model.validateHistory({
        schema_version: 1, runs: [first, repeat, patched, nearby],
        coverage: [{ source: first.source, status: 'measured', markers: [{ kind: 'release', label: 'ankurah@0.10.0' }] }]
    });
    const versions = model.releaseVersions(history);
    assert.deepEqual(model.revision(first, versions), { type: 'release', label: 'v0.10.0' });
    assert.equal(model.revision(patched, versions).type, 'other');
    assert.deepEqual(model.revision(nearby, versions), { type: 'other', label: 'PR #550' });
    repeat.markers = [];
    assert.equal(model.revision(first, model.releaseVersions(history)).label, 'v0.10.0');
});

test('pre-release suffixes remain visible and never become final release records', () => {
    const history = fixture();
    const run = history.runs[0];
    run.markers = [{ kind: 'release', label: 'ankurah@0.10.0-rc.2' }];
    assert.deepEqual(model.revision(run, model.releaseVersions(history)), { type: 'prerelease', label: 'v0.10.0-rc.2' });
    run.markers = [{ kind: 'release', label: 'ankurah-websocket-server-v0.10.0' }];
    assert.equal(model.revision(run, model.releaseVersions(history)).type, 'other');
});

test('processor choices shorten labels without merging incompatible operating systems', () => {
    const a = fixture().runs[0];
    a.runner.hardware = 'AMD EPYC 9V74 80-Core Processor; 4 logical CPUs';
    const b = copy(a);
    b.runner.os = 'Other kernel';
    assert.equal(model.processor(a), 'AMD EPYC 9V74');
    assert.equal(model.processor(a), model.processor(b));
    assert.notEqual(model.seriesKey(a, a.measurements[0]), model.seriesKey(b, b.measurements[0]));
});

test('saved release measurements deduplicate against live records and retain exact 0.10.0 evidence', () => {
    const snapshot = JSON.parse(fs.readFileSync(path.join(__dirname, '../performance/releases.json')));
    const live = copy(snapshot);
    live.runs.forEach(run => { run.markers = run.markers.filter(marker => marker.kind !== 'release'); });
    const merged = model.mergeHistories([snapshot, live]);
    assert.equal(merged.runs.length, snapshot.runs.length);
    const versions = model.releaseVersions(merged);
    const releases = merged.runs.map(run => model.revision(run, versions).label);
    assert.deepEqual([...new Set(releases)].sort(), ['v0.10.0', 'v0.9.0', 'v0.9.1', 'v0.9.2', 'v0.9.3']);
    const latest = merged.runs.filter(run => model.revision(run, versions).label === 'v0.10.0');
    assert.equal(latest.length, 5);
    for (const run of latest) {
        assert.equal(run.source.sha, '70431349ee82ce93cd0a4040a6419381a33424ce');
        assert.equal(run.raw_url, 'https://raw.githubusercontent.com/ankurah/ankurah/benchmark-data/runs/' + run.id + '/raw.json');
        assert.ok(run.measurements.some(m => m.workload === 'single_writer_commit/durable_lww_overwrite'));
    }
});
