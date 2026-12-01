# Jollycount

Norsk nedtelling til julaften: https://jollycount.no

The site is `index.html`: markup, styles and the countdown script in one file,
with no build step and no dependencies. Open the file in a browser to work on it.

## Julekalender

`kalender.js` adds one new thing to the page every day from 1 to 24 December,
and they stack up. Each day is an entry in `DAYS` with a title and a `start()`.
It loads after the countdown, so it never delays the numbers.

Opening the page from a file or localhost (or adding `?test`) shows a test
panel for stepping through the days. `?dag=7` pretends it is 7 December and
`?kun=7` shows only day 7.

## Deploy

Pushing to `master` publishes the repository to the `gh-pages` branch, which
GitHub Pages serves.
