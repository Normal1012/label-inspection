/* =========================================
   LABEL INSPECTION
   Capture image -> OCR -> Barcode -> Compare
========================================= */

import { createWorker } from "https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm";

import { BrowserMultiFormatReader } from "https://esm.sh/@zxing/browser@0.1.5";

// =========================================
// 1. HTML ELEMENTS
// =========================================

const camera = document.getElementById("camera");

const cameraStatus = document.getElementById("cameraStatus");
const cameraMessage = document.getElementById("cameraMessage");

const startButton = document.getElementById("startButton");
const captureButton = document.getElementById("captureButton");
const retakeButton = document.getElementById("retakeButton");
const analyzeButton = document.getElementById("analyzeButton");

const previewImage = document.getElementById("previewImage");
const previewPlaceholder = document.getElementById("previewPlaceholder");

const overallResult = document.getElementById("overallResult");

const productCodeElement = document.getElementById("productCode");
const productElement = document.getElementById("product");
const descriptionElement = document.getElementById("description");
const sizeElement = document.getElementById("size");
const barcodeElement = document.getElementById("barcode");

const productCodeStatus = document.getElementById("productCodeStatus");
const productStatus = document.getElementById("productStatus");
const descriptionStatus = document.getElementById("descriptionStatus");
const sizeStatus = document.getElementById("sizeStatus");
const barcodeStatus = document.getElementById("barcodeStatus");

const ocrStatus = document.getElementById("ocrStatus");
const ocrText = document.getElementById("ocrText");
const expectedProduct = document.getElementById("expectedProduct");

// =========================================
// 2. GLOBAL VARIABLES
// =========================================

let products = [];
let selectedProduct = null;

let cameraStream = null;
let ocrWorker = null;

let capturedImage = null;
let detectedBarcode = "";

let ocrRunning = false;

// =========================================
// 3. LOAD PRODUCTS.JSON
// =========================================

async function loadProducts() {
    try {
        const response = await fetch("./products.json");

        if (!response.ok) {
            throw new Error("Cannot load products.json");
        }

        const data = await response.json();

        products = data.products || [];

        if (products.length === 0) {
            throw new Error("No product data found");
        }

        // Không mặc định chọn sản phẩm đầu tiên nữa
        selectedProduct = null;

        expectedProduct.textContent = `Loaded ${products.length} products.\n` + "Take a photo to identify the product.";

        cameraMessage.textContent = `Đã tải ${products.length} mã sản phẩm.`;
    } catch (error) {
        console.error(error);

        cameraMessage.textContent = "Cannot load products.json. Please check the file.";

        overallResult.textContent = "DATA ERROR";
    }
}

// =========================================
// 4. SHOW STANDARD PRODUCT
// =========================================

function showExpectedProduct() {
    if (!selectedProduct) return;

    expectedProduct.textContent = `Product Code: ${selectedProduct.productCode}
Product: ${selectedProduct.product}
Description: ${selectedProduct.description}
Size: ${selectedProduct.size}
Barcode: ${selectedProduct.barcode}`;

    productCodeElement.textContent = selectedProduct.productCode;

    productElement.textContent = selectedProduct.product;

    descriptionElement.textContent = selectedProduct.description;

    sizeElement.textContent = selectedProduct.size;

    barcodeElement.textContent = selectedProduct.barcode;
}

// =========================================
// 5. NORMALIZE TEXT
// =========================================

function normalizeText(value) {
    return String(value || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
}
// =========================================
// FIND PRODUCT BY BARCODE OR PRODUCT CODE
// =========================================

function findProductByBarcode(barcode) {
    const detected = String(barcode || "").trim();

    return products.find((product) => String(product.barcode).trim() === detected) || null;
}

function findProductByCode(text) {
    const detected = normalizeText(text);

    return products.find((product) => detected.includes(normalizeText(product.productCode))) || null;
}
// =========================================
// 6. UPDATE STATUS
// =========================================

function setStatus(element, state, message) {
    element.textContent = message;

    element.className = "status";

    if (state === "PASS") {
        element.classList.add("pass");
    } else if (state === "FAIL") {
        element.classList.add("fail");
    } else {
        element.classList.add("pending");
    }
}

// =========================================
// 7. RESET RESULTS
// =========================================

function resetResults() {
    overallResult.textContent = "WAITING";
    overallResult.style.background = "#334155";

    setStatus(productCodeStatus, "CHECK", "WAITING");
    setStatus(productStatus, "CHECK", "WAITING");
    setStatus(descriptionStatus, "CHECK", "WAITING");
    setStatus(sizeStatus, "CHECK", "WAITING");
    setStatus(barcodeStatus, "CHECK", "WAITING");

    detectedBarcode = "";

    if (selectedProduct) {
        showExpectedProduct();
    }

    ocrText.textContent = "No recognition performed yet.";
    ocrStatus.textContent = "Waiting for image.";
}

// =========================================
// 8. OPEN CAMERA
// =========================================

async function openCamera() {
    try {
        if (cameraStream) return;

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error("Camera requires HTTPS or a supported browser.");
        }

        cameraStatus.textContent = "Opening camera...";

        cameraStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
                facingMode: { ideal: "environment" },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
            },
        });

        camera.srcObject = cameraStream;

        await camera.play();

        cameraStatus.textContent = "Camera is ready.";

        cameraMessage.textContent = "Place the entire label inside the green frame.";

        startButton.disabled = true;
        captureButton.disabled = false;
    } catch (error) {
        console.error(error);

        cameraStatus.textContent = "Camera error.";

        cameraMessage.textContent = error.message || "Please allow camera permission.";

        stopCamera();
    }
}

// =========================================
// 9. STOP CAMERA
// =========================================

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach((track) => {
            track.stop();
        });

        cameraStream = null;
    }

    camera.srcObject = null;

    startButton.disabled = false;
    captureButton.disabled = true;

    cameraStatus.textContent = "Camera stopped.";
}

// =========================================
// 10. CAPTURE IMAGE
// =========================================

function capturePhoto() {
    if (!camera.videoWidth || !camera.videoHeight) {
        alert("Camera chưa sẵn sàng!");
        return;
    }

    const videoRect = camera.getBoundingClientRect();
    const frame = document.querySelector(".scan-frame");
    const frameRect = frame.getBoundingClientRect();

    // Kích thước video gốc
    const videoWidth = camera.videoWidth;
    const videoHeight = camera.videoHeight;

    // Tính tỷ lệ hiển thị của video (object-fit: cover)
    const scale = Math.max(videoRect.width / videoWidth, videoRect.height / videoHeight);

    const renderedWidth = videoWidth * scale;
    const renderedHeight = videoHeight * scale;

    // Phần video bị che do object-fit: cover
    const offsetX = (renderedWidth - videoRect.width) / 2;
    const offsetY = (renderedHeight - videoRect.height) / 2;

    // Tọa độ khung xanh quy đổi về ảnh gốc
    let sourceX = (frameRect.left - videoRect.left + offsetX) / scale;

    let sourceY = (frameRect.top - videoRect.top + offsetY) / scale;

    let sourceWidth = frameRect.width / scale;
    let sourceHeight = frameRect.height / scale;

    // Giới hạn vùng cắt trong ảnh gốc
    sourceX = Math.max(0, sourceX);
    sourceY = Math.max(0, sourceY);

    sourceWidth = Math.min(sourceWidth, videoWidth - sourceX);
    sourceHeight = Math.min(sourceHeight, videoHeight - sourceY);

    // Tạo ảnh chỉ chứa vùng trong khung xanh
    const canvas = document.createElement("canvas");

    canvas.width = Math.round(sourceWidth);
    canvas.height = Math.round(sourceHeight);

    const ctx = canvas.getContext("2d");

    ctx.drawImage(camera, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);

    // Lưu ảnh đã cắt để nhận diện
    capturedImage = canvas;

    previewImage.src = canvas.toDataURL("image/jpeg", 0.95);
    previewImage.style.display = "block";
    previewPlaceholder.style.display = "none";

    analyzeButton.disabled = false;
    retakeButton.disabled = false;

    resetResults();

    cameraMessage.textContent = "Đã chụp vùng tem 244 x 15 mm. Hãy kiểm tra ảnh trước khi nhận diện.";
}

// =========================================
// 11. INITIALIZE OCR
// =========================================

async function initializeOCR() {
    if (ocrWorker) return;

    ocrStatus.textContent = "Loading OCR engine...";

    ocrWorker = await createWorker("eng", 1, {
        logger: (message) => {
            if (message.status === "recognizing text") {
                const percent = Math.round((message.progress || 0) * 100);

                ocrStatus.textContent = `Reading text: ${percent}%`;
            }
        },
    });
}

// =========================================
// 12. READ BARCODE FROM IMAGE
// =========================================

async function readBarcode(canvas) {
    const reader = new BrowserMultiFormatReader();

    try {
        const result = await reader.decodeFromCanvas(canvas);

        return result.getText();
    } catch (error) {
        console.log("Barcode not detected:", error);

        return "";
    }
}

// =========================================
// 13. CHECK OCR TEXT
// =========================================

function checkOCR(text) {
    if (!selectedProduct) return;

    const detected = normalizeText(text);

    // Product Code
    const codeFound = detected.includes(normalizeText(selectedProduct.productCode));

    setStatus(productCodeStatus, codeFound ? "PASS" : "CHECK", codeFound ? "MATCH" : "NOT DETECTED");

    // Product
    const productFound = detected.includes(normalizeText(selectedProduct.product));

    setStatus(productStatus, productFound ? "PASS" : "CHECK", productFound ? "MATCH" : "NOT DETECTED");

    // Description
    const descriptionWords = selectedProduct.description.toUpperCase().match(/[A-Z0-9]+/g) || [];

    const importantWords = descriptionWords.filter((word) => word.length >= 3);

    const descriptionFound =
        importantWords.length > 0 && importantWords.every((word) => detected.includes(normalizeText(word)));

    setStatus(descriptionStatus, descriptionFound ? "PASS" : "CHECK", descriptionFound ? "MATCH" : "NOT DETECTED");

    // Size
    const sizeParts = selectedProduct.size.match(/[A-Za-z0-9]+/g) || [];

    const sizeFound = sizeParts.length > 0 && sizeParts.every((part) => detected.includes(normalizeText(part)));

    setStatus(sizeStatus, sizeFound ? "PASS" : "CHECK", sizeFound ? "MATCH" : "NOT DETECTED");
}

// =========================================
// 14. CHECK BARCODE
// =========================================

function checkBarcode(barcode) {
    if (!barcode) {
        setStatus(barcodeStatus, "CHECK", "NOT DETECTED");

        return;
    }

    detectedBarcode = String(barcode).trim();

    const expectedBarcode = String(selectedProduct.barcode).trim();

    const matched = detectedBarcode === expectedBarcode;

    barcodeElement.textContent = detectedBarcode;

    setStatus(barcodeStatus, matched ? "PASS" : "FAIL", matched ? "MATCH" : "WRONG BARCODE");
}

// =========================================
// 15. OVERALL RESULT
// =========================================

function updateOverallResult() {
    const states = [
        productCodeStatus.textContent,
        productStatus.textContent,
        descriptionStatus.textContent,
        sizeStatus.textContent,
        barcodeStatus.textContent,
    ];

    if (states.includes("WRONG BARCODE")) {
        overallResult.textContent = "FAIL";
        overallResult.style.background = "#991b1b";
        return;
    }

    if (states.every((state) => state === "MATCH")) {
        overallResult.textContent = "PASS";
        overallResult.style.background = "#166534";
        return;
    }

    overallResult.textContent = "CHECK";
    overallResult.style.background = "#92400e";
}

// =========================================
// 16. START RECOGNITION
// =========================================

async function analyzeImage() {
    if (!capturedImage || ocrRunning) return;

    if (!products.length) {
        ocrStatus.textContent = "Product data is missing.";
        return;
    }

    ocrRunning = true;

    analyzeButton.disabled = true;
    captureButton.disabled = true;
    retakeButton.disabled = true;

    selectedProduct = null;
    resetResults();

    // Xóa dữ liệu sản phẩm cũ
    selectedProduct = null;

    expectedProduct.textContent = "Identifying product...";
    barcodeElement.textContent = "-";

    try {
        // 1. Initialize OCR
        ocrStatus.textContent = "Loading OCR engine...";
        await initializeOCR();

        // 2. Read barcode first
        ocrStatus.textContent = "Reading barcode...";

        const barcode = await readBarcode(capturedImage);

        detectedBarcode = String(barcode || "").trim();

        // 3. Read all text using OCR
        ocrStatus.textContent = "Reading label text...";

        const ocrResult = await ocrWorker.recognize(capturedImage);

        const text = ocrResult.data.text || "";

        ocrText.textContent = text || "No text detected.";

        // 4. Find product using barcode first
        selectedProduct = findProductByBarcode(detectedBarcode);

        // 5. If barcode is not found, use product code OCR
        if (!selectedProduct) {
            selectedProduct = findProductByCode(text);
        }

        // 6. Cannot identify product
        if (!selectedProduct) {
            expectedProduct.textContent = "Cannot identify product.\n" + "Barcode or Product Code was not matched.";

            productCodeElement.textContent = "-";
            productElement.textContent = "-";
            descriptionElement.textContent = "-";
            sizeElement.textContent = "-";

            setStatus(productCodeStatus, "CHECK", "PRODUCT NOT IDENTIFIED");
            setStatus(productStatus, "CHECK", "NOT CHECKED");
            setStatus(descriptionStatus, "CHECK", "NOT CHECKED");
            setStatus(sizeStatus, "CHECK", "NOT CHECKED");

            barcodeElement.textContent = detectedBarcode || "NOT DETECTED";

            setStatus(barcodeStatus, "CHECK", detectedBarcode ? "UNKNOWN BARCODE" : "NOT DETECTED");

            overallResult.textContent = "CHECK";
            overallResult.style.background = "#92400e";

            ocrStatus.textContent = "Recognition completed. Product not identified.";

            return;
        }

        // 7. Show the matched product
        showExpectedProduct();

        // 8. Check all OCR fields
        checkOCR(text);

        // 9. Check barcode against selected product
        checkBarcode(detectedBarcode);

        // 10. Final result
        updateOverallResult();

        ocrStatus.textContent = `Recognition completed. Matched: ${selectedProduct.productCode}`;
    } catch (error) {
        console.error(error);

        ocrStatus.textContent = "Recognition error: " + error.message;
    } finally {
        ocrRunning = false;

        analyzeButton.disabled = false;
        captureButton.disabled = false;
        retakeButton.disabled = false;
    }
}
// =========================================
// 17. RETAKE PHOTO
// =========================================

function retakePhoto() {
    capturedImage = null;

    previewImage.src = "";
    previewImage.hidden = true;

    previewPlaceholder.hidden = false;

    analyzeButton.disabled = true;
    retakeButton.disabled = true;

    resetResults();

    cameraMessage.textContent = "Take another photo of the label.";

    cameraStatus.textContent = cameraStream ? "Camera is ready." : "Camera stopped.";

    if (!cameraStream) {
        startButton.disabled = false;
    }
}

// =========================================
// 18. BUTTON EVENTS
// =========================================

startButton.addEventListener("click", openCamera);

captureButton.addEventListener("click", capturePhoto);

retakeButton.addEventListener("click", retakePhoto);

analyzeButton.addEventListener("click", analyzeImage);

// =========================================
// 19. INITIALIZE
// =========================================

captureButton.disabled = true;
retakeButton.disabled = true;
analyzeButton.disabled = true;

resetResults();

loadProducts();

// Stop camera when leaving the page
window.addEventListener("pagehide", stopCamera);
