# Kiểm kê báo cáo quỹ: finsupport → fundcore

> Phạm vi: toàn bộ báo cáo/xuất file/email báo cáo của **TCAM-QLDM** (quản lý danh mục ủy thác), **TCIF**, **TCGF**
> trong `finsupport` (route `route/home.js`, controller `route/tcam/*`, `route/fin/*`, view Angular `public/view/{tcam,cfo}`).
> finsupport **không bị sửa**; fundcore đọc dữ liệu nguồn qua adapter **read-only**.

## 1. Kiến trúc đích trong fundcore

| Thành phần | Vị trí | Vai trò |
|---|---|---|
| `reporting` module | `packages/core/src/reporting/{domain,application,infra}` | Định nghĩa báo cáo, hàm tính thuần (domain), service chạy báo cáo, xuất Excel/PDF |
| Cổng đọc finsupport | `integration/domain/finsupport-ports.ts` → `FinsupportReadPort` | Đọc các collection Mongo của finsupport (`tcam_qlts_*`, `tcam_tcif_*`, `tcsc_fin_tcgf_*`, …) |
| Cổng Bravo/Misa/Flex | `integration/domain/ports.ts` | Đọc SQL Server Bravo (TCAM, BranchCode `A02`), Misa (TCIF), Flex (Oracle/API) – chỉ `SELECT`/view |
| Adapter | `integration/infra/*` | `FINSUPPORT_MODE=mongo|fixture|off`, `BRAVO_MODE=sql|fixture|off`… cấu hình qua env |
| Export | `reporting/infra/export/*` | Excel (ExcelJS, dùng lại template của finsupport đã làm sạch), PDF (puppeteer-core + Chrome/Edge có sẵn) |
| Giao diện | `apps/api/views/reports/*.pug`, `/reports/...` | Trang Pug server-rendered: danh mục báo cáo, form tham số, bảng kết quả, nút tải xlsx/pdf |
| API | `/api/v1/reports/:id`, `/api/v1/reports/:id/export.{xlsx,pdf}` | JSON (tiền là chuỗi thập phân) + file |

Nguyên tắc port:

* Tính toán tiền bằng `Money`/`Decimal` của kernel (không dùng JS number). Số liệu float từ Mongo cũ được chuyển sang chuỗi thập phân tại adapter.
* Logic được port **trung thành** với finsupport (kể cả quy ước đếm ngày, làm tròn `Math.round` → `ROUND_HALF_UP` về 0 chữ số).
  Khác biệt cố ý duy nhất: không còn sai số dấu phẩy động (chênh lệch ≤ 1 VND so với số finsupport đã lưu).
* Với báo cáo finsupport chỉ *đọc kết quả job đã lưu* (vd. `CustomerFee`), fundcore vừa đọc số đã lưu vừa **tính lại** bằng hàm đã port
  và hiển thị cột chênh lệch → dùng làm đối soát/golden khi chạy song song.

Chú thích trạng thái: ✅ đã port · 🟡 port một phần · ⏳ chưa port · ⛔ bị chặn (thiếu nguồn/template).

## 2. TCAM-QLDM (ủy thác đầu tư)

| # | Báo cáo (finsupport) | Route / hàm nguồn | Dữ liệu nguồn | Xuất file / email | Đích fundcore | Trạng thái |
|---|---|---|---|---|---|---|
| Q1 | Danh mục khách hàng (vốn cam kết, vốn hiện tại, HWM, NAV, CP, tiền, CB, phí, TWR từ đầu HĐ) | `/tcam/getDanhMucKhachHang`, `/tcam/danhmuc/data` (`getDanhMucKhachHang`, `getDanhMucKhachHangReport`, `jobSaveDanhMucTabData`) | `tcam_qlts_customer`, `…_nav`, `…_bravo_cashflow`, `…_customer_cashbalance`, `…_customer_fee`, `…_twr` | – | `reporting` `tcam.danh-muc` | ⏳ |
| Q2 | Phí quản lý + thưởng hiệu suất theo ngày | `/tcam/fee/details` (`calculateFees`, `jobSaveCustomerFee`, `getFeeDetails`) | `…_customer_fee`, `…_bravo_b30bizdoc`, `…_nav`, `…_bravo_cashflow` | – | `tcam.fees` (đọc + tính lại) | ⏳ |
| Q3 | Phí giả định đến ngày kết thúc HĐ | `/tcam/presumedFee/details` (`calculatePresumedFees`) | `…_customer_presumedfee` + như Q2 | – | `tcam.presumed-fees` | ⏳ |
| Q4 | Phí tại kỳ chốt sổ (dataFee QLDM) | `/tcam/qldm/dataFee`, `/tcam/qldm/feeDetail` (`getDataFeeQLDM`, `getFeeDetailQLDM`) | như Q2 + `…_cbfactors` (NB607) | – | `tcam.fee-qldm` | ⏳ |
| Q5 | NAV khách hàng theo ngày | `/tcam/group/getNavs` | `…_nav`, `…_customer` | – | `tcam.navs` | ⏳ |
| Q6 | TWR khách hàng/nhóm/TCAM + VNINDEX | `/tcam/customer/twr/all` (`getAllTwrByCustomer`, `enrichTwrWithVnindexRaw`) | `…_twr`, `…_group`, MDDS `VNINDEX` | – | `tcam.twr` | ⏳ |
| Q7 | Vốn hiện tại theo thời gian | `/tcam/getCurrentCapital` | `…_current_capital` | – | `tcam.current-capital` | ⏳ |
| Q8 | Dòng tiền Bravo (cashflow v2) | `/tcam/cashflow-v2`, `/filter-options` | `…_bravo_cashflow_v2`, danh mục TK/khoản mục | – | `tcam.cashflow` | ⏳ |
| Q9 | Thống kê GD theo CTCK + cảnh báo ngưỡng | `/cfo/tcam/total-transvalue`, `/download/total-transvalue` | Bravo SQL `vB30VSD` (BranchCode A02), `tcam_config_report` (ngưỡng) | Excel template `template_QLDM_THỐNG KÊ GIAO DỊCH.xlsx` | `tcam.total-transvalue` | ⏳ |
| Q10 | Báo cáo PCRT (phòng chống rửa tiền) | `/tcam/report/PCRT`, `/download` | `tcam_qlts_customer`, cashflow | Excel `template_BC QLDM_PCRT.xlsx` | `tcam.pcrt` | ⏳ |
| Q11 | Pro.trade (daily report TCAM) | `/tcam/pro-trade`, `/tcam/download/pro-trade` | xuất nhập tồn TCAM, giá thị trường | Excel `template_TCAM_Pro.trade.xlsx` | `tcam.pro-trade` | ⏳ |
| Q12 | Báo cáo khách hàng (PDF vi/en) + gửi mail | `/tcam/customer/exportPdf`, `sendMailPdf`, `sendMailPdfFromPreview` (`pdfGenerator.js`) | NAV, TWR, danh mục CP, phí | PDF Puppeteer `customer_template_{vi,en}.html`, nodemailer | `tcam.customer-statement` | ⏳ |
| Q13 | Danh mục CP theo nhóm/khách hàng | `/tcam/group/getPorfolioStock`, `/tcam/customer/all` | `…_portfolio_stock`, Flex (KH đặc biệt) | – | `tcam.portfolio-stock` | ⏳ |
| Q14 | CB factors / số dư tiền | `/tcam/group/cbfactors`, `/customer/cbfactors`, `/customer/cashbalance` | `…_cbfactors`, `…_customer_cashbalance`, Flex | – | `tcam.cb-factors` | ⏳ |
| Q15 | Tổng hợp đầu tư KH | `/tcam/customer/investmentSummary` | NAV, cashflow | – | `tcam.investment-summary` | ⏳ |
| Q16 | Trade summary | `/tcam/tradeSummary` | lệnh khớp | – | `tcam.trade-summary` | ⏳ |
| Q17 | PL7, PL5 (báo cáo NĐT ủy thác cho UBCK) | `/tcam/getReportPL7`, `/tcam/report/pl5` | KH, HĐ, NAV, phí | – | `tcam.pl7`, `tcam.pl5` | ⏳ |
| Q18 | Bảng kê thuế TNCN + gửi mail | `/tcam/bangke-tncn` (+send-email) | cashflow, cổ tức | email | `tcam.bangke-tncn` | ⏳ |
| Q19 | KHTC: bảng kê chứng từ, cổ tức, danh mục (+tải, gửi mail) | `/tcam/report-khtc/*` | Bravo, Flex | Excel template `public/view/tcam/guide/BaoLong_*.xlsx` | `tcam.khtc-*` | ⛔ template không có trong repo finsupport (thư mục `guide` không tồn tại) |
| Q20 | Báo cáo định kỳ, tổng quan KH, NAV theo tháng, chốt sổ | `/tcam/report/{dinhky/data,tongQuanKhachHang,nav-by-month,chotSo}` | NAV, KH | – | `tcam.dinh-ky`… | ⏳ |
| Q21 | Phân bổ kết quả GD (gửi ngân hàng) + email | `/tcam/allocation/*`, `/tcam/sendEmailAllocationReport` | `…_allocation` | Excel `BangPhanBo_template.xlsx`, `template mới_phân bổ internal.xlsx` | `tcam.allocation` | ⏳ |
| Q22 | Email phí quản lý | `/tcam/mngt-fee/send-email` | `…_customer_fee` | email | `tcam.mngt-fee-email` | ⏳ |
| Q23 | Data check (protrade, cash, nav) | `/tcam/data-check/*` | file upload + Bravo/Flex | Excel | `tcam.data-check-*` | ⏳ |
| Q24 | Tổng hợp xuất nhập tồn / theo tháng / mua bán | `/tcam/tonghopxuatnhapton`, `/tcam/portfolioByMonth`, `/tcam/buySell`, `/tcam/sendPortfolioEmail` | `tcam_qlts_*` xuất nhập tồn | email HTML | `tcam.xnt` | ⏳ |

### TCAM (công ty / CFO) – không thuộc QLDM nhưng nằm cùng menu
| # | Báo cáo | Route | Nguồn | Xuất | Trạng thái |
|---|---|---|---|---|---|
| C1 | eKYC/eSign logs | `/cfo/tcam/report-ekyc-esing-logs` (+download) | log eKYC/eSign | Excel `template_TCAM_EKyc_ESign_logs.xlsx` | ⏳ |
| C2 | OPEX (theo phòng/tháng, quản trị) | `/cfo/tcam/opex-*` | Bravo chi phí | – | ⏳ |
| C3 | NAV report (setting/confirm) | `/cfo/tcam/nav-report` | NAV | – | ⏳ |
| C4 | BC KQKD gửi IC (PDF, email) | `/cfo/tcam/report-ic/*` | KQHĐKD | PDF + email | ⏳ |
| C5 | BC QTRR | `/cfo/tcam/download/report-qtrr` | nhiều nguồn | Word `template_TCAM_Bao_cao_QTRR.docx` | ⏳ |
| C6 | BCHĐ tháng/năm | `/cfo/tcam/report-bchd(-year)` | nhiều nguồn | Word `template_TCAM_BaoCaoThang_HoatDong.docx` | ⏳ |
| C7 | KQHĐKD, bảng CĐKT 1125 | `/tcam/report/kqhdkd/kqhdkd`, `/balance-sheet-1125` | Bravo | – | ⏳ |
| C8 | Dữ liệu cung cấp KSNB | (trong tcamController) | KH, NAV, phí 3 quỹ | Excel `template_TCAM_TCIF_TCGF-Du lieu cung cap KSNB.xlsx` | ⏳ |

## 3. TCIF

| # | Báo cáo | Route / hàm | Nguồn | Xuất | Đích | Trạng thái |
|---|---|---|---|---|---|---|
| F1 | NAV cuối ngày | `/cfo/tcif/report-nav-daily`, `/export/report-nav-daily` (`getDataReportNavDaily`) | Misa (`SQL_SERVER_TCAM_TCIF`), `tcam_tcif_*` | Excel `template_TCIF.Bc NAV cuoi ngay.xlsx` | `tcif.nav-daily` | ⏳ |
| F2 | Hoạt động đầu tư (danh mục & khác) | `/cfo/reports/investment-activities` (+download/confirm) | Misa, xuất nhập tồn | Excel | `tcif.investment-activities` | ⏳ |
| F3 | KQHĐKD | `/tcif/report/kqhdkd/kqhdkd` | Misa | – | `tcif.kqhdkd` | ⏳ |
| F4 | CĐTS D27 series, cơ cấu tài sản, quy mô tài sản | `/tcif/report/{cdts/d27-series,asset-structure,asset-scope}` | Misa | – | `tcif.asset-*` | ⏳ |
| F5 | ROA/ROAE, hiệu quả (kỳ, lũy kế) | `/tcif/report/{roa-roae,performence,performence-luyke}` | Misa, NAV | – | `tcif.performance` | ⏳ |
| F6 | Investment / income statement spotlight | `/tcif/report/{investment-spotlight,income-statement-spotlight}` | Misa | – | `tcif.spotlight` | ⏳ |
| F7 | BC KQKD gửi IC | `/cfo/tcif/report-ic/*` | KQHĐKD | PDF + email, Word `template_TCIF_BCKQKD.docx` | `tcif.report-ic` | ⏳ |
| F8 | Tổng hợp xuất nhập tồn / theo tháng / pro-trade / email | `/tcif/{tonghopxuatnhapton,portfolioByMonth,pro-trade,sendPortfolioEmail}` | `tcam_tcif_*` | email HTML | `tcif.xnt`, `tcif.pro-trade` | ⏳ |

## 4. TCGF

| # | Báo cáo | Route / hàm | Nguồn | Xuất | Đích | Trạng thái |
|---|---|---|---|---|---|---|
| G1 | Báo cáo tháng (+PDF, email) | `/cfo/tcgf/getDataMonthReport`, `exportPdfTcgfMonth`, `sendEmailTcgfMonth` | `tcsc_fin_tcgf_*`, Bravo | PDF + email | `tcgf.monthly` | ⏳ |
| G2 | Báo cáo tuần (+PDF, email) | `/cfo/tcgf/getDataWeekReport`, `exportWeekPdf`, `sendReportTCGFWeek` | như G1 | PDF + email | `tcgf.weekly` | ⏳ |
| G3 | KQHĐKD, tài sản ròng series, file công thức | `/cfo/tcgf/report/kqhdkd`, `/tai-san-rong-series`, `downloadFormula` | `tcsc_fin_tcgf_*` | Excel `TCGF_formula.xlsx` | `tcgf.kqhdkd` | ⏳ |
| G4 | NAV hằng ngày (+nhập tay, email) | `/cfo/tcgf/nav-report-daily` (+manual-input, send-email), `/nav-report/preview` | Bravo, `tcsc_fin_tcgf_*` | email HTML | `tcgf.nav-daily` | ⏳ |
| G5 | NAV CCQ (sync/publish) | `/cfo/tcgf/navccq` | Bravo sổ CCQ | – | `tcgf.navccq` | ⏳ |
| G6 | Kết quả giao dịch, hiệu quả vendor, giá trị GD theo KH | `/cfo/tcgf/{trading-result,vendor-performance,total-transvalue-by-customer}` | Bravo/Flex | email cảnh báo | `tcgf.trading-*` | ⏳ |
| G7 | Hoa hồng CTV | `/cfo/tcgf/dataCommissionFee` (+detail) | `tcsc_fin_tcgf_*` | – | `tcgf.commission` | ⏳ |
| G8 | Chỉ tiêu giới hạn | `/cfo/tcgf/limited-indicators` | `tcsc_fin_tcgf_*` | email | `tcgf.limited-indicators` | ⏳ |
| G9 | Xuất nhập tồn (CP, CCQ), NĐT CCQ, theo tháng, pro-trade, email | `/tcgf/{getXuatNhapTon,getXuatNhapTonCCQ,getInvestorccq,tonghopxuatnhapton,portfolioByMonth,pro-trade,sendPortfolioEmail}`, `/cfo/tcgf/pro-trade/daily` | Bravo, `tcsc_fin_tcgf_*` | Excel `template_UTDT_Pro_Trade_Daily_Report.xlsx`, email | `tcgf.xnt`, `tcgf.pro-trade` | ⏳ |
| G10 | BC gửi IC | `/cfo/tcgf/report-ic/*` | KQHĐKD | PDF + email | `tcgf.report-ic` | ⏳ |

## 5. Template xuất file

Template của finsupport được chép sang `packages/core/assets/report-templates/` với tên ASCII, **đã kiểm tra/làm sạch dữ liệu thật**:

* Giữ nguyên (chỉ có tiêu đề): Pro.trade, Thống kê GD, PCRT, KSNB, eKYC/eSign, TCIF NAV cuối ngày, Bảng phân bổ.
* Không chép: `template_Daily_so_du_tien.xlsx` (chứa tên + số TK khách hàng thật) – nếu cần sẽ dựng bằng code.
* `template mới_phân bổ internal.xlsx`: xóa các dòng mẫu chứa số tài khoản trước khi chép.
* Word (`.docx`) chỉ chép khi port báo cáo tương ứng (sau khi kiểm tra nội dung).

## 6. Email báo cáo

Không gửi email từ fundcore trong giai đoạn này. Service báo cáo dựng sẵn nội dung (HTML/đính kèm) qua cổng `ReportMailer`
(mặc định `MAIL_MODE=preview`: chỉ trả nội dung để xem trước); gửi thật sẽ cấu hình SMTP qua env ở phase sau.
