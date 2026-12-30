# Web app

The browser app behind `khonsu web`. `dist` is built from `src` and embedded in the binary. Commit it with any change to `src`, or to the orbit viewer files it imports from `pkg/templates`. CI checks that it matches.

```bash
npm ci
npm test
npm run build
```

## Sources and licenses

- [Three.js](https://threejs.org/), MIT. See `pkg/templates/THREE-LICENSE.md`. The notice is kept in the bundle.
- [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), SIL Open Font License 1.1, in `src/fonts` with its licence (`OFL.txt`), from `@fontsource-variable/atkinson-hyperlegible-next` 6.0.0. Only the Latin, Latin Extended and Latin italic subsets are bundled.
- Land outlines from [Natural Earth](https://www.naturalearthdata.com/) v5.1.2, public domain, shared with `pkg/templates/earth-land.json`.
- Place names for the location search from [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), in `src/places.tsv` (about 16,000 places with at least 35,000 people, with up to six other Latin-script names each, such as "München" for Munich). `scripts/build-places.mjs` builds it from the GeoNames dump; its header lists the source files, the download date and the changes, and `scripts/GEONAMES-NOTICE.md` holds the attribution used in `THIRD_PARTY_NOTICES.md`. The app fetches the file from its own server only when the search field is first focused.

To rebuild the place list, download the four GeoNames files into an empty directory of their own and unzip the two archives there, then run `node scripts/build-places.mjs <dir>/cities15000.txt <dir>/admin1CodesASCII.txt <dir>/countryInfo.txt <dir>/alternateNamesV2.txt src/places.tsv` and `npm run build`. The alternate names file is about 800 MB unzipped; the script streams it.
