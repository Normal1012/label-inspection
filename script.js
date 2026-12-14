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
let detectedBarcode = "";
let productCodeMatch = null;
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

        products = data.products || [];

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

    // Capture the entire camera image.
    // Do not crop automatically.
    ctx.drawImage(camera, 0, 0, canvas.width, canvas.height);

    loadImageForEditing(canvas.toDataURL("image/jpeg", 0.95));

    cameraMessage.textContent = "Đã chụp ảnh gốc. Hãy điều chỉnh vùng nhận diện.";

    stopCamera();
}

// ========================================
// 5. UPLOAD IMAGE
// ========================================

function uploadImage() {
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

        ("Đã tải ảnh lên. Hãy điều chỉnh vùng nhận diện.");
    };

    reader.onerror = () => {
        alert("Không thể đọc file ảnh.");
    };

    reader.readAsDataURL(file);

    // Allow selecting the same image again.
    fileInput.value = "";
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

        // Wait for layout to finish before setting crop dimensions.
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

    // Default crop width is 90% of image width.
    let width = 90;

    // Calculate crop height according to physical label ratio.
    let height = (((width / 100) * (imageWidth / imageHeight)) / LABEL_RATIO) * 100;

    // Keep the crop area within the image.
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

    // First attempt: original cropped image.
    try {
        const result = await barcodeReader.decodeFromCanvas(canvas);

        return result.getText().trim();
    } catch (error) {
        console.log("Original barcode scan failed.");
    }

    // Second attempt: enlarged image.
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
// 15. FIND PRODUCT
// ========================================


/* =========================================
   PRODUCT CODE OCR SMART MATCHING
   FORMAT:
   4 DIGITS + 2-4 LETTERS + 98 OR 120

   Examples:
   8702WI98
   8703CHA98
   8702TCHO98
   8702WI120
========================================= */

// Cấu trúc mã sản phẩm chính thức
const PRODUCT_CODE_PATTERN =
    /^\d{4}[A-Z]{2,4}(?:98|120)$/;


// OCR nhầm chữ thành số
const OCR_TO_DIGIT = {
    "O": "0",
    "Q": "0",
    "D": "0",
    "I": "1",
    "L": "1",
    "Z": "2",
    "S": "5",
    "G": "6",
    "B": "8"
};

// OCR nhầm số thành chữ
const OCR_TO_LETTER = {
    "0": "O",
    "1": "I",
    "2": "Z",
    "5": "S",
    "6": "G",
    "8": "B"
};


// Làm sạch dữ liệu OCR
function cleanOCRCodeText(text) {
    return String(text || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
}


// Kiểm tra cấu trúc mã
function isValidProductCode(code) {
    return PRODUCT_CODE_PATTERN.test(
        String(code || "").toUpperCase()
    );
}


// So sánh mã OCR với mã chuẩn trong database
function compareProductCodeOCR(ocrCode, expectedCode) {

    const detected = cleanOCRCodeText(ocrCode);
    const expected = String(expectedCode || "").toUpperCase();

    if (!isValidProductCode(expected)) {
        return null;
    }

    // Không sửa mã nếu khác chiều dài
    if (detected.length !== expected.length) {
        return null;
    }

    let corrections = 0;

    for (let i = 0; i < expected.length; i++) {

        const actualChar = detected[i];
        const expectedChar = expected[i];

        // Khớp chính xác
        if (actualChar === expectedChar) {
            continue;
        }

        // Vị trí 1-4: bắt buộc là số
        if (i < 4) {

            if (OCR_TO_DIGIT[actualChar] === expectedChar) {
                corrections++;
                continue;
            }

            return null;
        }

        // Xác định vị trí phần chữ
        const suffixLength = expected.endsWith("120") ? 3 : 2;
        const letterEnd = expected.length - suffixLength;

        // Phần chữ: chỉ chấp nhận A-Z
        if (i >= 4 && i < letterEnd) {

            if (OCR_TO_LETTER[actualChar] === expectedChar) {
                corrections++;
                continue;
            }

            return null;
        }

        // Phần đuôi: bắt buộc phải khớp số chính xác
        // Không cho phép O98 hoặc 098
        if (i >= letterEnd) {
            return null;
        }
    }

    // Không tự sửa quá 1 ký tự
    if (corrections > 1) {
        return null;
    }

    return {
        code: expected,
        corrections: corrections
    };
}


// Nhận diện mã sản phẩm từ nội dung OCR
function matchProductCode(ocrText, productList) {

    const validProducts = productList.filter(product =>
        isValidProductCode(product.productCode)
    );

    const lines = String(ocrText || "")
        .toUpperCase()
        .split(/\r?\n/);

    const textGroups = [];

    lines.forEach(line => {

        // Giữ nguyên từng cụm ký tự
        const cleaned = cleanOCRCodeText(line);

        if (cleaned) {
            textGroups.push(cleaned);
        }

        // Tách các cụm OCR
        const tokens = line.match(/[A-Z0-9]+/g) || [];

        tokens.forEach(token => {
            textGroups.push(cleanOCRCodeText(token));
        });
    });

    const matches = [];

    validProducts.forEach(product => {

        const expectedCode = product.productCode.toUpperCase();
        const codeLength = expectedCode.length;

        textGroups.forEach(group => {

            if (group.length < codeLength) return;

            for (
                let i = 0;
                i <= group.length - codeLength;
                i++
            ) {

                const candidate = group.substring(
                    i,
                    i + codeLength
                );

                const result = compareProductCodeOCR(
                    candidate,
                    expectedCode
                );

                if (result) {
                    matches.push({
                        product: product,
                        code: result.code,
                        corrections: result.corrections
                    });
                }
            }
        });
    });

    if (matches.length === 0) {
        return {
            product: null,
            code: null,
            corrections: 0,
            status: "NOT_FOUND"
        };
    }

    // Loại bỏ kết quả trùng mã
    const uniqueMatches = new Map();

    matches.forEach(match => {

        const previous = uniqueMatches.get(match.code);

        if (
            !previous ||
            match.corrections < previous.corrections
        ) {
            uniqueMatches.set(match.code, match);
        }
    });

    const results = [...uniqueMatches.values()];

    // Ưu tiên mã cần ít sửa nhất
    const bestScore = Math.min(
        ...results.map(item => item.corrections)
    );

    const bestMatches = results.filter(
        item => item.corrections === bestScore
    );

    // Nhiều mã cùng phù hợp: không tự chọn
    if (bestMatches.length !== 1) {
        return {
            product: null,
            code: null,
            corrections: 0,
            status: "AMBIGUOUS",
            candidates: bestMatches.map(item => item.code)
        };
    }

    const best = bestMatches[0];

    return {
        product: best.product,
        code: best.code,
        corrections: best.corrections,
        status: best.corrections === 0
            ? "EXACT"
            : "CORRECTED"
    };
}


// Hàm tương thích với code cũ
function findProductByCode(text) {

    const result = matchProductCode(text, products);

    productCodeMatch = result;

    return result.product;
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

    // Allow one missed word to account for OCR errors.
    const matched = words.filter((word) => detected.includes(word)).length;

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
// 21. ANALYZE IMAGE
// ========================================

async function analyzeImage() {
    if (!croppedCanvas) {
        alert("Bạn cần xác nhận vùng cắt trước.");
        return;
    }

    if (isAnalyzing) return;

    isAnalyzing = true;
    analyzeButton.disabled = true;

    resetResults();

    ocrStatus.textContent = "Đang đọc barcode và OCR. Vui lòng chờ...";

    try {
        // Step 1: Read barcode from confirmed crop.
        const barcode = await readBarcode(croppedCanvas);

        // Step 2: Prepare OCR image.
        const ocrImage = createOcrImage(croppedCanvas);

        // Step 3: Run OCR.
        const worker = await initializeOCR();

        const result = await worker.recognize(ocrImage);

        const text = result.data.text || "";

        ocrText.textContent = text || "Không đọc được chữ.";

        // Step 4: Find product by barcode first.
        selectedProduct = findProductByBarcode(barcode);

        // Step 5: If barcode did not match, try Product Code OCR.
        if (!selectedProduct) {
            selectedProduct = findProductByCode(text);
        }

        // Step 6: Display actual detected barcode.
        barcodeResult.textContent = normalizeBarcode(barcode) || "NOT DETECTED";

        if (!selectedProduct) {
            expectedProduct.textContent = "Không tìm thấy sản phẩm trong products.json.";

            setStatus(productCodeStatus, "pending", "UNKNOWN");
            setStatus(productStatus, "pending", "UNKNOWN");
            setStatus(descriptionStatus, "pending", "UNKNOWN");
            setStatus(sizeStatus, "pending", "UNKNOWN");
            setStatus(barcodeStatus, "pending", barcode ? "UNKNOWN BARCODE" : "NOT DETECTED");

            overallResult.className = "overall pending";
            overallResult.textContent = "CHECK";

            ocrStatus.textContent = "Không xác định được sản phẩm. Kiểm tra ảnh cắt và dữ liệu products.json.";

            return;
        }

        // Step 7: Display expected product.
        showExpectedProduct();

        // Step 8: Check Product Code.
        productCodeResult.textContent = selectedProduct.productCode;

        const codeMatched = checkField(text, selectedProduct.productCode);

        setStatus(productCodeStatus, codeMatched ? "pass" : "fail", codeMatched ? "MATCH" : "NOT MATCH");

        // Step 9: Check Product.
        productResult.textContent = selectedProduct.product;

        const productMatched = checkField(text, selectedProduct.product);

        setStatus(productStatus, productMatched ? "pass" : "fail", productMatched ? "MATCH" : "NOT MATCH");

        // Step 10: Check Description.
        descriptionResult.textContent = selectedProduct.description;

        const descriptionMatched = checkDescription(text, selectedProduct.description);

        setStatus(descriptionStatus, descriptionMatched ? "pass" : "fail", descriptionMatched ? "MATCH" : "NOT MATCH");

        // Step 11: Check Size.
        sizeResult.textContent = selectedProduct.size;

        const sizeMatched = checkSize(text, selectedProduct.size);

        setStatus(sizeStatus, sizeMatched ? "pass" : "fail", sizeMatched ? "MATCH" : "NOT MATCH");

        // Step 12: Check Barcode.
        checkBarcode(barcode);

        // Step 13: Overall result.
        updateOverallResult();

        ocrStatus.textContent = "Đã hoàn tất nhận diện.";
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
