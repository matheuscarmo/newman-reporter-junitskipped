'use strict';

/**
 * Runs the demo collection against WireMock and writes both JUnit files side by side:
 *   newman/builtin-junit.xml   <- Newman's built-in junit reporter
 *   newman/junitskipped.xml    <- this reporter
 *
 *   node scripts/demo.js            start WireMock (needs Java 11+), run the demo, stop WireMock
 *   node scripts/demo.js --docker   start WireMock in Docker instead (needs Docker running)
 *   node scripts/demo.js --no-mock  use a WireMock that is already running
 *   node scripts/demo.js --check    also verify the expected results (used by CI)
 *
 * Environment: WIREMOCK_PORT (default 8080)
 */

require('./link-self');

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const newman = require('newman');

const root = path.resolve(__dirname, '..');
const port = Number(process.env.WIREMOCK_PORT || 8080);
const baseUrl = `http://localhost:${port}`;
const outputDir = path.join(root, 'newman');
const args = new Set(process.argv.slice(2));

const EXPECTED = { tests: 17, failures: 2, errors: 1, skipped: 3 };
const EXPECTED_SKIPPED_REQUESTS = ['List refunds', 'Daily sales report'];

function startWireMock () {
    const wiremock = spawn(process.execPath, [
        require.resolve('wiremock/index.js'),
        '--port', String(port),
        '--root-dir', path.join(root, 'examples', 'wiremock'),
        '--disable-banner'
    ], { stdio: ['ignore', 'ignore', 'inherit'] });

    wiremock.on('error', (error) => {
        console.error(`Could not start WireMock: ${error.message}`);
        process.exit(1);
    });

    return wiremock;
}

const DOCKER_CONTAINER = 'newman-reporter-junitskipped-wiremock';

function startWireMockInDocker () {
    // Runs detached so the container can be stopped reliably on every OS (the first run also pulls the image).
    const result = spawnSync('docker', [
        'run', '--rm', '-d',
        '--name', DOCKER_CONTAINER,
        '-p', `${port}:8080`,
        '-v', `${path.join(root, 'examples', 'wiremock')}:/home/wiremock`,
        'wiremock/wiremock',
        '--disable-banner'
    ], { stdio: ['ignore', 'ignore', 'inherit'] });

    if (result.error || result.status !== 0) {
        throw new Error('Could not start WireMock in Docker' +
            (result.error ? `: ${result.error.message}` : ` (docker exited with code ${result.status})`) +
            '. Is Docker running?');
    }

    return { kill: () => { spawnSync('docker', ['stop', DOCKER_CONTAINER], { stdio: 'ignore' }); } };
}

async function waitForWireMock (timeoutMs = 60000) {
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
        try {
            const response = await fetch(`${baseUrl}/health`);

            if (response.ok) { return; }
        }
        catch (error) {
            // not listening yet
        }
        await new Promise((resolve) => { setTimeout(resolve, 500); });
    }

    throw new Error(`WireMock did not answer on ${baseUrl} within ${timeoutMs / 1000}s ` +
        '(the npm "wiremock" package needs Java 11 or newer on the PATH)');
}

function runCollection () {
    return new Promise((resolve, reject) => {
        newman.run({
            collection: require(path.join(root, 'examples', 'orders-api-demo.postman_collection.json')),
            environment: { values: [{ key: 'baseUrl', value: baseUrl }] },
            reporters: ['cli', 'junit', 'junitskipped'],
            reporter: {
                junit: { export: path.join(outputDir, 'builtin-junit.xml') },
                junitskipped: { export: path.join(outputDir, 'junitskipped.xml') }
            }
        }, (error, summary) => { return error ? reject(error) : resolve(summary); });
    });
}

function checkResults () {
    const xml = fs.readFileSync(path.join(outputDir, 'junitskipped.xml'), 'utf8');
    const header = xml.match(/<testsuites [^>]*>/)[0];
    const problems = [];

    Object.entries(EXPECTED).forEach(([attribute, expected]) => {
        const actual = Number((header.match(new RegExp(` ${attribute}="(\\d+)"`)) || [])[1]);

        if (actual !== expected) { problems.push(`${attribute}: expected ${expected}, got ${actual}`); }
    });

    EXPECTED_SKIPPED_REQUESTS.forEach((name) => {
        const suite = xml.match(new RegExp(`<testsuite name="${name}"[^>]*skipped="1"`));

        if (!suite) { problems.push(`request "${name}" is not reported as skipped`); }
    });

    if (problems.length) {
        console.error(`\nDemo check FAILED:\n  - ${problems.join('\n  - ')}`);
        process.exitCode = 1;
    }
    else {
        console.log('\nDemo check passed: every skipped test and skipped request is in the JUnit XML.');
    }
}

(async function main () {
    let wiremock = null;

    try {
        if (args.has('--docker')) {
            wiremock = startWireMockInDocker();
        }
        else if (!args.has('--no-mock')) {
            wiremock = startWireMock();
        }

        await waitForWireMock();
        await runCollection(); // failures in the demo are intentional, so they do not fail this script
        console.log(`\nCompare:\n  ${path.join('newman', 'builtin-junit.xml')}\n  ${path.join('newman', 'junitskipped.xml')}`);
        args.has('--check') && checkResults();
    }
    catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
    finally {
        wiremock && wiremock.kill();
    }
}());
