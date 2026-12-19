'use strict';

function escapeXml (text) {
    return String(text === undefined || text === null ? '' : text)
        // Characters that are not allowed in XML 1.0 at all
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function countByStatus (testCases, status) {
    return testCases.filter((testCase) => { return testCase.status === status; }).length;
}

function seconds (milliseconds) {
    return ((milliseconds || 0) / 1000).toFixed(3);
}

function counters (testCases) {
    return `tests="${testCases.length}" failures="${countByStatus(testCases, 'failed')}" ` +
        `errors="${countByStatus(testCases, 'error')}" skipped="${countByStatus(testCases, 'skipped')}"`;
}

function testCaseXml (testCase, className) {
    const opening = `    <testcase name="${escapeXml(testCase.name)}" classname="${escapeXml(className)}"`;

    switch (testCase.status) {
        case 'passed':
            return [`${opening}/>`];
        case 'skipped':
            return [`${opening}>`, `      <skipped message="${escapeXml(testCase.message || testCase.name)}"/>`, '    </testcase>'];
        case 'error':
        case 'failed': {
            const tag = testCase.status === 'error' ? 'error' : 'failure';

            return [
                `${opening}>`,
                `      <${tag} type="${escapeXml(testCase.failureType)}" message="${escapeXml(testCase.message)}">` +
                    `${escapeXml(testCase.details)}</${tag}>`,
                '    </testcase>'
            ];
        }
        default:
            throw new Error(`Unknown test case status: ${testCase.status}`);
    }
}

/**
 * @param {Object} run
 * @param {String} run.name - collection name
 * @param {String} run.timestamp - ISO date when the run started
 * @param {Number} run.timeMs - run duration
 * @param {Array} run.suites - one entry per executed request
 * @returns {String} JUnit XML document
 */
function buildJunitXml (run) {
    const allTestCases = run.suites.reduce((all, suite) => { return all.concat(suite.testCases); }, []);
    const lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<testsuites name="${escapeXml(run.name)}" ${counters(allTestCases)} ` +
            `time="${seconds(run.timeMs)}" timestamp="${escapeXml(run.timestamp)}">`
    ];

    run.suites.forEach((suite) => {
        const className = suite.folderPath ? `${suite.folderPath} / ${suite.name}` : suite.name;

        lines.push(`  <testsuite name="${escapeXml(suite.name)}" package="${escapeXml(suite.folderPath)}" ` +
            `${counters(suite.testCases)} time="${seconds(suite.timeMs)}" timestamp="${escapeXml(suite.timestamp)}">`);
        suite.testCases.forEach((testCase) => {
            lines.push(...testCaseXml(testCase, className));
        });
        lines.push('  </testsuite>');
    });

    lines.push('</testsuites>', '');

    return lines.join('\n');
}

module.exports = { buildJunitXml, escapeXml, countByStatus };
