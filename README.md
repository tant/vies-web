# VIES - Industrial Bearings & Components

Website cho VIES - Nhà phân phối vòng bi và linh kiện công nghiệp chính hãng (SKF, FAG, NTN, TIMKEN).

## Tech Stack

- **Next.js 16.1** - React framework với App Router
- **PayloadCMS 3.74.0** - Headless CMS
- **PostgreSQL 16** - Database
- **Tailwind CSS 4.1** - Styling
- **next-intl** - Internationalization (VI, EN, KM)
- **Docker** - Containerization

## Development

### Prerequisites

- Node.js 26.15.1
- pnpm 12.29.0
- Docker & Docker Compose

### Quick Start với Docker

```bash
# Start PostgreSQL, then apply migrations from the host with the local .env
docker compose up -d postgres
pnpm install
pnpm migrate

# Use the Compose PostgreSQL hostname inside the app container
docker compose run --service-ports --rm \
  -e DATABASE_URL=postgresql://vies:vies_dev@postgres:5432/vies app

# Access:
# - Frontend: http://localhost:3000
# - Admin: http://localhost:3000/admin
```

### Environment Variables for Local Development

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Update these values in `.env` (generate a secret with `openssl rand -hex 32`):

```env
DATABASE_URL=postgresql://vies:vies_dev@localhost:5432/vies
PAYLOAD_SECRET=<generated-secret>
```

### Local Development (không Docker)

Nếu dùng nvm, chọn phiên bản Node trong `.nvmrc` trước khi cài pnpm.

```bash
# Cài Node nếu máy chưa có, rồi chọn phiên bản
nvm install
nvm use
npm install -g pnpm@12.29.0

# Install dependencies
pnpm install --frozen-lockfile

# Start PostgreSQL
docker compose up postgres -d

# Apply migrations, then run the development server
pnpm migrate
pnpm dev
```

## Project Structure

```
src/
├── app/
│   ├── (frontend)/[locale]/    # Public pages với i18n
│   └── (payload)/              # PayloadCMS admin
├── collections/                 # Payload collections
├── i18n/                       # Internationalization config
└── payload.config.ts           # Payload configuration

messages/                       # Translation files
├── vi.json
├── en.json
└── km.json
```

## Database Backup & Restore

### Backup

```bash
# Create backup (custom format, recommended)
docker exec vies-web-postgres-1 pg_dump -U vies -d vies -F c > data/vies-backup-$(date +%Y%m%d-%H%M%S).dump
```

### Restore on another machine

```bash
# 1. Start PostgreSQL container
docker compose up postgres -d

# 2. Restore from backup
docker exec -i vies-web-postgres-1 pg_restore -U vies -d vies --clean --if-exists < data/vies-backup-YYYYMMDD-HHMMSS.dump
```

## Features

- Product catalog (display only)
- Multi-language support (Vietnamese, English)
- Product search & filtering
- Blog/News section
- Contact form
- Responsive design

## License

MIT
