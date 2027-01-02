#!/bin/sh
# Pone en PKGBUILD la versión de package.json y el SHA-256 del .deb recién armado (o publicado, que es el mismo).
cd "$(dirname "$0")" && v=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' ../../../package.json) && s=$(cut -c1-64 "../build/dockit_${v}_amd64.deb.sha256") &&
sed -i "s/^pkgver=.*/pkgver=$v/; s/^sha256sums=.*/sha256sums=($s)/" PKGBUILD && echo "PKGBUILD: $v $s"
