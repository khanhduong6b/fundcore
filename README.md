# fundcore — Core quản lý quỹ

Core vận hành cho **một công ty** với 3 sổ/quỹ: **TCAM-QLDM** (quản lý danh mục ủy thác), **TCIF**, **TCGF** (quỹ mở).
Mục tiêu: đưa dần nghiệp vụ đang phụ thuộc **Bravo / Misa / Flex** (qua `finsupport`) về thành dữ liệu và logic do core sở hữu.

> Phase 0 (scaffold) — nền tảng kỹ thuật, chưa có nghiệp vụ NAV/phí/sổ cái. `finsupport` không bị sửa.

## Quyết định kiến trúc

| Hạng mục             | Lựa chọn                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kiểu hệ thống        | Modular monolith, 1 repo pnpm workspace                                                                                                                       |
| Ngôn ngữ / framework | Node.js ≥ 22 + TypeScript (strict) + NestJS 11                                                                                                                |
| Database             | **MongoDB** (replica set, bắt buộc để dùng multi-document transaction) qua Mongoose 8                                                                         |
| Tiền / khối lượng    | **Decimal128** trong Mongo ↔ `decimal.js` trong `@fundcore/kernel`. **Cấm JS `number`** (kiểm tra runtime + validator DB + script lint)                       |
| Giao diện            | Server-rendered **Pug** do `apps/api` render (không SPA)                                                                                                      |
| Job EOD              | Process riêng `apps/worker`, **Agenda** (queue lưu trong Mongo, không cần Redis). Idempotency bằng collection `job_runs` unique `(job, entity, businessDate)` |
| Migration            | `migrate-mongo` (collection, JSON-schema validator, index, seed)                                                                                              |
| Test                 | Vitest; `mongodb-memory-server` (replica set) cho integration; khung golden test NAV/TWR/phí/XNT                                                              |
| Chất lượng           | Biome (lint/format), dependency-cruiser (ranh giới module), `scripts/check-no-number-money.mjs`                                                               |
| Phạm vi              | 1 công ty, không multi-tenant; mọi dữ liệu nghiệp vụ mang chiều `fundCode` (TCAM-QLDM / TCIF / TCGF)                                                          |

### Quy tắc sổ cái (áp dụng từ phase ledger)

- Ghi bút toán trong **1 transaction Mongo** (`runInTransaction`), domain service gọi `assertBalanced()` (Σ Nợ = Σ Có) **trước khi commit**.
- `journal_entries` / `journal_lines` **bất biến**: không có API update/delete; sửa sai bằng **bút toán đảo** (`reverseLines`).
- Khóa kỳ (ngày/tháng) + maker-checker; mọi thao tác ghi `audit_log` (append-only).

## Cấu trúc thư mục

```
fundcore/
├─ apps/
│  ├─ api/            NestJS HTTP + Pug views (views/, public/)
│  │  └─ src/controllers  health, dashboard (Pug), reference API, jobs API
│  └─ worker/         Process job EOD: Agenda scheduler + CLI chạy tay/backfill
├─ packages/
│  ├─ kernel/         Money, Quantity, BusinessDate, ROUNDING, assertBalanced (thuần TS, chỉ phụ thuộc decimal.js)
│  ├─ contracts/      DTO công khai (tiền là string thập phân)
│  └─ core/src/       Các module nghiệp vụ (dùng chung cho api & worker)
│     ├─ platform/    config (zod), auth guard (dev/OIDC stub), audit log, job_runs, transaction helper
│     ├─ reference/   sổ/quỹ, chứng khoán, lịch ngày làm việc, hệ thống tài khoản
│     ├─ marketdata/  giá đóng cửa (Decimal128) + ưu tiên nguồn
│     └─ integration/ cổng READ-ONLY Flex/Bravo/Misa, FlexStubAdapter, job mẫu sync-business-days
├─ db/                migrate-mongo config + migrations/
├─ tests/golden/      nav/ twr/ fees/ xnt/ — fixture đối chiếu với finsupport
├─ scripts/           check-no-number-money.mjs
├─ docs/adr/          quyết định kiến trúc
├─ docker-compose.yml mongo (rs0) + migrate + api + worker
└─ .env.example       chỉ tên key, không có bí mật
```

Mỗi module: `domain/` (thuần, không Nest/mongoose) → `application/` (use case, facade) → `infra/` (schema, adapter). Module khác **chỉ** import qua `<module>/index.ts`. Kiểm tra bằng `pnpm boundaries`.

### Bản đồ module (lộ trình)

| Module                                                             | Phase                  | Thay thế nguồn cũ                                                                                        |
| ------------------------------------------------------------------ | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| platform, reference, marketdata, integration                       | **P0** (đã có khung)   | Holiday/Flex isWorkingDay, GroupAccess, StockTradingData                                                 |
| investors, contracts/fees, cash, positions, valuation, performance | **P2 – TCAM-QLDM**     | Bravo `B30BizDoc`, `BravoCashFlow`, `CustomerCashBalance`, `CBfactors`, `tcam_qlts_nav/twr/customer_fee` |
| ledger (CoA, bút toán, kỳ), reporting                              | **P3 – sổ cái + TCIF** | Misa `reportMisaSoNhatKyChung/CanDoiTaiKhoan/TongHopKho`                                                 |
| transfer-agency (sổ CCQ), NAV quỹ, phí DLPP/CTV                    | **P4 – TCGF/CCQ**      | Bravo `B30FundCertificatesTrading`, `vB30NAV`, `usp_Investor_*`, F_PLATFORM                              |
| corporate-actions, compliance (hạn chế đầu tư)                     | **P5**                 | xử lý tay / Flex sự kiện                                                                                 |
| reconciliation, cắt Bravo/Misa                                     | **P6**                 | data-check của finsupport                                                                                |

## Chạy thử

Yêu cầu: Node ≥ 22, pnpm (hoặc `corepack enable`), MongoDB replica set (docker hoặc cài sẵn).

```bash
pnpm install
cp .env.example .env            # điền MONGODB_URI
pnpm build                      # tsc -b (typecheck + build mọi package)
pnpm test                       # unit + golden (không cần DB)
pnpm test:int                   # integration: tự bật mongod replset trong bộ nhớ (lần đầu tải ~80MB)
pnpm lint && pnpm boundaries    # Biome + kiểm tra Number trong schema + ranh giới module

# Với Mongo thật:
pnpm migrate:up                 # tạo collection/validator/index + seed 3 sổ
pnpm job sync-business-days 2026-12-03   # chạy tay job mẫu (chạy lại => skipped)
pnpm start:api                  # http://localhost:3100  (dashboard Pug), /health, /api/v1/...
pnpm start:worker               # scheduler Agenda (mặc định 06:00 T2-T6 giờ VN)
```

Docker (toàn bộ): `docker compose up -d --build` → mở http://localhost:3100.
Mongo local không có docker: chạy `mongod --replSet rs0` rồi `rs.initiate()` trong `mongosh`, URI thêm `directConnection=true`.

### API phase 0

- `GET /health` — trạng thái Mongo + replica set (public)
- `GET /` — dashboard Pug: ngày nghiệp vụ, 3 sổ, job gần đây
- `GET /api/v1/reference/funds`, `GET /api/v1/reference/business-days?from=&to=`
- `GET /api/v1/jobs/runs`, `POST /api/v1/jobs/sync-business-days?date=YYYY-MM-DD` (role admin/ops)

Xác thực phase 0: `AUTH_MODE=dev` (header `x-dev-user`, `x-dev-roles`). Production bắt buộc `AUTH_MODE=oidc` (Entra ID/Office 365 – làm ở phase 1); `loadConfig` chặn dev khi `NODE_ENV=production`.

## Lộ trình

1. **P0 – Scaffold** _(repo này)_: kernel, platform, reference, marketdata, integration (stub), job idempotent, migrations, Pug, test, docker.
   Việc còn lại của P0: CI GitHub Actions; golden dataset TCAM-QLDM ≥ 5 ngày từ `finsupport` (ẩn danh); adapter Flex thật (read-only) cho lịch & giá.
2. **P2 – TCAM-QLDM native trước**: KH/hợp đồng/biểu phí, dòng tiền & phải thu/phải trả, tồn kho + giá vốn, NAV khách, TWR vs VN-Index, phí quản lý/hiệu suất (port `calculateFees`), báo cáo; chạy song song & so khớp hằng ngày với `finsupport`.
3. **P3 – Sổ cái + TCIF**: hệ thống tài khoản, posting rules, bút toán bất biến trong transaction, khóa kỳ; thay SP Misa; báo cáo SSC/KQHĐKD/XNT TCIF.
4. **P4 – TCGF/CCQ**: sổ đăng ký NĐT & CCQ, lệnh mua/bán lại, kỳ định giá, NAV/CCQ, phí DLPP/CTV, hạn chế đầu tư; thay Bravo CCQ.
5. **P5 – Corporate actions + compliance**: cổ tức, thưởng, chia tách, quyền mua, coupon TP; kiểm tra hạn mức trước/sau giao dịch.
6. **P6 – Cắt Bravo/Misa**: sau ≥ 2–3 kỳ đóng sổ khớp số theo từng sổ; Bravo/Misa chuyển read-only/lưu trữ.

## Bảo mật

- Không commit `.env` hay bất kỳ bí mật nào; **không sao chép** `config.js`/`.env`/khóa RSA của `finsupport`.
- Adapter tới Flex/Bravo/Misa chỉ có phương thức đọc; dùng tài khoản DB read-only.
- Fixture golden phải ẩn danh khách hàng.
