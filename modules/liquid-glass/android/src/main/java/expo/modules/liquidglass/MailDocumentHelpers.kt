package expo.modules.liquidglass

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.content.ContentUris
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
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


object DeviceMediaHelper {
  private val DOC_EXTENSIONS = setOf(
    "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
    "txt", "csv", "zip", "rar", "7z", "json", "rtf", "odt"
  )

  private fun mimeFromExtension(ext: String): String {
    return when (ext.lowercase()) {
      "pdf" -> "application/pdf"
      "doc" -> "application/msword"
      "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      "xls" -> "application/vnd.ms-excel"
      "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      "ppt" -> "application/vnd.ms-powerpoint"
      "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation"
      "txt" -> "text/plain"
      "csv" -> "text/csv"
      "zip" -> "application/zip"
      "json" -> "application/json"
      else -> "application/octet-stream"
    }
  }

  fun listDevicePhotos(ctx: Context, limit: Int): List<Map<String, Any>> {
    val safeLimit = limit.coerceIn(1, 120)
    val results = mutableListOf<Map<String, Any>>()
    try {
      val projection = arrayOf(
        MediaStore.Images.Media._ID,
        MediaStore.Images.Media.DISPLAY_NAME,
        MediaStore.Images.Media.MIME_TYPE,
        MediaStore.Images.Media.SIZE,
        MediaStore.Images.Media.DATE_MODIFIED,
        MediaStore.Images.Media.WIDTH,
        MediaStore.Images.Media.HEIGHT
      )
      val sortOrder = "${MediaStore.Images.Media.DATE_MODIFIED} DESC"
      ctx.contentResolver.query(
        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
        projection,
        null,
        null,
        sortOrder
      )?.use { cursor ->
        val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
        val nameCol = cursor.getColumnIndex(MediaStore.Images.Media.DISPLAY_NAME)
        val mimeCol = cursor.getColumnIndex(MediaStore.Images.Media.MIME_TYPE)
        val sizeCol = cursor.getColumnIndex(MediaStore.Images.Media.SIZE)
        val dateCol = cursor.getColumnIndex(MediaStore.Images.Media.DATE_MODIFIED)
        val wCol = cursor.getColumnIndex(MediaStore.Images.Media.WIDTH)
        val hCol = cursor.getColumnIndex(MediaStore.Images.Media.HEIGHT)

        while (cursor.moveToNext() && results.size < safeLimit) {
          val id = cursor.getLong(idCol)
          val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
          val name = if (nameCol >= 0) (cursor.getString(nameCol) ?: "photo_$id.jpg") else "photo_$id.jpg"
          val mime = if (mimeCol >= 0) (cursor.getString(mimeCol) ?: "image/jpeg") else "image/jpeg"
          val size = if (sizeCol >= 0) cursor.getLong(sizeCol) else 0L
          val modified = if (dateCol >= 0) cursor.getLong(dateCol) * 1000L else 0L
          val w = if (wCol >= 0) cursor.getInt(wCol) else 0
          val h = if (hCol >= 0) cursor.getInt(hCol) else 0
          results.add(
            mapOf(
              "id" to id.toString(),
              "uri" to uri.toString(),
              "fileName" to name,
              "mimeType" to mime,
              "sizeBytes" to size.toDouble(),
              "modifiedAt" to modified.toDouble(),
              "width" to w,
              "height" to h
            )
          )
        }
      }
    } catch (_: Throwable) {
      // Permission denied or MediaStore unavailable
    }
    return results
  }

  fun listDeviceDocuments(ctx: Context, limit: Int): List<Map<String, Any>> {
    val safeLimit = limit.coerceIn(1, 80)
    val items = mutableListOf<Map<String, Any>>()
    val seenKeys = HashSet<String>()

    try {
      val filesUri = MediaStore.Files.getContentUri("external")
      val projection = arrayOf(
        MediaStore.Files.FileColumns._ID,
        MediaStore.Files.FileColumns.DISPLAY_NAME,
        MediaStore.Files.FileColumns.MIME_TYPE,
        MediaStore.Files.FileColumns.SIZE,
        MediaStore.Files.FileColumns.DATE_MODIFIED
      )
      val sortOrder = "${MediaStore.Files.FileColumns.DATE_MODIFIED} DESC"
      ctx.contentResolver.query(filesUri, projection, null, null, sortOrder)?.use { cursor ->
        val idCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns._ID)
        val nameCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.DISPLAY_NAME)
        val mimeCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.MIME_TYPE)
        val sizeCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.SIZE)
        val dateCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.DATE_MODIFIED)

        var scanned = 0
        while (cursor.moveToNext() && items.size < safeLimit && scanned < 1200) {
          scanned += 1
          val name = if (nameCol >= 0) (cursor.getString(nameCol) ?: "") else ""
          if (name.isBlank() || name.startsWith(".")) continue
          val ext = name.substringAfterLast('.', "").lowercase()
          if (ext !in DOC_EXTENSIONS) continue
          val size = if (sizeCol >= 0) cursor.getLong(sizeCol) else 0L
          if (size <= 0L) continue
          val dedup = "${name.lowercase()}::$size"
          if (!seenKeys.add(dedup)) continue

          val id = cursor.getLong(idCol)
          val uri = ContentUris.withAppendedId(filesUri, id)
          val rawMime = if (mimeCol >= 0) cursor.getString(mimeCol) else null
          val mime = if (!rawMime.isNullOrBlank()) rawMime else mimeFromExtension(ext)
          val modified = if (dateCol >= 0) cursor.getLong(dateCol) * 1000L else 0L
          items.add(
            mapOf(
              "id" to "ms_$id",
              "uri" to uri.toString(),
              "fileName" to name,
              "mimeType" to mime,
              "sizeBytes" to size.toDouble(),
              "modifiedAt" to modified.toDouble()
            )
          )
        }
      }
    } catch (_: Throwable) {
      // Fallback to direct folder scan below
    }

    try {
      val dirs = listOfNotNull(
        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
      )
      val fileList = mutableListOf<File>()
      for (d in dirs) {
        if (d.exists() && d.isDirectory) {
          d.listFiles()?.forEach { f ->
            if (f.isFile && !f.name.startsWith(".") && f.length() > 0L) {
              val ext = f.name.substringAfterLast('.', "").lowercase()
              if (ext in DOC_EXTENSIONS) {
                fileList.add(f)
              }
            }
          }
        }
      }
      fileList.sortByDescending { it.lastModified() }
      for (f in fileList) {
        if (items.size >= safeLimit) break
        val dedup = "${f.name.lowercase()}::${f.length()}"
        if (!seenKeys.add(dedup)) continue
        val ext = f.name.substringAfterLast('.', "").lowercase()
        items.add(
          mapOf(
            "id" to "fs_${f.absolutePath.hashCode()}",
            "uri" to "file://${f.absolutePath}",
            "fileName" to f.name,
            "mimeType" to mimeFromExtension(ext),
            "sizeBytes" to f.length().toDouble(),
            "modifiedAt" to f.lastModified().toDouble()
          )
        )
      }
    } catch (_: Throwable) {
      // Scoped storage restriction — MediaStore results remain intact
    }

    items.sortByDescending { (it["modifiedAt"] as? Number)?.toDouble() ?: 0.0 }
    return items.take(safeLimit)
  }
}
