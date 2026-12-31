# VIES Deployment Guide

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   Dokploy Server                     │
│              wedeploy.carp.vn                        │
│                                                      │
│  Project: vies  /  Environment: production           │
│  ┌─────────────────┐    ┌──────────────────────┐    │
│  │     vies-db      │    │       vies-app        │    │
│  │  PostgreSQL 16   │◄───│   Next.js + Payload   │    │
│  │  (port 5432)     │    │   (port 3000)         │    │
│  └─────────────────┘    └──────────────────────┘    │
│                                 │                    │
│                          Traefik Proxy               │
│                                 │                    │
└─────────────────────────────────┼────────────────────┘
                                  │
                       https://vies.com.vn
```

## Environments

| Environment | URL                   | Branch | Build            | Auto-deploy |
|-------------|-----------------------|--------|------------------|-------------|
| Production  | https://vies.com.vn   | main   | Dockerfile       | Qua CI (GitHub Actions) |

> Production runs on the Dokploy project **vies** (environment `production`) with two
> services: **vies-app** (application, custom-git source → `github.com/tant/vies-web.git`,
> Dockerfile build) and **vies-db** (PostgreSQL 16). The app reaches the DB over the
> internal Docker network using the DB service hostname.

### DNS

`vies.com.vn` must have an A record pointing to the Dokploy server's origin IP for
Traefik routing and Let's Encrypt certificate issuance to work.

---

## Database Schema Management

Payload cập nhật schema qua các migration trong `src/migrations/`.

**Khi sửa collection hoặc global:**

1. Chạy `pnpm migrate:create <ten>`, đọc lại file sinh ra, rồi `pnpm migrate` để áp dụng ở local.
2. Commit `src/migrations/` cùng thay đổi code và mở PR. CI báo đỏ nếu thiếu migration.
3. Merge vào `main`. Production **tự chạy migration**, không cần thao tác tay hay quyền vào database.

**Cơ chế trên production:** `prodMigrations` chạy migration còn thiếu khi container mới
khởi tạo Payload. `HEALTHCHECK` trong `Dockerfile` mở `/products` để kích hoạt bước này.
Container cũ tiếp tục phục vụ tới khi container mới healthy. Migration lỗi thì transaction
được hoàn tác, container mới bị loại và CI báo đỏ.

**Migration xóa hoặc đổi tên cột, bảng:** container cũ vẫn chạy trong lúc chuyển bản và
sẽ lỗi nếu cột nó cần đã mất. Tách thành hai lần phát hành: lần đầu thêm cột mới và chuyển
code sang dùng cột mới, lần sau mới xóa cột cũ. Migration đã commit không tự quay lui, nên
cần có bản sao lưu database trước khi phát hành loại này.

`pnpm ci` chạy migration trước build. Build ảnh Docker dùng URL PostgreSQL giữ chỗ.

### Phát hành migration gộp sản phẩm theo SKU

> Production đã chạy migration này ngày 31/12/2026, không có nhóm trùng SKU và không dùng
> manifest. Quy trình dưới đây chỉ áp dụng cho database khác còn ở schema cũ.

1. Từ checkout của bản sẽ phát hành, đặt `DATABASE_URL` và `PAYLOAD_SECRET` cho
   kết nối được cấp quyền triển khai. Chạy `pnpm migrate:status` và
   `pnpm exec tsx scripts/preflightProductMerge.ts` trên schema cũ để lấy nhóm
   published trùng SKU và fingerprint. Đối chiếu số liệu, khóa ngoại, liên kết
   nghiệp vụ và bản ghi migration hiện có. Database từng dùng push cần xác minh
   baseline trước khi tiếp tục nếu Payload báo đang có bản ghi schema dev.
2. Với mỗi nhóm trùng, lưu quyết định của người duyệt trong file JSON theo ví dụ
   bên dưới. `sources`, `sku` và `fingerprint` lấy từ preflight. Chọn ID giữ,
   thứ tự hãng, nguồn nội dung VI/EN, và chính sách danh mục. Các bản ghi nghỉ
   giữ draft và lịch sử tiếp tục gắn với bản ghi cũ. Kiểm liên kết mềm và giữ
   snapshot báo giá lịch sử. Đối chiếu lại tham chiếu lạ hoặc khóa biên tập trước
   khi chạy. Khi preflight xác nhận không có nhóm trùng, file có thể để trống cấu
   hình nếu môi trường cũng không có alias đã duyệt.
3. Dừng mọi tiến trình ghi sản phẩm và hãng, thử restore từ backup và xác minh
   bản sao trước khi chạy trên đích. Đặt `VIES_PRODUCT_MERGE_MANIFEST` thành
   đường dẫn tuyệt đối đến file đã duyệt. Chạy `pnpm migrate` bằng một tiến
   trình duy nhất từ checkout sẽ phát hành. Dùng cùng ánh xạ alias đã duyệt trên
   mọi container app qua một file gắn read-only. Trên database đã gộp, Payload
   đối chiếu mã kiểm của danh sách alias trong schema trước khi phục vụ.
4. Xác minh kết quả gộp, lịch sử và redirect trên cả hai locale, rồi đưa bản app
   mới vào phục vụ và mở ghi. Với CI triển khai tự động khi merge vào `main`,
   điều phối bước 3 trong cửa sổ bảo trì trước khi kích hoạt deploy. Khi cần quay
   lui sau commit, khôi phục backup đã kiểm và bản app tương thích.

Sau migration hoặc lệnh CLI ghi trực tiếp vào catalog, tạo lại các container web
qua luồng CI để bỏ cache Next cục bộ. Dockerfile tạo cache bên trong container và
volume production dùng cho media. Nếu hạ tầng đích có mount cache dùng chung hoặc
cache HTML ở CDN, xóa cache catalog tại đó trước khi mở lại lưu lượng. Kiểm
trang chủ, bộ lọc sản phẩm, sitemap và chuyển hướng legacy ở cả VI và EN
trên bản đang chạy. Thao tác CMS trong runtime Next làm hết hạn cả
`home-data` và `product-filters` cho hai locale.

Ví dụ manifest chỉ dùng ID của fixture. Điền fingerprint thật từ preflight.

```json
{
  "approvedBy": "Người duyệt dữ liệu",
  "approvedAt": "2026-12-30T00:00:00Z",
  "aliases": [{ "slug": "6205-skf", "productId": 101 }],
  "groups": [{
    "sku": "6205",
    "sources": [
      { "id": 101, "slug": "6205-chinh", "status": "published", "brandId": 11 },
      { "id": 102, "slug": "6205-skf", "status": "published", "brandId": 12 }
    ],
    "fingerprint": "<fingerprint từ preflight>",
    "canonicalId": 101,
    "brandIds": [11, 12],
    "locales": { "vi": 101, "en": 102 },
    "sharedFields": "keep-canonical",
    "categories": "union",
    "retirement": "keep-draft",
    "history": "keep-parent",
    "references": "reviewed"
  }]
}
```

---

## Developer Workflow

### Local Development

```bash
# Start PostgreSQL
docker compose up postgres -d

# Install dependencies
pnpm install

# Apply migrations, then run the dev server
pnpm migrate
pnpm dev
```

App runs at http://localhost:3000
Admin panel at http://localhost:3000/admin

### Making Changes

```bash
# 1. Create a feature branch
git checkout -b feature/my-change

# 2. Make your changes and test locally
pnpm dev

# 3. Run tests
pnpm test:int          # Unit tests (Vitest)
pnpm test:e2e          # E2E tests (Playwright)

# 4. Commit
git add .
git commit -m "feat: describe your change"

# 5. Push and create a PR targeting `main`
git push origin feature/my-change
# CI xanh → merge vào `main` → tự migrate và triển khai lên vies.com.vn
```

---

## Triển khai production qua CI (SDO-300)

Cửa duy nhất ra production là [`.github/workflows/ci.yml`](.github/workflows/ci.yml), theo chuẩn chung của mọi ứng dụng trên Dokploy:

1. **PR vào `main`** → `Bo kiem` (lint, typecheck, kiểm thiếu migration) và `Dung anh Docker` (build đúng Dockerfile, so vân tay, chạy ảnh với PostgreSQL trống rồi mở các trang chính).
2. **Push `main`** → chạy lại hai job trên; xanh thì `Trien khai` gọi webhook `refreshToken` của Dokploy và đợi `https://vies.com.vn/version.txt` khớp vân tay của commit vừa đẩy ([`scripts/van-tay.sh`](scripts/van-tay.sh)), tối đa 15 phút. Sau đó [`scripts/kiem-trang.sh`](scripts/kiem-trang.sh) mở các trang đọc database; trang nào không trả 200 thì CI đỏ.

Đỏ ở bất kỳ bước nào thì production giữ nguyên container cũ.

- Repo **cố ý không có webhook** trỏ thẳng Dokploy (webhook cũ đã gỡ) — đừng thêm lại, nếu không commit sẽ lên production mà không qua bộ kiểm. App `vies-app` phải bật **autoDeploy** (webhook `refreshToken` cần cờ này).
- Secret repo `DOKPLOY_DEPLOY_URL` = `https://wedeploy.carp.vn/api/deploy/<refreshToken>`. App bị tạo lại thì `refreshToken` đổi, phải cập nhật secret.
- Chạy lại triển khai không cần commit mới: Actions → CI → Run workflow trên `main`.
- Build-arg Umami (`NEXT_PUBLIC_UMAMI_*`) và `PAYLOAD_SECRET` vẫn khai trong Dokploy; build ở CI chỉ để kiểm nên chạy không cần chúng.

> Môi trường staging (`staging.vies.com.vn`) đã gỡ ngày 08/08/2026. Mục bên dưới giữ lại để tra cứu.

## Staging Deployment

### Prerequisites

- Access to [Dokploy dashboard](https://wedeploy.carp.vn)
- Git push access to `https://github.com/tant/vies-web.git`

### How It Works

1. **Push to `staging`** → Dokploy detects the change and triggers a build
2. **Docker build** → Multi-stage build using the project `Dockerfile`
3. **Apply migrations** → Run `pnpm migrate` on the staging database before starting the new container
4. **Live** → App is accessible at `https://staging.vies.com.vn`

### Deploy Manually from Dokploy

1. Go to https://wedeploy.carp.vn
2. Navigate to **Projects → vies → staging**
3. Click on **vies-app** service
4. Click **Deploy** (or **Redeploy**)
5. Monitor the build logs in the **Deployments** tab

### Environment Variables

These are configured in Dokploy under the app service settings:

| Variable               | Description                          | Example                                              |
|------------------------|--------------------------------------|------------------------------------------------------|
| `DATABASE_URL`         | PostgreSQL connection string         | `postgresql://vies:pass@vies-staging-db:5432/vies`   |
| `PAYLOAD_SECRET`       | Auth token encryption key (64+ chars)| `<random-string>`                                    |
| `NEXT_PUBLIC_SITE_URL` | Public URL for SEO and media links   | `https://staging.vies.com.vn`                        |

> **Build args**: `PAYLOAD_SECRET` and `NEXT_PUBLIC_SITE_URL` must also be set as **build-time arguments** in Dokploy. `DATABASE_URL` uses a placeholder at build time (hardcoded in Dockerfile) and the real value is injected at runtime.

### Database

- **Service**: `vies-staging-db` (PostgreSQL 16 Alpine)
- **Internal hostname**: `vies-staging-db` (accessible from app via Docker network)
- **Credentials**: Configured in Dokploy database service settings
- **Backups**: Configure automated backups in Dokploy → Database → Backups

### Media Files

Uploaded media files are stored at `/app/media` inside the container. A **persistent
volume** (`vies-media`) is mounted at this path in the production app so uploads survive
redeployments. To inspect/recreate in Dokploy: **vies-app → Advanced → Volumes**, mount
`/app/media` as a volume.

> **Important:** media files live on the server's volume, not in the database. Running
> `pnpm seed` from a laptop writes media to the *local* disk, so those files never reach
> production. Seed media must be generated **on the server** (see Seeding below).

### Rendering

Content pages (`home`, `products`, `news`, `services`, `contact`, and detail pages) use
`export const dynamic = 'force-dynamic'` so they always render from the live database.
This is required because the Docker image is built with a placeholder `DATABASE_URL`
(see Build args), so static prerendering at build time would bake in empty content.

### Seeding Production

The production database starts empty. To populate it (globals + demo catalog) with media
landing on the server volume, run the seed **inside the app container**, not locally.
The repo includes an exportable `seedData()` (`scripts/seed.ts`); wire it to a temporary
guarded route or container command, run once, then remove it. A local `pnpm seed` only
works against a database you can reach and stores media on the local disk.

---

## Docker Build (Local Testing)

```bash
# Build the Docker image locally
docker build \
  --build-arg PAYLOAD_SECRET="test-secret-for-local-build-only" \
  --build-arg NEXT_PUBLIC_SITE_URL="http://localhost:3000" \
  -t vies:local .

# Run it
docker run -p 3000:3000 \
  -e DATABASE_URL="postgresql://vies:vies_dev@host.docker.internal:5432/vies" \
  -e PAYLOAD_SECRET="test-secret-for-local-build-only" \
  -e NEXT_PUBLIC_SITE_URL="http://localhost:3000" \
  -v vies_media:/app/media \
  vies:local
```

---

## Seed Data

To populate staging with test data:

```bash
# SSH into the Dokploy server, or run locally pointing at the staging DB:
pnpm seed
```

Or from Dokploy terminal in the app service container.

---

## Troubleshooting

**Build fails:**
- Check Dokploy build logs under **Deployments** tab
- Common cause: Missing build-time env vars (PAYLOAD_SECRET, NEXT_PUBLIC_SITE_URL)
- Verify the database service is running before building
- `ERR_PNPM_UNSUPPORTED_ENGINE` during `pnpm i`: the toolchain pulled a pnpm major newer
  than `engines.pnpm`. The `packageManager` field in `package.json` pins the exact pnpm
  version corepack uses — keep it in sync with `engines.pnpm`.

**"cannot connect to Postgres" lines during the Docker build are expected.** `next build`
boots Payload against the placeholder `DATABASE_URL` (no DB at build time); the real
connection is used at runtime, when `prodMigrations` also applies pending migrations. The build still
succeeds.

**App crashes on startup:**
- Check container logs in Dokploy
- Usually a DATABASE_URL connection issue — verify the DB service hostname matches

**Media files missing after redeploy:**
- Ensure persistent volume is mounted at `/app/media`
- Check Dokploy → vies-app → Advanced → Volumes

**Migration fails:**
- Trên production, container cũ vẫn phục vụ. Xem log container mới trong Dokploy, sửa migration rồi mở PR mới.
- Giữ writers dừng và kiểm lỗi trong log.
- Chạy `pnpm migrate:status`, đối chiếu schema và dữ liệu với kiểm kê trước khi thử lại.
- Nếu migration đã commit và cần quay lui, dùng backup đã kiểm cùng bản app tương thích.

### Bật xác thực báo giá

1. Đối chiếu ID form **Quote Request**, nhãn trường, nội dung từng locale và template email trong CMS của môi trường đích. Đặt `QUOTE_REQUEST_FORM_ID` bằng ID đã xác nhận trên tiến trình chạy lệnh và app.
2. Sau khi chạy migration schema, chạy `pnpm exec tsx scripts/updateQuoteForm.ts` để xem dữ liệu cần bổ sung. Tạm dừng chỉnh form trong CMS rồi chạy lại với `--apply`. Lệnh chỉ ghi danh sách trường khi có trường thiếu và giữ cấu hình email. Chạy lại chế độ xem để xác nhận không còn trường thiếu. Nếu form có email, thử mẫu với hãng có giá trị và hãng trống trên môi trường thử.
3. Bật `QUOTE_VALIDATION_ENABLED=1` cùng bản client gửi `productId` và `brandId` qua `submissionData`. Trước khi phát hành client đó, để cờ tắt để form báo giá hiện tại tiếp tục gửi được. Khi bật, mọi submission của form báo giá đều cần `productId`.
4. REST dùng `?locale=vi` hoặc `?locale=en`. GraphQL dùng đối số `locale` của mutation. ID gửi ở dạng chuỗi. Với sản phẩm không có hãng, bỏ cặp `brandId` hoặc gửi chuỗi rỗng. Server lưu tên, SKU và hãng theo dữ liệu đã xác minh, với fallback tên tiếng Việt.
