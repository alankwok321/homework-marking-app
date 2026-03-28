/**
 * OCR Module - Optical Character Recognition
 * Supports Gemini API (preferred) and Tesseract.js (fallback)
 */

const ocr = {
    worker: null,
    isInitialized: false,
    currentLanguage: 'eng',
    useGemini: true,  // Prefer Gemini API

    // Common patterns for detecting student names in homework
    namePatterns: [
        /(?:name|student|pupil|learner)\s*[:：]\s*([A-Za-z\u4e00-\u9fa5\s]+)/i,
        /(?:姓名|名字|学生)\s*[:：]\s*([A-Za-z\u4e00-\u9fa5\s]+)/i,
        /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*$/m,  // Capitalized name on its own line
        /(?:by|from)\s*[:：]?\s*([A-Za-z\s]+)/i,
    ],

    /**
     * Initialize OCR engine
     */
    async init() {
        if (this.isInitialized) {
            return true;
        }

        const settings = storage.getSettings();
        this.currentLanguage = settings.language || 'eng';

        // Check if Gemini API key is configured
        if (settings.geminiApiKey) {
            this.useGemini = true;
            this.isInitialized = true;
            console.log('OCR initialized with Gemini API');
            return true;
        }

        // Fall back to Tesseract.js
        this.useGemini = false;
        try {
            app.showProcessingModal('Initializing OCR engine...');
            app.updateProcessingProgress(10, 'Creating OCR worker...');

            // Create Tesseract worker (v4 API)
            this.worker = await Tesseract.createWorker({
                logger: (m) => {
                    if (m.status === 'loading tesseract core') {
                        app.updateProcessingProgress(20, '載入文字識別核心...');
                    } else if (m.status === 'loading language traineddata') {
                        app.updateProcessingProgress(40, `載入 ${this.currentLanguage} 語言資料...`);
                    } else if (m.status === 'initializing api') {
                        app.updateProcessingProgress(60, '初始化文字識別...');
                    } else if (m.status === 'recognizing text') {
                        const progress = 60 + Math.round(m.progress * 40);
                        app.updateProcessingProgress(progress, `識別文字中... ${Math.round(m.progress * 100)}%`);
                    }
                }
            });

            app.updateProcessingProgress(30, `載入 ${this.currentLanguage} 語言...`);
            await this.worker.loadLanguage(this.currentLanguage);

            app.updateProcessingProgress(50, '初始化語言...');
            await this.worker.initialize(this.currentLanguage);

            this.isInitialized = true;
            app.hideProcessingModal();
            console.log('OCR engine initialized with Tesseract.js:', this.currentLanguage);
            return true;

        } catch (err) {
            console.error('Error initializing OCR:', err);
            app.hideProcessingModal();
            app.showToast('無法初始化文字識別引擎：' + err.message, 'error');
            return false;
        }
    },

    /**
     * Change OCR language
     */
    async setLanguage(lang) {
        if (lang === this.currentLanguage && this.isInitialized) {
            return true;
        }

        try {
            // Terminate existing worker if Tesseract was used
            if (this.worker) {
                await this.worker.terminate();
                this.worker = null;
            }

            this.isInitialized = false;
            this.currentLanguage = lang;

            // Reinitialize with new language (or check Gemini API key again)
            return await this.init();

        } catch (err) {
            console.error('Error changing OCR language:', err);
            return false;
        }
    },

    /**
     * Recognize text using OpenAI-compatible API (chataiapi.com)
     */
    async recognizeWithAI(imageData) {
        const settings = storage.getSettings();
        const apiKey = settings.geminiApiKey;  // We'll rename this in UI later
        const apiHost = 'https://www.chataiapi.com';

        if (!apiKey) {
            throw new Error('未設定 API 金鑰');
        }

        // Convert base64 image - keep the full data URL for OpenAI format
        const prompt = `You are analyzing a student homework image. Extract the following information:

1. **Student Name (姓名)**: The student's full name
2. **Class (班別)**: The class/grade level (e.g., 6A, 5B, Primary 4)
3. **Class Number (學號/座號)**: The student's number in class

Also extract the full text content, but crucially, distinguish between:
- **Printed Text**: The worksheet questions and instructions
- **Student Answers**: The handwritten text provided by the student

IMPORTANT: Output ONLY in this exact JSON format:
{
  "name": "student name or null",
  "class": "class name or null",
  "classNo": "class number or null",
  "printedText": "all printed text from the worksheet",
  "studentAnswers": "all handwritten student answers",
  "extractedText": "the full combined text in reading order"
}`;

        const response = await fetch(`${apiHost}/v1/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: 'gemini-2.5-pro',
                messages: [{
                    role: 'user',
                    content: [
                        { type: 'text', text: prompt },
                        {
                            type: 'image_url',
                            image_url: {
                                url: imageData,
                                detail: 'high'
                            }
                        }
                    ]
                }],
                max_tokens: 4096,
                temperature: 0.1
            })
        });

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.error?.message || `API request failed: ${response.status}`);
        }

        const data = await response.json();
        const rawText = data.choices?.[0]?.message?.content || '';

        // Try to parse JSON response
        let studentInfo = { name: null, class: null, classNo: null, extractedText: rawText };
        try {
            // Extract JSON from response (might be wrapped in markdown code blocks)
            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                studentInfo = JSON.parse(jsonMatch[0]);
            }
        } catch (e) {
            console.log('Could not parse JSON, using raw text:', e);
        }

        return {
            text: studentInfo.extractedText || rawText,
            confidence: 95,
            words: [],
            lines: (studentInfo.extractedText || rawText).split('\n'),
            studentInfo: {
                name: studentInfo.name,
                class: studentInfo.class,
                classNo: studentInfo.classNo,
                printedText: studentInfo.printedText,
                studentAnswers: studentInfo.studentAnswers
            }
        };
    },

    /**
     * Mark/Grade a worksheet using AI
     */
    async markWorksheet(imageData) {
        const settings = storage.getSettings();
        const apiKey = settings.geminiApiKey;
        const apiHost = 'https://www.chataiapi.com';

        if (!apiKey) {
            throw new Error('未設定 API 金鑰。請在設定中新增您的 API 金鑰。');
        }

        const prompt = `You are a teacher grading a student's homework worksheet. Analyze the image and:

1. Identify each question/problem in the worksheet
2. Check the student's answer for each question
3. Determine if each answer is correct, partially correct, or incorrect
4. Provide the correct answer if the student's answer is wrong
5. Calculate an overall score

IMPORTANT: Output ONLY in this exact JSON format:
{
  "totalQuestions": number,
  "correctAnswers": number,
  "score": number (percentage 0-100),
  "grade": "A/B/C/D/F",
  "questions": [
    {
      "questionNumber": "1",
      "questionText": "brief description of the question",
      "studentAnswer": "what the student wrote",
      "correctAnswer": "the correct answer",
      "isCorrect": true/false,
      "feedback": "brief feedback or explanation"
    }
  ],
  "overallFeedback": "encouraging comment about the student's work",
  "suggestions": "areas for improvement"
}`;

        const response = await fetch(`${apiHost}/v1/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: 'gemini-2.5-pro',
                messages: [{
                    role: 'user',
                    content: [
                        { type: 'text', text: prompt },
                        {
                            type: 'image_url',
                            image_url: {
                                url: imageData,
                                detail: 'high'
                            }
                        }
                    ]
                }],
                max_tokens: 8192,
                temperature: 0.2
            })
        });

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.error?.message || `API request failed: ${response.status}`);
        }

        const data = await response.json();
        const rawText = data.choices?.[0]?.message?.content || '';

        // Parse the marking result
        let markingResult = null;
        try {
            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                markingResult = JSON.parse(jsonMatch[0]);
            }
        } catch (e) {
            console.error('Could not parse marking result:', e);
            throw new Error('無法解析批改結果。請重試。');
        }

        return markingResult;
    },

    /**
     * Recognize text from a single image
     */
    async recognize(imageData) {
        // Initialize if needed
        if (!this.isInitialized) {
            const initialized = await this.init();
            if (!initialized) {
                return null;
            }
        }

        try {
            // Use AI API if configured
            if (this.useGemini) {
                return await this.recognizeWithAI(imageData);
            }

            // Fall back to Tesseract.js
            const result = await this.worker.recognize(imageData);
            return {
                text: result.data.text.trim(),
                confidence: result.data.confidence,
                words: result.data.words,
                lines: result.data.lines
            };

        } catch (err) {
            console.error('Error recognizing text:', err);
            app.showToast('文字識別錯誤：' + err.message, 'error');
            return null;
        }
    },

    /**
     * Detect student name from OCR text
     * Tries pattern matching and database lookup
     */
    detectStudentName(text) {
        if (!text) return { name: null, studentId: null, isMatch: false };

        // Try each pattern to find a name
        for (const pattern of this.namePatterns) {
            const match = text.match(pattern);
            if (match && match[1]) {
                let extractedName = match[1].trim();

                // Clean up the name - remove excess whitespace and limit length
                extractedName = extractedName.replace(/\s+/g, ' ').substring(0, 50);

                // Skip if it looks like common non-name text
                const skipWords = ['homework', 'assignment', 'date', 'class', 'grade', 'subject', 'page', 'question'];
                if (skipWords.some(word => extractedName.toLowerCase().includes(word))) {
                    continue;
                }

                // Skip if too short or too long
                if (extractedName.length < 2 || extractedName.length > 40) {
                    continue;
                }

                // Try to match with existing students
                const students = storage.getStudents();
                const matchedStudent = students.find(s => {
                    const sName = s.name.toLowerCase();
                    const eName = extractedName.toLowerCase();
                    // Exact match or contains
                    return sName === eName ||
                        sName.includes(eName) ||
                        eName.includes(sName) ||
                        this.calculateSimilarity(sName, eName) > 0.8;
                });

                if (matchedStudent) {
                    return {
                        name: matchedStudent.name,
                        studentId: matchedStudent.id,
                        isMatch: true
                    };
                }

                // Return the detected name even if not in database
                return {
                    name: extractedName,
                    studentId: null,
                    isMatch: false
                };
            }
        }

        return { name: null, studentId: null, isMatch: false };
    },

    /**
     * Calculate string similarity (Levenshtein-based)
     */
    calculateSimilarity(str1, str2) {
        const len1 = str1.length;
        const len2 = str2.length;
        const matrix = [];

        for (let i = 0; i <= len1; i++) {
            matrix[i] = [i];
        }
        for (let j = 0; j <= len2; j++) {
            matrix[0][j] = j;
        }

        for (let i = 1; i <= len1; i++) {
            for (let j = 1; j <= len2; j++) {
                const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
                matrix[i][j] = Math.min(
                    matrix[i - 1][j] + 1,
                    matrix[i][j - 1] + 1,
                    matrix[i - 1][j - 1] + cost
                );
            }
        }

        const distance = matrix[len1][len2];
        const maxLen = Math.max(len1, len2);
        return maxLen === 0 ? 1 : 1 - distance / maxLen;
    },

    /**
     * Process multiple images
     */
    async processMultiple(captures, onProgress) {
        const results = [];
        const total = captures.length;

        // Initialize if needed
        if (!this.isInitialized) {
            const initialized = await this.init();
            if (!initialized) {
                return results;
            }
        }

        for (let i = 0; i < captures.length; i++) {
            const capture = captures[i];

            // Update progress
            if (onProgress) {
                onProgress(i + 1, total, `Processing image ${i + 1} of ${total}...`);
            }

            try {
                const ocrResult = await this.recognize(capture.imageData);

                if (ocrResult) {
                    // Get student info - try auto-detection first if no student selected
                    let studentName = 'Unknown';
                    let studentId = capture.studentId;

                    if (capture.studentId) {
                        // Student was pre-selected
                        const student = storage.getStudentById(capture.studentId);
                        if (student) {
                            studentName = student.name;
                        }
                    } else {
                        // Try to auto-detect student name from OCR text
                        const detected = this.detectStudentName(ocrResult.text);
                        if (detected.name) {
                            studentName = detected.name;
                            studentId = detected.studentId;
                            if (detected.isMatch) {
                                app.showToast(`自動偵測：${detected.name}`, 'success');
                            } else {
                                app.showToast(`偵測到姓名：${detected.name}（不在資料庫中）`, 'info');
                            }
                        }
                    }

                    // Check if AI extracted student info directly
                    if (ocrResult.studentInfo && ocrResult.studentInfo.name) {
                        studentName = ocrResult.studentInfo.name;
                        // Try to match with existing students
                        const students = storage.getStudents();
                        const matchedStudent = students.find(s =>
                            s.name.toLowerCase() === studentName.toLowerCase() ||
                            s.name.includes(studentName) ||
                            studentName.includes(s.name)
                        );
                        if (matchedStudent) {
                            studentId = matchedStudent.id;
                            studentName = matchedStudent.name;
                        }

                        // Show extracted info
                        const classInfo = ocrResult.studentInfo.class || '';
                        const classNo = ocrResult.studentInfo.classNo || '';
                        const infoMsg = [studentName, classInfo, classNo ? `#${classNo}` : ''].filter(Boolean).join(' | ');
                        app.showToast(`已提取：${infoMsg}`, 'success');
                    }

                    // Save result with student info
                    const savedResult = storage.addResult({
                        studentId: studentId,
                        studentName: studentName,
                        studentClass: ocrResult.studentInfo?.class || null,
                        studentClassNo: ocrResult.studentInfo?.classNo || null,
                        imageData: capture.imageData,
                        extractedText: ocrResult.text,
                        confidence: ocrResult.confidence,
                        autoDetected: !capture.studentId && studentName !== 'Unknown'
                    });

                    results.push(savedResult);
                }

            } catch (err) {
                console.error(`Error processing image ${i + 1}:`, err);
            }
        }

        return results;
    },

    /**
     * Reprocess a single result
     */
    async reprocess(resultId) {
        const result = storage.getResultById(resultId);
        if (!result) {
            app.showToast('找不到結果', 'error');
            return null;
        }

        try {
            app.showProcessingModal('重新處理圖片...');

            const ocrResult = await this.recognize(result.imageData);

            if (ocrResult) {
                // Update the result
                const updatedResult = storage.updateResult(resultId, {
                    extractedText: ocrResult.text,
                    confidence: ocrResult.confidence
                });

                app.hideProcessingModal();
                app.showToast('重新處理完成', 'success');
                return updatedResult;
            }

            app.hideProcessingModal();
            return null;

        } catch (err) {
            console.error('Error reprocessing:', err);
            app.hideProcessingModal();
            app.showToast('重新處理失敗', 'error');
            return null;
        }
    },

    /**
     * Preprocess image for better OCR results
     */
    async preprocessImage(imageData) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');

                canvas.width = img.width;
                canvas.height = img.height;

                // Draw original image
                ctx.drawImage(img, 0, 0);

                // Get image data
                const imageDataObj = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const data = imageDataObj.data;

                // Convert to grayscale and apply threshold
                for (let i = 0; i < data.length; i += 4) {
                    // Grayscale
                    const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;

                    // Apply adaptive threshold (simple version)
                    const threshold = 128;
                    const value = gray > threshold ? 255 : 0;

                    data[i] = value;
                    data[i + 1] = value;
                    data[i + 2] = value;
                }

                ctx.putImageData(imageDataObj, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            };
            img.src = imageData;
        });
    },

    /**
     * Terminate OCR worker
     */
    async terminate() {
        if (this.worker) {
            await this.worker.terminate();
            this.worker = null;
            this.isInitialized = false;
        }
    },

    /**
     * Get supported languages
     */
    getSupportedLanguages() {
        return [
            { code: 'eng', name: 'English' },
            { code: 'chi_sim', name: 'Chinese (Simplified)' },
            { code: 'chi_tra', name: 'Chinese (Traditional)' },
            { code: 'jpn', name: 'Japanese' },
            { code: 'kor', name: 'Korean' },
            { code: 'spa', name: 'Spanish' },
            { code: 'fra', name: 'French' },
            { code: 'deu', name: 'German' },
            { code: 'por', name: 'Portuguese' },
            { code: 'ita', name: 'Italian' }
        ];
    }
};
