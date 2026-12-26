# Kế hoạch nâng Node.js lên v26

Mục tiêu: đồng bộ Node.js local, Docker development, CI và container production lên
26.15.1; giữ pnpm 12.29.0. Xác minh lại bản vá và tag Docker trước khi cài đặt.

Chỉ thực hiện từng bước theo phạm vi đã được yêu cầu. Đã hoàn tất phần local
của bước 1 và bước 2–7; đã kiểm Docker, integration, E2E, deprecation và QC
chức năng. Bước 8 chưa hoàn tất; không tự tạo PR theo yêu cầu người dùng.

## 1. Ghi nhận trạng thái và tạo nhánh

- [x] Kiểm tra `git status --short`, nhánh và commit hiện tại.
- [x] Ghi nhận phiên bản Node và pnpm.
- [x] Tạo nhánh `chore/node-26` từ trạng thái hiện tại.
- [ ] Trước triển khai: ghi nhận commit/image production hiện chạy để rollback.

Trạng thái ban đầu:

- Nhánh: `docs/local-env-setup`.
- HEAD: `56a10c1903b8555a63d98ee14caab3dc15fb2f25` (chưa xác nhận là bản production).
- Node local: `v24.9.0`.
- pnpm local: `12.29.0`.
- Đã có thay đổi chưa commit ở `.gitignore`, `package.json`, `pnpm-lock.yaml`;
  có thư mục `.playwright-cli/` và các tài liệu/mockup chưa được theo dõi trong
  `_bmad-output/planning-artifacts/`. Giữ nguyên; kiểm tra từng phần diff trước
  khi commit để không gom thay đổi có sẵn vào đợt nâng Node.

Tạo nhánh không cô lập các thay đổi chưa commit: chúng vẫn hiện trên nhánh mới.
Không stash, reset, xóa hoặc commit các thay đổi này trong bước 1.

## 2. Cài Node 26 cho local

- [x] Node 26.15.1 đã được người dùng cài bằng nvm; xác nhận chạy được với
  pnpm 12.29.0. Không cần cài lại. Các lệnh tham khảo:

```bash
nvm install 26.15.1
nvm use
npm install -g pnpm@12.29.0
node --version
pnpm --version
```

- [x] Thêm lại `.nvmrc` chứa `26.15.1` theo yêu cầu mới của người dùng;
  chọn phiên bản bằng `nvm use` trong thư mục dự án.
- [x] Giữ nguyên Node mặc định toàn máy để tránh ảnh hưởng dự án khác.

Shell của phiên agent ban đầu vẫn chọn Node 24.9.0. Các lệnh cập nhật và
typecheck ở bước 3 đã chạy với thư mục binary Node 26.15.1 đứng đầu `PATH`.
Trong terminal khác, chạy `nvm use` rồi kiểm `node --version` trước khi tiếp tục.

## 3. Cập nhật package.json và lockfile

- [x] Đọc diff có sẵn trong `package.json` và `pnpm-lock.yaml` trước khi sửa;
  giữ nguyên phần thêm `@floating-ui/react`.
- [x] Đổi `engines.node` thành `>=26.15.1 <27`.
- [x] Giữ `packageManager` là `pnpm@12.29.0`.
- [x] Chạy `pnpm add -D @types/node@26`: cập nhật lên `^26.6.12` và lockfile,
  gồm dependency types `undici-types` và các tham chiếu peer tương ứng.
- [x] Giữ nguyên Next, Payload và các dependency khác, trừ khi có lỗi tương thích
  cụ thể đòi hỏi cập nhật.

Kiểm chứng bước 2–3:

- `pnpm exec tsc --noEmit` chạy dưới Node 26.15.1: đạt (exit 0).
- RAM trước typecheck: 53%, dưới ngưỡng 85%.
- `git diff --check`: đạt.
- Kiểm Node runtime, engines, pnpm và phiên bản types bằng assert: đạt
  (đã kiểm cả `.nvmrc` trước khi bỏ file theo yêu cầu người dùng).
- pnpm cài thành công, đồng thời báo 3 package deprecated và vấn đề peer ở
  `@typescript/native`, `eslint`, `typescript`; chưa điều tra/sửa ngoài phạm vi.

Tại thời điểm hoàn tất bước 2–3 chưa chạy build hay test runtime. Kết quả kiểm
Docker bổ sung được ghi ở bước 4 bên dưới; integration test và E2E vẫn chưa chạy.

Không xóa lockfile để xử lý lỗi cài đặt. `engines` mô tả yêu cầu phiên bản;
mức độ cưỡng chế phụ thuộc cấu hình package manager.

## 4. Cập nhật Dockerfile

- [x] Kiểm tra tag bằng `docker manifest inspect node:26.15.1-alpine`: thành công.
- [x] Đổi base thành `FROM node:26.15.1-alpine AS base`.
- [x] Cập nhật comment đang nhắc bản vá Node 24.
- [x] Stage `deps`: thay lệnh Corepack bằng:

```dockerfile
RUN npm install -g pnpm@12.29.0 && pnpm i --frozen-lockfile
```

- [x] Stage `builder`: thay lệnh Corepack bằng:

```dockerfile
RUN npm install -g pnpm@12.29.0 && pnpm run build
```

Hai stage xuất phát riêng từ `base`, nên đều cần pnpm. Runner chỉ chạy
`node server.js`, không cần cài pnpm. Node từ v25 không còn đóng gói Corepack.

Đã commit và push bước 2–3 cùng kế hoạch tại `60718b8` lên
`origin/chore/node-26`, sau khi bỏ `.nvmrc` theo yêu cầu. Thay đổi có sẵn của
`@floating-ui/react` và `.gitignore` không nằm trong commit này.

Bước 4 đã commit và push tại `50c305b` lên `origin/chore/node-26`, gồm
Dockerfile và kết quả kiểm thực tế. Cần hoàn tất các kiểm còn lại trước khi
kết luận sẵn sàng merge/deploy.

### Kết quả kiểm thực tế Docker của bước 4

- [x] Build `vies:node26` với `--pull`: thành công, exit 0; cài dependency với
  `--frozen-lockfile`, Next production build và TypeScript trong build đều đạt.
- [x] Node trong image: `v26.15.1`.
- [x] `sharp` tạo PNG và resize từ 2×2 xuống 1×1 thành công, chạy bằng UID 1001.
- [x] Khởi động image với PostgreSQL 16 tạm, network riêng, không dùng DB local
  hiện có. Hai migration chạy thành công trên DB trống.
- [x] HTTP `/vi` (redirect về `/`), `/admin`, `/api/products?limit=1` và
  `/version.txt`: đều 200; API products trả mảng `docs` hợp lệ.
- [x] Vân tay trong image khớp mã nguồn: `9ac2d79c7775a992`.
- [x] Dọn container app, PostgreSQL, volume và network tạm sau kiểm; giữ image
  `vies:node26` để kiểm tiếp.

Repo chưa có `.dockerignore`, nên build dùng context tạm từ danh sách file
Git theo dõi với nội dung working tree hiện tại, không đưa `.env`, `.git`,
`node_modules` local hoặc các mockup chưa được theo dõi vào image. Context có
thay đổi `@floating-ui/react` sẵn trong working tree, không phải checkout sạch
của commit đã push.

RAM trước build: 54%, trước chạy app: 49%; các lần đo trong build không vượt
ngưỡng 85%. Log build: `/tmp/vies-node26-build.log`; log runtime:
`/tmp/vies-node26-runtime.log`. Build có cảnh báo sẵn về `PAYLOAD_SECRET` qua
ARG/ENV (lần kiểm này chỉ dùng giá trị giữ chỗ) và npm cảnh báo install scripts
của pnpm; chúng không làm build thất bại. Runtime cảnh báo chưa có email adapter.

Đây là kiểm build và HTTP cơ bản với DB trống, chưa kiểm đăng nhập, upload qua
giao diện, dữ liệu thực, integration test hoặc E2E đầy đủ.

## 5. Cập nhật Compose, CI và README

- [x] `docker-compose.yml`: đổi image app thành `node:26.15.1-alpine`.
- [x] Thay command app bằng:

```yaml
command: >-
  sh -c "npm install -g pnpm@12.29.0 &&
  pnpm install --frozen-lockfile &&
  pnpm dev"
```

- [x] `.github/workflows/ci.yml`: đổi `node-version` thành `'26.15.1'`.
- [x] Thay bước `corepack enable` bằng `npm install -g pnpm@12.29.0`.
- [x] README: cập nhật yêu cầu Node 26.15.1 và pnpm 12.29.0, hướng dẫn chọn
  Node và cài pnpm.

Kiểm bước 5: `docker compose config --quiet` đạt; parse YAML và kiểm phiên bản
Node/pnpm, command frozen lockfile bằng assert đạt; `git diff --check` đạt.

### Kết quả kiểm thực tế bước 5

- [x] Kiểm hướng dẫn chọn Node trong shell mới: `nvm use 26.15.1`,
  `node --version` trả `v26.15.1`, `pnpm --version` trả `12.29.0`.
- [x] Chạy Compose từ bản sao sạch của HEAD cộng thay đổi bước 5. Giữ nguyên
  image/command cài pnpm, frozen install và dev server của cấu hình mới; chỉ
  thay cổng bằng localhost ngẫu nhiên, dùng `.env`, PostgreSQL và volume test
  riêng. Không dùng thay đổi có sẵn của `@floating-ui/react` hoặc DB local.
- [x] App Compose cài dependency và khởi động thành công; Node `v26.15.1`,
  pnpm `12.29.0`.
- [x] HTTP `/vi`, `/admin`, `/api/products?limit=1`: đều 200; API trả mảng `docs`.
- [x] `pnpm run lint` trong container: exit 0, 0 lỗi và 53 cảnh báo.
- [x] `pnpm exec tsc --noEmit` trong container: exit 0.
- [x] Docker build từ cùng nguồn sạch với `--pull`: exit 0, image
  `vies:node26-step5` dùng Node `v26.15.1`; vân tay nguồn và image đều là
  `2768b8951fb031bc`.
- [x] Dọn container, network và các volume của riêng project Compose test
  `vies-node26-step5`; giữ image để dùng khi cần.

RAM đo trước Compose: 50%, trước typecheck: 63%, trước build: 53%; các lần đo
trong build không vượt ngưỡng 85% (lần đo cao nhất 74%). Log tại
`/tmp/vies-node26-step5-compose.log`, `/tmp/vies-node26-step5-http.log`,
`/tmp/vies-node26-step5-lint.log`, `/tmp/vies-node26-step5-tsc.log` và
`/tmp/vies-node26-step5-build.log`.

Đây là kiểm local các lệnh tương đương CI, không phải kết quả workflow trên
GitHub. Không tạo PR theo yêu cầu người dùng. Bước 5 đã commit/push tại
`12a817a`; kết quả E2E bổ sung được ghi ở bước 6. Chưa kiểm upload qua giao
diện hay deploy.

## 6. Cài lại và kiểm tra

Trước mỗi việc nặng (typecheck toàn repo, build, chạy app hoặc toàn bộ test),
đọc và làm theo [playbook RAM local](/home/kienta/dev/software-team-skills/references/ram-local.md).
Đường dẫn tuyệt đối: `/home/kienta/dev/software-team-skills/references/ram-local.md`.

```bash
cat ~/.config/software-team/ram-limit
free | awk '/^Mem:/ {printf "%d\n", $3/$2*100}'
```

Nếu file ngưỡng thiếu/sai hoặc RAM vượt ngưỡng, tạm hoãn việc nặng theo playbook.

- [x] Cài lại dependency theo lockfile dưới Node 26 trong môi trường test riêng
  (không xóa dependency hay dừng app của workspace người dùng). Lệnh tham khảo
  cho một môi trường cần cài sạch:

```bash
rm -rf node_modules .next
pnpm install --frozen-lockfile
```

- [x] Lint, typecheck, production build, Docker build và kiểm Node trong image
  đã đạt ở bước 4–5. Production build chạy bên trong Docker. Các lệnh tham khảo:

```bash
pnpm run lint
pnpm exec tsc --noEmit
pnpm run build
docker build --pull -t vies:node26 .
docker run --rm --entrypoint node vies:node26 --version
```

Kết quả lệnh cuối phải là `v26.15.1`.

- [x] Chuẩn bị PostgreSQL và biến môi trường dành riêng cho test.
- [x] Xác nhận dev server mà Playwright tái sử dụng cũng trỏ tới database test.
- [x] Chạy integration và E2E (chi tiết lệnh thực tế bên dưới):

```bash
pnpm run test:int
pnpm exec playwright install chromium
pnpm run test:e2e
```

Test có tạo/xóa dữ liệu và tài khoản; không dùng database production.
Payload local đang bật `push: true`.

- [x] Compose đã cài dependency vào volume mới dưới Node 26 ở bước 5; database
  người dùng được giữ nguyên. Không dùng `docker compose down -v` trên project
  đang chứa DB cần giữ.
- [x] Kiểm native dependency trên Alpine ở bước 4–5: `sharp` resize PNG đạt;
  các phiên bản `esbuild` chạy build script khi cài dependency thành công.
- [x] Chạy một lượt kiểm với cảnh báo deprecation được bật vì các script hiện
  đang đặt `--no-deprecation`.

### Kết quả ba kiểm còn lại của bước 6

Nguồn kiểm: bản sao sạch của commit `12a817a`, Node `v26.15.1`, pnpm
`12.29.0`, PostgreSQL 16 tạm ở cổng localhost ngẫu nhiên. Không dùng `.env`
hay database của workspace. pnpm đã cài lại dependency theo lockfile trong
bản sao test sau khi phát hiện store của bản sao khác đường dẫn ban đầu.

1. Integration: `pnpm run test:int --maxWorkers=1 --no-file-parallelism`
   đạt **35/35 test, 5/5 file**, không có test bị bỏ qua.
2. Integration với deprecation bật: chạy trực tiếp Vitest bằng Node, đặt
   `NODE_OPTIONS='--trace-deprecation --pending-deprecation'`, bỏ
   `NODE_NO_WARNINGS`; vẫn đạt **35/35** và không ghi nhận deprecation từ Node.
3. E2E: cài Chromium đúng Playwright 1.66.0, chạy **4/4 test đạt** bằng một
   worker. Dev server test được khởi động riêng với deprecation bật, Next tự
   đọc `.env` test; làm nóng trang chủ/admin login trước khi chạy. Runner dùng
   lệnh dưới để giữ loader TS và không bị script `--no-deprecation` che cảnh báo:

```bash
NODE_OPTIONS='--trace-deprecation --pending-deprecation --import=tsx/esm' \
PLAYWRIGHT_HTML_OPEN=never \
node node_modules/@playwright/test/cli.js test \
  --config=playwright.config.ts --workers=1 --reporter=line
```

E2E kiểm đăng nhập, dashboard, danh sách user, giao diện tạo user và trang chủ.
Không thay assertion, selector hay bỏ qua test. Không ghi nhận deprecation từ
Node trong log integration, E2E runner và dev server khi chạy các luồng này.
Đây là bằng chứng trên các đường chạy đã kiểm, không bảo đảm mọi API của toàn
bộ dependency đều không deprecated.

Cảnh báo còn lại: Vite khuyên dùng tsconfig paths native thay plugin;
Payload chưa có email adapter; Playwright báo `NO_COLOR`/`FORCE_COLOR` cùng
được đặt. Log app có một request preferences trả 401 trong giai đoạn cleanup
tài khoản test; cả bốn assertion E2E vẫn đạt. Không ghi nhận HTTP 500 trong
lượt E2E. Chưa sửa những cảnh báo này ngoài phạm vi nâng Node.

RAM trước integration: 62%, trước lượt deprecation: 70%, trước E2E: 68%;
các lần đo trong lượt kiểm không vượt ngưỡng 85% (cao nhất đã đo 77%). Đã
dừng dev server test và dọn PostgreSQL/volume tạm sau khi kiểm.

Log tại `/tmp/vies-node26-step6-int.log`,
`/tmp/vies-node26-step6-int-deprecation.log`, `/tmp/vies-node26-step6-e2e.log`,
`/tmp/vies-node26-step6-dev.log`, `/tmp/vies-node26-step6-browser.log`.
Bước 6 đạt theo bộ test hiện có; kết quả QC chức năng bổ sung ở bước 7 bên dưới.
Triển khai production ở bước 8 chưa thực hiện.

## 7. Kiểm tra chức năng

- [x] Kiểm nhanh trang sản phẩm/tìm kiếm, lưu nội dung admin, upload/hiển thị
  ảnh và gửi form bằng dữ liệu/đích nhận test; kiểm log không có lỗi HTTP 500.

QC ngày 26/12/2026: đạt trên image `vies:node26-step5` (nguồn `12a817a`,
vân tay `2768b8951fb031bc`), Node `v26.15.1`, PostgreSQL/media tạm riêng.
HEAD `c2e236b` chỉ đổi tài liệu và `.nvmrc` so với nguồn này; lượt kiểm không
gồm thay đổi dependency chưa commit của workspace. Đã kiểm qua UI: đăng nhập,
tạo/sửa/lưu sản phẩm rồi mở lại; danh sách/chi tiết và tìm kiếm; upload PNG với
ba kích thước do `sharp` tạo và thumbnail hiển thị; gửi form Contact cả khi chưa
đăng nhập, đối chiếu submission trong admin. Không ghi nhận HTTP 500; console
CLI cuối lượt không có lỗi/cảnh báo. Chưa kiểm gửi email thật (không có email
adapter, form test không cấu hình email). Đã dọn container và dữ liệu tạm.

## 8. PR, triển khai và rollback

- [x] Kiểm diff đúng phạm vi, không kèm migration ngoài ý muốn; chỉ commit/push,
  không tự tạo PR. Nếu được yêu cầu tạo PR, đính kèm kết quả kiểm và đợi CI xanh.
- [ ] Trước triển khai: xác nhận backup PostgreSQL/media và lưu image/commit cũ;
  chỉ triển khai qua luồng CI/Dokploy khi được yêu cầu.
- [ ] Sau triển khai: xác nhận `/version.txt`, Node `v26.15.1` trong container,
  chức năng chính và log. Nếu rollback, dùng bản cũ sau khi kiểm tương thích DB
  với migration đã chạy; không khôi phục DB đè dữ liệu mới.

Đã rà diff so với `origin/main` (`6e9ab409`): không đổi mã ứng dụng hay migration;
giữ ngoài commit các thay đổi có sẵn ở `.gitignore`, `package.json`,
`pnpm-lock.yaml` và mockup. Trước triển khai, production trả vân tay
`6ada211a4b942dca`. Chưa xác nhận được backup PostgreSQL/media, image production
cũ hoặc quyền truy cập VPS/Dokploy; chưa đưa nhánh nâng Node lên `main`.

## Tài liệu đối chiếu

- [Node 26.15.1](https://nodejs.org/en/download/archive/v26.15.1)
- [Lịch hỗ trợ Node.js](https://nodejs.org/en/about/previous-releases)
- [Corepack: cài đặt và phạm vi đóng gói](https://github.com/nodejs/corepack#how-to-install)
- [Yêu cầu cài Payload](https://payloadcms.com/docs/getting-started/installation)

Tài liệu Payload hiện tại không thay thế kiểm thử các phiên bản dependency đang
khóa trong repo. Chưa xác minh tag Docker hay môi trường production trong bước 1.
