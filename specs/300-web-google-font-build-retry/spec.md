# Web production build retry for the Google Fonts loader parse failure

## Scope

The web production build uses Next.js Webpack while the active font registry
continues to use `next/font/google`. Hosted run `43184250284` failed in that
loader when the font URL parser received a response it could not parse. The
same registry built successfully on the preceding `dev` checkpoint, so the
build command now retries once only when the captured output includes both
the Next.js `next/font` error marker and the exact null-capture parse error.

## Behavior

- The build uses the repository's installed Next binary and `--webpack` flag.
- A matching Google Font loader parse failure triggers one delayed retry.
- Any other failure keeps its original non-zero exit status without retry.
- A second failure remains a failure; the wrapper does not convert it to
  success or swallow build output.
- This changes only build-time retry behavior. It does not change fonts,
  font delivery, application runtime, or external provider configuration.

## Regression source

`apps/web/scripts/build-config.test.mjs` asserts Webpack use, a matching
retryable loader error, one retry for that failure, no retry for an unrelated
module-resolution error, and a non-zero result when the retry also fails.

## Deferred bulk verification

Run the focused regression and production build as part of the coordinated
Web batch. The regression exercises retry orchestration through injected
build/wait functions, without invoking a real build.
