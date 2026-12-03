# Lighthouse reports (QA, 2 December 2026)
`summary.json` holds scores, metrics and failed audits for 5 templates × 2 throttling methods (see docs/QA-REPORT.md §6).
Full reports are gzipped. To view one, run `gunzip -k home.devtools.json.gz`, then drop the JSON on https://googlechrome.github.io/lighthouse/viewer/.
Lab runs on localhost in a shared container: re-measure on staging with PageSpeed Insights before launch.
