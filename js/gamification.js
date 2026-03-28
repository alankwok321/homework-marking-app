/**
 * Gamification Module
 * Handles business logic for XP, Levels, Badges, and UI rendering for the Classroom view
 */

const gamification = {
    // Configuration
    XP_PER_GRADE: {
        'A': 50, 'A+': 55, 'A-': 45,
        'B': 40, 'B+': 45, 'B-': 35,
        'C': 30, 'C+': 35, 'C-': 25,
        'D': 20, 'D+': 25, 'D-': 15,
        'F': 10
    },
    XP_STREAK_BONUS: 10, // Bonus XP per streak day

    // Badge Definitions
    BADGES: [
        { id: 'first_steps', name: 'First Steps', icon: '🌱', description: 'Completed your first homework', condition: (s) => (s.totalMarked || 0) >= 1 },
        { id: 'on_fire', name: 'On Fire', icon: '🔥', description: 'Reached a 3-day streak', condition: (s) => (s.streak || 0) >= 3 },
        { id: 'scholar', name: 'Scholar', icon: '🎓', description: 'Reached Level 5', condition: (s) => (s.level || 1) >= 5 },
        { id: 'perfect_score', name: 'Perfect Score', icon: '⭐', description: 'Got an A+ grade', condition: (s, lastGrade) => lastGrade === 'A+' },
        { id: 'dedication', name: 'Dedication', icon: '📚', description: 'Completed 10 homework assignments', condition: (s) => (s.totalMarked || 0) >= 10 },
        { id: 'master', name: 'Master', icon: '👑', description: 'Reached Level 10', condition: (s) => (s.level || 1) >= 10 }
    ],

    /**
     * Calculate XP needed for next level
     */
    getXPForNextLevel(level) {
        return level * 100;
    },

    /**
     * Process gamification rewards after marking
     * Returns an object with results (xpGained, leveledUp, newBadges)
     */
    processRewards(studentId, grade) {
        const student = storage.getStudentById(studentId);
        if (!student) return null;

        // 1. Calculate XP
        let xpGained = this.XP_PER_GRADE[grade] || 10;

        // 2. Update Streak & Add Bonus
        const newStreak = storage.updateStreak(studentId);
        if (newStreak > 1) {
            xpGained += (newStreak - 1) * this.XP_STREAK_BONUS;
        }

        // 3. Add XP & Check Level
        const leveledUp = storage.addXP(studentId, xpGained);

        // 4. Check Badges
        const newBadges = this.checkBadges(studentId, grade);

        return {
            xpGained,
            leveledUp: leveledUp ? student.level + (leveledUp === true ? 1 : 0) : false, // storage returns new level or null usually, but my mock returned boolean/level
            newStreak,
            newBadges
        };
    },

    /**
     * Check and unlock badges
     */
    checkBadges(studentId, lastGrade) {
        const student = storage.getStudentById(studentId);
        const unlocked = [];

        this.BADGES.forEach(badge => {
            if (!student.badges.includes(badge.id)) {
                // Pass student and potentially last grade for check
                if (badge.condition(student, lastGrade)) {
                    if (storage.unlockBadge(studentId, badge.id)) {
                        unlocked.push(badge);
                    }
                }
            }
        });

        return unlocked;
    },

    // ==========================================
    // UI Rendering
    // ==========================================

    renderLeaderboard(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        const students = storage.getStudents(); // Get all students
        // Sort by level (desc) then XP (desc)
        // Since my XP implementation resets XP on level up, total 'progress' is Level * something + XP.
        // Actually, let's sort by Level then XP.
        students.sort((a, b) => {
            if ((b.level || 1) !== (a.level || 1)) return (b.level || 1) - (a.level || 1);
            return (b.xp || 0) - (a.xp || 0);
        });

        if (students.length === 0) {
            container.innerHTML = '<div class="empty-state"><p>No students yet.</p></div>';
            return;
        }

        container.innerHTML = students.map((s, index) => {
            const rank = index + 1;
            const rankClass = rank <= 3 ? `rank-${rank}` : '';
            const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;

            return `
            <div class="leaderboard-item ${rankClass}">
                <div class="rank-icon">${medal}</div>
                <div class="student-info">
                    <div class="name">${app.escapeHtml(s.name)}</div>
                    <div class="level-badge">Lvl ${s.level || 1}</div>
                </div>
                <div class="xp-stat">
                    <span>${s.xp || 0} XP</span>
                    ${(s.streak || 0) > 1 ? `<span class="streak-flame">🔥 ${s.streak}</span>` : ''}
                </div>
            </div>
            `;
        }).join('');
    },

    renderClassroomView() {
        const grid = document.getElementById('classroomGrid');
        if (!grid) return;

        const students = storage.getStudents();

        if (students.length === 0) {
            grid.innerHTML = '<div class="empty-state"><p>No students enrolled.</p></div>';
            return;
        }

        grid.innerHTML = students.map(s => {
            const level = s.level || 1;
            const xp = s.xp || 0;
            const nextLevelXP = this.getXPForNextLevel(level);
            // Current progress: XP / NextLevelXP
            const progressPercent = Math.min(100, Math.round((xp / nextLevelXP) * 100));

            // Get badges
            const myBadges = (s.badges || []).map(bid => this.BADGES.find(b => b.id === bid)).filter(Boolean);

            return `
            <div class="student-profile-card">
                <div class="card-header">
                    <div class="avatar">${s.name.charAt(0).toUpperCase()}</div>
                    <div class="header-info">
                        <h3>${app.escapeHtml(s.name)}</h3>
                        <span class="level-pill">Level ${level}</span>
                    </div>
                </div>
                
                <div class="xp-progress-container">
                    <div class="progress-bar-bg">
                        <div class="progress-fill" style="width: ${progressPercent}%"></div>
                    </div>
                    <div class="xp-text">
                        <span>XP: ${xp} / ${nextLevelXP}</span>
                    </div>
                </div>

                <div class="stats-row">
                    <div class="stat">
                        <span class="icon">🔥</span>
                        <span class="value">${s.streak || 0}</span>
                        <span class="label">Streak</span>
                    </div>
                    <div class="stat">
                        <span class="icon">📝</span>
                        <span class="value">${s.totalMarked || 0}</span>
                        <span class="label">Works</span>
                    </div>
                </div>

                <div class="badges-row">
                    ${myBadges.length > 0 ?
                    myBadges.slice(0, 3).map(b => `<span class="badge-icon" title="${b.name}">${b.icon}</span>`).join('') :
                    '<span class="no-badges" style="font-size: 0.8em; color: #888;">No badges yet</span>'}
                    ${myBadges.length > 3 ? `<span class="more-badges">+${myBadges.length - 3}</span>` : ''}
                </div>
            </div>
            `;
        }).join('');
    }
};
