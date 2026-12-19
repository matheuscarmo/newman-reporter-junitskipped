# newman-reporter-junitskipped

[![CI](https://github.com/matheuscarmo/newman-reporter-junitskipped/actions/workflows/ci.yml/badge.svg)](https://github.com/matheuscarmo/newman-reporter-junitskipped/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/newman-reporter-junitskipped.svg)](https://www.npmjs.com/package/newman-reporter-junitskipped)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A [Newman](https://github.com/postmanlabs/newman) reporter that writes **JUnit XML in which skipped tests stay
skipped**.

Newman's built-in `junit` reporter has two blind spots:

| In your collection | Built-in `junit` | `junitskipped` |
| --- | --- | --- |
| `pm.test.skip('...')` | written as a **passing** test | `<skipped/>` |
| `pm.execution.skipRequest()` in a pre-request script | the request is **missing** from the report | `<skipped/>` |
| Request error (timeout, connection reset...) | `<system-err>` text only | `<error>` test case |

So a CI dashboard (Jenkins, GitLab, Azure DevOps, GitHub Actions test reports...) shows work that was never
executed as green, or not at all. When the JUnit file is your test evidence, that matters.

## Before and after

Same run of the [demo collection](examples/orders-api-demo.postman_collection.json), full files in [`docs/`](docs):

**Built-in `junit`**: the manual check reads as passed, and *List refunds* and *Daily sales report* are not there.

```xml
<testsuites name="Orders API demo (WireMock)" tests="7" time="0.311">
  ...
  <testcase name="[SKIPPED][MANUAL] Order total matches the finance ledger | checked manually each release" time="0.007" classname="03OrdersGetOrder1001"/>
  ...
</testsuites>
```

**`junitskipped`**: every test and every request is accounted for.

```xml
<testsuites name="Orders API demo (WireMock)" tests="17" failures="2" errors="1" skipped="3" time="0.628" ...>
  ...
  <testcase name="[SKIPPED][MANUAL] Order total matches the finance ledger | checked manually each release" classname="03 Orders / Get order 1001">
    <skipped message="[SKIPPED][MANUAL] Order total matches the finance ledger | checked manually each release"/>
  </testcase>
  ...
  <testsuite name="List refunds" package="06 Payments" tests="1" failures="0" errors="0" skipped="1" ...>
    <testcase name="[SKIPPED][NOT DELIVERED] List refunds | feature flag refundsEnabled is off" classname="06 Payments / List refunds">
      <skipped message="[SKIPPED][NOT DELIVERED] List refunds | feature flag refundsEnabled is off"/>
    </testcase>
  </testsuite>
  <testsuite name="Daily sales report" package="07 Reports" tests="1" failures="0" errors="0" skipped="1" ...>
    <testcase name="Request skipped by pm.execution.skipRequest()" classname="07 Reports / Daily sales report">
      <skipped message="Request skipped by pm.execution.skipRequest()"/>
    </testcase>
  </testsuite>
</testsuites>
```

## Install

Install it next to Newman (globally if Newman is global, locally if it is local):

```bash
npm install -g newman newman-reporter-junitskipped
# or
npm install --save-dev newman newman-reporter-junitskipped
```

Newman 6.1 or newer is required (`pm.execution.skipRequest()` was added in 6.1).

## Usage

```bash
newman run collection.json -r cli,junitskipped --reporter-junitskipped-export results/junit.xml
```

It works alongside any other reporter, for example `-r cli,htmlextra,junitskipped`.

From Node.js:

```js
const newman = require('newman');

newman.run({
    collection: require('./collection.json'),
    reporters: ['cli', 'junitskipped'],
    reporter: { junitskipped: { export: 'results/junit.xml' } }
});
```

### Options

| CLI | Library | Default | Description |
| --- | --- | --- | --- |
| `--reporter-junitskipped-export <path>` | `export` | `newman/junitskipped-<timestamp>.xml` | Where to write the XML. Folders are created. |
| `--reporter-junitskipped-silent` | `silent` | `false` | Do not print the one-line summary. |

## What goes into the XML

- One `<testsuite>` per request execution (per iteration when you run several). The Postman folder path is the
  `package`, and `folder / request` is each test's `classname`.
- Each `pm.test(...)` is a `<testcase>`: passed, `<failure>` with the assertion message and stack, or `<skipped/>`
  for `pm.test.skip(...)`.
- A request skipped with `pm.execution.skipRequest()`:
  - if the pre-request script recorded a `pm.test.skip('reason')`, that test case is the skip, with your reason;
  - if not, the reporter adds a `Request skipped by pm.execution.skipRequest()` test case, so the request is
    never lost.
- Request errors and script errors become `<error>` test cases. A pre-request error that stops a request is an
  error, not a skip.

### Tip: say why a request was skipped

Record the reason in the pre-request script before skipping. One naming convention that reads well in any
dashboard:

```js
// Pre-request script
if (pm.collectionVariables.get('refundsEnabled') !== 'true') {
    pm.test.skip('[SKIPPED][NOT DELIVERED] List refunds | feature flag refundsEnabled is off', () => {});
    pm.execution.skipRequest();
}
```

`[SKIPPED][<STATUS>] <request name> | <reason>`, with a status such as `NOT EXECUTED`, `BLOCKED`,
`NOT APPLICABLE`, `MANUAL`, `NOT DELIVERED`, `OUT OF SCOPE` or `EXTERNAL EVIDENCE`.

## Try the demo (WireMock)

The demo collection calls an *Orders API* that is fully simulated with [WireMock](https://wiremock.org)
([stubs](examples/wiremock/mappings/orders-api.json)). The run ends with passed, failed, skipped and errored tests
on purpose: a 500 from a "known bug", a connection reset from a flaky provider, a manual check, a feature behind a
flag, and a request skipped with no reason given.

```bash
git clone https://github.com/matheuscarmo/newman-reporter-junitskipped.git
cd newman-reporter-junitskipped
npm install
npm run demo          # starts WireMock (Java 11+), runs the collection, stops WireMock
```

Then compare `newman/builtin-junit.xml` with `newman/junitskipped.xml`.

No Java? Use Docker instead. This starts the `wiremock/wiremock` image, runs and checks the demo, and stops the
container:

```bash
npm run demo:docker
```

Already running WireMock somewhere else? `npm run demo -- --no-mock` (set `WIREMOCK_PORT` if it is not on 8080).

`npm run demo:check` runs the Java version and fails if the XML is not what it should be. CI runs it on every
push.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports with a small collection that reproduces the problem are the
most helpful.

## License

[MIT](LICENSE) © Matheus Carmo
