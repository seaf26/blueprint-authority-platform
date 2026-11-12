# Plan

1. Add a pure response-reader helper that rejects declared oversize responses and incrementally cancels chunked streams at the 20 MiB cap.
2. Classify PDF, safe UTF-8 text, and unsupported bytes without converting parse failures into network errors.
3. Wire the helper into the existing technical review preview while preserving stale-request handling and object-URL cleanup.
4. Add synthetic helper regressions and include them in the foundation-suite command.
5. Defer all verification until bulk testing after code for the batch is complete.
