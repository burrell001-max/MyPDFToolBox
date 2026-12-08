/* Shared helpers for the smoke tests. */

/* Anything the page reports as broken is a failure, not noise. */
export function watchForErrors(page) {
  const problems = [];
  page.on("pageerror", (error) => problems.push("uncaught: " + error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push("console: " + message.text());
  });
  page.on("requestfailed", (request) =>
    problems.push("request failed: " + request.url() + " (" + request.failure().errorText + ")")
  );
  return problems;
}
