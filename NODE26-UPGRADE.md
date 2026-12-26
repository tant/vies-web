# Kế hoạch nâng Node.js lên v26

Mục tiêu: đồng bộ Node.js local, Docker development, CI và container production lên
26.15.1; giữ pnpm 12.29.0. Xác minh lại bản vá và tag Docker trước khi cài đặt.

Chỉ thực hiện từng bước theo phạm vi đã được yêu cầu. Đã hoàn tất phần local
của bước 1 và bước 2–4; chưa thực hiện bước 5–8.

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
nvm use 26.15.1
npm install -g pnpm@12.29.0
node --version
pnpm --version
```

- [x] Bỏ `.nvmrc` theo yêu cầu người dùng; tự chọn bằng `nvm use 26.15.1`.
- [x] Giữ nguyên Node mặc định toàn máy để tránh ảnh hưởng dự án khác.

Shell của phiên agent ban đầu vẫn chọn Node 24.9.0. Các lệnh cập nhật và
typecheck ở bước 3 đã chạy với thư mục binary Node 26.15.1 đứng đầu `PATH`.
Trong terminal khác, chạy `nvm use 26.15.1` rồi kiểm `node --version` trước khi tiếp tục.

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

Bước 4 đã sửa Dockerfile và kiểm `git diff --check`; chưa commit/push phần
này. CI và Compose vẫn dùng Node 24 cho tới bước 5, nên nhánh nâng cấp chưa
sẵn sàng merge/deploy.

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

- [ ] `docker-compose.yml`: đổi image app thành `node:26.15.1-alpine`.
- [ ] Thay command app bằng:

```yaml
command: >-
  sh -c "npm install -g pnpm@12.29.0 &&
  pnpm install --frozen-lockfile &&
  pnpm dev"
```

- [ ] `.github/workflows/ci.yml`: đổi `node-version` thành `'26.15.1'`.
- [ ] Thay bước `corepack enable` bằng `npm install -g pnpm@12.29.0`.
- [ ] README: cập nhật yêu cầu Node 26.15.1 và pnpm 12.29.0, hướng dẫn chọn
  Node và cài pnpm.

## 6. Cài lại và kiểm tra

Trước mỗi việc nặng (typecheck toàn repo, build, chạy app hoặc toàn bộ test),
đọc và làm theo [playbook RAM local](/home/kienta/dev/software-team-skills/references/ram-local.md).
Đường dẫn tuyệt đối: `/home/kienta/dev/software-team-skills/references/ram-local.md`.

```bash
cat ~/.config/software-team/ram-limit
free | awk '/^Mem:/ {printf "%d\n", $3/$2*100}'
```

Nếu file ngưỡng thiếu/sai hoặc RAM vượt ngưỡng, tạm hoãn việc nặng theo playbook.

- [ ] Dừng dev server của dự án, cài lại dependency dưới Node 26:

```bash
rm -rf node_modules .next
pnpm install --frozen-lockfile
```

- [ ] Chạy tuần tự, kiểm RAM trước các việc nặng:

```bash
pnpm run lint
pnpm exec tsc --noEmit
pnpm run build
docker build --pull -t vies:node26 .
docker run --rm --entrypoint node vies:node26 --version
```

Kết quả lệnh cuối phải là `v26.15.1`.

- [ ] Chuẩn bị PostgreSQL và biến môi trường dành riêng cho test.
- [ ] Xác nhận dev server mà Playwright tái sử dụng cũng trỏ tới database test.
- [ ] Chạy integration và E2E:

```bash
pnpm run test:int
pnpm exec playwright install chromium
pnpm run test:e2e
```

Test có tạo/xóa dữ liệu và tài khoản; không dùng database production.
Payload local đang bật `push: true`.

- [ ] Nếu dùng Compose: cài lại dependency trong volume `node_modules` dưới Node
  26, giữ volume PostgreSQL. Không dùng `docker compose down -v` vì xóa cả DB.
- [ ] Kiểm lỗi native dependency trên Alpine, đặc biệt `sharp` và `esbuild`.
- [ ] Chạy một lượt kiểm với cảnh báo deprecation được bật vì các script hiện
  đang đặt `--no-deprecation`.

## 7. Kiểm tra chức năng

- [ ] Trang chủ, danh sách/chi tiết sản phẩm, tìm kiếm, đổi ngôn ngữ.
- [ ] Đăng nhập admin, sửa và lưu nội dung.
- [ ] Upload và hiển thị ảnh qua `sharp`.
- [ ] Form liên hệ/báo giá, dùng dữ liệu và đích nhận dành cho test.
- [ ] Log khởi động, kết nối PostgreSQL và lỗi HTTP 500.

CI hiện chỉ kiểm lint, typecheck và dựng Docker; CI xanh chưa thay thế các bước
integration, E2E và kiểm chức năng trên.

## 8. PR, triển khai và rollback

- [ ] Kiểm diff và chỉ đưa thay đổi thuộc đợt nâng Node vào commit.
- [ ] Mở PR, đính kèm kết quả kiểm; đợi job `kiem` và `anh` xanh.
- [ ] Xác nhận backup PostgreSQL/media và lưu image/commit production cũ.
- [ ] Kiểm không mang theo migration ngoài phạm vi: production tự chạy pending
  migrations khi khởi động.
- [ ] Khi được yêu cầu triển khai, merge theo luồng hiện có; CI gọi Dokploy
  dựng lại Dockerfile.
- [ ] Xác nhận `/version.txt` khớp và kiểm Node trong container production:

```bash
docker exec <ten-container-app> node --version
```

- [ ] Kiểm lại chức năng chính và log production.
- [ ] Nếu cần rollback, dùng image/bản triển khai cũ; nếu migration đã chạy,
  đánh giá tương thích DB trước khi quay lại. Không tự khôi phục DB đè dữ liệu mới.

Theo CI trong repo, ứng dụng chạy bằng Docker trên Dokploy. Cần xác nhận cấu hình
thực tế; không cần nâng Node trên host VPS nếu host chỉ chạy container ứng dụng.

## Tài liệu đối chiếu

- [Node 26.15.1](https://nodejs.org/en/download/archive/v26.15.1)
- [Lịch hỗ trợ Node.js](https://nodejs.org/en/about/previous-releases)
- [Corepack: cài đặt và phạm vi đóng gói](https://github.com/nodejs/corepack#how-to-install)
- [Yêu cầu cài Payload](https://payloadcms.com/docs/getting-started/installation)

Tài liệu Payload hiện tại không thay thế kiểm thử các phiên bản dependency đang
khóa trong repo. Chưa xác minh tag Docker hay môi trường production trong bước 1.
