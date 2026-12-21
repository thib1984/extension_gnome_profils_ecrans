#!/bin/sh
set -eu

cd -- "$(dirname -- "$0")"
uuid=profils-ecrans@local

for outil in gnome-shell gnome-extensions glib-compile-schemas; do
    if ! command -v "$outil" >/dev/null 2>&1; then
        printf 'Outil manquant : %s\n' "$outil" >&2
        exit 1
    fi
done
glib-compile-schemas --strict schemas
mkdir -p dist
gnome-extensions pack --force --out-dir dist --extra-source=configurations.js \
    --extra-source=informations.js \
    --schema=schemas/org.gnome.shell.extensions.profils-ecrans.gschema.xml .
gnome-extensions install --force "dist/$uuid.shell-extension.zip"

printf '\nExtension installée pour cet utilisateur. Aucun profil effacé.\n'
printf 'Fermez puis rouvrez votre session GNOME, puis exécutez :\n'
printf '  gnome-extensions enable %s\n' "$uuid"
