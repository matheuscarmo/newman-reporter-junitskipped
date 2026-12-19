'use strict';

/**
 * newman-reporter-junitskipped
 *
 * A Newman reporter that writes JUnit XML in which every test is explicitly
 * PASSED, FAILED or SKIPPED.
 *
 * The built-in `junit` reporter:
 *   - writes `pm.test.skip(...)` assertions as passing test cases, and
 *   - leaves out requests skipped with `pm.execution.skipRequest()`.
 *
 * This reporter builds the XML from Newman's run events instead, so skipped work
 * is reported as <skipped/> and stays visible in CI dashboards and test evidence.
 *
 * Usage:
 *   newman run collection.json -r cli,junitskipped --reporter-junitskipped-export results.xml
 */

const fs = require('fs');
const path = require('path');
const { buildJunitXml, countByStatus } = require('./lib/junit-xml');

const SKIPPED_REQUEST_TEST_NAME = 'Request skipped by pm.execution.skipRequest()';

function buildFolderPath (item) {
    const folderNames = [];
    let parent = item && typeof item.parent === 'function' ? item.parent() : null;

    // The top-level parent is the collection itself (it has no parent), so it is not added.
    while (parent && typeof parent.parent === 'function' && parent.parent()) {
        if (parent.name) {
            folderNames.unshift(parent.name);
        }
        parent = parent.parent();
    }

    return folderNames.join(' / ');
}

function executionKey (cursor, item) {
    const iteration = cursor && typeof cursor.iteration === 'number' ? cursor.iteration : 0;

    return `${iteration}:${item && item.id}`;
}

function JunitSkippedReporter (newman, reporterOptions, collectionRunOptions) {
    const options = reporterOptions || {};
    const executions = new Map();
    const runStartedAt = new Date();

    function getExecution (cursor, item) {
        const key = executionKey(cursor, item);

        if (!executions.has(key)) {
            executions.set(key, {
                name: item.name,
                folderPath: buildFolderPath(item),
                iteration: cursor && typeof cursor.iteration === 'number' ? cursor.iteration : 0,
                timestamp: new Date().toISOString(),
                timeMs: 0,
                requestSent: false,
                testCases: []
            });
        }

        return executions.get(key);
    }

    newman.on('beforeItem', function (err, event) {
        getExecution(event.cursor, event.item);
    });

    newman.on('assertion', function (assertionError, event) {
        const execution = getExecution(event.cursor, event.item);
        let status = 'passed';

        if (event.skipped) {
            status = 'skipped';
        }
        else if (assertionError) {
            status = 'failed';
        }

        execution.testCases.push({
            name: event.assertion,
            status,
            failureType: assertionError ? (assertionError.name || 'AssertionError') : undefined,
            message: assertionError ? assertionError.message : '',
            details: assertionError ? assertionError.stack : ''
        });
    });

    newman.on('request', function (requestError, event) {
        const execution = getExecution(event.cursor, event.item);

        execution.requestSent = true;

        if (event.response && typeof event.response.responseTime === 'number') {
            execution.timeMs += event.response.responseTime;
        }

        if (requestError) {
            execution.testCases.push({
                name: 'Request error',
                status: 'error',
                failureType: requestError.code || requestError.name || 'RequestError',
                message: requestError.message,
                details: requestError.stack || requestError.message
            });
        }
    });

    newman.on('script', function (scriptError, event) {
        if (!scriptError) { return; }

        const execution = getExecution(event.cursor, event.item);
        const listen = event.event && event.event.listen;

        execution.testCases.push({
            name: `Script error (${listen || 'script'})`,
            status: 'error',
            failureType: scriptError.type || scriptError.name || 'ScriptError',
            message: scriptError.message,
            details: scriptError.stack || scriptError.message
        });
    });

    newman.on('item', function (err, event) {
        const execution = getExecution(event.cursor, event.item);
        const hasStatus = (status) => {
            return execution.testCases.some((testCase) => { return testCase.status === status; });
        };

        // The request was never sent and nothing went wrong before it: the pre-request script
        // called pm.execution.skipRequest(). If the script did not also record a pm.test.skip(...),
        // add a skipped test case so the request does not disappear from the report.
        // (When a pre-request script error stops the run, an error test case is already recorded.)
        if (!execution.requestSent && !hasStatus('skipped') && !hasStatus('error')) {
            execution.testCases.push({
                name: SKIPPED_REQUEST_TEST_NAME,
                status: 'skipped',
                message: SKIPPED_REQUEST_TEST_NAME
            });
        }
    });

    newman.on('beforeDone', function () {
        const suites = Array.from(executions.values());
        const multipleIterations = suites.some((suite) => { return suite.iteration > 0; });
        const collection = collectionRunOptions && collectionRunOptions.collection;
        const xml = buildJunitXml({
            name: collection && collection.name,
            timestamp: runStartedAt.toISOString(),
            timeMs: Date.now() - runStartedAt.getTime(),
            suites: suites.map((suite) => {
                return Object.assign({}, suite, {
                    name: multipleIterations ? `${suite.name} (iteration ${suite.iteration + 1})` : suite.name
                });
            })
        });

        const exportPath = options.export || path.join('newman', `junitskipped-${Date.now()}.xml`);
        const allTestCases = suites.reduce((all, suite) => { return all.concat(suite.testCases); }, []);

        fs.mkdirSync(path.dirname(path.resolve(exportPath)), { recursive: true });
        fs.writeFileSync(exportPath, xml, 'utf8');

        if (!options.silent) {
            console.log(`[junitskipped] JUnit XML written to ${exportPath} ` +
                `(passed=${countByStatus(allTestCases, 'passed')}, failed=${countByStatus(allTestCases, 'failed')}, ` +
                `skipped=${countByStatus(allTestCases, 'skipped')}, errors=${countByStatus(allTestCases, 'error')})`);
        }
    });
}

module.exports = JunitSkippedReporter;
module.exports.buildFolderPath = buildFolderPath;
module.exports.SKIPPED_REQUEST_TEST_NAME = SKIPPED_REQUEST_TEST_NAME;
