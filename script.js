/* =========================================
   LABEL INSPECTION
   File: script.js

   Functions:
   1. Camera scanning
   2. Barcode recognition
   3. OCR text recognition
   4. Compare with products.json
========================================= */

// Import OCR and barcode libraries
import { createWorker } from "https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm";

import { BrowserMultiFormatReader } from "https://esm.sh/@zxing/browser@0.1.5";

// =========================================
// 1. GET HTML ELEMENTS
// =========================================

const camera = document.getElementById("camera");

const cameraStatus = document.getElementById("cameraStatus");
const cameraMessage = document.getElementById("cameraMessage");

const startButton = document.getElementById("startButton");
const stopButton = document.getElementById("stopButton");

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

let scanner = null;
let scannerControls = null;
let ocrWorker = null;

let scanning = false;
let ocrRunning = false;

let detectedBarcode = "";
let latestOCRText = "";

let ocrTimer = null;

// =========================================
// 3. LOAD PRODUCT DATA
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
            throw new Error("No products found");
        }

        selectedProduct = products[0];

        showExpectedProduct();

        cameraMessage.textContent = "Product data loaded successfully.";
    } catch (error) {
        console.error(error);

        cameraMessage.textContent = "ERROR: Cannot load products.json";

        overallResult.textContent = "DATA ERROR";
    }
}

// =========================================
// 4. SHOW EXPECTED PRODUCT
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
// 6. UPDATE STATUS
// =========================================

function setStatus(element, state, message) {
    if (!element) return;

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
// 7. INITIALIZE RESULT
// =========================================

function resetResults() {
    overallResult.textContent = "SCANNING...";

    overallResult.style.background = "#334155";

    setStatus(productCodeStatus, "CHECK", "WAITING");
    setStatus(productStatus, "CHECK", "WAITING");
    setStatus(descriptionStatus, "CHECK", "WAITING");
    setStatus(sizeStatus, "CHECK", "WAITING");
    setStatus(barcodeStatus, "CHECK", "WAITING");
}

// =========================================
// 8. CHECK OCR TEXT
// =========================================

function checkOCR(text) {
    if (!selectedProduct) return;

    const detected = normalizeText(text);

    const expectedCode = normalizeText(selectedProduct.productCode);

    const expectedName = normalizeText(selectedProduct.product);

    const expectedDescription = normalizeText(selectedProduct.description);

    const expectedSize = normalizeText(selectedProduct.size);

    // Product Code
    const codeFound = detected.includes(expectedCode);

    setStatus(productCodeStatus, codeFound ? "PASS" : "CHECK", codeFound ? "MATCH" : "NOT DETECTED");

    // Product name
    const productFound = detected.includes(expectedName);

    setStatus(productStatus, productFound ? "PASS" : "CHECK", productFound ? "MATCH" : "NOT DETECTED");

    // Description
    // Require all important words to appear in OCR text.
    const descriptionWords = selectedProduct.description.toUpperCase().match(/[A-Z0-9]+/g) || [];

    const importantWords = descriptionWords.filter((word) => word.length >= 3);

    const descriptionFound = importantWords.length > 0 && importantWords.every((word) => detected.includes(word));

    setStatus(descriptionStatus, descriptionFound ? "PASS" : "CHECK", descriptionFound ? "MATCH" : "NOT DETECTED");

    // Size
    // Compare the numeric/alphanumeric parts in order.
    const sizeParts = selectedProduct.size.match(/[A-Za-z0-9]+/g) || [];

    const sizeFound = sizeParts.length > 0 && sizeParts.every((part) => detected.includes(normalizeText(part)));

    setStatus(sizeStatus, sizeFound ? "PASS" : "CHECK", sizeFound ? "MATCH" : "NOT DETECTED");

    updateOverallResult();
}

// =========================================
// 9. CHECK BARCODE
// =========================================

function checkBarcode(barcode) {
    if (!selectedProduct || !barcode) return;

    detectedBarcode = String(barcode).trim();

    const expectedBarcode = String(selectedProduct.barcode).trim();

    const matched = detectedBarcode === expectedBarcode;

    setStatus(barcodeStatus, matched ? "PASS" : "FAIL", matched ? "MATCH" : "WRONG BARCODE");

    barcodeElement.textContent = detectedBarcode;

    updateOverallResult();
}

// =========================================
// 10. UPDATE OVERALL RESULT
// =========================================

function updateOverallResult() {
    if (!selectedProduct) return;

    const codeOK = productCodeStatus.textContent === "MATCH";

    const productOK = productStatus.textContent === "MATCH";

    const descriptionOK = descriptionStatus.textContent === "MATCH";

    const sizeOK = sizeStatus.textContent === "MATCH";

    const barcodeOK = barcodeStatus.textContent === "MATCH";

    const barcodeWrong = barcodeStatus.textContent === "WRONG BARCODE";

    if (barcodeWrong) {
        overallResult.textContent = "FAIL";
        overallResult.style.background = "#991b1b";
        return;
    }

    if (codeOK && productOK && descriptionOK && sizeOK && barcodeOK) {
        overallResult.textContent = "PASS";
        overallResult.style.background = "#166534";
    } else {
        overallResult.textContent = "CHECK";
        overallResult.style.background = "#92400e";
    }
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

                ocrStatus.textContent = `Recognizing text: ${percent}%`;
            }
        },
    });

    ocrStatus.textContent = "OCR engine ready.";
}

// =========================================
// 12. CAPTURE IMAGE FOR OCR
// =========================================

async function runOCR() {
    if (!scanning || ocrRunning || !ocrWorker) return;

    if (!camera.videoWidth || !camera.videoHeight) return;

    ocrRunning = true;

    try {
        const canvas = document.createElement("canvas");

        const maxWidth = 1200;

        const scale = Math.min(1, maxWidth / camera.videoWidth);

        canvas.width = Math.round(camera.videoWidth * scale);

        canvas.height = Math.round(camera.videoHeight * scale);

        const context = canvas.getContext("2d");

        context.drawImage(camera, 0, 0, canvas.width, canvas.height);

        const result = await ocrWorker.recognize(canvas);

        latestOCRText = result.data.text || "";

        ocrText.textContent = latestOCRText || "No text detected.";

        checkOCR(latestOCRText);

        ocrStatus.textContent = "OCR scan completed.";
    } catch (error) {
        console.error("OCR error:", error);

        ocrStatus.textContent = "OCR recognition error.";
    } finally {
        ocrRunning = false;
    }
}

// =========================================
// 13. START CAMERA SCANNING
// =========================================

async function startScanning() {
    if (scanning) return;

    if (!selectedProduct) {
        cameraMessage.textContent = "Product data is not available.";

        return;
    }

    try {
        startButton.disabled = true;

        cameraStatus.textContent = "Starting camera...";

        cameraMessage.textContent = "Please allow camera access.";

        resetResults();

        // Load OCR
        await initializeOCR();

        // Initialize barcode reader
        scanner = new BrowserMultiFormatReader();

        // Request rear camera
        const constraints = {
            audio: false,
            video: {
                facingMode: {
                    ideal: "environment",
                },
            },
        };

        scannerControls = await scanner.decodeFromConstraints(constraints, camera, (result, error) => {
            if (result && scanning) {
                const barcode = result.getText();

                checkBarcode(barcode);
            }
        });

        scanning = true;

        cameraStatus.textContent = "Camera is running.";

        cameraMessage.textContent = "Keep the label inside the camera frame.";

        stopButton.disabled = false;

        // OCR every 2.5 seconds
        ocrTimer = setInterval(() => {
            runOCR();
        }, 2500);

        // First OCR scan
        runOCR();
    } catch (error) {
        console.error(error);

        cameraStatus.textContent = "Cannot start camera.";

        cameraMessage.textContent = error.message || "Please check camera permission and HTTPS.";

        startButton.disabled = false;

        stopButton.disabled = true;
    }
}

// =========================================
// 14. STOP CAMERA SCANNING
// =========================================

function stopScanning() {
    scanning = false;

    if (ocrTimer) {
        clearInterval(ocrTimer);
        ocrTimer = null;
    }

    if (scannerControls) {
        scannerControls.stop();
        scannerControls = null;
    }

    if (camera.srcObject) {
        camera.srcObject.getTracks().forEach((track) => track.stop());

        camera.srcObject = null;
    }

    cameraStatus.textContent = "Camera stopped.";

    cameraMessage.textContent = "Press START SCANNING to scan again.";

    startButton.disabled = false;
    stopButton.disabled = true;
}

// =========================================
// 15. BUTTON EVENTS
// =========================================

startButton.addEventListener("click", startScanning);

stopButton.addEventListener("click", stopScanning);

// =========================================
// 16. INITIALIZE APPLICATION
// =========================================

stopButton.disabled = true;

resetResults();

loadProducts();

// Stop camera when leaving the page
window.addEventListener("pagehide", stopScanning);
