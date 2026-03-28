/**
 * Camera Module - Webcam Handling
 * Manages webcam access, video preview, and image capture
 */

const camera = {
    stream: null,
    videoElement: null,
    canvasElement: null,
    isActive: false,
    currentDeviceId: null,

    /**
     * Initialize camera module
     */
    init() {
        this.videoElement = document.getElementById('videoPreview');
        this.canvasElement = document.getElementById('captureCanvas');
        this.enumerateDevices();
    },

    /**
     * Get available camera devices
     */
    async enumerateDevices() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoDevices = devices.filter(device => device.kind === 'videoinput');

            const cameraSelect = document.getElementById('cameraSelect');
            if (cameraSelect) {
                cameraSelect.innerHTML = '<option value="">選擇相機...</option>';
                videoDevices.forEach((device, index) => {
                    const option = document.createElement('option');
                    option.value = device.deviceId;
                    option.textContent = device.label || `Camera ${index + 1}`;
                    cameraSelect.appendChild(option);
                });
            }

            return videoDevices;
        } catch (err) {
            console.error('Error enumerating devices:', err);
            return [];
        }
    },

    /**
     * Start the camera
     */
    async start() {
        try {
            // Get resolution from settings
            const settings = storage.getSettings();
            const resolution = settings.resolution || '1280x720';
            const [width, height] = resolution.split('x').map(Number);

            // Get selected camera device
            const cameraSelect = document.getElementById('cameraSelect');
            const deviceId = cameraSelect?.value || this.currentDeviceId;

            const constraints = {
                video: {
                    width: { ideal: width },
                    height: { ideal: height },
                    facingMode: 'environment'
                },
                audio: false
            };

            // Add device ID if specified
            if (deviceId) {
                constraints.video.deviceId = { exact: deviceId };
            }

            // Request camera access
            this.stream = await navigator.mediaDevices.getUserMedia(constraints);

            // Set video source
            this.videoElement.srcObject = this.stream;
            await this.videoElement.play();

            // Update UI
            this.isActive = true;
            this.updateUI(true);

            // Update device list with labels (after permission granted)
            await this.enumerateDevices();

            app.showToast('相機已啟動', 'success');

        } catch (err) {
            console.error('Error starting camera:', err);

            let message = '無法啟動相機';
            if (err.name === 'NotAllowedError') {
                message = '相機存取被拒。請允許相機權限。';
            } else if (err.name === 'NotFoundError') {
                message = '找不到相機。請連接相機。';
            } else if (err.name === 'NotReadableError') {
                message = '相機正被其他應用程式使用。';
            }

            app.showToast(message, 'error');
        }
    },

    /**
     * Stop the camera
     */
    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.stream = null;
        }

        if (this.videoElement) {
            this.videoElement.srcObject = null;
        }

        this.isActive = false;
        this.updateUI(false);

        app.showToast('相機已停止', 'info');
    },

    /**
     * Capture image from video
     */
    capture() {
        if (!this.isActive || !this.stream) {
            app.showToast('相機未啟動', 'warning');
            return null;
        }

        const video = this.videoElement;
        const canvas = this.canvasElement;
        const ctx = canvas.getContext('2d');

        // Set canvas dimensions to video dimensions
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        // Draw video frame to canvas
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        // Auto-enhance if enabled
        const settings = storage.getSettings();
        if (settings.autoEnhance) {
            this.enhanceImage(ctx, canvas.width, canvas.height);
        }

        // Get image data as base64
        const imageData = canvas.toDataURL('image/jpeg', 0.9);

        // Get selected student
        const studentSelect = document.getElementById('studentSelect');
        const studentId = studentSelect?.value || null;

        // Save capture
        const capture = storage.addCapture(imageData, studentId);

        // Update gallery
        this.addToGallery(capture);

        // Play capture sound/animation
        this.playCaptureFeedback();

        // Update button states
        this.updateCaptureButtons();

        app.showToast('已拍攝圖片', 'success');

        return capture;
    },

    /**
     * Enhance image for better OCR
     */
    enhanceImage(ctx, width, height) {
        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;

        // Simple contrast enhancement
        const factor = 1.2; // Contrast factor
        const intercept = 128 * (1 - factor);

        for (let i = 0; i < data.length; i += 4) {
            // Apply contrast
            data[i] = data[i] * factor + intercept;       // Red
            data[i + 1] = data[i + 1] * factor + intercept; // Green
            data[i + 2] = data[i + 2] * factor + intercept; // Blue

            // Clamp values
            data[i] = Math.max(0, Math.min(255, data[i]));
            data[i + 1] = Math.max(0, Math.min(255, data[i + 1]));
            data[i + 2] = Math.max(0, Math.min(255, data[i + 2]));
        }

        ctx.putImageData(imageData, 0, 0);
    },

    /**
     * Add captured image to gallery
     */
    addToGallery(capture) {
        const gallery = document.getElementById('capturedGallery');

        // Remove empty state if present
        const emptyState = gallery.querySelector('.empty-state');
        if (emptyState) {
            emptyState.remove();
        }

        // Create gallery item
        const item = document.createElement('div');
        item.className = 'captured-item';
        item.dataset.id = capture.id;
        item.innerHTML = `
            <img src="${capture.imageData}" alt="Captured image">
            <button class="remove-btn" onclick="camera.removeFromGallery('${capture.id}')">&times;</button>
        `;

        gallery.appendChild(item);
    },

    /**
     * Remove image from gallery
     */
    removeFromGallery(id) {
        // Remove from storage
        storage.removeCapture(id);

        // Remove from DOM
        const item = document.querySelector(`.captured-item[data-id="${id}"]`);
        if (item) {
            item.remove();
        }

        // Check if gallery is empty
        const gallery = document.getElementById('capturedGallery');
        const items = gallery.querySelectorAll('.captured-item');
        if (items.length === 0) {
            this.showEmptyGallery();
        }

        this.updateCaptureButtons();
    },

    /**
     * Show empty gallery state
     */
    showEmptyGallery() {
        const gallery = document.getElementById('capturedGallery');
        gallery.innerHTML = `
            <div class="empty-state small">
                <span class="empty-icon">🖼️</span>
                <p>已拍攝圖片將顯示於此</p>
            </div>
        `;
    },

    /**
     * Refresh gallery from storage
     */
    refreshGallery() {
        const gallery = document.getElementById('capturedGallery');
        const captures = storage.getCaptures();

        if (captures.length === 0) {
            this.showEmptyGallery();
        } else {
            gallery.innerHTML = '';
            captures.forEach(capture => this.addToGallery(capture));
        }

        this.updateCaptureButtons();
    },

    /**
     * Update camera UI state
     */
    updateUI(isActive) {
        const status = document.getElementById('cameraStatus');
        const startBtn = document.getElementById('startCameraBtn');
        const stopBtn = document.getElementById('stopCameraBtn');
        const captureBtn = document.getElementById('captureBtn');

        if (isActive) {
            status.classList.add('active');
            status.innerHTML = '<span class="status-dot"></span><span>Camera active</span>';
            startBtn.disabled = true;
            stopBtn.disabled = false;
            captureBtn.disabled = false;
        } else {
            status.classList.remove('active');
            status.innerHTML = '<span class="status-dot"></span><span>Camera not started</span>';
            startBtn.disabled = false;
            stopBtn.disabled = true;
            captureBtn.disabled = true;
        }
    },

    /**
     * Update capture-related buttons
     */
    updateCaptureButtons() {
        const captures = storage.getCaptures();
        const hasCaptures = captures.length > 0;

        const processBtn = document.getElementById('processOcrBtn');
        const clearBtn = document.getElementById('clearCapturesBtn');

        if (processBtn) processBtn.disabled = !hasCaptures;
        if (clearBtn) clearBtn.disabled = !hasCaptures;
    },

    /**
     * Play visual feedback on capture
     */
    playCaptureFeedback() {
        const wrapper = document.querySelector('.camera-wrapper');
        wrapper.style.animation = 'none';
        wrapper.offsetHeight; // Trigger reflow
        wrapper.style.animation = 'flash 0.3s ease';
    },

    /**
     * Switch camera device
     */
    async switchCamera(deviceId) {
        this.currentDeviceId = deviceId;
        if (this.isActive) {
            this.stop();
            await this.start();
        }
    }
};

// Add flash animation
const style = document.createElement('style');
style.textContent = `
    @keyframes flash {
        0% { box-shadow: inset 0 0 0 0 white; }
        50% { box-shadow: inset 0 0 100px 100px rgba(255,255,255,0.3); }
        100% { box-shadow: inset 0 0 0 0 white; }
    }
`;
document.head.appendChild(style);
