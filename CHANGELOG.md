# Changelog

## 1.0.0

First public release.

- JUnit XML where every test is explicitly passed, failed, errored or skipped.
- `pm.test.skip(...)` is written as `<skipped/>` (the built-in `junit` reporter writes it as passing).
- Requests skipped with `pm.execution.skipRequest()` are kept in the report as `<skipped/>`, even when the
  pre-request script records no `pm.test.skip(...)` (the built-in `junit` reporter leaves them out).
- Request errors and script errors are written as `<error>` test cases.
- Each iteration gets its own test suite; folders become the `package` and `classname`.
- Demo collection with a WireMock mock server, and a CI check that runs it.
