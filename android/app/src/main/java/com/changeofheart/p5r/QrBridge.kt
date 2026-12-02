package com.changeofheart.p5r

import android.app.Activity
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import org.json.JSONObject

/**
 * Pemindai QR untuk share build/bag (qr-share.js).
 * Memakai Google code scanner: layar scan disediakan Google Play services,
 * jadi app TIDAK butuh izin kamera. Hasil dikirim balik ke JS lewat window.__qrResult(text, err).
 */
class QrBridge(private val activity: Activity, private val web: WebView) {

    @JavascriptInterface
    fun scan() {
        activity.runOnUiThread {
            val options = GmsBarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .build()
            GmsBarcodeScanning.getClient(activity, options).startScan()
                .addOnSuccessListener { barcode -> deliver(barcode.rawValue ?: "", "") }
                .addOnCanceledListener { deliver("", "cancel") }
                .addOnFailureListener { e -> deliver("", e.message ?: "scan error") }
        }
    }

    private fun deliver(text: String, err: String) {
        val js = "window.__qrResult && window.__qrResult(" + JSONObject.quote(text) + "," + JSONObject.quote(err) + ")"
        web.post { web.evaluateJavascript(js, null) }
    }
}
