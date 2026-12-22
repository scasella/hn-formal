#!/usr/bin/env bash
# Fixture tests for css-lint.sh. Run from anywhere: scripts/css-lint.test.sh
# Each fixture is written to a temp dir; "pass" fixtures must exit 0 and
# "fail" fixtures must exit 1 with a non-empty one-line reason on stdout.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
lint="$here/css-lint.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0
total=0

expect() { # expect pass|fail <name> <css>
  local want="$1" name="$2" css="$3" f out rc
  total=$((total + 1))
  f="$tmp/$name.css"
  printf '%s\n' "$css" > "$f"
  out="$("$lint" "$f")"; rc=$?
  if [ "$want" = pass ] && [ "$rc" -eq 0 ]; then
    echo "ok   pass $name"
  elif [ "$want" = fail ] && [ "$rc" -eq 1 ] && [ -n "$out" ] && [ "$(printf '%s\n' "$out" | wc -l | tr -d ' ')" -eq 1 ]; then
    echo "ok   fail $name  -> $out"
  else
    echo "FAIL $name: wanted $want, got rc=$rc out='$out'"
    failures=$((failures + 1))
  fi
}

# ---- passing fixtures -------------------------------------------------------
expect pass plain 'body { margin: 0; color: #111; font: 16px/1.4 system-ui, sans-serif; }'
expect pass empty_file ''
expect pass content_empty_dq 'a::after { content: ""; }'
expect pass content_empty_sq "a::after { content: ''; }"
expect pass content_none 'li::marker { content: none; }'
expect pass content_normal 'q::before { content: normal; }'
expect pass content_nospace 'li::before{content:"";}'
expect pass content_uppercase 'li::before { CONTENT: NONE; }'
expect pass content_important 'li::before { content: "" !important; }'
expect pass content_multiline 'li::before {
  content:
    "";
}'
expect pass list_style_keywords 'ol { list-style: decimal outside } ul { list-style: none }'
expect pass text_overflow_keyword 'a { text-overflow: ellipsis }'
expect pass font_names "body { font-family: 'Courier New', monospace; font: 12px/1 \"JetBrains Mono\" }"
expect pass custom_property_font ':root { --mono: "JetBrains Mono", monospace } code { font-family: var(--mono) }'
expect pass attribute_selector '[data-hn="text"] a[href^="https:"] { color: red }'
expect pass grid_areas 'li { grid-template-areas: "rank title" "rank meta" }'
expect pass media_query '@media (max-width: 40rem) { body { margin: 0 } }'
expect pass keyframes '@keyframes in { from { opacity: .9 } to { opacity: 1 } }'
expect pass last_semicolon_optional 'a{color:red}b{color:blue;}'
expect pass url_fonts_bare '@font-face { font-family: X; src: url(/hn-formal/fonts/x.woff2) format("woff2"); }'
expect pass url_fonts_dq '@font-face { src: url("/hn-formal/fonts/x.woff2"); }'
expect pass url_fonts_sq "@font-face { src: url( '/hn-formal/fonts/x.woff2' ); }"
expect pass comment_with_import '/* @import "evil.css"; content: "hi"; url(https://x) */ body { margin: 0 }'
expect pass comment_multiline '/* line one
@import url(https://evil);
*/ body { margin: 0 }'
expect pass word_content_in_selector '.content { padding: 1rem } .main-content > p { margin: 0 }'
expect pass unterminated_comment_hides_rest 'body { margin: 0 } /* @import "x";'

# ---- failing fixtures -------------------------------------------------------
expect fail import_plain '@import "other.css";'
expect fail import_url '@import url(/hn-formal/fonts/x.css);'
expect fail import_upper '@IMPORT "x.css";'
expect fail content_word 'a::after { content: "hello"; }'
expect fail content_single_letter 'a::after { content: "a"; }'
expect fail content_digit 'a::after { content: "1"; }'
expect fail content_unquoted_word 'a::after { content: hello; }'
expect fail content_open_quote 'q::before { content: open-quote; }'
expect fail content_counter 'li::before { content: counter(item) ; }'
expect fail content_counters 'li::before { content: counters(item, ".") }'
expect fail content_attr 'a::after { content: attr(href); }'
expect fail content_var ':root { --x: "hello" } a::after { content: var(--x); }'
expect fail content_glyph 'q::before { content: "“"; }'
expect fail content_escaped_glyph 'q::before { content: "\201C"; }'
expect fail content_url 'a::after { content: url(/hn-formal/fonts/x.png); }'
expect fail content_empty_unquoted 'a::after { content: ; }'
expect fail content_unbalanced_quote 'li::before { content: "; }'
expect fail content_in_media '@media (min-width: 500px) { a::after { content: "hello" } }'
expect fail content_in_keyframes '@keyframes k { to { content: "hello" } }'
expect fail content_nested 'li { &::before { content: "hello" } }'
expect fail content_between_comment_strings 'a { font-family: "/*" } b::before { content: "hello" } c { font-family: "*/" }'
expect fail content_after_brace_string 'a { font-family: "}" ; } b::before { content: "hello" }'
expect fail list_marker_string 'li { list-style-type: "RETRACTED: " }'
expect fail list_shorthand_string "li { list-style: 'Sponsored ' inside }"
expect fail list_marker_var ':root { --x: "hello" } li { list-style-type: var(--x) }'
expect fail list_marker_symbols 'li { list-style: symbols(cyclic "hello") }'
expect fail list_marker_custom 'li { list-style: my-style }'
expect fail counter_style '@counter-style x { system: cyclic; symbols: "hello"; }'
expect fail registered_property '@property --x { syntax: "<string>"; inherits: true; initial-value: "hello" }'
expect fail counter_set 'li { counter-set: list-item 7 }'
expect fail quotes_strings 'q { quotes: "hello" "bye" }'
expect fail text_overflow_string 'a { text-overflow: "hello" }'
expect fail hyphenate_string 'p { hyphenate-character: "hello" }'
expect fail text_emphasis_string 'p { text-emphasis: "x" }'
expect fail text_security 'p { -webkit-text-security: disc }'
expect fail bidi_override 'p { unicode-bidi: bidi-override; direction: rtl }'
expect fail string_in_unlisted_property 'a { background: image-set("x.png" 1x) }'
expect fail url_https '.x { background: url(https://example.com/a.png); }'
expect fail url_data '.x { background: url(data:image/png,base64AAAA); }'
expect fail url_relative '.x { background: url(a.png); }'
expect fail url_root_not_fonts '.x { background: url(/images/a.png); }'
expect fail url_fonts_traversal '@font-face { src: url(/hn-formal/fonts/../x.woff2); }'
expect fail url_fonts_unprefixed '@font-face { src: url(/fonts/x.woff2); }'
expect fail url_fonts_prefix_trick '@font-face { src: url(/hn-formal/fontsx/x.woff2); }'
expect fail url_uppercase '.x { background: URL(HTTPS://EXAMPLE.COM/A.PNG); }'
expect fail url_unterminated '.x { background: url(/hn-formal/fonts/x.woff2 ; }'
expect fail expression '.x { width: expression(document.body.clientWidth); }'
expect fail behavior '.x { behavior: url(/hn-formal/fonts/x.htc); }'
expect fail moz_binding '.x { -moz-binding: url(/hn-formal/fonts/x.xml#y); }'
expect fail escape_in_url '.x { background: \75rl(https://evil); }'
expect fail escape_in_property 'a::after { c\6fntent: "hello" }'

# missing file / no argument
total=$((total + 1))
if out="$("$lint" "$tmp/does-not-exist.css")"; then
  echo "FAIL missing_file: expected exit 1"; failures=$((failures + 1))
else
  echo "ok   fail missing_file  -> $out"
fi

echo
echo "$((total - failures))/$total fixtures behaved as expected"
[ "$failures" -eq 0 ]
