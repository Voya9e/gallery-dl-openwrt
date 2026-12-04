#!/bin/sh
# Called from the package source directory after OpenWrt verifies its downloads.
set -eu
. ./root/usr/libexec/gallery-dl-common
downloads=$1
build=$2
runtime="$build/runtime"
venv="$runtime/venv"
site="$venv/lib/python3.13/site-packages"
rm -rf "$runtime" "$build/gallery"
mkdir -p "$site" "$venv/bin" "$build/gallery" "$runtime/xdlwui" "$runtime/snare"

tar -xzf "$downloads/gallery-dl-$GDL_REVISION.tar.gz" -C "$build/gallery" --strip-components=1
(cd "$build/gallery" && /usr/bin/python3 setup.py bdist_wheel)
# These wheels have a purelib/platlib root. Their .data entries are optional
# docs and shell completions, which are unnecessary in the private environment.
unpack_wheel() {
	unzip -qo "$1" -d "$site" -x '*.data/*'
}
unpack_wheel "$build"/gallery/dist/*.whl
while read -r url hash; do
	unpack_wheel "$downloads/${url##*/}"
done < ./preload/wheels.lock

# Alpine-built musllinux extensions may name musl differently from OpenWrt.
find "$site" -type f \( -name '*.so' -o -name '*.so.[0-9]*' \) \
	-exec sh -ec 'for library do
		patchelf --replace-needed libc.musl-aarch64.so.1 libc.so "$library"
	done' sh '{}' +
# Use OpenWrt's libgcc for the Rust extension instead of a second copy.
for library in "$site"/pydantic_core.libs/libgcc_s-*.so.1; do
	[ -f "$library" ] || continue
	patchelf --replace-needed "${library##*/}" libgcc_s.so.1 "$site"/pydantic_core/_pydantic_core*.so
	rm "$library"
done
ln -s /usr/bin/python3 "$venv/bin/python"
printf 'home = /usr/bin\ninclude-system-site-packages = false\nversion = 3.13.0\n' > "$venv/pyvenv.cfg"
printf '#!/bin/sh\nexec %s/venv/bin/python -I -m gallery_dl "$@"\n' "$GDL_PRELOAD" > "$venv/bin/gallery-dl"
chmod 0755 "$venv/bin/gallery-dl"

tar -xzf "$downloads/xdlwui-$GDL_XDL_REVISION.tar.gz" --strip-components=1 -C "$runtime/xdlwui"
tar -xzf "$downloads/snare-$GDL_SNARE_REVISION.tar.gz" --strip-components=1 -C "$runtime/snare" \
	"snare-$GDL_SNARE_REVISION/backend" "snare-$GDL_SNARE_REVISION/frontend" "snare-$GDL_SNARE_REVISION/requirements.txt"
patch -d "$runtime/snare" -p1 < ./root/usr/libexec/gallery-dl-snare.patch
printf '%s\n' "$GDL_XDL_REVISION" > "$runtime/xdlwui/.openwrt-revision"
printf '%s\n' "$GDL_SNARE_REVISION" > "$runtime/snare/.openwrt-revision"
for directory in config logs downloads; do
	ln -s "$GDL_HOME/xdlwui-data/$directory" "$runtime/xdlwui/$directory"
done
