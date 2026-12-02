#!/bin/sh
# Builds a macOS test handler for bewerbungsbegleiter-test:// (#404): a stay-open AppleScript applet that sends each
# link it receives to log_server.py, with a counter, so the log shows whether the link started the handler (nummer 1)
# or reached it while it was already running (nummer 2 and up). No page opens, like the app started with --kein-browser.
#
#   sh docs/design/prototyp-lokal/build_handler.sh <out-dir> <fallback-log-file> [port]
#
# Building does not register the scheme; that needs lsregister -f (see the steps for #404), and lsregister -u undoes it.
# Copy the applet to ~/Applications first: macOS registers one in a temporary folder but never opens links with it.
set -eu

if [ $# -lt 2 ]; then
  echo "usage: $0 <out-dir> <fallback-log-file> [port]" >&2
  exit 2
fi
out=$1
fallback=$2
port=${3:-31479}
app="$out/Bewerbungsbegleiter Test 404.app"
scheme=bewerbungsbegleiter-test
identifier=ch.bewerbungsbegleiter.test404
plist="$app/Contents/Info.plist"
buddy=/usr/libexec/PlistBuddy

mkdir -p "$out"
source="$out/handler.applescript"
cat >"$source" <<EOF
property serverURL : "http://127.0.0.1:$port/link"
property fallbackLog : "$fallback"
global handled

on open location theURL
	try
		set handled to handled + 1
	on error
		set handled to 1
	end try
	try
		do shell script "/usr/bin/curl -s -m 3 -o /dev/null --data-urlencode " & quoted form of ("url=" & theURL) & " --data-urlencode " & quoted form of ("nummer=" & handled) & " " & quoted form of serverURL
	on error
		set stamp to do shell script "date +%Y-%m-%dT%H:%M:%S"
		do shell script "printf '%s\\\\n' " & quoted form of (stamp & " link nummer=" & handled & " " & theURL & " (Server nicht erreicht)") & " >> " & quoted form of fallbackLog
	end try
end open location
EOF

rm -rf "$app"
osacompile -s -o "$app" "$source"

"$buddy" -c "Set :CFBundleIdentifier $identifier" "$plist" 2>/dev/null || "$buddy" -c "Add :CFBundleIdentifier string $identifier" "$plist"
"$buddy" -c "Set :CFBundleName Bewerbungsbegleiter Test 404" "$plist" 2>/dev/null || "$buddy" -c "Add :CFBundleName string Bewerbungsbegleiter Test 404" "$plist"
"$buddy" -c "Add :LSUIElement bool true" "$plist"
"$buddy" -c "Add :CFBundleURLTypes array" "$plist"
"$buddy" -c "Add :CFBundleURLTypes:0 dict" "$plist"
"$buddy" -c "Add :CFBundleURLTypes:0:CFBundleURLName string Test 404" "$plist"
"$buddy" -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes array" "$plist"
"$buddy" -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string $scheme" "$plist"

# Editing Info.plist breaks the signature osacompile made; sign again ad hoc so macOS still runs it.
codesign --force --sign - "$app"
echo "$app"
