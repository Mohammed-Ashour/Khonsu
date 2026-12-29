Place names and coordinates from GeoNames (https://www.geonames.org/), licensed under
the Creative Commons Attribution 4.0 International License (CC BY 4.0,
https://creativecommons.org/licenses/by/4.0/).

Source files: cities15000.zip, admin1CodesASCII.txt, countryInfo.txt and alternateNamesV2.zip from
https://download.geonames.org/export/dump/, downloaded 2026-12-29.

Changes: internal/webui/scripts/build-places.mjs keeps places with a population of at
least 35,000, drops city districts and historical places, rounds coordinates to two
decimals and populations to two significant figures, joins region and country names, and
adds up to six other Latin-script names per place (fewer for smaller places), leaving out
codes, links, postcodes, colloquial and historic names.
The data is provided by GeoNames "as is", without warranty of any kind.
