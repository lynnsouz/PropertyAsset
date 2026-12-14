# Property Asset — Website

The public website for the Property Asset app: home page, support, Privacy Policy and Terms.
Published with GitHub Pages at <https://propertyasset.space/> (DNS on Cloudflare; the custom domain is set in the repo's Pages settings, and the old lynnsouz.github.io/PropertyAsset address redirects here).

The App Store listing links here for its **Privacy Policy URL** (`privacy.html`) and **Support URL**
(`support.html`).
Google Play's **account deletion URL** is `delete-account.html` (linked from Support).

## Layout

```text
site.json            Name, description, URLs, support email, App Store link (empty until launch)
src/layout.html      Page shell: head, header, footer
src/*.html           Page bodies (index, support, delete-account, 404)
content/i18n/*.json  All site text, one file per app language (en.json is the source; every key in every file)
content/legal/*.md   Privacy Policy and Terms, copied from the backend repo — don't edit here (English only)
assets/              Stylesheet, icons, app screenshots (light and dark, one folder per language)
build.py             Static site builder (Python standard library only) → _site/
scripts/sync.sh      Copies legal texts and screenshots from the sibling repos
review/              Translation review form for native speakers (unlisted): /review/
```

## Working on it

```sh
python3 -I build.py --local && python3 -m http.server -d _site 8765   # preview at http://localhost:8765
```

Pushing to `main` builds and deploys (`.github/workflows/pages.yml`).

**Updating legal texts or screenshots.** Edit the legal texts in the backend repo
(`legal/*.md`, then `scripts/publish-legal.sh` so the app asks users to accept them), capture new
screenshots with `mise run screenshots` in the app repo (iPhone and iPad on iOS 27.2, in every
language), then here run `scripts/sync.sh`, commit and push. The website and the app then show the
same text, and each language's pages show the app in that language.

**Adding a language.** Write `content/i18n/<code>.json` with every key of `en.json` (same layout),
add the code to `LANGUAGES` and to one of the `REGIONS` (the language menu's groups) in `build.py`,
and add it to the `a_languages` answer and the count in `platforms` in every language. Until its
screenshots are captured, its pages show the English ones. In the backend, add it to the website
languages in `private.render_email`, so its emails link to its own pages.

**At launch.** Set `support_email` and `app_store_url` in `site.json`; the support page and the
download button pick them up.

**App association.** With the site on its own domain (`base_url`/`base_path` at the root), set
`apple_app_ids` in `site.json` to `["<Team ID>.com.propertyasset.app"]`: the build then publishes
`/.well-known/apple-app-site-association`, so iOS offers the app's passwords and Apple Passwords
verification codes inside the app (the app's `PA_ASSOCIATED_DOMAINS_ENABLED`). Empty, nothing is published.

**Translation review.** Send native speakers <https://propertyasset.space/review/>. They
check the key terms and flagged strings of their language one at a time (from `review/data.json`, which
`scripts/review-data.py` writes from the app's catalogs; `scripts/sync.sh` runs it), then press
**Send answers**, which emails the report to support@propertyasset.space (the backend's
`submit_translation_review`, which also keeps a copy). They can still open a pre-filled GitHub issue in this
repository or copy their answers instead. The form's own texts
are in `review/ui.json`, in every app language; it opens in the reviewer's browser language and has a
language picker in its header. The answers it sends stay in English. The apps link to it under Workspace → Settings → Language (Android: Settings), with
`?lang=<code>` when they run in a translation: the page then opens in that language and lists it first.
