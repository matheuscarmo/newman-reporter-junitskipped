# Contributing

Issues and pull requests are welcome.

## Run it locally

```bash
npm install
npm test            # unit tests (Node 18+)
npm run demo:check  # runs the demo collection against WireMock and checks the XML (needs Java 11+)
```

When you change how the XML is built, add a case to `test/reporter.test.js`. If the change shows up in the
demo, update `docs/sample-junitskipped.xml` with the output of `npm run demo` (`newman/junitskipped.xml`).

## Reporting a bug

Please include your Newman and Node versions, the command you ran, and a small collection (or the relevant
scripts) that shows the problem.
