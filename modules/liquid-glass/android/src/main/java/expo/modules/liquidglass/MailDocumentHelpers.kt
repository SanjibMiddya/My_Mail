package expo.modules.liquidglass

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

private fun resolveLocalFile(uriStr: String): File {
  val trimmed = uriStr.trim()
  val decoded = try {
    Uri.decode(trimmed)
  } catch (_: Throwable) {
    trimmed
  }
  val clean = decoded.removePrefix("file://")
  val f = File(clean)
  if (f.exists()) return f
  return File(trimmed.removePrefix("file://"))
}

private fun resolveShareableUri(ctx: Context, uriStr: String): Uri? {
  val trimmed = uriStr.trim()
  if (trimmed.startsWith("content://")) {
    return Uri.parse(trimmed)
  }
  val file = resolveLocalFile(trimmed)
  if (!file.exists()) return null

  val authorities = listOf(
    "${ctx.packageName}.mymail.fileprovider",
    "${ctx.packageName}.FileSystemFileProvider",
    "${ctx.packageName}.fileprovider"
  )
  for (auth in authorities) {
    try {
      return FileProvider.getUriForFile(ctx, auth, file)
    } catch (_: Throwable) {
      // Try next registered FileProvider
    }
  }
  return null
}

object PdfRenderHelper {
  private val pdfLock = Any()

  private fun openPfd(ctx: Context, uriStr: String): ParcelFileDescriptor? {
    return try {
      val trimmed = uriStr.trim()
      if (trimmed.startsWith("content://")) {
        ctx.contentResolver.openFileDescriptor(Uri.parse(trimmed), "r")
      } else {
        val file = resolveLocalFile(trimmed)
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
      val contentUri = resolveShareableUri(ctx, uriStr) ?: return false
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

object AppUpdaterHelper {
  fun canInstallPackages(ctx: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      try {
        ctx.packageManager.canRequestPackageInstalls()
      } catch (_: Throwable) {
        false
      }
    } else {
      true
    }
  }

  fun openInstallPermissionSettings(ctx: Context): Boolean {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val intent = Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:${ctx.packageName}")
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        ctx.startActivity(intent)
        true
      } else {
        true
      }
    } catch (_: Throwable) {
      false
    }
  }

  fun installApk(ctx: Context, uriStr: String): Map<String, Any> {
    return try {
      val file = resolveLocalFile(uriStr)
      if (!file.exists() || file.length() < 100_000L) {
        return mapOf("ok" to false, "status" to "missing_file", "error" to "Downloaded APK file not found or incomplete.")
      }
      if (!canInstallPackages(ctx)) {
        return mapOf("ok" to false, "status" to "needs_permission", "error" to "Allow 'Install unknown apps' for My Mail to install updates.")
      }
      val apkUri = resolveShareableUri(ctx, "file://${file.absolutePath}")
        ?: return mapOf("ok" to false, "status" to "file_provider_error", "error" to "Could not expose APK via FileProvider.")

      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(apkUri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
      mapOf("ok" to true, "status" to "launched")
    } catch (e: Throwable) {
      mapOf("ok" to false, "status" to "error", "error" to (e.message ?: "Installer failed"))
    }
  }
}
