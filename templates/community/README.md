# Kula community board template

From the repository root with Node.js 22 or later, generate a complete static site.

```sh
npm run create-board -- --key oak --name "Oak Exchange" --origin https://oak.example.org
```

The new `oak/` directory includes a fictional sample, the browser runtime, compiled network, action bridge, public files and `registration.json`. Use `--listings ./offers.json --out ./oak-release` to build another directory with your approved public listings.

See [Start a community swap board](../../docs/board-onboarding.md) for the listing format, local preview, required headers, partner checks and Hub registration. Creation runs offline and never edits the Hub’s peer list.

## Template maintenance

- Edit the board markup, styles, manifest, assistant instructions and sample in this directory. The scaffolder replaces the placeholder board name, network and community keys.
- Edit reusable board modules in [shared](../../shared/). The main build refreshes `lib/` and `_headers`. The scaffolder uses the same shared modules and the repository’s bundled runtime.
- Run `node --test tests/create-board.test.mjs` after changing a template. The tests create disposable sites, validate their networks and exercise a generated bridge and invitation.
