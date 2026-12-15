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
let originalImageUrl = "";
let croppedCanvas = null;

let products = [];
let selectedProduct = null;

let ocrWorker = null;
let barcodeReader = null;
let detectedBarcode = "";

let isAnalyzing = false;

let cropRect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
};

let pointerOperation = null;

// ========================================
// 3. LOAD PRODUCTS DATABASE
// ========================================

async function loadProducts() {
    try {
        const response = await fetch("./products.json", {
            cache: "no-store",
        });

        if (!response.ok) {
            throw new Error("Cannot load products.json");
        }

        const data = await response.json();

        products = Array.isArray(data.products) ? data.products : [];

        cameraMessage.textContent = `Đã tải ${products.length} sản phẩm.`;

        console.log("Products loaded:", products);
    } catch (error) {
        console.error("Load products error:", error);

        cameraMessage.textContent = "Không tải được products.json. Hãy kiểm tra file dữ liệu.";
    }
}

// ========================================
// 4. CAMERA
// ========================================

async function startCamera() {
    try {
        stopCamera();

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: {
                    ideal: "environment",
                },
            },
            audio: false,
        });

        camera.srcObject = cameraStream;

        cameraArea.hidden = false;

        await camera.play();

        captureButton.disabled = false;
        stopCameraButton.disabled = false;

        cameraMessage.textContent = "Camera đã sẵn sàng. Đặt tem vào khung hình.";
    } catch (error) {
        console.error("Camera error:", error);

        cameraMessage.textContent = "Không thể mở camera. Hãy kiểm tra quyền truy cập camera.";
    }
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach((track) => track.stop());
        cameraStream = null;
    }

    camera.srcObject = null;

    captureButton.disabled = true;
    stopCameraButton.disabled = true;
}

// ========================================
// 5. CAPTURE CAMERA
// ========================================

function captureImage() {
    if (!camera.videoWidth || !camera.videoHeight) {
        cameraMessage.textContent = "Camera chưa sẵn sàng.";
        return;
    }

    const canvas = document.createElement("canvas");

    canvas.width = camera.videoWidth;
    canvas.height = camera.videoHeight;

    const ctx = canvas.getContext("2d");

    ctx.drawImage(camera, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
        (blob) => {
            if (!blob) return;

            const file = new File([blob], "camera-capture.jpg", {
                type: "image/jpeg",
            });

            loadImageFile(file);
        },
        "image/jpeg",
        0.95
    );
}

// ========================================
// 6. UPLOAD IMAGE
// ========================================

function uploadImage() {
    fileInput.value = "";
    fileInput.click();
}

function loadImageFile(file) {
    if (!file || !file.type.startsWith("image/")) {
        cameraMessage.textContent = "Vui lòng chọn một file hình ảnh.";
        return;
    }

    const reader = new FileReader();

    reader.onload = (event) => {
        originalImageUrl = event.target.result;

        sourceImage.onload = () => {
            showImageEditor();
        };

        sourceImage.src = originalImageUrl;

        cameraMessage.textContent = "Đã tải ảnh lên thành công.";
    };

    reader.onerror = () => {
        cameraMessage.textContent = "Không thể đọc file ảnh.";
    };

    reader.readAsDataURL(file);
}

// ========================================
// 7. SHOW IMAGE EDITOR
// ========================================

function showImageEditor() {
    stopCamera();

    cameraArea.hidden = true;
    editorPanel.hidden = false;
    previewPanel.hidden = true;

    resetDefaultCrop();

    cropMessage.textContent = "Điều chỉnh khung cắt để bao quanh tem.";
}

function resetDefaultCrop() {
    const imageWidth = sourceImage.naturalWidth;
    const imageHeight = sourceImage.naturalHeight;

    if (!imageWidth || !imageHeight) return;

    let width;
    let height;

    const imageRatio = imageWidth / imageHeight;

    if (imageRatio >= LABEL_RATIO) {
        width = imageWidth * 0.8;
        height = width / LABEL_RATIO;
    } else {
        height = imageHeight * 0.8;
        width = height * LABEL_RATIO;
    }

    if (width > imageWidth) {
        width = imageWidth;
        height = width / LABEL_RATIO;
    }

    if (height > imageHeight) {
        height = imageHeight;
        width = height * LABEL_RATIO;
    }

    cropRect = {
        x: (imageWidth - width) / 2,
        y: (imageHeight - height) / 2,
        width,
        height,
    };

    renderCropBox();
}

function resetCrop() {
    resetDefaultCrop();
}

// ========================================
// 8. CROP BOX DISPLAY
// ========================================

function renderCropBox() {
    const displayWidth = sourceImage.clientWidth;
    const displayHeight = sourceImage.clientHeight;

    const scaleX = displayWidth / sourceImage.naturalWidth;
    const scaleY = displayHeight / sourceImage.naturalHeight;

    cropBox.style.left = `${cropRect.x * scaleX}px`;
    cropBox.style.top = `${cropRect.y * scaleY}px`;

    cropBox.style.width = `${cropRect.width * scaleX}px`;

    cropBox.style.height = `${cropRect.height * scaleY}px`;
}

// ========================================
// 9. CROP BOX POINTER EVENTS
// ========================================

function getPointerPosition(event) {
    const rect = sourceImage.getBoundingClientRect();

    const scaleX = sourceImage.naturalWidth / rect.width;
    const scaleY = sourceImage.naturalHeight / rect.height;

    return {
        x: (event.clientX - rect.left) * scaleX,
        y: (event.clientY - rect.top) * scaleY,
    };
}

function startCropOperation(event) {
    const handle = event.target.dataset.handle;

    const position = getPointerPosition(event);

    pointerOperation = {
        handle: handle || "move",
        startX: position.x,
        startY: position.y,
        original: {
            ...cropRect,
        },
    };

    event.preventDefault();
}

function moveCropOperation(event) {
    if (!pointerOperation) return;

    const position = getPointerPosition(event);

    const dx = position.x - pointerOperation.startX;
    const dy = position.y - pointerOperation.startY;

    const original = pointerOperation.original;

    let next = {
        ...original,
    };

    if (pointerOperation.handle === "move") {
        next.x = original.x + dx;
        next.y = original.y + dy;
    } else {
        const handle = pointerOperation.handle;

        if (handle.includes("e")) {
            next.width = original.width + dx;
        }

        if (handle.includes("w")) {
            next.x = original.x + dx;
            next.width = original.width - dx;
        }

        if (handle.includes("s")) {
            next.height = original.height + dy;
        }

        if (handle.includes("n")) {
            next.y = original.y + dy;
            next.height = original.height - dy;
        }
    }

    if (next.width < 30 || next.height < 10) return;

    const maxWidth = sourceImage.naturalWidth;
    const maxHeight = sourceImage.naturalHeight;

    next.x = Math.max(0, Math.min(next.x, maxWidth - next.width));

    next.y = Math.max(0, Math.min(next.y, maxHeight - next.height));

    cropRect = next;

    renderCropBox();
}

function stopCropOperation() {
    pointerOperation = null;
}

// ========================================
// 10. CONFIRM CROP
// ========================================

function confirmCrop() {
    const canvas = document.createElement("canvas");

    canvas.width = Math.round(cropRect.width);
    canvas.height = Math.round(cropRect.height);

    const ctx = canvas.getContext("2d");

    ctx.drawImage(
        sourceImage,
        cropRect.x,
        cropRect.y,
        cropRect.width,
        cropRect.height,
        0,
        0,
        canvas.width,
        canvas.height
    );

    croppedCanvas = canvas;

    cropPreview.width = canvas.width;
    cropPreview.height = canvas.height;

    cropPreview.getContext("2d").drawImage(canvas, 0, 0);

    imageInfo.textContent = `Kích thước vùng cắt: ${canvas.width} × ${canvas.height} px`;

    editorPanel.hidden = true;
    previewPanel.hidden = false;

    cropMessage.textContent = "Đã cắt ảnh thành công.";
}

// ========================================
// 11. CREATE OCR IMAGE
// ========================================

function createOcrImage(canvas) {
    const maxDimension = 5000;

    const scale = Math.min(4, maxDimension / Math.max(canvas.width, canvas.height));

    const enlarged = document.createElement("canvas");

    enlarged.width = Math.round(canvas.width * scale);
    enlarged.height = Math.round(canvas.height * scale);

    const ctx = enlarged.getContext("2d");

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.drawImage(canvas, 0, 0, enlarged.width, enlarged.height);

    const imageData = ctx.getImageData(0, 0, enlarged.width, enlarged.height);

    const data = imageData.data;

    for (let i = 0; i < data.length; i += 4) {
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

        const contrast = Math.max(0, Math.min(255, (gray - 128) * 1.4 + 128));

        data[i] = contrast;
        data[i + 1] = contrast;
        data[i + 2] = contrast;
    }

    ctx.putImageData(imageData, 0, 0);

    return enlarged;
}

// ========================================
// 12. ROTATE IMAGE
// ========================================

function rotateCanvas(canvas, degrees) {
    if (degrees === 0) return canvas;

    const rotated = document.createElement("canvas");

    if (degrees === 90 || degrees === 270) {
        rotated.width = canvas.height;
        rotated.height = canvas.width;
    } else {
        rotated.width = canvas.width;
        rotated.height = canvas.height;
    }

    const ctx = rotated.getContext("2d");

    ctx.translate(rotated.width / 2, rotated.height / 2);

    ctx.rotate((degrees * Math.PI) / 180);

    ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);

    return rotated;
}

// ========================================
// 13. OCR AND BARCODE INITIALIZATION
// ========================================

async function initializeOCR() {
    if (!ocrWorker) {
        ocrWorker = await createWorker("eng");

        await ocrWorker.setParameters({
            preserve_interword_spaces: "1",
        });
    }

    return ocrWorker;
}

async function readBarcode(canvas) {
    try {
        if (!barcodeReader) {
            barcodeReader = new BrowserMultiFormatReader();
        }

        const result = await barcodeReader.decodeFromCanvas(canvas);

        return result.getText().trim();
    } catch (error) {
        try {
            const enlarged = document.createElement("canvas");

            enlarged.width = canvas.width * 3;
            enlarged.height = canvas.height * 3;

            const ctx = enlarged.getContext("2d");

            ctx.drawImage(canvas, 0, 0, enlarged.width, enlarged.height);

            const result = await barcodeReader.decodeFromCanvas(enlarged);

            return result.getText().trim();
        } catch (secondError) {
            console.log("Barcode not detected:", secondError);
            return "";
        }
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
// 15. PRODUCT CODE OCR CORRECTION
// ========================================

// Các ký tự OCR thường nhầm khi vị trí yêu cầu là số.
function isOcrConfusion(expectedChar, detectedChar) {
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

// So sánh mã OCR với mã chuẩn.
// Chỉ cho phép tối đa 2 lỗi nhầm ký tự đã định nghĩa.
function weightedCodeDifference(expected, detected) {
    if (expected.length !== detected.length) {
        return Infinity;
    }

    let corrections = 0;

    for (let i = 0; i < expected.length; i++) {
        if (expected[i] === detected[i]) continue;

        if (!isOcrConfusion(expected[i], detected[i])) {
            return Infinity;
        }

        corrections++;
    }

    return corrections <= 2 ? corrections * 0.2 : Infinity;
}

// Kiểm tra cấu trúc mã sản phẩm.
function isValidProductCode(code) {
    return /^\d{4}[A-Z]{2,4}(?:98|120)$/.test(code);
}

// Tìm sản phẩm dựa trên tất cả mã trong products.json.
function findProductByCode(text) {
    const rawText = String(text || "").toUpperCase();
    const compactText = normalizeText(rawText);

    if (!compactText || !products.length) {
        return null;
    }

    const candidates = new Set();

    // Lấy các chuỗi OCR có khả năng là mã sản phẩm.
    const rawCandidates = rawText.match(/[A-Z0-9]{7,11}/g) || [];

    rawCandidates.forEach((candidate) => {
        candidates.add(normalizeText(candidate));
    });

    // Tạo thêm các đoạn chuỗi có độ dài bằng mã sản phẩm
    // để xử lý OCR dính ký tự hoặc dấu cách.
    for (const product of products) {
        const code = normalizeText(product.productCode || "");

        if (!isValidProductCode(code)) continue;

        for (let i = 0; i <= compactText.length - code.length; i++) {
            candidates.add(compactText.slice(i, i + code.length));
        }
    }

    const ranked = [];

    for (const product of products) {
        const expectedCode = normalizeText(product.productCode || "");

        if (!isValidProductCode(expectedCode)) continue;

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
            ranked.push({
                product,
                bestCost,
                bestCandidate,
            });
        }
    }

    ranked.sort((a, b) => a.bestCost - b.bestCost);

    console.log("Product Code OCR candidates:", ranked);

    if (!ranked.length) return null;

    const best = ranked[0];

    const equallyGood = ranked.filter((item) => Math.abs(item.bestCost - best.bestCost) < 0.001);

    // Không tự đoán nếu nhiều sản phẩm cùng độ khớp.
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
// 16. FIND PRODUCT BY BARCODE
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

// ========================================
// 17. DISPLAY EXPECTED PRODUCT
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
// 18. RESET RESULTS
// ========================================

function resetResults() {
    selectedProduct = null;
    detectedBarcode = "";

    overallResult.textContent = "WAITING";
    overallResult.className = "status waiting";

    productCodeResult.textContent = "-";
    productResult.textContent = "-";
    descriptionResult.textContent = "-";
    sizeResult.textContent = "-";
    barcodeResult.textContent = "-";

    productCodeStatus.textContent = "WAITING";
    productStatus.textContent = "WAITING";
    descriptionStatus.textContent = "WAITING";
    sizeStatus.textContent = "WAITING";
    barcodeStatus.textContent = "WAITING";

    expectedProduct.textContent = "-";
    ocrText.textContent = "";
    ocrStatus.textContent = "WAITING";
}

// ========================================
// 19. FIELD CHECKING
// ========================================

function setFieldStatus(element, status, message) {
    element.textContent = message;
    element.className = `status ${status}`;
}

function checkExactValue(detectedText, expectedValue) {
    return normalizeText(detectedText) === normalizeText(expectedValue);
}

function checkDescription(detectedText, expectedValue) {
    const detected = normalizeText(detectedText);
    const expected = normalizeText(expectedValue);

    if (!detected || !expected) return false;

    const words = String(expectedValue)
        .toUpperCase()
        .split(/[^A-Z0-9]+/)
        .filter((word) => word.length >= 3);

    if (!words.length) return false;

    const matchedWords = words.filter((word) => detected.includes(normalizeText(word)));

    return matchedWords.length >= Math.max(1, words.length - 1);
}

function checkSize(detectedText, expectedValue) {
    const detected = normalizeText(detectedText);
    const expected = normalizeText(expectedValue);

    if (!detected || !expected) return false;

    return detected.includes(expected);
}

// ========================================
// 20. ANALYZE IMAGE
// ========================================

async function analyzeImage() {
    if (isAnalyzing) return;

    if (!croppedCanvas) {
        alert("Vui lòng cắt ảnh tem trước.");
        return;
    }

    if (!products.length) {
        alert("Chưa tải được products.json. Hãy tải lại trang và kiểm tra file dữ liệu.");

        return;
    }

    isAnalyzing = true;
    analyzeButton.disabled = true;

    resetResults();

    ocrStatus.textContent = "ĐANG NHẬN DIỆN...";

    try {
        await initializeOCR();

        const baseCanvas = createOcrImage(croppedCanvas);

        const angles = [0, 90, 180, 270];

        const attempts = [];

        for (const angle of angles) {
            ocrStatus.textContent = `Đang thử hướng ảnh ${angle}°...`;

            const orientedCanvas = rotateCanvas(baseCanvas, angle);

            const result = await ocrWorker.recognize(orientedCanvas);

            const text = result.data.text || "";
            const confidence = result.data.confidence || 0;

            const productByCode = findProductByCode(text);

            const barcode = await readBarcode(orientedCanvas);

            const productByBarcode = findProductByBarcode(barcode);

            let score = confidence * 0.1;

            if (productByCode) score += 1000;
            if (productByBarcode) score += 1200;

            if (productByCode && productByBarcode && productByCode.productCode === productByBarcode.productCode) {
                score += 500;
            }

            if (text.trim()) score += 10;

            attempts.push({
                angle,
                text,
                confidence,
                barcode,
                productByCode,
                productByBarcode,
                score,
            });

            console.log("OCR attempt:", {
                angle,
                confidence,
                text,
                barcode,
                productByCode,
                productByBarcode,
                score,
            });
        }

        attempts.sort((a, b) => b.score - a.score);

        const bestAttempt = attempts[0];

        if (!bestAttempt) {
            throw new Error("Không có kết quả OCR.");
        }

        const text = bestAttempt.text;
        detectedBarcode = bestAttempt.barcode;

        const productByCode = bestAttempt.productByCode;
        const productByBarcode = bestAttempt.productByBarcode;

        // Nếu cả hai cùng tìm ra sản phẩm nhưng khác nhau,
        // không tự chọn sản phẩm.
        if (productByCode && productByBarcode && productByCode.productCode !== productByBarcode.productCode) {
            selectedProduct = null;

            overallResult.textContent = "CHECK";
            overallResult.className = "status warning";

            productCodeResult.textContent = productByCode.productCode;

            barcodeResult.textContent = detectedBarcode || "-";

            setFieldStatus(productCodeStatus, "warning", "CONFLICT");

            setFieldStatus(barcodeStatus, "warning", "CONFLICT");

            expectedProduct.textContent = "Product Code và Barcode đang chỉ đến hai sản phẩm khác nhau.";

            ocrText.textContent = text;
            ocrStatus.textContent = `Hoàn tất. Hướng ảnh: ${bestAttempt.angle}°`;

            return;
        }

        selectedProduct = productByCode || productByBarcode;

        ocrText.textContent = text;

        if (!selectedProduct) {
            overallResult.textContent = "CHECK";
            overallResult.className = "status warning";

            productCodeResult.textContent = "Không tìm thấy mã phù hợp";

            barcodeResult.textContent = detectedBarcode || "Không đọc được";

            setFieldStatus(productCodeStatus, "warning", "NOT FOUND");

            setFieldStatus(barcodeStatus, "warning", detectedBarcode ? "NOT MATCH" : "NOT READ");

            expectedProduct.textContent = "Không tìm thấy sản phẩm trong products.json.";

            ocrStatus.textContent = "OCR hoàn tất nhưng chưa xác định được sản phẩm.";

            return;
        }

        showExpectedProduct();

        // ========================================
        // PRODUCT CODE CHECK
        // ========================================

        productCodeResult.textContent = selectedProduct.productCode;

        if (productByCode) {
            setFieldStatus(productCodeStatus, "success", "MATCH");
        } else {
            setFieldStatus(productCodeStatus, "warning", "CHECK");
        }

        // ========================================
        // PRODUCT CHECK
        // ========================================

        productResult.textContent = selectedProduct.product;

        const productMatched = checkExactValue(text, selectedProduct.product);

        setFieldStatus(productStatus, productMatched ? "success" : "warning", productMatched ? "MATCH" : "CHECK");

        // ========================================
        // DESCRIPTION CHECK
        // ========================================

        descriptionResult.textContent = selectedProduct.description;

        const descriptionMatched = checkDescription(text, selectedProduct.description);

        setFieldStatus(
            descriptionStatus,
            descriptionMatched ? "success" : "warning",
            descriptionMatched ? "MATCH" : "CHECK"
        );

        // ========================================
        // SIZE CHECK
        // ========================================

        sizeResult.textContent = selectedProduct.size;

        const sizeMatched = checkSize(text, selectedProduct.size);

        setFieldStatus(sizeStatus, sizeMatched ? "success" : "warning", sizeMatched ? "MATCH" : "CHECK");

        // ========================================
        // BARCODE CHECK
        // ========================================

        barcodeResult.textContent = detectedBarcode || "Không đọc được";

        const barcodeMatched = normalizeBarcode(detectedBarcode) === normalizeBarcode(selectedProduct.barcode);

        setFieldStatus(barcodeStatus, barcodeMatched ? "success" : "warning", barcodeMatched ? "MATCH" : "CHECK");

        // ========================================
        // OVERALL RESULT
        // ========================================

        const allMatched =
            Boolean(productByCode) &&
            Boolean(productByBarcode) &&
            productByCode.productCode === productByBarcode.productCode &&
            productMatched &&
            descriptionMatched &&
            sizeMatched &&
            barcodeMatched;

        if (allMatched) {
            overallResult.textContent = "PASS";
            overallResult.className = "status success";
        } else {
            overallResult.textContent = "CHECK";
            overallResult.className = "status warning";
        }

        ocrStatus.textContent =
            `Hoàn tất. Hướng ảnh: ${bestAttempt.angle}°. ` + `Đã đối chiếu ${products.length} sản phẩm.`;
    } catch (error) {
        console.error("Analyze error:", error);

        overallResult.textContent = "ERROR";
        overallResult.className = "status error";

        ocrStatus.textContent = `Lỗi nhận diện: ${error.message}`;
    } finally {
        isAnalyzing = false;
        analyzeButton.disabled = false;
    }
}

// ========================================
// 21. NEW SCAN
// ========================================

function newScan() {
    croppedCanvas = null;
    originalImageUrl = "";

    resetResults();

    previewPanel.hidden = true;
    editorPanel.hidden = true;
    cameraArea.hidden = true;

    cameraMessage.textContent = "Chọn camera hoặc tải ảnh tem lên.";

    fileInput.value = "";
}

// ========================================
// 22. EVENT LISTENERS
// ========================================

startCameraButton.addEventListener("click", startCamera);

uploadButton.addEventListener("click", uploadImage);

fileInput.addEventListener("change", (event) => {
    const file = event.target.files[0];

    if (file) {
        loadImageFile(file);
    }
});

captureButton.addEventListener("click", captureImage);

stopCameraButton.addEventListener("click", stopCamera);

resetCropButton.addEventListener("click", resetCrop);

confirmCropButton.addEventListener("click", confirmCrop);

editAgainButton.addEventListener("click", () => {
    previewPanel.hidden = true;
    editorPanel.hidden = false;
});

analyzeButton.addEventListener("click", analyzeImage);

newScanButton.addEventListener("click", newScan);

// Crop box
cropBox.addEventListener("pointerdown", startCropOperation);

window.addEventListener("pointermove", moveCropOperation);

window.addEventListener("pointerup", stopCropOperation);

window.addEventListener("resize", () => {
    if (!editorPanel.hidden) {
        renderCropBox();
    }
});

// ========================================
// 23. INITIALIZE APPLICATION
// ========================================

loadProducts();

resetResults();
