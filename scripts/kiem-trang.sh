#!/bin/sh
# Mở các trang có đọc database; trang nào không trả 200 thì thoát khác 0.
# Dùng: sh scripts/kiem-trang.sh https://vies.com.vn
set -eu
goc=${1:?Thieu dia chi goc}
hong=0
for trang in / /en /products /en/products '/search?q=6205' '/api/search?q=6205' /contact /sitemap.xml; do
  ma=000
  for lan in 1 2 3; do
    ma=$(curl -sL -o /dev/null -w '%{http_code}' --max-time 20 "$goc$trang" || true)
    [ "$ma" = 200 ] && break
    sleep 3
  done
  echo "$ma $trang"
  [ "$ma" = 200 ] || hong=1
done
[ "$hong" = 0 ] || echo "::error::Co trang khong tra 200 tai $goc"
exit "$hong"
