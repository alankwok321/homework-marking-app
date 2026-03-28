/**
 * Main Application Module
 * Handles view navigation, UI interactions, and core app logic
 */

const app = {
    currentView: 'dashboard',
    currentResultId: null,

    init() {
        this.bindNavigation();
        this.bindEventListeners();
        camera.init();
        this.refreshAllViews();
        console.log('HomeworkScan Pro initialized');
    },

    bindNavigation() {
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', () => {
                const view = item.dataset.view;
                this.switchView(view);
            });
        });
    },

    switchView(viewName) {
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

        const view = document.getElementById(`${viewName}View`);
        const navItem = document.querySelector(`.nav-item[data-view="${viewName}"]`);

        if (view) view.classList.add('active');
        if (navItem) navItem.classList.add('active');

        this.currentView = viewName;
        this.onViewChanged(viewName);
    },

    onViewChanged(viewName) {
        switch (viewName) {
            case 'dashboard':
                this.refreshDashboard();
                break;
            case 'capture':
                camera.refreshGallery();
                this.refreshStudentSelect();
                break;
            case 'review':
                this.refreshReviewPanel();
                break;
            case 'export':
                excel.updatePreview();
                break;
            case 'students':
                this.refreshStudentsGrid();
                break;
            case 'settings':
                this.loadSettings();
                break;
        }
    },

    refreshAllViews() {
        this.refreshDashboard();
        this.refreshSessionInfo();
        this.refreshStudentSelect();
        camera.refreshGallery();
    },

    refreshDashboard() {
        const stats = storage.getStats();
        document.getElementById('totalCaptures').textContent = stats.totalCaptures;
        document.getElementById('totalStudents').textContent = stats.totalStudents;
        document.getElementById('totalSessions').textContent = stats.totalSessions;
        document.getElementById('processedToday').textContent = stats.processedToday;
        this.refreshSessionsList();
    },

    refreshSessionsList() {
        const container = document.getElementById('recentSessions');
        const sessions = storage.getSessions().slice(0, 5);

        if (sessions.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <span class="empty-icon">📋</span>
                    <p>尚無課節。建立新課節以開始。</p>
                </div>`;
            return;
        }

        container.innerHTML = sessions.map(session => `
            <div class="session-card" onclick="app.loadSession('${session.id}')">
                <div class="session-card-info">
                    <h4>${this.escapeHtml(session.name)}</h4>
                    <span>${session.subject || '無科目'} • ${new Date(session.createdAt).toLocaleDateString()}</span>
                </div>
                <div class="session-card-stats">
                    <span>📄 ${session.captureCount || 0} 張</span>
                </div>
            </div>
        `).join('');
    },

    refreshSessionInfo() {
        const session = storage.getCurrentSession();
        const nameEl = document.getElementById('currentSessionName');
        nameEl.textContent = session ? session.name : '未選課節';
    },

    refreshStudentSelect() {
        const select = document.getElementById('studentSelect');
        if (!select) return;

        const students = storage.getStudents();
        select.innerHTML = '<option value="">自動從作業偵測...</option>' +
            students.map(s => `<option value="${s.id}">${this.escapeHtml(s.name)}</option>`).join('');
    },

    refreshStudentsGrid() {
        const grid = document.getElementById('studentsGrid');
        const students = storage.getStudents();

        if (students.length === 0) {
            grid.innerHTML = `
                <div class="empty-state">
                    <span class="empty-icon">👥</span>
                    <p>尚無學生。</p>
                </div>`;
            return;
        }

        grid.innerHTML = students.map(student => `
            <div class="student-card">
                <div class="student-avatar">${student.name.charAt(0).toUpperCase()}</div>
                <div class="student-info">
                    <h4>${this.escapeHtml(student.name)}</h4>
                    <span>${student.studentId || '無學號'} • ${student.class || '無班別'}</span>
                </div>
                <div class="student-actions">
                    <button class="btn btn-secondary" onclick="app.deleteStudent('${student.id}')">刪除</button>
                </div>
            </div>
        `).join('');
    },

    refreshReviewPanel() {
        const list = document.getElementById('ocrResultsList');
        const results = storage.getCurrentSessionResults();
        const allResults = results.length > 0 ? results : storage.getResults();

        if (allResults.length === 0) {
            list.innerHTML = `
                <div class="empty-state">
                    <span class="empty-icon">📝</span>
                    <p>處理拍攝圖片以查看結果</p>
                </div>`;
            return;
        }

        list.innerHTML = allResults.map(result => {
            const classInfo = [result.studentClass, result.studentClassNo ? `#${result.studentClassNo}` : ''].filter(Boolean).join(' ');
            return `
            <div class="result-item ${result.id === this.currentResultId ? 'selected' : ''}" 
                 onclick="app.selectResult('${result.id}')">
                <div class="result-item-header">
                    <strong>${this.escapeHtml(result.studentName)}${result.autoDetected ? ' <span class="auto-badge">AUTO</span>' : ''}</strong>
                    <span>${Math.round(result.confidence)}%</span>
                </div>
                ${classInfo ? `<div class="result-item-class">${this.escapeHtml(classInfo)}</div>` : ''}
                <div class="result-item-preview">${this.escapeHtml(this.truncateText(result.extractedText, 40))}</div>
            </div>
        `}).join('');
    },

    selectResult(id) {
        this.currentResultId = id;
        const result = storage.getResultById(id);
        if (!result) return;

        document.getElementById('imageViewer').innerHTML = `<img src="${result.imageData}" alt="Captured image">`;
        document.getElementById('studentNameEdit').value = result.studentName || '';
        document.getElementById('extractedTextEdit').value = result.extractedText || '';

        const confidence = Math.round(result.confidence);
        document.getElementById('confidenceFill').style.width = `${confidence}%`;
        document.getElementById('confidenceText').textContent = `${confidence}%`;

        this.refreshReviewPanel();
    },

    saveCurrentEdit() {
        if (!this.currentResultId) {
            this.showToast('未選擇結果', 'warning');
            return;
        }

        const studentName = document.getElementById('studentNameEdit').value;
        const extractedText = document.getElementById('extractedTextEdit').value;

        storage.updateResult(this.currentResultId, { studentName, extractedText });
        this.showToast('已儲存變更', 'success');
        this.refreshReviewPanel();
    },

    deleteCurrentResult() {
        if (!this.currentResultId) {
            this.showToast('未選擇結果', 'warning');
            return;
        }

        if (confirm('確定刪除此記錄？')) {
            storage.deleteResult(this.currentResultId);
            this.currentResultId = null;

            // Clear the edit panel
            document.getElementById('imageViewer').innerHTML = '<div class="placeholder">選擇結果以預覽</div>';
            document.getElementById('studentNameEdit').value = '';
            document.getElementById('extractedTextEdit').value = '';
            document.getElementById('confidenceFill').style.width = '0%';
            document.getElementById('confidenceText').textContent = '0%';

            this.showToast('已刪除記錄', 'success');
            this.refreshReviewPanel();
        }
    },

    async markCurrentResult() {
        if (!this.currentResultId) {
            this.showToast('未選擇結果', 'warning');
            return;
        }

        const result = storage.getResultById(this.currentResultId);
        if (!result) {
            this.showToast('找不到結果', 'error');
            return;
        }

        this.showProcessingModal('正在使用 AI 批改作業...');

        try {
            const markingResult = await ocr.markWorksheet(result.imageData);
            this.hideProcessingModal();

            if (markingResult) {
                // Save marking result to storage
                storage.updateResult(this.currentResultId, {
                    markingResult: markingResult,
                    score: markingResult.score,
                    grade: markingResult.grade
                });

                // Display marking result
                this.showMarkingResult(markingResult, result.studentName);

                this.refreshReviewPanel();
            }
        } catch (err) {
            this.hideProcessingModal();
            this.showToast('批改失敗：' + err.message, 'error');
            console.error('Marking error:', err);
        }
    },

    showMarkingResult(markingResult, studentName) {
        const modal = document.createElement('div');
        modal.className = 'modal active';
        modal.id = 'markingResultModal';
        modal.onclick = (e) => {
            if (e.target === modal) modal.remove();
        };

        const gradeColors = {
            'A': '#22c55e', 'A+': '#22c55e', 'A-': '#22c55e',
            'B': '#84cc16', 'B+': '#84cc16', 'B-': '#84cc16',
            'C': '#eab308', 'C+': '#eab308', 'C-': '#eab308',
            'D': '#f97316', 'D+': '#f97316', 'D-': '#f97316',
            'F': '#ef4444'
        };

        const questionsHtml = markingResult.questions?.map(q => `
            <div class="marking-question ${q.isCorrect ? 'correct' : 'incorrect'}">
                <div class="question-header">
                    <span class="question-num">題 ${q.questionNumber}</span>
                    <span class="question-status">${q.isCorrect ? '✓ 正確' : '✗ 錯誤'}</span>
                </div>
                <div class="question-details">
                    <p><strong>題目：</strong> ${this.escapeHtml(q.questionText || '不適用')}</p>
                    <p><strong>學生答案：</strong> ${this.escapeHtml(q.studentAnswer || '不適用')}</p>
                    ${!q.isCorrect ? `<p><strong>正確答案：</strong> ${this.escapeHtml(q.correctAnswer || '不適用')}</p>` : ''}
                    <p class="feedback"><strong>評語：</strong> ${this.escapeHtml(q.feedback || '')}</p>
                </div>
            </div>
        `).join('') || '<p>沒有分析到題目</p>';

        modal.innerHTML = `
            <div class="modal-content marking-modal">
                <div class="modal-header">
                    <h2>📝 批改結果</h2>
                    <button class="modal-close" onclick="document.getElementById('markingResultModal').remove()">✕</button>
                </div>
                <div class="modal-body">
                    <div class="marking-summary">
                        <div class="student-info-header">
                            <h3>${this.escapeHtml(studentName || '未知學生')}</h3>
                        </div>
                        <div class="score-display">
                            <div class="grade-badge" style="background: ${gradeColors[markingResult.grade] || '#6b7280'}">
                                ${markingResult.grade || '不適用'}
                            </div>
                            <div class="score-details">
                                <div class="score-number">${markingResult.score || 0}%</div>
                                <div class="score-fraction">${markingResult.correctAnswers || 0} / ${markingResult.totalQuestions || 0} 正確</div>
                            </div>
                        </div>
                    </div>

                    <div class="marking-feedback">
                        <h4>整體評語</h4>
                        <p>${this.escapeHtml(markingResult.overallFeedback || '沒有評語')}</p>
                        ${markingResult.suggestions ? `<p class="suggestions"><strong>改進建議：</strong> ${this.escapeHtml(markingResult.suggestions)}</p>` : ''}
                    </div>

                    <div class="marking-questions">
                        <h4>題目詳情</h4>
                        ${questionsHtml}
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-primary" onclick="document.getElementById('markingResultModal').remove()">
                        關閉
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);
    },

    async processAllCaptures() {
        const captures = storage.getCaptures();
        if (captures.length === 0) {
            this.showToast('沒有可處理的拍攝圖片', 'warning');
            return;
        }

        this.showProcessingModal('開始文字識別...');

        const results = await ocr.processMultiple(captures, (current, total, status) => {
            const progress = Math.round((current / total) * 100);
            this.updateProcessingProgress(progress, status);
        });

        storage.clearCaptures();
        camera.refreshGallery();

        this.hideProcessingModal();
        this.showToast(`已處理 ${results.length} 張圖片`, 'success');
        this.switchView('review');
        this.refreshReviewPanel();
    },

    async reprocessCurrent() {
        if (!this.currentResultId) {
            this.showToast('未選擇結果', 'warning');
            return;
        }
        await ocr.reprocess(this.currentResultId);
        this.selectResult(this.currentResultId);
    },

    clearCaptures() {
        if (!confirm('確定清除所有拍攝圖片？')) return;
        storage.clearCaptures();
        camera.refreshGallery();
        this.showToast('已清除拍攝圖片', 'info');
    },

    handleImageUpload(event) {
        const files = event.target.files;
        if (!files || files.length === 0) return;

        const studentSelect = document.getElementById('studentSelect');
        const studentId = studentSelect?.value || null;

        Array.from(files).forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const imageData = e.target.result;
                const capture = storage.addCapture(imageData, studentId);
                camera.addToGallery(capture);
                camera.updateCaptureButtons();
                this.showToast(`圖片「${file.name}」已新增`, 'success');
            };
            reader.readAsDataURL(file);
        });

        // Reset file input
        event.target.value = '';
    },

    clearAllData() {
        storage.clearAllData();
    },

    // Session Management
    startNewSession() {
        this.openModal('newSessionModal');
    },

    createSession() {
        const name = document.getElementById('sessionName').value.trim();
        const subject = document.getElementById('sessionSubject').value.trim();

        if (!name) {
            this.showToast('請輸入課節名稱', 'warning');
            return;
        }

        storage.createSession({ name, subject });
        this.closeModal('newSessionModal');
        this.refreshSessionInfo();
        this.refreshDashboard();
        this.showToast('已建立課節', 'success');
        this.switchView('capture');

        document.getElementById('sessionName').value = '';
        document.getElementById('sessionSubject').value = '';
    },

    loadSession(id) {
        storage.setCurrentSession(id);
        this.refreshSessionInfo();
        this.showToast('已載入課節', 'success');
        this.switchView('capture');
    },

    // Student Management
    showAddStudentModal() {
        this.openModal('addStudentModal');
    },

    addStudent() {
        const name = document.getElementById('newStudentName').value.trim();
        const studentId = document.getElementById('newStudentId').value.trim();
        const studentClass = document.getElementById('newStudentClass').value.trim();

        if (!name) {
            this.showToast('請輸入學生姓名', 'warning');
            return;
        }

        storage.addStudent({ name, studentId, class: studentClass });
        this.closeModal('addStudentModal');
        this.refreshStudentSelect();
        this.refreshStudentsGrid();
        this.refreshDashboard();
        this.showToast('已新增學生', 'success');

        document.getElementById('newStudentName').value = '';
        document.getElementById('newStudentId').value = '';
        document.getElementById('newStudentClass').value = '';
    },

    deleteStudent(id) {
        if (!confirm('確定刪除此學生？')) return;
        storage.deleteStudent(id);
        this.refreshStudentSelect();
        this.refreshStudentsGrid();
        this.refreshDashboard();
        this.showToast('已刪除學生', 'info');
    },

    // Settings
    loadSettings() {
        const settings = storage.getSettings();
        const langSelect = document.getElementById('ocrLanguage');
        const resSelect = document.getElementById('resolution');
        const autoEnhance = document.getElementById('autoEnhance');
        const geminiApiKey = document.getElementById('geminiApiKey');

        if (langSelect) langSelect.value = settings.language || 'eng';
        if (resSelect) resSelect.value = settings.resolution || '1280x720';
        if (autoEnhance) autoEnhance.checked = settings.autoEnhance !== false;
        if (geminiApiKey) geminiApiKey.value = settings.geminiApiKey || '';

        this.bindSettingsEvents();
    },

    bindSettingsEvents() {
        document.getElementById('ocrLanguage')?.addEventListener('change', (e) => {
            storage.updateSettings({ language: e.target.value });
            ocr.setLanguage(e.target.value);
        });
        document.getElementById('resolution')?.addEventListener('change', (e) => {
            storage.updateSettings({ resolution: e.target.value });
        });
        document.getElementById('autoEnhance')?.addEventListener('change', (e) => {
            storage.updateSettings({ autoEnhance: e.target.checked });
        });
        document.getElementById('geminiApiKey')?.addEventListener('change', (e) => {
            const apiKey = e.target.value.trim();
            storage.updateSettings({ geminiApiKey: apiKey });
            // Reset OCR to use new API key
            ocr.isInitialized = false;
            if (apiKey) {
                this.showToast('API 金鑰已儲存！將使用 AI 進行文字識別。', 'success');
            } else {
                this.showToast('API 金鑰已移除。將使用 Tesseract.js 備用方案。', 'info');
            }
        });
    },

    bindEventListeners() {
        document.getElementById('studentSearch')?.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase();
            document.querySelectorAll('.student-card').forEach(card => {
                const name = card.querySelector('h4')?.textContent.toLowerCase() || '';
                card.style.display = name.includes(query) ? '' : 'none';
            });
        });
    },

    // Modals
    openModal(id) {
        document.getElementById(id)?.classList.add('active');
    },

    closeModal(id) {
        document.getElementById(id)?.classList.remove('active');
    },

    showProcessingModal(message) {
        document.getElementById('processingStatus').textContent = message;
        document.getElementById('processingProgress').style.width = '0%';
        this.openModal('processingModal');
    },

    updateProcessingProgress(percent, message) {
        document.getElementById('processingProgress').style.width = `${percent}%`;
        if (message) document.getElementById('processingStatus').textContent = message;
    },

    hideProcessingModal() {
        this.closeModal('processingModal');
    },

    // Toast Notifications
    showToast(message, type = 'info') {
        const container = document.getElementById('toastContainer');
        const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `
            <span class="toast-icon">${icons[type]}</span>
            <span class="toast-message">${message}</span>
        `;

        container.appendChild(toast);
        setTimeout(() => toast.remove(), 4000);
    },

    // Utilities
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    truncateText(text, len) {
        if (!text) return '';
        const line = text.replace(/\n/g, ' ').trim();
        return line.length <= len ? line : line.substring(0, len) + '...';
    }
};

// Initialize on load
document.addEventListener('DOMContentLoaded', () => app.init());
