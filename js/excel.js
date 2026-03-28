/**
 * Excel Module - Excel Export Functionality
 * Handles exporting OCR results to Excel/CSV files using SheetJS
 */

const excel = {
    exportData() {
        const results = storage.getCurrentSessionResults();
        if (results.length === 0) {
            const allResults = storage.getResults();
            if (allResults.length === 0) {
                app.showToast('無資料可匯出', 'warning');
                return;
            }
            this.generateExcel(allResults);
        } else {
            this.generateExcel(results);
        }
    },

    generateExcel(results) {
        const format = document.getElementById('exportFormat')?.value || 'xlsx';
        const fileName = document.getElementById('exportFileName')?.value || 'homework_results';
        const includeTimestamp = document.getElementById('includeTimestamp')?.checked ?? true;
        const includeConfidence = document.getElementById('includeConfidence')?.checked ?? true;

        const data = results.map((result, index) => {
            const row = {
                '#': index + 1,
                '學生姓名': result.studentName || '未知',
                '班別': result.studentClass || '',
                '學號': result.studentClassNo || '',
                '識別文字': result.extractedText || ''
            };

            // Add separated text if available
            if (result.printedText || result.studentAnswers) {
                row['印刷內容'] = result.printedText || '';
                row['學生答案'] = result.studentAnswers || '';
            }

            if (includeConfidence) {
                row['信心度 (%)'] = Math.round(result.confidence * 100) / 100;
            }
            row['時間'] = new Date(result.createdAt).toLocaleString();
            return row;
        });

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(data);
        ws['!cols'] = this.calculateColumnWidths(data);

        const session = storage.getCurrentSession();
        const sheetName = session ? session.name.substring(0, 31) : 'Results';
        XLSX.utils.book_append_sheet(wb, ws, sheetName);

        let finalFileName = fileName;
        if (includeTimestamp) {
            finalFileName = `${fileName}_${new Date().toISOString().split('T')[0]}`;
        }

        if (format === 'csv') {
            XLSX.writeFile(wb, `${finalFileName}.csv`, { bookType: 'csv' });
        } else {
            XLSX.writeFile(wb, `${finalFileName}.xlsx`);
        }

        app.showToast(`已匯出 ${results.length} 筆記錄`, 'success');
    },

    /**
     * Export detailed marking results including Q&A
     */
    exportMarkingResults() {
        let results = storage.getCurrentSessionResults();
        if (results.length === 0) {
            results = storage.getResults();
        }

        if (results.length === 0) {
            app.showToast('無資料可匯出', 'warning');
            return;
        }

        // Filter for results with marking data
        const markedResults = results.filter(r => r.markingResult);

        if (markedResults.length === 0) {
            app.showToast('找不到批改結果。請先使用「AI 批改」。', 'warning');
            return;
        }

        const format = document.getElementById('exportFormat')?.value || 'xlsx';
        const fileName = (document.getElementById('exportFileName')?.value || 'detailed_marking') + '_detailed';

        // Find max questions to set up columns
        let maxQuestions = 0;
        markedResults.forEach(r => {
            if (r.markingResult.questions && r.markingResult.questions.length > maxQuestions) {
                maxQuestions = r.markingResult.questions.length;
            }
        });

        const data = markedResults.map((result, index) => {
            const marking = result.markingResult;

            // Base student info
            const row = {
                '#': index + 1,
                '學生姓名': result.studentName || '未知',
                '班別': result.studentClass || '',
                '學號': result.studentClassNo || '',
                '分數 (%)': marking.score || 0,
                '等級': marking.grade || '',
                '正確數': `${marking.correctAnswers || 0}/${marking.totalQuestions || 0}`
            };

            // Add question details
            if (marking.questions) {
                marking.questions.forEach((q, qIdx) => {
                    const qNum = qIdx + 1;
                    row[`題${qNum}答案`] = q.studentAnswer || '';
                    row[`題${qNum}狀態`] = q.isCorrect ? '正確' : '錯誤';
                    // Optional: include feedback or correct answer
                    // row[`題${qNum}評語`] = q.feedback || '';
                });
            }

            row['整體評語'] = marking.overallFeedback || '';
            row['時間'] = new Date(result.createdAt).toLocaleString();

            return row;
        });

        // Determine output format based on user request "csv or json"
        // We'll use the existing dropdown, but check if user wants JSON specifically
        if (format === 'json') {
            const jsonStr = JSON.stringify(data, null, 2);
            const blob = new Blob([jsonStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${fileName}.json`;
            a.click();
            URL.revokeObjectURL(url);
            app.showToast(`已匯出 ${markedResults.length} 筆詳細記錄至 JSON`, 'success');
            return;
        }

        // Excel/CSV Export
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(data);
        ws['!cols'] = this.calculateColumnWidths(data);

        const session = storage.getCurrentSession();
        const sheetName = session ? session.name.substring(0, 31) : 'Detailed Results';
        XLSX.utils.book_append_sheet(wb, ws, sheetName);

        if (format === 'csv') {
            XLSX.writeFile(wb, `${fileName}.csv`, { bookType: 'csv' });
        } else {
            XLSX.writeFile(wb, `${fileName}.xlsx`);
        }

        app.showToast(`已匯出 ${markedResults.length} 筆詳細記錄`, 'success');
    },

    calculateColumnWidths(data) {
        if (data.length === 0) return [];
        return Object.keys(data[0]).map(key => {
            let maxLen = key.length;
            data.forEach(row => {
                const val = String(row[key] || '');
                maxLen = Math.max(maxLen, val.length);
            });
            return { wch: Math.min(maxLen + 2, 50) };
        });
    },

    updatePreview() {
        const tbody = document.getElementById('exportPreviewBody');
        if (!tbody) return;

        let results = storage.getCurrentSessionResults();
        if (results.length === 0) results = storage.getResults();

        if (results.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">無資料可匯出</td></tr>';
            return;
        }

        tbody.innerHTML = results.map((result, index) => `
            <tr>
                <td>${index + 1}</td>
                <td>${this.escapeHtml(result.studentName || 'Unknown')}</td>
                <td>${this.escapeHtml(this.truncateText(result.extractedText, 50))}</td>
                <td>${Math.round(result.confidence)}%</td>
                <td>${new Date(result.createdAt).toLocaleString()}</td>
            </tr>
        `).join('');
    },

    truncateText(text, maxLength) {
        if (!text) return '';
        const singleLine = text.replace(/\n/g, ' ').trim();
        return singleLine.length <= maxLength ? singleLine : singleLine.substring(0, maxLength) + '...';
    },

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
};
