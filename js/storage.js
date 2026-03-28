/**
 * Storage Module - Local Storage Management
 * Handles all data persistence for the homework marking app
 */

const storage = {
    KEYS: {
        STUDENTS: 'hwscan_students',
        SESSIONS: 'hwscan_sessions',
        CURRENT_SESSION: 'hwscan_current_session',
        RESULTS: 'hwscan_results',
        SETTINGS: 'hwscan_settings',
        CAPTURES: 'hwscan_captures'
    },

    /**
     * Initialize storage with default values if empty
     */
    init() {
        if (!this.get(this.KEYS.STUDENTS)) {
            this.set(this.KEYS.STUDENTS, []);
        }
        if (!this.get(this.KEYS.SESSIONS)) {
            this.set(this.KEYS.SESSIONS, []);
        }
        if (!this.get(this.KEYS.RESULTS)) {
            this.set(this.KEYS.RESULTS, []);
        }
        if (!this.get(this.KEYS.SETTINGS)) {
            this.set(this.KEYS.SETTINGS, {
                language: 'eng',
                autoEnhance: true,
                resolution: '1280x720',
                geminiApiKey: 'sk-AjFvkMiUgBy6GopTbZ8lBacx4ZVnpLclFLXx5RKGRQMv4lkI'
            });
        }
        console.log('Storage initialized');
    },

    /**
     * Get data from local storage
     */
    get(key) {
        try {
            const data = localStorage.getItem(key);
            return data ? JSON.parse(data) : null;
        } catch (e) {
            console.error('Error reading from storage:', e);
            return null;
        }
    },

    /**
     * Set data in local storage
     */
    set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (e) {
            console.error('Error writing to storage:', e);
            return false;
        }
    },

    /**
     * Remove data from local storage
     */
    remove(key) {
        try {
            localStorage.removeItem(key);
            return true;
        } catch (e) {
            console.error('Error removing from storage:', e);
            return false;
        }
    },

    // ==========================================
    // Student Management
    // ==========================================

    /**
     * Get all students
     */
    getStudents() {
        return this.get(this.KEYS.STUDENTS) || [];
    },

    /**
     * Add a new student
     */
    addStudent(student) {
        const students = this.getStudents();
        const newStudent = {
            id: this.generateId(),
            name: student.name,
            studentId: student.studentId || '',
            class: student.class || '',
            // Gamification stats
            xp: 0,
            level: 1,
            badges: [],
            streak: 0,
            lastActivity: null,
            totalMarked: 0,
            createdAt: new Date().toISOString()
        };
        students.push(newStudent);
        this.set(this.KEYS.STUDENTS, students);
        return newStudent;
    },

    /**
     * Update a student
     */
    updateStudent(id, updates) {
        const students = this.getStudents();
        const index = students.findIndex(s => s.id === id);
        if (index !== -1) {
            students[index] = { ...students[index], ...updates };
            this.set(this.KEYS.STUDENTS, students);
            return students[index];
        }
        return null;
    },

    /**
     * Delete a student
     */
    deleteStudent(id) {
        const students = this.getStudents();
        const filtered = students.filter(s => s.id !== id);
        this.set(this.KEYS.STUDENTS, filtered);
        return true;
    },

    /**
     * Get student by ID
     */
    getStudentById(id) {
        const students = this.getStudents();
        return students.find(s => s.id === id) || null;
    },

    /**
     * Get Leaderboard (students sorted by XP)
     */
    getLeaderboard() {
        const students = this.getStudents();
        return students.sort((a, b) => (b.xp || 0) - (a.xp || 0));
    },

    // ==========================================
    // Gamification Logic
    // ==========================================

    /**
     * Add XP to a student
     * Returns object with new level if leveled up, else null
     */
    addXP(studentId, amount) {
        const student = this.getStudentById(studentId);
        if (!student) return null;

        let { xp, level } = student;
        xp = (xp || 0) + amount;

        // Simple level curve: Level * 100 XP to advance
        // e.g., L1->L2 needs 100, L2->L3 needs 200...
        const xpNeeded = level * 100;
        let leveledUp = false;

        if (xp >= xpNeeded) {
            level++;
            xp -= xpNeeded; // Carry over excess XP? Or just keep total? 
            // Let's keep total XP for leaderboard, but calculate level based on thresholds.
            // Actually, usually games accumulate total XP.
            // Let's use a cumulative formula for simplicity in storage, but here we can just increment level.
            leveledUp = true;
        }

        // Wait, if we subtract XP, the leaderboard (sorted by total XP) might be weird if it uses this field.
        // Let's store `totalXP` for leaderboard and `currentLevelXP` for progress bar?
        // Or just `xp` is total, and we calculate level from total.
        // Let's stick to the properties we added: xp (current total), level.
        // To make it robust:
        // Level N requires Total XP = 50 * N * (N-1). 
        // L1: 0
        // L2: 100 (if diff is 100 * level) -> 100
        // L3: 100 + 200 = 300
        // L4: 300 + 300 = 600

        // Let's just update the student object directly
        this.updateStudent(studentId, { xp, level });

        return leveledUp ? level : null;
    },

    /**
     * Unlock a badge for a student
     */
    unlockBadge(studentId, badgeId) {
        const student = this.getStudentById(studentId);
        if (!student) return false;

        const badges = student.badges || [];
        if (badges.includes(badgeId)) return false; // Already has badge

        badges.push(badgeId);
        this.updateStudent(studentId, { badges });
        return true;
    },

    /**
     * Update student streak
     * Call this when a homework is marked
     */
    updateStreak(studentId) {
        const student = this.getStudentById(studentId);
        if (!student) return;

        const today = new Date().toDateString();
        const lastActivity = student.lastActivity ? new Date(student.lastActivity).toDateString() : null;

        let streak = student.streak || 0;

        if (lastActivity === today) {
            // Already active today, do nothing
        } else {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);

            if (lastActivity === yesterday.toDateString()) {
                streak++;
            } else {
                streak = 1; // Reset or start new
            }
        }

        this.updateStudent(studentId, {
            streak,
            lastActivity: new Date().toISOString(),
            totalMarked: (student.totalMarked || 0) + 1
        });

        return streak;
    },

    // ==========================================
    // Session Management
    // ==========================================

    /**
     * Get all sessions
     */
    getSessions() {
        return this.get(this.KEYS.SESSIONS) || [];
    },

    /**
     * Create a new session
     */
    createSession(session) {
        const sessions = this.getSessions();
        const newSession = {
            id: this.generateId(),
            name: session.name,
            subject: session.subject || '',
            createdAt: new Date().toISOString(),
            captureCount: 0,
            processedCount: 0
        };
        sessions.unshift(newSession);
        this.set(this.KEYS.SESSIONS, sessions);
        this.setCurrentSession(newSession.id);
        return newSession;
    },

    /**
     * Get current session ID
     */
    getCurrentSessionId() {
        return this.get(this.KEYS.CURRENT_SESSION);
    },

    /**
     * Set current session ID
     */
    setCurrentSession(sessionId) {
        this.set(this.KEYS.CURRENT_SESSION, sessionId);
    },

    /**
     * Get current session object
     */
    getCurrentSession() {
        const sessionId = this.getCurrentSessionId();
        if (!sessionId) return null;
        const sessions = this.getSessions();
        return sessions.find(s => s.id === sessionId) || null;
    },

    /**
     * Update session stats
     */
    updateSessionStats(sessionId, stats) {
        const sessions = this.getSessions();
        const index = sessions.findIndex(s => s.id === sessionId);
        if (index !== -1) {
            sessions[index] = { ...sessions[index], ...stats };
            this.set(this.KEYS.SESSIONS, sessions);
        }
    },

    /**
     * Delete a session and its associated results
     */
    deleteSession(sessionId) {
        // Remove session
        const sessions = this.getSessions();
        const filtered = sessions.filter(s => s.id !== sessionId);
        this.set(this.KEYS.SESSIONS, filtered);

        // Remove associated results
        const results = this.getResults();
        const filteredResults = results.filter(r => r.sessionId !== sessionId);
        this.set(this.KEYS.RESULTS, filteredResults);

        // Clear current session if it was deleted
        if (this.getCurrentSessionId() === sessionId) {
            this.remove(this.KEYS.CURRENT_SESSION);
        }

        return true;
    },

    // ==========================================
    // Results Management
    // ==========================================

    /**
     * Get all results
     */
    getResults() {
        return this.get(this.KEYS.RESULTS) || [];
    },

    /**
     * Get results for current session
     */
    getCurrentSessionResults() {
        const sessionId = this.getCurrentSessionId();
        if (!sessionId) return [];
        return this.getResults().filter(r => r.sessionId === sessionId);
    },

    /**
     * Add OCR result
     */
    addResult(result) {
        const results = this.getResults();
        const sessionId = this.getCurrentSessionId();
        const newResult = {
            id: this.generateId(),
            sessionId: sessionId,
            studentId: result.studentId || null,
            studentName: result.studentName || 'Unknown',
            imageData: result.imageData,
            extractedText: result.extractedText || '',
            printedText: result.printedText || '',
            studentAnswers: result.studentAnswers || '',
            confidence: result.confidence || 0,
            createdAt: new Date().toISOString()
        };
        results.push(newResult);
        this.set(this.KEYS.RESULTS, results);

        // Update session stats
        if (sessionId) {
            const session = this.getCurrentSession();
            if (session) {
                this.updateSessionStats(sessionId, {
                    captureCount: (session.captureCount || 0) + 1,
                    processedCount: (session.processedCount || 0) + 1
                });
            }
        }

        return newResult;
    },

    /**
     * Update a result
     */
    updateResult(id, updates) {
        const results = this.getResults();
        const index = results.findIndex(r => r.id === id);
        if (index !== -1) {
            results[index] = { ...results[index], ...updates };
            this.set(this.KEYS.RESULTS, results);
            return results[index];
        }
        return null;
    },

    /**
     * Delete a result
     */
    deleteResult(id) {
        const results = this.getResults();
        const filtered = results.filter(r => r.id !== id);
        this.set(this.KEYS.RESULTS, filtered);
        return true;
    },

    /**
     * Get result by ID
     */
    getResultById(id) {
        return this.getResults().find(r => r.id === id) || null;
    },

    // ==========================================
    // Settings Management
    // ==========================================

    /**
     * Get all settings
     */
    getSettings() {
        const settings = this.get(this.KEYS.SETTINGS) || {};
        // Ensure API key is present if not set
        if (!settings.geminiApiKey) {
            settings.geminiApiKey = 'sk-AjFvkMiUgBy6GopTbZ8lBacx4ZVnpLclFLXx5RKGRQMv4lkI';
        }
        return settings;
    },

    /**
     * Update settings
     */
    updateSettings(updates) {
        const settings = this.getSettings();
        const newSettings = { ...settings, ...updates };
        this.set(this.KEYS.SETTINGS, newSettings);
        return newSettings;
    },

    /**
     * Get a specific setting
     */
    getSetting(key) {
        const settings = this.getSettings();
        return settings[key];
    },

    // ==========================================
    // Temporary Captures (before OCR)
    // ==========================================

    /**
     * Get temporary captures
     */
    getCaptures() {
        return this.get(this.KEYS.CAPTURES) || [];
    },

    /**
     * Add a capture
     */
    addCapture(imageData, studentId = null) {
        const captures = this.getCaptures();
        const capture = {
            id: this.generateId(),
            imageData: imageData,
            studentId: studentId,
            createdAt: new Date().toISOString()
        };
        captures.push(capture);
        this.set(this.KEYS.CAPTURES, captures);
        return capture;
    },

    /**
     * Remove a capture
     */
    removeCapture(id) {
        const captures = this.getCaptures();
        const filtered = captures.filter(c => c.id !== id);
        this.set(this.KEYS.CAPTURES, filtered);
        return true;
    },

    /**
     * Clear all captures
     */
    clearCaptures() {
        this.set(this.KEYS.CAPTURES, []);
        return true;
    },

    // ==========================================
    // Data Export/Import
    // ==========================================

    /**
     * Export all data as JSON
     */
    exportAllData() {
        const data = {
            students: this.getStudents(),
            sessions: this.getSessions(),
            results: this.getResults(),
            settings: this.getSettings(),
            exportedAt: new Date().toISOString()
        };

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hwscan_backup_${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);

        app.showToast('資料匯出成功', 'success');
    },

    /**
     * Import data from JSON file
     */
    importData() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const data = JSON.parse(event.target.result);

                    if (data.students) this.set(this.KEYS.STUDENTS, data.students);
                    if (data.sessions) this.set(this.KEYS.SESSIONS, data.sessions);
                    if (data.results) this.set(this.KEYS.RESULTS, data.results);
                    if (data.settings) this.set(this.KEYS.SETTINGS, data.settings);

                    app.showToast('資料匯入成功', 'success');
                    app.refreshAllViews();
                } catch (err) {
                    app.showToast('匯入資料錯誤：無效的檔案格式', 'error');
                }
            };
            reader.readAsText(file);
        };
        input.click();
    },

    /**
     * Clear all data
     */
    clearAllData() {
        if (confirm('確定刪除所有資料？此操作無法復原。')) {
            Object.values(this.KEYS).forEach(key => this.remove(key));
            this.init();
            app.showToast('已清除所有資料', 'warning');
            app.refreshAllViews();
        }
    },

    // ==========================================
    // Utility Functions
    // ==========================================

    /**
     * Generate unique ID
     */
    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
    },

    /**
     * Get statistics
     */
    getStats() {
        const results = this.getResults();
        const today = new Date().toDateString();
        const processedToday = results.filter(r =>
            new Date(r.createdAt).toDateString() === today
        ).length;

        return {
            totalCaptures: results.length,
            totalStudents: this.getStudents().length,
            totalSessions: this.getSessions().length,
            processedToday: processedToday
        };
    }
};

// Initialize storage on load
storage.init();
