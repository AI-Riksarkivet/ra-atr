"""Makes tei-part.rng: TEI's own rules for the elements that this app writes, without those for the other 500.

    python3 tei-part.py tei_all.rng tei-part.rng

An element that an export begins to write has to be named here, or its file breaks the rules.
"""

import sys
import xml.etree.ElementTree as ET

WRITTEN = set(
    "TEI teiHeader fileDesc titleStmt title publicationStmt p sourceDesc encodingDesc appInfo application label desc "
    "facsimile surface graphic zone text body div pb head ab note fw table row cell lb persName placeName date idno rs".split()
)
SPACE = "http://relaxng.org/ns/structure/1.0"
R = f"{{{SPACE}}}"


def without_notes(node: ET.Element) -> None:
    """Takes out what is no rule: the documentation, and what only Schematron asks."""
    for child in list(node):
        if child.tag.startswith(R):
            without_notes(child)
        else:
            node.remove(child)


def main(source: str, target: str) -> None:
    ET.register_namespace("", SPACE)
    root = ET.parse(source).getroot()
    without_notes(root)
    rules = {str(rule.get("name")): rule for rule in root.findall(f"{R}define")}
    for rule in rules.values():
        element = rule.find(f"{R}element")
        if element is not None and element.get("name") not in WRITTEN:
            for child in list(rule):
                rule.remove(child)
            ET.SubElement(rule, f"{R}notAllowed")

    start = root.find(f"{R}start")
    assert start is not None
    used: set[str] = set()
    ahead = [start]
    while ahead:
        for ref in ahead.pop().iter(f"{R}ref"):
            name = str(ref.get("name"))
            if name not in used:
                used.add(name)
                ahead.append(rules[name])
    for name, rule in rules.items():
        if name not in used:
            root.remove(rule)

    for node in root.iter():
        node.tail = None
        node.text = (node.text or "").strip() or None
    ET.indent(root, "\t")
    ET.ElementTree(root).write(target, encoding="UTF-8", xml_declaration=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
