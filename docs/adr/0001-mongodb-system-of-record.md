# ADR 0001 — MongoDB làm database chính

- Ngày: 03/12/2026 · Trạng thái: Chấp nhận (quyết định của anh Khánh)
- Bối cảnh: review kiến trúc ban đầu đề xuất PostgreSQL cho sổ cái (constraint trigger, REVOKE UPDATE/DELETE). Chủ dự án chọn MongoDB để thống nhất với hạ tầng/kỹ năng hiện có của `finsupport`.

## Quyết định

MongoDB (replica set) là system-of-record. Bù đắp các bảo đảm mà Postgres có sẵn:

| Bảo đảm              | Postgres (đề xuất cũ)          | MongoDB (áp dụng)                                                                                                   |
| -------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Nguyên tử nhiều bảng | transaction                    | multi-document transaction (`runInTransaction`), cần replica set                                                    |
| Σ Nợ = Σ Có          | CONSTRAINT TRIGGER DEFERRABLE  | `assertBalanced()` trong domain service trước commit + test property                                                |
| Bất biến bút toán    | REVOKE UPDATE/DELETE + trigger | không có API update/delete; user DB của app chỉ `insert/find` trên collection journal (role tùy biến); đảo bút toán |
| Kiểu số chính xác    | `numeric`                      | `Decimal128` + JSON-schema validator `bsonType: decimal` + cấm Number                                               |
| Ràng buộc schema     | DDL                            | `$jsonSchema` validator (validationLevel strict) qua migrate-mongo                                                  |
| Idempotent job       | unique + advisory lock         | unique index `job_runs (job, entity, businessDate)` + lease/compare-and-set                                         |

## Hệ quả

- Phải chạy replica set ở mọi môi trường (kể cả dev/test).
- Báo cáo tổng hợp dùng aggregation pipeline / snapshot collection; cân nhắc collection snapshot theo kỳ cho CĐTK.
- Ở phase ledger, tạo role Mongo riêng cho app: không có quyền `update`/`remove` trên `journal_entries`, `journal_lines`, `audit_log`.
