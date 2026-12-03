# Golden dataset (NAV / TWR / phí / xuất nhập tồn)

Mục tiêu: chứng minh core mới tính **khớp chính xác** với kết quả đang chạy thật ở `finsupport`
(và Bravo/Misa) trước khi cắt hệ thống cũ.

```
tests/golden/
  nav/   NAV khách hàng QLDM / NAV quỹ theo ngày         (nguồn: tcam_qlts_nav, tcsc_fin_tcgf_nav)
  twr/   TWR khách hàng / nhóm / toàn TCAM so VN-Index     (nguồn: tcam_qlts_twr, tcam_qlts_twr_nav, result-twr.txt)
  fees/  phí quản lý, phí hiệu suất, phí giả định          (nguồn: tcam_qlts_customer_fee, customer_presumedfee)
  xnt/   xuất nhập tồn, giá vốn, lãi lỗ đã thực hiện       (nguồn: Bravo/Misa SP, tcam_qlts_tong_hop_xuat_nhap_ton)
```

## Định dạng fixture (`<loại>/<mã-khách-hoặc-quỹ>-<YYYY-MM-DD>.json`)

```json
{
  "name": "TCAM-QLDM KH001 2026-11-28",
  "calculator": "tcam.nav",
  "businessDate": "2026-11-28",
  "source": { "system": "finsupport", "collection": "tcam_qlts_nav", "exportedAt": "2026-12-03T10:00:00+07:00" },
  "rounding": "VND",
  "input": { "...": "toàn bộ dữ liệu đầu vào ở dạng string thập phân" },
  "expected": { "nav": "1234567890" }
}
```

Quy tắc:

- Mọi số là **string thập phân** (không dùng JS number), xuất từ Mongo/SQL nguyên bản.
- **Không** đưa dữ liệu định danh thật của khách hàng vào git: ẩn danh mã KH (KH001...), bỏ tên/CMND/tài khoản NH.
- Mỗi loại tối thiểu 5 ngày mẫu (gồm ngày có nạp/rút, ngày gia hạn HĐ, ngày cổ tức).
- Harness `golden.test.ts` tự quét fixture; fixture có `calculator` chưa đăng ký sẽ hiện là `todo`.
