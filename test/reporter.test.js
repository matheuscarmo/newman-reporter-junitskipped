'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const JunitSkippedReporter = require('..');
const { escapeXml } = require('../lib/junit-xml');

const collection = { name: 'Demo collection', parent: () => { return undefined; } };
const ordersFolder = { name: 'Orders', parent: () => { return collection; } };
const v2Folder = { name: 'v2', parent: () => { return ordersFolder; } };

function makeItem (id, name, parent = ordersFolder) {
    return { id, name, parent: () => { return parent; } };
}

/**
 * Runs the reporter against a fake Newman emitter.
 * `steps` receives helpers that emit events the way Newman does.
 */
function runReporter (steps, { iterations = 1 } = {}) {
    const newman = new EventEmitter();
    const exportPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'junitskipped-')), 'out', 'results.xml');

    JunitSkippedReporter(newman, { export: exportPath, silent: true }, { collection, iterationCount: iterations });

    const helpers = {
        item (item, body, iteration = 0) {
            const cursor = { iteration, ref: `${iteration}-${item.id}` };

            newman.emit('beforeItem', null, { cursor, item });
            body({
                pass: (name) => { newman.emit('assertion', null, { cursor, item, assertion: name, skipped: false }); },
                fail: (name, message) => {
                    newman.emit('assertion', { name: 'AssertionError', message, stack: `AssertionError: ${message}` },
                        { cursor, item, assertion: name, skipped: false });
                },
                skip: (name) => { newman.emit('assertion', null, { cursor, item, assertion: name, skipped: true }); },
                request: (error, responseTime = 10) => {
                    newman.emit('request', error || null, { cursor, item, response: error ? undefined : { responseTime } });
                },
                scriptError: (listen, message) => {
                    newman.emit('script', { name: 'ReferenceError', message }, { cursor, item, event: { listen } });
                }
            });
            newman.emit('item', null, { cursor, item });
        }
    };

    steps(helpers);
    newman.emit('beforeDone', null, {});

    return fs.readFileSync(exportPath, 'utf8');
}

function count (xml, pattern) {
    return (xml.match(pattern) || []).length;
}

test('reports passed, failed and pm.test.skip assertions explicitly', () => {
    const xml = runReporter(({ item }) => {
        item(makeItem('1', 'Get order'), ({ request, pass, fail, skip }) => {
            request();
            pass('Status code is 200');
            fail('Body has id', 'expected undefined to exist');
            skip('Total matches ledger');
        });
    });

    assert.match(xml, /<testsuites name="Demo collection" tests="3" failures="1" errors="0" skipped="1"/);
    assert.match(xml, /<testcase name="Status code is 200" classname="Orders \/ Get order"\/>/);
    assert.match(xml, /<failure type="AssertionError" message="expected undefined to exist">/);
    assert.match(xml, /<testcase name="Total matches ledger"[^>]*>\s*<skipped message="Total matches ledger"\/>/);
});

test('adds a skipped test case for a request skipped with pm.execution.skipRequest() and no assertions', () => {
    const xml = runReporter(({ item }) => {
        item(makeItem('1', 'Daily report'), () => { /* pre-request called skipRequest: no request event */ });
    });

    assert.match(xml, /<testsuite name="Daily report" package="Orders" tests="1" failures="0" errors="0" skipped="1"/);
    assert.match(xml, new RegExp(`<skipped message="${escapeRegExp(JunitSkippedReporter.SKIPPED_REQUEST_TEST_NAME)}"`));
});

test('does not duplicate the skip when the pre-request already recorded pm.test.skip()', () => {
    const xml = runReporter(({ item }) => {
        item(makeItem('1', 'Refunds'), ({ skip }) => { skip('[SKIPPED][NOT DELIVERED] Refunds | flag off'); });
    });

    assert.equal(count(xml, /<skipped /g), 1);
    assert.doesNotMatch(xml, /pm\.execution\.skipRequest/);
});

test('reports request errors as <error> and does not treat them as skipped', () => {
    const error = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
    const xml = runReporter(({ item }) => {
        item(makeItem('1', 'Shipping quote'), ({ request }) => { request(error); });
    });

    assert.match(xml, /errors="1" skipped="0"/);
    assert.match(xml, /<error type="ECONNRESET" message="read ECONNRESET">/);
});

test('reports a pre-request script error that stopped the request as <error>, not skipped', () => {
    const xml = runReporter(({ item }) => {
        item(makeItem('1', 'Broken script'), ({ scriptError }) => { scriptError('prerequest', 'foo is not defined'); });
    });

    assert.match(xml, /<testcase name="Script error \(prerequest\)"/);
    assert.equal(count(xml, /<skipped /g), 0);
});

test('keeps every iteration as its own test suite', () => {
    const order = makeItem('1', 'Get order');
    const xml = runReporter(({ item }) => {
        item(order, ({ request, pass }) => { request(); pass('ok'); }, 0);
        item(order, ({ request, fail }) => { request(); fail('ok', 'boom'); }, 1);
    }, { iterations: 2 });

    assert.match(xml, /<testsuite name="Get order \(iteration 1\)"[^>]*failures="0"/);
    assert.match(xml, /<testsuite name="Get order \(iteration 2\)"[^>]*failures="1"/);
});

test('uses the full folder path as package and classname', () => {
    const xml = runReporter(({ item }) => {
        item(makeItem('1', 'Search', v2Folder), ({ request, pass }) => { request(null, 25); pass('ok'); });
    });

    assert.match(xml, /<testsuite name="Search" package="Orders \/ v2"[^>]*time="0\.025"/);
    assert.match(xml, /classname="Orders \/ v2 \/ Search"/);
});

test('escapes XML special characters and removes invalid control characters', () => {
    assert.equal(escapeXml('<a href="x">Tom & Jerry\'s</a>\u0007'), '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&apos;s&lt;/a&gt;');
    assert.equal(escapeXml(undefined), '');
});

function escapeRegExp (text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
