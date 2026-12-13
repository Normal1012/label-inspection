# Label Inspection System

A browser-based product label inspection system.

## 1. Project Overview

This application uses a mobile phone camera to automatically inspect product labels.

Main features:

-   Continuous camera scanning.
-   OCR text recognition.
-   Barcode recognition.
-   Compare detected information with standard product data.
-   Display PASS, FAIL or CHECK results.
-   Support mobile phones and desktop browsers.

## 2. Technologies

-   HTML5
-   CSS3
-   JavaScript
-   Tesseract.js (OCR)
-   ZXing (Barcode recognition)

## 3. Project Structure

label-inspection/

-   index.html
-   style.css
-   script.js
-   products.json
-   README.md

## 4. How to Use

1. Open the website using Safari or Chrome.
2. Allow camera permission.
3. Press START SCANNING.
4. Place the product label in front of the camera.
5. Wait for OCR and barcode recognition.
6. Check the inspection result.

## 5. Product Configuration

Edit products.json to add or update product information.

Each product contains:

-   productCode
-   product
-   description
-   size
-   barcode

## 6. Deployment

This project can be hosted using GitHub Pages.

HTTPS is required for camera access.

## 7. Privacy

Camera images are processed locally in the browser.
The application does not intentionally upload camera images to a server.

OCR libraries and language data are loaded from external CDNs.

## 8. Project Status

Initial development version.
Real-world accuracy must be validated using actual product labels.
