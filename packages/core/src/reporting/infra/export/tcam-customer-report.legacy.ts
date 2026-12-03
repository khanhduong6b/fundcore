// @ts-nocheck
/**
 * Dựng HTML báo cáo khách hàng TCAM-QLDM có biểu đồ Chart.js, chép nguyên logic finsupport route/tcam/pdfGenerator.js.
 * `data` có đúng shape `buildCustomerReportData` (số JS) – được dựng ở ranh giới trình bày từ kết quả Decimal của Q12.
 */
const dmyToDate = (s: string) => {
  const [d, m, y] = String(s).split('/').map(Number);
  return new Date(y, m - 1, d);
};

const generateProfitChartData = (data: any): any => {
            // Sử dụng cùng logic như client trong drawTwrChart
            const twrData = data.twr || data.twrData || [];

            if (twrData.length > 0) {
                // Sắp xếp theo ngày như client
                const sortedData = [...twrData].sort((a, b) => a.dateInt - b.dateInt);

                const labels = sortedData.map(item => {
                    const dateStr = item.dateInt.toString();
                    const year = dateStr.substring(0, 4);
                    const month = dateStr.substring(4, 6);
                    const day = dateStr.substring(6, 8);
                    return `${day}/${month}/${year}`;
                });

                const twrValues = sortedData.map(item => Number((item.twr * 100).toFixed(2)));
                const vnindexValues = sortedData.map(item => Number((item.vnindex * 100).toFixed(2)));
                const interestValues = sortedData.map(item => Number(((item.interest || 0) * 100).toFixed(2)));

                return {
                    labels: labels,
                    datasets: [
                        {
                            label: data.customer.language === 'vi' ? 'Danh mục' : 'Portfolio',
                            data: twrValues,
                            borderColor: '#B91C1C',
                            backgroundColor: '#B91C1C',
                            borderWidth: 2,
                            tension: 0.1,
                            pointRadius: 0,
                            pointHoverRadius: 5,
                            fill: false
                        },
                        {
                            label: 'VNINDEX',
                            data: vnindexValues,
                            borderColor: '#3B82F6',
                            backgroundColor: '#3B82F6',
                            borderWidth: 2,
                            tension: 0.1,
                            pointRadius: 0,
                            pointHoverRadius: 5,
                            fill: false
                        },
                        {
                            label: data.customer.language === 'vi' ? 'Lãi suất' : 'Interest',
                            data: interestValues,
                            borderColor: '#5A6268',
                            backgroundColor: '#5A6268',
                            borderWidth: 2,
                            tension: 0.1,
                            pointRadius: 0,
                            pointHoverRadius: 5,
                            fill: false
                        }
                    ]
                };
            } else {
                // Fallback to investment summary data if no TWR data
                const investmentSummary = data.investmentSummary || {};

                const navCurrent = investmentSummary.navKyNay || 1000000000;
                const navPrevious = investmentSummary.navKyTruoc || navCurrent * 0.95;
                const navStart = investmentSummary.navDauKy || navCurrent * 0.9;

                const vnindexCurrent = investmentSummary.vnindexKyNay || 1200;
                const vnindexPrevious = investmentSummary.vnindexKyTruoc || vnindexCurrent * 0.98;
                const vnindexStart = investmentSummary.vnindexDauKy || vnindexCurrent * 0.95;

                return {
                    labels: ['Đầu kỳ', 'Kỳ trước', 'Kỳ này'],
                    datasets: [{
                        label: 'NAV',
                        data: [navStart, navPrevious, navCurrent],
                        borderColor: 'rgb(59, 130, 246)',
                        backgroundColor: 'rgba(59, 130, 246, 0.1)',
                        tension: 0.4,
                        fill: true
                    }, {
                        label: 'VNINDEX',
                        data: [vnindexStart, vnindexPrevious, vnindexCurrent],
                        borderColor: 'rgb(239, 68, 68)',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        tension: 0.4,
                        yAxisID: 'y1'
                    }]
                };
            }
        };

        /**
         * @description: Tạo dữ liệu biểu đồ phân bổ tài sản từ dữ liệu thực - giống client
         */
const generateAssetChartData = (data: any): any => {
            // Sử dụng logic giống như client trong updateAssetChart()
            const portfolioTotal = data.portfolioTotal || {};
            const cbFactor = data.cbFactor || {};
            const porfolioCustomer = data.porfolioCustomer || [];

            // For PDF, we'll show the general allocation (no stock selected)
            // In the future, we could add logic to show selected stock allocation
            const stockValue = portfolioTotal.totalValueStock || 0;
            const cashValue = cbFactor.tienMat + cbFactor.phaiThu;
            const labels = data.customer.language === 'vi' ? ['Cổ phiếu', 'Tiền mặt'] : ['Stock', 'Cash'];
            return {
                labels: labels,
                datasets: [{
                    data: [stockValue, cashValue],
                    backgroundColor: ['#8491A6', '#ef4444'], // gray, red - same as client
                    borderWidth: 2,
                    borderColor: '#fff'
                }]
            };
        };

const generateCashChartData = (data: any): any => {
            // Sử dụng logic giống như client trong updateAssetChart()
            const cashFlowTotal = data.cashFlowReport.reduce((s, v) => s + v.amount, 0);
            const cbFactor = data.cbFactor;

            // For PDF, we'll show the general allocation (no stock selected)
            // In the future, we could add logic to show selected stock allocation
            const stockValue = cashFlowTotal || 0;
            const cashValue = -cbFactor.phaiTra;
            const labels = data.customer.language === 'vi' ? ['Vốn chủ sở hữu', 'Nợ phải trả'] : ['Equity', 'Liability'];
            return {
                labels: labels,
                datasets: [{
                    data: [stockValue, cashValue],
                    backgroundColor: ['#8491A6', '#ef4444'], // gray, red - same as client
                    borderWidth: 2,
                    borderColor: '#fff'
                }]
            };
        };

        /**
         * @description: Tạo dữ liệu biểu đồ tỷ trọng danh mục từ dữ liệu thực - giống client
         */
const generatePortfolioChartData = (data: any): any => {
            const portfolioCustomer = data.porfolioCustomer || [];

            // Sử dụng cùng logic như client trong initCharts()
            // Client sử dụng: labels: $scope.data.porfolioCustomer.map(item => item.itemCode),
            // data: $scope.data.porfolioCustomer.map(item => item.marketAmount)
            const labels = portfolioCustomer.map(item => item.itemCode || 'N/A');
            const dataValues = portfolioCustomer.map(item => item.marketAmount || 0);

            // Màu sắc giống client
            const originalColors = [
                '#004B90', '#808080', '#B0001F', '#6699CC', '#B3B3B3',
                '#D9809F', '#4768A6', '#ED2224', '#F8A7A7', '#666666',
                '#1F407E', '#4768A6', '#ED2224', '#F8A7A7', '#666666',
            ];

            return {
                labels: labels,
                datasets: [{
                    data: dataValues,
                    backgroundColor: originalColors.slice(0, labels.length),
                    borderWidth: 2,
                    borderColor: '#fff'
                }]
            };
        };

        /**
         * @description: Tạo HTML với dữ liệu chart và data thực tế
         */
export const generateHTMLWithCharts = async (data: any, template = ''): Promise<string> => {
            let htmlContent: string = template;

            // Helper function để format số
            const formatNumber = (num) => {
                if (!num && num !== 0) return '0';
                return (Math.round(Number(num) / 1000)).toLocaleString('en-US');
            };

            // Helper function để format phần trăm
            const formatPercent = (num) => {
                if (!num && num !== 0) return '0.00';
                return Number(num).toFixed(2);
            };

            // Helper function để get color class
            const getColorClass = (value) => {
                if (!value && value !== 0) return '';
                return Number(value) >= 0 ? 'text-green-600' : 'text-red-600';
            };

            try {
                // 1. Customer information
                const reportDate = dmyToDate(data.reportDate).toLocaleDateString(data.customer.language === 'vi' ? 'vi-VN' : 'en-US', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                });

                htmlContent = htmlContent.replace('{{REPORT_DATE}}', reportDate);
                htmlContent = htmlContent.replace('{{CUSTOMER_NAME}}', data.customer?.customerName || 'N/A');
                htmlContent = htmlContent.replace('{{DEPOSIT_ACCOUNT_CODE}}', data.customer?.depositAccountCode || 'N/A');

                // 2. Investment Summary data
                const investmentSummary = data.investmentSummary || {};
                htmlContent = htmlContent.replace('{{VNINDEX_DAU_KY}}', Math.round(Number(investmentSummary.vnindexDauKy)).toLocaleString('en-US'));
                htmlContent = htmlContent.replace('{{VNINDEX_KY_TRUOC}}', Math.round(Number(investmentSummary.vnindexKyTruoc)).toLocaleString('en-US'));
                htmlContent = htmlContent.replace('{{VNINDEX_KY_NAY}}', Math.round(Number(investmentSummary.vnindexKyNay)).toLocaleString('en-US'));
                htmlContent = htmlContent.replace('{{TSSL_KY_NAY_VNINDEX}}', formatPercent(investmentSummary.tsslKyNayVnindex));
                htmlContent = htmlContent.replace('{{TSSL_LUY_KE_VNINDEX}}', formatPercent(investmentSummary.tsslLuyKeVnindex));

                htmlContent = htmlContent.replace('{{NAV_DAU_KY}}', formatNumber(investmentSummary.navDauKy));
                htmlContent = htmlContent.replace('{{NAV_KY_TRUOC}}', formatNumber(investmentSummary.navKyTruoc));
                htmlContent = htmlContent.replace('{{NAV_KY_NAY}}', formatNumber(investmentSummary.navKyNay));
                htmlContent = htmlContent.replace('{{LOI_NHUAN_KY_NAY}}', formatNumber(investmentSummary.loiNhuanKyNay));
                htmlContent = htmlContent.replace('{{LOI_NHUAN_LUY_KE}}', formatNumber(investmentSummary.loiNhuanLuyKe));
                htmlContent = htmlContent.replace('{{TSSL_KY_NAY_NAV}}', formatPercent(investmentSummary.tsslKyNayNav));
                htmlContent = htmlContent.replace('{{TSSL_LUY_KE_NAV}}', formatPercent(investmentSummary.tsslLuyKeNav));

                htmlContent = htmlContent.replace('{{TSSL_KY_NAY_LAI_SUAT}}', formatPercent(investmentSummary.tsslKyNayLaiSuat));
                htmlContent = htmlContent.replace('{{TSSL_LUY_KE_LAI_SUAT}}', formatPercent(investmentSummary.tsslLuyKeLaiSuat));

                // 3. Portfolio totals và cbFactor data
                const portfolioTotal = data.portfolioTotal || {};
                const cbFactor = data.cbFactor || {};
                const totalValue = (portfolioTotal.totalValueStock || 0) + (cbFactor.tienMat || 0) + (cbFactor.phaiThu || 0) + (cbFactor.phaiTra || 0);

                htmlContent = htmlContent.replaceAll('{{TOTAL_VOLUME}}', Number(portfolioTotal.totalVolume).toLocaleString('en-US'));
                htmlContent = htmlContent.replace('{{TOTAL_VALUE_STOCK}}', formatNumber(portfolioTotal.totalValueStock));
                htmlContent = htmlContent.replace('{{STOCK_PERCENTAGE}}', formatPercent(totalValue > 0 ? (portfolioTotal.totalValueStock / totalValue) * 100 : 0));
                htmlContent = htmlContent.replace('{{TOTAL_PROFIT}}', formatNumber(portfolioTotal.totalProfit));
                htmlContent = htmlContent.replace('{{TOTAL_PROFIT_COLOR}}', getColorClass(portfolioTotal.totalProfit));

                htmlContent = htmlContent.replaceAll('{{PHAI_TRA}}', formatNumber(cbFactor.phaiTra));
                htmlContent = htmlContent.replaceAll('{{PHAI_TRA_PERCENTAGE}}', formatPercent(totalValue > 0 ? (cbFactor.phaiTra / totalValue) * 100 : 0));
                htmlContent = htmlContent.replace('{{PHAI_THU}}', formatNumber(cbFactor.phaiThu));
                htmlContent = htmlContent.replace('{{PHAI_THU_PERCENTAGE}}', formatPercent(totalValue > 0 ? (cbFactor.phaiThu / totalValue) * 100 : 0));
                htmlContent = htmlContent.replace('{{TIEN_MAT}}', formatNumber(cbFactor.tienMat + cbFactor.phaiThu));
                htmlContent = htmlContent.replace('{{TIEN_MAT_PERCENTAGE}}', formatPercent(totalValue > 0 ? ((cbFactor.tienMat + cbFactor.phaiThu) / totalValue) * 100 : 0));

                htmlContent = htmlContent.replace('{{TOTAL_VALUE}}', formatNumber(totalValue));
                htmlContent = htmlContent.replace('{{REPORT_DATE_FORMAT}}', data.reportDate);
                htmlContent = htmlContent.replace('{{TOTAL_PROFIT_HOPE}}', formatNumber(data.totalProfitHope));
                htmlContent = htmlContent.replace('{{TOTAL_PL}}', formatNumber(investmentSummary.totalPl));

                // 4. Portfolio rows
                const portfolioCustomer = data.porfolioCustomer.sort((a, b) => a.itemCode.localeCompare(b.itemCode)) || [];
                let portfolioRows = '';
                portfolioCustomer.forEach(stock => {
                    const percentage = totalValue > 0 ? (stock.marketAmount / totalValue) * 100 : 0;
                    portfolioRows += `
                        <tr class="border-b">
                            <td style="color: #152B55; padding-left: 20px;" class="px-2 py-1 font-semibold border border-gray-300">${stock.itemCode || ''}</td>
                            <td class="px-2 py-1 text-right border border-gray-300">${Number(stock.closeInventory).toLocaleString('en-US')}</td>
                            <td class="px-2 py-1 text-right border border-gray-300">${Number(stock.closeUnitCost / 1000).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
                            <td class="px-2 py-1 text-right border border-gray-300">${Number(stock.marketPrice / 1000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                            <td class="px-2 py-1 text-right border border-gray-300">${formatNumber(stock.marketAmount)}</td>
                            <td class="px-2 py-1 text-right border border-gray-300">${formatPercent(percentage)}%</td>
                            <td class="px-2 py-1 text-right border border-gray-300 ${getColorClass(stock.pl)}">${formatNumber(stock.pl)}</td>
                            <td class="px-2 py-1 text-right border border-gray-300 ${getColorClass(stock.plPct)}">${formatPercent(stock.plPct)}%</td>
                        </tr>
                    `;
                });
                htmlContent = htmlContent.replace('{{PORTFOLIO_ROWS}}', portfolioRows);

                // 5. Cash flow rows
                const cashFlowReport = data.cashFlowReport || [];
                const cashFlowRowCount = cashFlowReport.length;

                // Ẩn/hiện đoạn báo cáo dòng tiền dựa trên số dòng
                // Hỗ trợ cả tiếng Việt (BÁO CÁO DÒNG TIỀN) và tiếng Anh (CASH FLOWS)
                const cashflowTitlePattern = '(BÁO CÁO DÒNG TIỀN|CASH FLOWS)';

                if (cashFlowRowCount <= 0) {
                    // Nếu <= 4 dòng: giữ đoạn có id="cashflow-report", ẩn đoạn có page-break trước đó
                    // Wrap đoạn từ page-break đến hết div chứa báo cáo bằng div có display: none
                    htmlContent = htmlContent.replace(
                        new RegExp('(<div style="page-break-before: always;"><\/div>\\s*<div class="bg-white rounded-lg shadow-md p-4 border border-gray-200">[\\s\\S]*?' + cashflowTitlePattern + '[\\s\\S]*?{{CASHFLOW_ROWS}}[\\s\\S]*?<tr class="font-semibold bg-gray-100">[\\s\\S]*?<\\/tr>[\\s\\S]*?<\\/tbody>[\\s\\S]*?<\\/table>[\\s\\S]*?<\\/div>[\\s\\S]*?<\\/div>)', 'g'),
                        '<div style="display: none;">$1</div>'
                    );
                } else {
                    // Nếu > 4 dòng: ẩn đoạn có id="cashflow-report" (không có page-break), giữ đoạn có page-break
                    // Thêm style="display: none;" vào div có id="cashflow-report"
                    htmlContent = htmlContent.replace(
                        new RegExp('(<div id="cashflow-report" class="bg-white rounded-lg shadow-md p-4 border border-gray-200">)', 'g'),
                        '<div id="cashflow-report" class="bg-white rounded-lg shadow-md p-4 border border-gray-200" style="display: none;">'
                    );
                }

                let cashflowRows = '';
                cashFlowReport.forEach(flow => {
                    cashflowRows += `
                        <tr class="border-b">
                            <td class="px-2 py-1 border border-gray-300">${flow.docDate || ''}</td>
                            <td class="px-2 py-1 border border-gray-300">${data.reportDate || ''}</td>
                            <td title="${flow.expense_code === 'VonKyMoi' ? 'NB101' : (flow.expense_code || '')}" class="px-2 py-1 border border-gray-300">${flow.description || ''}</td>
                            <td class="px-2 py-1 text-right border border-gray-300">${formatNumber(flow.amount)}</td>
                            <td class="px-2 py-1 text-right border border-gray-300">${formatPercent(flow.horizon)}</td>
                            <td class="px-2 py-1 text-right border border-gray-300">${Math.round(flow.profitHope / 1000).toLocaleString('en-US')}</td>
                        </tr>
                    `;
                });
                htmlContent = htmlContent.replaceAll('{{CASHFLOW_ROWS}}', cashflowRows);

                // 6. Total amount and profit hope for cash flow
                const totalAmount = data.totalAmount || 0;
                const totalProfitHope = data.totalProfitHope || 0;
                htmlContent = htmlContent.replaceAll(/{{TOTAL_AMOUNT}}/g, formatNumber(totalAmount));
                htmlContent = htmlContent.replaceAll(/{{TOTAL_PROFIT_HOPE}}/g, formatNumber(totalProfitHope));

                // 7. Generate chart data from real data
                const profitData = generateProfitChartData(data);
                const assetData = generateAssetChartData(data);
                const portfolioData = generatePortfolioChartData(data);
                const cashData = generateCashChartData(data)

                // Thêm CSS tối ưu cho PDF rendering - đảm bảo consistent cross-platform
                const optimizedCSS = `
            <style>
                /* Reset and normalize for consistent rendering across OS */
                * {
                    -webkit-font-smoothing: antialiased;
                    -moz-osx-font-smoothing: grayscale;
                    text-rendering: geometricPrecision;
                }
                body {
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }
                table { border-collapse: collapse !important; width: 100% !important; table-layout: fixed !important; }
                td, th { box-sizing: border-box !important; }
                canvas { image-rendering: -webkit-optimize-contrast !important; image-rendering: crisp-edges !important; }
                .text-xs { font-size: 10px !important; line-height: 1.4 !important; }
                .text-sm { font-size: 11px !important; line-height: 1.5 !important; }
                .text-base { font-size: 12px !important; line-height: 1.5 !important; }
                .text-lg { font-size: 14px !important; line-height: 1.6 !important; }
                .text-xl { font-size: 16px !important; line-height: 1.6 !important; }
                .text-2xl { font-size: 20px !important; line-height: 1.7 !important; }
            </style>
            `;

                // Thêm Chart.js và Chart.js DataLabels plugin
                const chartScript = `
            <script>
                // HTML Legend Plugin
                const htmlLegendPlugin = {
                    id: 'htmlLegend',
                    afterUpdate(chart, args, options) {
                        const ul = document.getElementById(options.containerID);
                        if (!ul) return;

                        // Remove old legend items
                        while (ul.firstChild) {
                            ul.firstChild.remove();
                        }

                        // Create wrapper div with flex layout
                        const legendWrapper = document.createElement('div');
                        legendWrapper.className = 'html-legend';

                        // Generate legend items
                        const items = chart.options.plugins.legend.labels.generateLabels(chart);

                        items.forEach(item => {
                            const li = document.createElement('div');
                            li.className = 'html-legend-item';

                            li.onclick = () => {
                                const {type} = chart.config;
                                if (type === 'pie' || type === 'doughnut') {
                                    // Pie and doughnut charts only have a single dataset and visibility is per item
                                    chart.toggleDataVisibility(item.index);
                                } else {
                                    chart.setDatasetVisibility(item.datasetIndex, !chart.isDatasetVisible(item.datasetIndex));
                                }
                                chart.update();
                            };

                            // Color box
                            const boxSpan = document.createElement('span');
                            boxSpan.className = 'html-legend-color';
                            boxSpan.style.backgroundColor = item.fillStyle;

                            // Text
                            const textContainer = document.createElement('span');
                            textContainer.textContent = item.text;

                            li.appendChild(boxSpan);
                            li.appendChild(textContainer);
                            legendWrapper.appendChild(li);
                        });

                        ul.appendChild(legendWrapper);
                    }
                };

                function initCharts() {
                    // Dữ liệu thực từ API
                    const profitData = ${JSON.stringify(profitData)};
                    const assetData = ${JSON.stringify(assetData)};
                    const portfolioData = ${JSON.stringify(portfolioData)};
                    const cashData = ${JSON.stringify(cashData)}

                    // Khởi tạo biểu đồ lợi nhuận - giống client drawTwrChart
                const profitCtx = document.getElementById('profitChart').getContext('2d');
                new Chart(profitCtx, {
                    type: 'line',
                    data: profitData,
                    options: {
                        responsive: true,
                            maintainAspectRatio: false,
                            devicePixelRatio: 1, // Set = 1 để đảm bảo consistent rendering cross-platform  
                            animation: false, // Tắt animation cho PDF
                            layout: {
                                padding: {
                                    right: 15 // Giảm padding cho layout compact
                                }
                            },
                            interaction: {
                                mode: 'index',
                                intersect: false
                            },
                            plugins: {
                                legend: {
                                    display: true,
                                    position: 'top',
                                    labels: {
                                        pointStyle: 'dash',
                                        usePointStyle: true,
                                        padding: 20,
                                        font: {
                                            size: 10
                                        }
                                    }
                                },
                                tooltip: {
                                    mode: 'index',
                                    intersect: false,
                                    callbacks: {
                                        label: function (context) {
                                            let label = context.dataset.label || '';
                                            if (label) {
                                                label += ': ';
                                            }
                                            label += context.parsed.y + '%';
                                            return label;
                                        }
                                    }
                                }
                            },
                            scales: {
                                x: {
                                    display: true,
                                    grid: {
                                        display: false
                                    },
                                    ticks: {
                                        maxRotation: 45,
                                        minRotation: 45,
                                        autoSkip: true,
                                        maxTicksLimit: 10,
                                        font: {
                                            size: 10
                                        },
                                        callback: function (value, index, values) {
                                            const date = this.getLabelForValue(value);
                                            if (date) {
                                                // Chuyển đổi ngày thành định dạng "Jun 2025"
                                                const parts = date.split('/');
                                                if (parts.length === 3) {
                                                    const month = parseInt(parts[1], 10);
                                                    const year = parts[2];
                                                    const monthNames = [
                                                        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                                                        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
                                                    ];
                                                    if (month >= 1 && month <= 12) {
                                                        return monthNames[month - 1] + ' ' + year;
                                                    }
                                                }
                                            }
                                            return date;
                                        }
                                    }
                                },
                                y: {
                                    display: true,
                                grid: {
                                        drawBorder: false,
                                        color: 'rgba(0, 0, 0, 0.05)',
                                        borderDash: [5, 5]
                                    },
                                    ticks: {
                                        font: {
                                            size: 10
                                        },
                                        callback: function (value) {
                                            return value + '%';
                                        }
                                    },
                            }
                        }
                    }
                });

                    // Khởi tạo biểu đồ phân bổ tài sản - giống client updateAssetChart
                const assetCtx1 = document.getElementById('assetChart1').getContext('2d');
                new Chart(assetCtx1, {
                    type: 'doughnut',
                    data: assetData,
                    options: {
                        responsive: true,
                            maintainAspectRatio: false,
                            devicePixelRatio: 1, // Set = 1 để đảm bảo consistent rendering cross-platform
                            animation: false, // Tắt animation cho PDF
                        plugins: {
                            legend: {
                                    display: true,
                                    position: 'bottom'
                                },
                                tooltip: {
                                    callbacks: {
                                        label: function (context) {
                                            const label = context.label || '';
                                            const value = context.parsed;
                                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                            const percentage = ((value / total) * 100).toFixed(2);
                                            return \`\${label}: \${percentage}% (\${value.toLocaleString('vi-VN')})\`;
                                        }
                                    }
                                },
                                datalabels: {
                                    display: true,
                                    color: '#333',
                                    font: {
                                        weight: 'bold',
                                        size: 11
                                    },
                                    formatter: function (value, context) {
                                        const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                        const percentage = ((value / total) * 100).toFixed(2);
                                        const label = context.chart.data.labels[context.dataIndex];

                                        // Only show label if percentage > 8% to avoid clutter
                                        if (percentage > 8) {
                                            return label + '\\n' + percentage + '%';
                                        }
                                        return percentage + '%';
                                    },
                                    textAlign: 'center',
                                    anchor: 'center',
                                    align: 'center'
                                }
                            }
                        },
                        plugins: [ChartDataLabels]
                    });

                    const assetCtx2 = document.getElementById('assetChart2').getContext('2d');
                new Chart(assetCtx2, {
                    type: 'doughnut',
                    data: cashData,
                    options: {
                        responsive: true,
                            maintainAspectRatio: false,
                            devicePixelRatio: 1, // Set = 1 để đảm bảo consistent rendering cross-platform
                            animation: false, // Tắt animation cho PDF
                        plugins: {
                            legend: {
                                    display: true,
                                    position: 'bottom'
                                },
                                tooltip: {
                                    callbacks: {
                                        label: function (context) {
                                            const label = context.label || '';
                                            const value = context.parsed;
                                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                            const percentage = ((value / total) * 100).toFixed(2);
                                            return \`\${label}: \${percentage}% (\${value.toLocaleString('vi-VN')})\`;
                                        }
                                    }
                                },
                                datalabels: {
                                    display: true,
                                    color: '#333',
                                    font: {
                                        weight: 'bold',
                                        size: 11
                                    },
                                    formatter: function (value, context) {
                                        const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                        const percentage = ((value / total) * 100).toFixed(2);
                                        const label = context.chart.data.labels[context.dataIndex];

                                        // Only show label if percentage > 8% to avoid clutter
                                        if (percentage > 8) {
                                            return label + '\\n' + percentage + '%';
                                        }
                                        return percentage + '%';
                                    },
                                    textAlign: 'center',
                                    anchor: 'center',
                                    align: 'center'
                                }
                            }
                        },
                        plugins: [ChartDataLabels]
                    });

                    // Khởi tạo biểu đồ tỷ trọng danh mục - giống client initCharts
                const portfolioCtx = document.getElementById('portfolioChart').getContext('2d');
                new Chart(portfolioCtx, {
                    type: 'pie',
                    data: portfolioData,
                    options: {
                        responsive: true,
                            maintainAspectRatio: false,
                            devicePixelRatio: 1, // Set = 1 để đảm bảo consistent rendering cross-platform
                            animation: false, // Tắt animation cho PDF
                            layout: {
                                padding: {
                top: 35,
                bottom: 35,
                left: 35,
                right: 35
            }
                            },
                        plugins: {
                            legend: {
                                    display: false,
                                },
                                htmlLegend: {
                                    containerID: 'portfolioLegend',
                                },
                                datalabels: {
                                    display: true,
                                    color: '#000',
                                    font: {
                                        weight: 'bold',
                                        size: 11
                                    },
                                    formatter: function (value, context) {
                                        const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                        const percentage = ((value / total) * 100).toFixed(2);
                                        const label = context.chart.data.labels[context.dataIndex];

                                        // Show only percentage for small slices, both for larger ones
                                        if (percentage < 5) {
                                            return '';
                                        } else {
                                            return label + '\\n' + percentage + '%';
                                        }
                                    },
                                    textAlign: 'center',
                                    anchor: 'end',
                                    align: 'end',
                                    offset: 10,
                clamp: false,
                clip: false,
                borderRadius: 3,
                padding: {
                    top: 4,
                    bottom: 4,
                    left: 6,
                    right: 6
                }
                                }
                            }
                        },
                        plugins: [ChartDataLabels, htmlLegendPlugin]
                    });
            }

            // Khởi tạo charts khi trang load
            window.addEventListener('load', initCharts);
        </script>
        `;

                // Chèn CSS tối ưu vào head
                htmlContent = htmlContent.replace('</head>', optimizedCSS + '</head>');

                // Chèn script vào cuối body
                htmlContent = htmlContent.replace('</body>', chartScript + '</body>');

                return htmlContent;

            } catch (error) {
                console.error('❌ Lỗi khi tạo HTML với dữ liệu:', error);
                throw error;
            }
        };
