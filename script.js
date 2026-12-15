import { createWorker } from "https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm";

import { BrowserMultiFormatReader } from "https://esm.sh/@zxing/browser@0.1.5";

// ========================================
// 1. GET HTML ELEMENTS
// ========================================

const startCameraButton = document.getElementById("startCameraButton");
const uploadButton = document.getElementById("uploadButton");
const fileInput = document.getElementById("fileInput");

const cameraArea = document.getElementById("cameraArea");
const camera = document.getElementById("camera");
const captureButton = document.getElementById("captureButton");
const stopCameraButton = document.getElementById("stopCameraButton");
const cameraMessage = document.getElementById("cameraMessage");

const editorPanel = document.getElementById("editorPanel");
const imageEditor = document.getElementById("imageEditor");
const sourceImage = document.getElementById("sourceImage");
const cropBox = document.getElementById("cropBox");
const resetCropButton = document.getElementById("resetCropButton");
const confirmCropButton = document.getElementById("confirmCropButton");
const cropMessage = document.getElementById("cropMessage");

const previewPanel = document.getElementById("previewPanel");
const cropPreview = document.getElementById("cropPreview");
const imageInfo = document.getElementById("imageInfo");
const editAgainButton = document.getElementById("editAgainButton");
const analyzeButton = document.getElementById("analyzeButton");

const overallResult = document.getElementById("overallResult");

const productCodeResult = document.getElementById("productCodeResult");
const productResult = document.getElementById("productResult");
const descriptionResult = document.getElementById("descriptionResult");
const sizeResult = document.getElementById("sizeResult");
const barcodeResult = document.getElementById("barcodeResult");

const productCodeStatus = document.getElementById("productCodeStatus");
const productStatus = document.getElementById("productStatus");
const descriptionStatus = document.getElementById("descriptionStatus");
const sizeStatus = document.getElementById("sizeStatus");
const barcodeStatus = document.getElementById("barcodeStatus");

const expectedProduct = document.getElementById("expectedProduct");
const ocrText = document.getElementById("ocrText");
const ocrStatus = document.getElementById("ocrStatus");

const newScanButton = document.getElementById("newScanButton");

// ========================================
// 2. GLOBAL VARIABLES
// ========================================

const LABEL_RATIO = 244 / 15;

let cameraStream = null;
let originalImageUrl = null;
let croppedCanvas = null;

let products = [];
let selectedProduct = null;

let ocrWorker = null;
let barcodeReader = null;

let detectedBarcode = "";
let isAnalyzing = false;

// Crop selection uses percentages of the displayed image.
let cropRect = {
    x: 5,
    y: 40,
    w: 90,
    h: 10,
};

let pointerOperation = null;

// ========================================
// 3. LOAD PRODUCT DATABASE
// ========================================

async function loadProducts() {
    try {
        const response = await fetch("./products.json");

        if (!response.ok) {
            throw new Error("Cannot load products.json");
        }

        const data = await response.json();

        products = Array.isArray(data.products) ? data.products : [];

        cameraMessage.textContent = `Đã tải ${products.length} sản phẩm.`;

        console.log("Products loaded:", products);
    } catch (error) {
        console.error(error);
        cameraMessage.textContent = "Không tải được products.json. Hãy kiểm tra file trên GitHub.";
    }
}

loadProducts();

// ========================================
// 4. CAMERA
// ========================================

async function startCamera() {
    try {
        stopCamera();

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: { ideal: "environment" },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
            },
            audio: false,
        });

        camera.srcObject = cameraStream;
        await camera.play();

        cameraArea.hidden = false;
        cameraMessage.textContent = "Camera đã sẵn sàng. Đưa tem vào khung hình rồi chụp.";
    } catch (error) {
        console.error(error);
        cameraMessage.textContent = "Không thể mở camera. Hãy kiểm tra quyền truy cập camera và sử dụng HTTPS.";
    }
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach((track) => track.stop());
        cameraStream = null;
    }

    camera.srcObject = null;
}

function capturePhoto() {
    if (!camera.videoWidth || !camera.videoHeight) {
        alert("Camera chưa sẵn sàng.");
        return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = camera.videoWidth;
    canvas.height = camera.videoHeight;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(camera, 0, 0, canvas.width, canvas.height);

    loadImageForEditing(canvas.toDataURL("image/jpeg", 0.95));
    cameraMessage.textContent = "Đã chụp ảnh gốc. Hãy điều chỉnh vùng nhận diện.";

    stopCamera();
}

// ========================================
// 5. UPLOAD IMAGE
// ========================================

function uploadImage() {
    // Reset input để có thể chọn lại đúng file vừa upload.
    fileInput.value = "";
    fileInput.click();
}

fileInput.addEventListener("change", (event) => {
    const file = event.target.files[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
        alert("Vui lòng chọn file hình ảnh.");
        return;
    }

    const reader = new FileReader();

    reader.onload = () => {
        loadImageForEditing(reader.result);
        cameraMessage.textContent = "Đã tải ảnh lên. Hãy điều chỉnh vùng nhận diện.";
    };

    reader.onerror = () => {
        alert("Không thể đọc file ảnh.");
    };

    reader.readAsDataURL(file);
});

// ========================================
// 6. LOAD IMAGE INTO EDITOR
// ========================================

function loadImageForEditing(imageUrl) {
    stopCamera();

    originalImageUrl = imageUrl;

    sourceImage.onload = () => {
        editorPanel.hidden = false;
        previewPanel.hidden = true;

        resetCrop();
        resetResults();

        requestAnimationFrame(() => {
            setDefaultCrop();
            updateCropBox();
        });

        editorPanel.scrollIntoView({
            behavior: "smooth",
            block: "start",
        });
    };

    sourceImage.onerror = () => {
        alert("Không thể mở ảnh. Hãy thử ảnh khác.");
    };

    sourceImage.src = imageUrl;
}

// ========================================
// 7. DEFAULT CROP AREA
// ========================================

function setDefaultCrop() {
    const imageWidth = sourceImage.naturalWidth;
    const imageHeight = sourceImage.naturalHeight;

    if (!imageWidth || !imageHeight) return;

    let width = 90;
    let height = (((width / 100) * (imageWidth / imageHeight)) / LABEL_RATIO) * 100;

    if (height > 75) {
        height = 75;
        width = (height / 100) * (imageHeight / imageWidth) * LABEL_RATIO * 100;
    }

    cropRect = {
        x: (100 - width) / 2,
        y: (100 - height) / 2,
        w: width,
        h: height,
    };

    updateCropBox();
}

function resetCrop() {
    cropRect = {
        x: 5,
        y: 40,
        w: 90,
        h: 10,
    };

    updateCropBox();
}

// ========================================
// 8. DISPLAY CROP BOX
// ========================================

function updateCropBox() {
    cropBox.style.left = `${cropRect.x}%`;
    cropBox.style.top = `${cropRect.y}%`;
    cropBox.style.width = `${cropRect.w}%`;
    cropBox.style.height = `${cropRect.h}%`;
}

// ========================================
// 9. MOVE AND RESIZE CROP BOX
// ========================================

cropBox.addEventListener("pointerdown", (event) => {
    const imageRect = sourceImage.getBoundingClientRect();

    if (!imageRect.width || !imageRect.height) return;

    const handle = event.target.closest("[data-handle]");

    pointerOperation = {
        type: handle ? "resize" : "move",
        direction: handle ? handle.dataset.handle : "",
        startX: event.clientX,
        startY: event.clientY,
        original: { ...cropRect },
        imageWidth: imageRect.width,
        imageHeight: imageRect.height,
    };

    event.preventDefault();
    cropBox.setPointerCapture(event.pointerId);
});

cropBox.addEventListener("pointermove", (event) => {
    if (!pointerOperation) return;

    const operation = pointerOperation;

    const dx = ((event.clientX - operation.startX) / operation.imageWidth) * 100;
    const dy = ((event.clientY - operation.startY) / operation.imageHeight) * 100;

    const original = operation.original;

    if (operation.type === "move") {
        cropRect.x = clamp(original.x + dx, 0, 100 - original.w);
        cropRect.y = clamp(original.y + dy, 0, 100 - original.h);
    } else {
        resizeCrop(original, operation.direction, dx, dy);
    }

    updateCropBox();
});

cropBox.addEventListener("pointerup", () => {
    pointerOperation = null;
});

cropBox.addEventListener("pointercancel", () => {
    pointerOperation = null;
});

function resizeCrop(original, direction, dx, dy) {
    let left = original.x;
    let top = original.y;
    let right = original.x + original.w;
    let bottom = original.y + original.h;

    const minWidth = 3;
    const minHeight = 1;

    if (direction.includes("w")) {
        left = clamp(original.x + dx, 0, right - minWidth);
    }

    if (direction.includes("e")) {
        right = clamp(original.x + original.w + dx, left + minWidth, 100);
    }

    if (direction.includes("n")) {
        top = clamp(original.y + dy, 0, bottom - minHeight);
    }

    if (direction.includes("s")) {
        bottom = clamp(original.y + original.h + dy, top + minHeight, 100);
    }

    cropRect = {
        x: left,
        y: top,
        w: right - left,
        h: bottom - top,
    };
}

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

// ========================================
// 10. CONFIRM CROP
// ========================================

function confirmCrop() {
    if (!sourceImage.complete || !sourceImage.naturalWidth) {
        alert("Ảnh chưa sẵn sàng.");
        return;
    }

    const imageWidth = sourceImage.naturalWidth;
    const imageHeight = sourceImage.naturalHeight;

    const sx = Math.round((imageWidth * cropRect.x) / 100);
    const sy = Math.round((imageHeight * cropRect.y) / 100);
    const sw = Math.round((imageWidth * cropRect.w) / 100);
    const sh = Math.round((imageHeight * cropRect.h) / 100);

    if (sw < 10 || sh < 10) {
        alert("Vùng cắt quá nhỏ. Hãy điều chỉnh lại.");
        return;
    }

    croppedCanvas = document.createElement("canvas");
    croppedCanvas.width = sw;
    croppedCanvas.height = sh;

    const ctx = croppedCanvas.getContext("2d");
    ctx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, sw, sh);

    cropPreview.width = sw;
    cropPreview.height = sh;
    cropPreview.getContext("2d").drawImage(croppedCanvas, 0, 0);

    imageInfo.textContent = `Ảnh cắt: ${sw} × ${sh} pixels | Tỷ lệ: ${(sw / sh).toFixed(2)}:1`;

    previewPanel.hidden = false;
    previewPanel.scrollIntoView({
        behavior: "smooth",
        block: "start",
    });

    cropMessage.textContent = "Đã xác nhận vùng ảnh. Kiểm tra ảnh bên dưới trước khi nhận diện.";
}

// ========================================
// 11. CREATE ENLARGED OCR IMAGE
// ========================================

function createOcrImage(canvas) {
    const scale = Math.min(4, 5000 / Math.max(canvas.width, canvas.height));

    const output = document.createElement("canvas");
    output.width = Math.max(1, Math.round(canvas.width * scale));
    output.height = Math.max(1, Math.round(canvas.height * scale));

    const ctx = output.getContext("2d", {
        willReadFrequently: true,
    });

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, output.width, output.height);

    const imageData = ctx.getImageData(0, 0, output.width, output.height);

    const pixels = imageData.data;

    for (let i = 0; i < pixels.length; i += 4) {
        const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];

        const contrast = clamp((gray - 128) * 1.5 + 128, 0, 255);

        pixels[i] = contrast;
        pixels[i + 1] = contrast;
        pixels[i + 2] = contrast;
    }

    ctx.putImageData(imageData, 0, 0);
    return output;
}

// ========================================
// 11B. IMAGE ROTATION
// ========================================

function rotateCanvas(canvas, degrees) {
    const normalized = ((degrees % 360) + 360) % 360;
    const rotated = document.createElement("canvas");

    if (normalized === 90 || normalized === 270) {
        rotated.width = canvas.height;
        rotated.height = canvas.width;
    } else {
        rotated.width = canvas.width;
        rotated.height = canvas.height;
    }

    const ctx = rotated.getContext("2d");
    ctx.translate(rotated.width / 2, rotated.height / 2);
    ctx.rotate((normalized * Math.PI) / 180);
    ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);

    return rotated;
}

// ========================================
// 12. INITIALIZE OCR
// ========================================

async function initializeOCR() {
    if (ocrWorker) return ocrWorker;

    ocrStatus.textContent = "Đang khởi tạo OCR...";
    ocrWorker = await createWorker("eng");

    await ocrWorker.setParameters({
        preserve_interword_spaces: "1",
    });

    return ocrWorker;
}

// ========================================
// 13. READ BARCODE
// ========================================

async function readBarcode(canvas) {
    if (!barcodeReader) {
        barcodeReader = new BrowserMultiFormatReader();
    }

    try {
        const result = await barcodeReader.decodeFromCanvas(canvas);
        return result.getText().trim();
    } catch (error) {
        console.log("Original barcode scan failed.");
    }

    try {
        const enlarged = document.createElement("canvas");
        const scale = 3;

        enlarged.width = canvas.width * scale;
        enlarged.height = canvas.height * scale;

        const ctx = enlarged.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(canvas, 0, 0, enlarged.width, enlarged.height);

        const result = await barcodeReader.decodeFromCanvas(enlarged);
        return result.getText().trim();
    } catch (error) {
        console.log("Barcode not detected:", error);
        return "";
    }
}

// ========================================
// 14. TEXT NORMALIZATION
// ========================================

function normalizeText(value) {
    return String(value || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
}

function normalizeBarcode(value) {
    return String(value || "").replace(/\D/g, "");
}

// ========================================
// 14B. FILTER OCR TO 4 IMPORTANT FIELDS
// ========================================

function normalizeOcrLine(value) {
    return String(value || "")
        .toUpperCase()
        .replace(/[|]/g, "I")
        .replace(/\s+/g, " ")
        .trim();
}

function getOcrLines(rawText) {
    return String(rawText || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
}

// Chọn dòng có nhiều từ khóa khớp nhất với trường dữ liệu cần tìm.
function findBestOcrLine(lines, expectedValue, minimumScore = 0.5) {
    const expectedWords = String(expectedValue || "")
        .toUpperCase()
        .split(/[^A-Z0-9]+/)
        .filter((word) => word.length >= 2);

    if (!expectedWords.length) return "";

    let bestLine = "";
    let bestScore = 0;

    for (const line of lines) {
        const normalizedLine = normalizeText(line);
        let matchedWords = 0;

        for (const word of expectedWords) {
            if (normalizedLine.includes(normalizeText(word))) {
                matchedWords++;
            }
        }

        const score = matchedWords / expectedWords.length;

        if (score > bestScore) {
            bestScore = score;
            bestLine = line;
        }
    }

    return bestScore >= minimumScore ? bestLine : "";
}

// Tìm dòng có định dạng kích thước, ví dụ: 3/8" x 8' hoặc 3/8 x 8' 2 1/2".
function findOcrSizeLine(lines) {
    const sizePattern = /\d+\s*\/\s*\d+\s*["”]?\s*[xX×]\s*\d+(?:\s+\d+\s*\/\s*\d+)?\s*["”']?/;

    for (const line of lines) {
        const match = line.match(sizePattern);
        if (match) return match[0].trim();
    }

    return "";
}

// Chỉ giữ lại 4 trường quan trọng. Không đưa WARNING, quảng cáo,
// hướng dẫn sử dụng hoặc các dòng OCR không liên quan vào kết quả.
function filterOcrInformation(rawText, product, recognizedCodeProduct) {
    const lines = getOcrLines(rawText);

    const code =
        recognizedCodeProduct && product && recognizedCodeProduct.productCode === product.productCode
            ? product.productCode
            : "";

    if (!product) {
        return {
            productCode: code,
            product: "",
            description: "",
            size: "",
        };
    }

    return {
        productCode: code,
        product: findBestOcrLine(lines, product.product, 0.5),
        description: findBestOcrLine(lines, product.description, 0.5),
        size: findOcrSizeLine(lines),
    };
}

function formatFilteredOcr(fields) {
    return [
        `Product Code: ${fields.productCode || "NOT DETECTED"}`,
        `Product: ${fields.product || "NOT DETECTED"}`,
        `Description: ${fields.description || "NOT DETECTED"}`,
        `Size: ${fields.size || "NOT DETECTED"}`,
    ].join("\n");
}

// ========================================
// 15. FIND PRODUCT
// ========================================

function findProductByBarcode(barcode) {
    const detected = normalizeBarcode(barcode);

    if (!detected) return null;

    const matches = products.filter((product) => {
        return normalizeBarcode(product.barcode) === detected;
    });

    if (matches.length > 1) {
        console.warn("Barcode bị trùng trong products.json:", matches);
        return null;
    }

    return matches.length === 1 ? matches[0] : null;
}

// So sánh mã OCR với mã chuẩn trong products.json.
// Chỉ cho phép sửa các cặp ký tự OCR thường nhầm lẫn và chỉ theo vị trí.
function isOcrConfusion(expectedChar, detectedChar, position) {
    const numericConfusions = {
        0: "OQD",
        1: "IL|",
        2: "Z",
        5: "S",
        6: "G",
        8: "B",
    };

    const letterConfusions = {
        O: "0Q",
        I: "1L|",
        Z: "2",
        S: "5",
        G: "6",
        B: "8",
        Q: "0O",
        D: "0",
        L: "1I|",
    };

    if (/[0-9]/.test(expectedChar)) {
        return (numericConfusions[expectedChar] || "").includes(detectedChar);
    }

    if (/[A-Z]/.test(expectedChar)) {
        return (letterConfusions[expectedChar] || "").includes(detectedChar);
    }

    return false;
}

function weightedCodeDifference(expected, detected) {
    if (expected.length !== detected.length) return Infinity;

    let cost = 0;
    let corrections = 0;

    for (let i = 0; i < expected.length; i++) {
        if (expected[i] === detected[i]) continue;

        // Không sửa tùy ý: chỉ chấp nhận những nhầm lẫn OCR đã định nghĩa.
        if (!isOcrConfusion(expected[i], detected[i], i)) return Infinity;

        cost += 0.2;
        corrections++;
    }

    return corrections <= 2 ? cost : Infinity;
}

function findProductByCode(text) {
    const compactText = normalizeText(text);
    if (!compactText || !products.length) return null;

    // Tách các cụm OCR và bổ sung các cửa sổ liên tiếp để xử lý trường hợp
    // OCR dính mã vào chữ khác hoặc đọc mã không có dấu cách.
    const candidates = new Set(
        (
            String(text || "")
                .toUpperCase()
                .match(/[A-Z0-9]{7,11}/g) || []
        ).map(normalizeText)
    );

    for (const product of products) {
        const code = normalizeText(product.productCode || "");
        if (!/^\d{4}[A-Z]{2,4}(?:98|120)$/.test(code)) continue;

        for (let i = 0; i <= compactText.length - code.length; i++) {
            candidates.add(compactText.slice(i, i + code.length));
        }
    }

    const ranked = [];

    for (const product of products) {
        const expectedCode = normalizeText(product.productCode || "");
        if (!/^\d{4}[A-Z]{2,4}(?:98|120)$/.test(expectedCode)) continue;

        let bestCost = Infinity;
        let bestCandidate = "";

        for (const candidate of candidates) {
            const cost = weightedCodeDifference(expectedCode, candidate);
            if (cost < bestCost) {
                bestCost = cost;
                bestCandidate = candidate;
            }
        }

        if (bestCost <= 0.4) {
            ranked.push({ product, bestCost, bestCandidate });
        }
    }

    ranked.sort((a, b) => a.bestCost - b.bestCost);
    console.log("Product Code OCR candidates:", ranked);

    if (!ranked.length) return null;

    // Nếu hai mã có cùng điểm tốt nhất, không tự đoán sản phẩm.
    const best = ranked[0];
    const equallyGood = ranked.filter((item) => Math.abs(item.bestCost - best.bestCost) < 0.001);

    if (equallyGood.length !== 1) {
        console.warn("Có nhiều sản phẩm cùng độ khớp Product Code:", equallyGood);
        return null;
    }

    if (best.bestCost > 0) {
        console.warn(`Đã hiệu chỉnh OCR Product Code: ${best.bestCandidate} → ${best.product.productCode}`);
    }

    return best.product;
}

// ========================================
// 16. DISPLAY PRODUCT
// ========================================

function showExpectedProduct() {
    if (!selectedProduct) {
        expectedProduct.textContent = "Không tìm thấy sản phẩm phù hợp.";
        return;
    }

    expectedProduct.textContent =
        `Product Code: ${selectedProduct.productCode}\n` +
        `Product: ${selectedProduct.product}\n` +
        `Description: ${selectedProduct.description}\n` +
        `Size: ${selectedProduct.size}\n` +
        `Barcode: ${selectedProduct.barcode}`;
}

// ========================================
// 17. SET RESULT STATUS
// ========================================

function setStatus(element, status, message) {
    element.className = `status ${status.toLowerCase()}`;
    element.textContent = message;
}

function resetResults() {
    selectedProduct = null;
    detectedBarcode = "";

    overallResult.className = "overall pending";
    overallResult.textContent = "WAITING";

    productCodeResult.textContent = "-";
    productResult.textContent = "-";
    descriptionResult.textContent = "-";
    sizeResult.textContent = "-";
    barcodeResult.textContent = "-";

    [productCodeStatus, productStatus, descriptionStatus, sizeStatus, barcodeStatus].forEach((element) => {
        setStatus(element, "pending", "WAITING");
    });

    expectedProduct.textContent = "Chưa có sản phẩm được xác định.";
    ocrText.textContent = "Chưa thực hiện nhận diện.";
    ocrStatus.textContent = "";
}

// ========================================
// 18. CHECK OCR FIELDS
// ========================================

function checkField(detectedText, expectedValue) {
    const detected = normalizeText(detectedText);
    const expected = normalizeText(expectedValue);

    if (!detected || !expected) return false;
    return detected.includes(expected);
}

function checkDescription(detectedText, expectedValue) {
    const detected = normalizeText(detectedText);

    const words = String(expectedValue || "")
        .toUpperCase()
        .split(/[^A-Z0-9]+/)
        .filter((word) => word.length >= 3);

    if (!words.length) return false;

    const matched = words.filter((word) => detected.includes(normalizeText(word))).length;

    return matched >= Math.max(1, words.length - 1);
}

function checkSize(detectedText, expectedValue) {
    const detected = normalizeText(detectedText);
    const expected = normalizeText(expectedValue);

    if (!detected || !expected) return false;
    return detected.includes(expected);
}

// ========================================
// 19. CHECK BARCODE
// ========================================

function checkBarcode(barcode) {
    detectedBarcode = normalizeBarcode(barcode);
    barcodeResult.textContent = detectedBarcode || "NOT DETECTED";

    if (!detectedBarcode) {
        setStatus(barcodeStatus, "pending", "NOT DETECTED");
        return;
    }

    if (!selectedProduct) {
        setStatus(barcodeStatus, "pending", "NO PRODUCT");
        return;
    }

    const expectedBarcode = normalizeBarcode(selectedProduct.barcode);
    const matched = detectedBarcode === expectedBarcode;

    setStatus(barcodeStatus, matched ? "pass" : "fail", matched ? "MATCH" : "WRONG BARCODE");
}

// ========================================
// 20. UPDATE OVERALL RESULT
// ========================================

function updateOverallResult() {
    const statuses = [productCodeStatus, productStatus, descriptionStatus, sizeStatus, barcodeStatus];

    const hasFail = statuses.some((element) => element.classList.contains("fail"));

    const allPass = statuses.every((element) => element.classList.contains("pass"));

    if (hasFail) {
        overallResult.className = "overall fail";
        overallResult.textContent = "FAIL";
    } else if (allPass) {
        overallResult.className = "overall pass";
        overallResult.textContent = "PASS";
    } else {
        overallResult.className = "overall pending";
        overallResult.textContent = "CHECK";
    }
}

// ========================================
// 21. ANALYZE IMAGE - AUTO ROTATION + OCR FILTER
// ========================================

async function analyzeImage() {
    if (!croppedCanvas) {
        alert("Bạn cần xác nhận vùng cắt trước.");
        return;
    }

    if (isAnalyzing) return;

    if (!products.length) {
        alert("Chưa tải được products.json. Hãy tải lại trang và kiểm tra file dữ liệu.");
        return;
    }

    isAnalyzing = true;
    analyzeButton.disabled = true;
    resetResults();

    ocrStatus.textContent = "Đang thử 4 hướng ảnh (0°, 90°, 180°, 270°)...";

    try {
        const worker = await initializeOCR();
        const angles = [0, 90, 180, 270];
        const attempts = [];

        for (const angle of angles) {
            ocrStatus.textContent = `Đang kiểm tra hướng ${angle}°...`;

            const orientedCanvas = rotateCanvas(croppedCanvas, angle);
            const ocrImage = createOcrImage(orientedCanvas);

            const ocrResult = await worker.recognize(ocrImage);
            const text = ocrResult.data.text || "";
            const confidence = Number(ocrResult.data.confidence || 0);

            const barcode = await readBarcode(orientedCanvas);
            const productByCode = findProductByCode(text);
            const productByBarcode = findProductByBarcode(barcode);

            let score = confidence * 0.1;

            if (productByCode) score += 1000;
            if (productByBarcode) score += 1200;

            if (productByCode && productByBarcode && productByCode.productCode === productByBarcode.productCode) {
                score += 500;
            }

            if (text.trim().length > 0) score += 10;

            attempts.push({
                angle,
                text,
                confidence,
                barcode,
                productByCode,
                productByBarcode,
                score,
            });

            console.log(`Orientation ${angle}°:`, {
                confidence,
                barcode,
                productByCode,
                productByBarcode,
                score,
            });
        }

        attempts.sort((a, b) => b.score - a.score);
        const best = attempts[0];

        if (!best) {
            throw new Error("Không phân tích được ảnh ở bất kỳ hướng nào.");
        }

        const selectedAngle = best.angle;
        const text = best.text;
        const barcode = best.barcode;

        console.log("Hướng ảnh được chọn:", selectedAngle);
        console.log("Kết quả 4 hướng:", attempts);

        const productByCode = best.productByCode;
        const productByBarcode = best.productByBarcode;

        selectedProduct = productByCode || productByBarcode;

        console.log("Product Code match:", productByCode);
        console.log("Barcode match:", productByBarcode);
        console.log("Selected product:", selectedProduct);

        barcodeResult.textContent = normalizeBarcode(barcode) || "NOT DETECTED";

        if (!selectedProduct) {
            expectedProduct.textContent =
                "Không tìm thấy sản phẩm trong products.json.\n" +
                "Hãy kiểm tra vùng cắt, hướng tem và mã sản phẩm trong database.";

            const possibleCode = findProductByCode(text);

            ocrText.textContent = formatFilteredOcr({
                productCode: possibleCode ? possibleCode.productCode : "",
                product: "",
                description: "",
                size: "",
            });

            setStatus(productCodeStatus, "pending", "UNKNOWN");
            setStatus(productStatus, "pending", "UNKNOWN");
            setStatus(descriptionStatus, "pending", "UNKNOWN");
            setStatus(sizeStatus, "pending", "UNKNOWN");
            setStatus(barcodeStatus, "pending", barcode ? "UNKNOWN BARCODE" : "NOT DETECTED");

            overallResult.className = "overall pending";
            overallResult.textContent = "CHECK";

            ocrStatus.textContent = "Không xác định được sản phẩm. Không tự động chọn sản phẩm đầu tiên.";
            return;
        }

        showExpectedProduct();

        // Chỉ lấy 4 thông tin cần thiết từ OCR để hiển thị và kiểm tra.
        // OCR thô vẫn được giữ trong biến text để debug trong Console,
        // nhưng không đưa toàn bộ chữ nhiễu lên giao diện.
        const recognizedCodeProduct = findProductByCode(text);
        const filteredFields = filterOcrInformation(text, selectedProduct, recognizedCodeProduct);

        ocrText.textContent =
            `Hướng ảnh: ${selectedAngle}°\n` +
            `Độ tin cậy OCR: ${best.confidence.toFixed(1)}%\n\n` +
            formatFilteredOcr(filteredFields);

        console.log("Filtered OCR fields:", filteredFields);

        // ========================================
        // PRODUCT CODE
        // ========================================

        productCodeResult.textContent = selectedProduct.productCode;

        const codeMatched = Boolean(
            filteredFields.productCode && filteredFields.productCode === selectedProduct.productCode
        );

        setStatus(productCodeStatus, codeMatched ? "pass" : "fail", codeMatched ? "MATCH (OCR)" : "NOT MATCH");

        // ========================================
        // PRODUCT
        // ========================================

        productResult.textContent = selectedProduct.product;

        const productMatched = Boolean(filteredFields.product);

        setStatus(productStatus, productMatched ? "pass" : "fail", productMatched ? "MATCH" : "NOT MATCH");

        // ========================================
        // DESCRIPTION
        // ========================================

        descriptionResult.textContent = selectedProduct.description;

        const descriptionMatched = Boolean(filteredFields.description);

        setStatus(descriptionStatus, descriptionMatched ? "pass" : "fail", descriptionMatched ? "MATCH" : "NOT MATCH");

        // ========================================
        // SIZE
        // ========================================

        sizeResult.textContent = selectedProduct.size;

        const sizeMatched = checkSize(filteredFields.size, selectedProduct.size);

        setStatus(sizeStatus, sizeMatched ? "pass" : "fail", sizeMatched ? "MATCH" : "NOT MATCH");

        // ========================================
        // BARCODE
        // ========================================

        checkBarcode(barcode);

        if (productByCode && productByBarcode && productByCode.productCode !== productByBarcode.productCode) {
            setStatus(barcodeStatus, "fail", "CODE / BARCODE CONFLICT");
        }

        updateOverallResult();

        ocrStatus.textContent =
            `Hoàn tất. Hướng tem được chọn: ${selectedAngle}°. ` +
            `Đã thử ${angles.length} hướng ảnh và đối chiếu ${products.length} sản phẩm.`;
    } catch (error) {
        console.error("Analysis error:", error);

        ocrStatus.textContent = `Lỗi nhận diện: ${error.message || error}`;

        overallResult.className = "overall pending";
        overallResult.textContent = "ERROR";
    } finally {
        isAnalyzing = false;
        analyzeButton.disabled = false;
    }
}

// ========================================
// 22. EDIT CROP AGAIN
// ========================================

function editCropAgain() {
    previewPanel.hidden = true;

    editorPanel.scrollIntoView({
        behavior: "smooth",
        block: "start",
    });
}

// ========================================
// 23. START NEW SCAN
// ========================================

function newScan() {
    stopCamera();

    editorPanel.hidden = true;
    previewPanel.hidden = true;
    cameraArea.hidden = true;

    sourceImage.src = "";
    originalImageUrl = null;
    croppedCanvas = null;

    resetResults();

    cameraMessage.textContent = "Chọn Camera hoặc Upload ảnh để bắt đầu.";

    window.scrollTo({
        top: 0,
        behavior: "smooth",
    });
}

// ========================================
// 24. BUTTON EVENTS
// ========================================

startCameraButton.addEventListener("click", startCamera);
uploadButton.addEventListener("click", uploadImage);
captureButton.addEventListener("click", capturePhoto);

stopCameraButton.addEventListener("click", () => {
    stopCamera();
    cameraArea.hidden = true;
    cameraMessage.textContent = "Camera đã tắt.";
});

resetCropButton.addEventListener("click", setDefaultCrop);
confirmCropButton.addEventListener("click", confirmCrop);
analyzeButton.addEventListener("click", analyzeImage);
editAgainButton.addEventListener("click", editCropAgain);
newScanButton.addEventListener("click", newScan);

// ========================================
// 25. INITIALIZE
// ========================================

resetResults();

window.addEventListener("beforeunload", () => {
    stopCamera();
});
