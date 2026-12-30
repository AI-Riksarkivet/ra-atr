# Schemas

The official schemas that `src/schemas.test.ts` validates the exported files against, as they were published on
2026-12-22. They are used by the tests only and are not part of the app.

| File                  | Source                                                                                       | Licence                                                          |
| --------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `alto-4-4.xsd`        | <https://www.loc.gov/standards/alto/v4/alto-4-4.xsd>                                         | CC BY-SA 4.0, all rights waived by the ALTO board (see the file) |
| `xlink.xsd`           | <https://www.loc.gov/standards/mets/xlink.xsd>, which ALTO refers to                         | Library of Congress                                              |
| `page-2019-07-15.xsd` | <https://github.com/PRImA-Research-Lab/PAGE-XML>, `PAGE-release/gts/pagecontent/2019-07-15/` | Apache-2.0                                                       |

`tei-part.rng` is a part of [TEI P5](https://tei-c.org/) 4.12.0: the rules for the elements that this app writes. All of TEI
is a megabyte, and takes the validator ten seconds. `tei-part.py` makes it of
<https://tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng> and says how. TEI gives it under CC BY and BSD-2.
