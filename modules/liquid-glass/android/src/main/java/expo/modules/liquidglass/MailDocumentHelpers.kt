package expo.modules.liquidglass

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

object PdfRenderHelper {
  private val pdfLock = Any()

  private fun openPfd(ctx: Context, uriStr: String): ParcelFileDescriptor? {
    return try {
      val trimmed = uriStr.trim()
      if (trimmed.startsWith("content://")) {
        ctx.contentResolver.openFileDescriptor(Uri.parse(trimmed), "r")
      } else {
        val file = File(trimmed.removePrefix("file://"))
        if (!file.exists()) return null
        ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
      }
    } catch (_: Throwable) {
      null
    }
  }

  fun getPageCount(ctx: Context, uriStr: String): Int = synchronized(pdfLock) {
    val pfd = openPfd(ctx, uriStr) ?: return 0
    return try {
      PdfRenderer(pfd).use { renderer -> renderer.pageCount }
    } catch (_: Throwable) {
      0
    } finally {
      try {
        pfd.close()
      } catch (_: Throwable) {}
    }
  }

  fun renderPage(
    ctx: Context,
    uriStr: String,
    pageIndex: Int,
    targetWidth: Int
  ): Map<String, Any>? = synchronized(pdfLock) {
    val pfd = openPfd(ctx, uriStr) ?: return null
    return try {
      PdfRenderer(pfd).use { renderer ->
        if (pageIndex < 0 || pageIndex >= renderer.pageCount) return null
        renderer.openPage(pageIndex).use { page ->
          val width = max(200, minOf(targetWidth, 2400))
          val scale = width.toFloat() / max(1, page.width).toFloat()
          val height = max(200, (page.height * scale).roundToInt())

          val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
          val canvas = Canvas(bitmap)
          canvas.drawColor(Color.WHITE)
          page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)

          val cacheDir = File(ctx.cacheDir, "pdf_previews").apply { mkdirs() }
          val outFile = File(cacheDir, "page_${uriStr.hashCode()}_${pageIndex}_${width}.png")
          FileOutputStream(outFile).use { fos ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 92, fos)
            fos.flush()
          }
          bitmap.recycle()

          mapOf(
            "uri" to "file://${outFile.absolutePath}",
            "width" to width,
            "height" to height,
            "pageIndex" to pageIndex,
            "pageCount" to renderer.pageCount
          )
        }
      }
    } catch (_: Throwable) {
      null
    } finally {
      try {
        pfd.close()
      } catch (_: Throwable) {}
    }
  }
}

object MediaViewerHelper {
  fun openInDefaultViewer(ctx: Context, uriStr: String, mimeType: String): Boolean {
    return try {
      val trimmed = uriStr.trim()
      val contentUri: Uri = if (trimmed.startsWith("content://")) {
        Uri.parse(trimmed)
      } else {
        val file = File(trimmed.removePrefix("file://"))
        if (!file.exists()) return false
        try {
          FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        } catch (_: Throwable) {
          Uri.fromFile(file)
        }
      }

      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(contentUri, mimeType.ifBlank { "*/*" })
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
      true
    } catch (_: Throwable) {
      false
    }
  }
}
