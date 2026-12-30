#!/usr/bin/env bash
# Gives the installers of a run of the desktop workflow names that say the version and the system, and writes their
# checksums: named.sh <folder of the run's files> <version> <folder for them>. One that is missing stops it.
set -euo pipefail
from=$1 version=$2 to=$3
mkdir -p "$to"
take() {
	local found
	mapfile -t found < <(find "$from" -type f -name "$1")
	if [ "${#found[@]}" -ne 1 ]; then
		echo "$1: ${#found[@]} files, and not one" >&2
		exit 1
	fi
	cp "${found[0]}" "$to/ra-atr-$version-$2"
}
take '*.exe' windows-setup.exe
take '*.msi' windows.msi
take '*.dmg' macos.dmg
take '*.deb' linux.deb
take '*.rpm' linux.rpm
take '*.AppImage' linux.AppImage
cd "$to"
sha256sum ra-atr-* > SHA256SUMS
