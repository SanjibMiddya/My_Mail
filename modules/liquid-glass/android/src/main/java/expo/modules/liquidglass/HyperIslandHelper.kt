package expo.modules.liquidglass

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import android.os.PersistableBundle
import android.provider.Settings
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Zero-external-dependency Xiaomi HyperOS HyperIsland + Android 16 Live Updates (ProgressStyle) helper.
 * - Includes a working 1-tap "Copy <OTP>" action button (BroadcastReceiver + ClipboardManager + Toast)
 *   for BOTH HyperIsland expanded pills and standard Android notifications!
 * - Uses Xiaomi HyperOS `miui.focus.param` JSON (`param_v2`) + Android 16 `requestPromotedOngoing`
 *   & reflection-safe `Notification.ProgressStyle`.
 */
internal object HyperIslandHelper {
  private const val CHANNEL_ID = "mymail_hyper_island_v1"
  private const val NOTIF_ID_UPDATE = 9401
  private const val NOTIF_ID_OTP = 9402
  private const val NOTIF_ID_UNDO = 9403
  private const val NOTIF_ID_TRANSFER = 9404
  private const val NOTIF_ID_SYNC = 9405
  private const val EXTRA_OTP_CODE = "mymail_otp_code"

  @Volatile
  private var copyReceiverRegistered = false

  private fun copyActionName(context: Context): String = "${context.packageName}.ACTION_COPY_OTP"

  private fun ensureCopyReceiver(context: Context) {
    if (copyReceiverRegistered) return
    synchronized(this) {
      if (copyReceiverRegistered) return
      val appCtx = context.applicationContext ?: context
      val receiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
          val code = intent.getStringExtra(EXTRA_OTP_CODE)?.trim().orEmpty()
          if (code.isEmpty()) return
          try {
            val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            val clip = ClipData.newPlainText("OTP", code)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              clip.description.extras = PersistableBundle().apply {
                putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
              }
            }
            cm?.setPrimaryClip(clip)
            Toast.makeText(ctx, "OTP $code copied", Toast.LENGTH_SHORT).show()
          } catch (_: Throwable) {
            // Ignore clipboard errors
          }
          dismissOtpIsland(ctx)
        }
      }
      try {
        val filter = IntentFilter(copyActionName(appCtx))
        ContextCompat.registerReceiver(appCtx, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
        copyReceiverRegistered = true
      } catch (_: Throwable) {
        // Ignore if registration fails on restricted context
      }
    }
  }

  private fun ensureChannel(context: Context): NotificationManager? {
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      if (nm.getNotificationChannel(CHANNEL_ID) == null) {
        val ch = NotificationChannel(
          CHANNEL_ID,
          "Live Updates & OTP Island",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Live download progress and active OTP codes on HyperIsland / Live Updates."
          setSound(null, null)
          enableVibration(false)
          setShowBadge(false)
        }
        nm.createNotificationChannel(ch)
      }
    }
    return nm
  }

  private fun launchAppPendingIntent(context: Context, reqCode: Int): PendingIntent? {
    return try {
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: Intent().setPackage(context.packageName)
      launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      PendingIntent.getActivity(context, reqCode, launchIntent, flags)
    } catch (_: Throwable) {
      null
    }
  }

  private fun copyOtpPendingIntent(context: Context, otpCode: String): PendingIntent? {
    return try {
      val intent = Intent(copyActionName(context)).apply {
        setPackage(context.packageName)
        putExtra(EXTRA_OTP_CODE, otpCode)
      }
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      PendingIntent.getBroadcast(context, NOTIF_ID_OTP + 10, intent, flags)
    } catch (_: Throwable) {
      null
    }
  }

  private fun resolveSmallIcon(context: Context): Int {
    val res = context.resources
    val pkg = context.packageName
    val candidates = listOf("ic_mymail_monochrome", "notification_icon", "ic_launcher_monochrome")
    for (name in candidates) {
      val id = res.getIdentifier(name, "drawable", pkg)
      if (id != 0) return id
    }
    return android.R.drawable.ic_dialog_email
  }

  @Volatile
  private var lastPromotableCheck: Boolean = false

  private fun applyAndroid16LiveUpdateIfSupported(
    builder: Notification.Builder,
    percent: Int,
    shortChip: String?
  ) {
    if (Build.VERSION.SDK_INT < 36) return
    try {
      Notification.Builder::class.java
        .getMethod("setRequestPromotedOngoing", Boolean::class.javaPrimitiveType)
        .invoke(builder, true)
    } catch (_: Throwable) {}
    if (!shortChip.isNullOrBlank()) {
      try {
        Notification.Builder::class.java
          .getMethod("setShortCriticalText", CharSequence::class.java)
          .invoke(builder, shortChip as CharSequence)
      } catch (_: Throwable) {}
    }
    try {
      val psClass = Class.forName("android.app.Notification\$ProgressStyle")
      val ps = psClass.getDeclaredConstructor().newInstance()
      psClass.getMethod("setProgress", Int::class.javaPrimitiveType).invoke(ps, percent.coerceIn(0, 100))
      psClass.getMethod("setStyledByProgress", Boolean::class.javaPrimitiveType).invoke(ps, true)
      builder.setStyle(ps as Notification.Style)
    } catch (_: Throwable) {}
  }

  private fun applyAndroid16ProgressStyleIfSupported(
    builder: Notification.Builder,
    percent: Int
  ) {
    applyAndroid16LiveUpdateIfSupported(builder, percent, "$percent%")
  }

  private fun recordPromotableFlag(notif: Notification) {
    if (Build.VERSION.SDK_INT < 36) {
      lastPromotableCheck = false
      return
    }
    lastPromotableCheck = try {
      val m = Notification::class.java.getMethod("hasPromotableCharacteristics")
      (m.invoke(notif) as? Boolean) == true
    } catch (_: Throwable) {
      false
    }
  }

  fun showUpdateIsland(context: Context, version: String, percent: Int, statusText: String): Boolean {
    val nm = ensureChannel(context) ?: return false
    val clamped = percent.coerceIn(0, 100)
    val safeVer = version.ifBlank { "Update" }
    val safeStatus = statusText.ifBlank { if (clamped >= 100) "Ready to install" else "Downloading $clamped%" }

    val focusJson = JSONObject().apply {
      put("param_v2", JSONObject().apply {
        put("business", "mymail_update")
        put("ticker", "My Mail $safeVer · $clamped%")
        put("enableFloat", true)
        put("updatable", true)
        put("islandProperty", 1)
        put("baseInfo", JSONObject().apply {
          put("type", 1)
          put("title", "My Mail $safeVer")
          put("content", safeStatus)
          put("subTitle", "$clamped%")
          put("colorTitle", "#FFFFFF")
          put("colorContent", "#B0B7C3")
        })
        put("progressInfo", JSONObject().apply {
          put("progress", clamped)
          put("colorProgress", "#0A84FF")
          put("colorProgressEnd", "#64D2FF")
        })
        put("island", JSONObject().apply {
          put("islandPriority", 2)
          put("bigIslandArea", JSONObject().apply {
            put("textInfo", JSONObject().apply {
              put("title", "Updating")
              put("content", "$clamped%")
            })
          })
          put("smallIslandArea", JSONObject().apply {
            put("textInfo", JSONObject().apply {
              put("title", "$clamped%")
            })
          })
        })
      })
    }.toString()

    val extras = Bundle().apply {
      putString("miui.focus.param", focusJson)
      putString("miui.focus.ticker", "My Mail $safeVer · $clamped%")
      putBoolean("android.requestPromotedOngoing", true)
      putString("android.shortCriticalText", "$clamped%")
    }

    return try {
      val pi = launchAppPendingIntent(context, NOTIF_ID_UPDATE)
      val notif = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val nb = Notification.Builder(context, CHANNEL_ID)
          .setSmallIcon(resolveSmallIcon(context))
          .setContentTitle("My Mail $safeVer")
          .setContentText(safeStatus)
          .setOngoing(clamped < 100)
          .setOnlyAlertOnce(true)
          .setProgress(100, clamped, false)
          .addExtras(extras)
        if (pi != null) nb.setContentIntent(pi)
        applyAndroid16ProgressStyleIfSupported(nb, clamped)
        if (Build.VERSION.SDK_INT >= 36) {
          try {
            Notification.Builder::class.java
              .getMethod("setShortCriticalText", CharSequence::class.java)
              .invoke(nb, shortChip)
          } catch (_: Throwable) {}
        }
        nb.build()
      } else {
        NotificationCompat.Builder(context, CHANNEL_ID)
          .setSmallIcon(resolveSmallIcon(context))
          .setContentTitle("My Mail $safeVer")
          .setContentText(safeStatus)
          .setOngoing(clamped < 100)
          .setOnlyAlertOnce(true)
          .setProgress(100, clamped, false)
          .setContentIntent(pi)
          .addExtras(extras)
          .build()
      }
      nm.notify(NOTIF_ID_UPDATE, notif)
      true
    } catch (_: Throwable) {
      false
    }
  }

  fun dismissUpdateIsland(context: Context): Boolean {
    return try {
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return false
      nm.cancel(NOTIF_ID_UPDATE)
      true
    } catch (_: Throwable) {
      false
    }
  }

  fun showOtpIsland(context: Context, sender: String, otpCode: String, expiresAtMs: Long): Boolean {
    val nm = ensureChannel(context) ?: return false
    val cleanCode = otpCode.trim()
    if (cleanCode.isEmpty()) return false
    ensureCopyReceiver(context)
    val cleanSender = sender.trim().ifBlank { "Verification Code" }
    val remainingMs = (expiresAtMs - System.currentTimeMillis()).coerceIn(30_000L, 15 * 60_000L)

    val focusJson = JSONObject().apply {
      put("param_v2", JSONObject().apply {
        put("business", "mymail_otp")
        put("ticker", "OTP $cleanCode · $cleanSender")
        put("enableFloat", true)
        put("updatable", true)
        put("timeout", remainingMs)
        put("islandProperty", 1)
        put("baseInfo", JSONObject().apply {
          put("type", 2)
          put("title", "OTP: $cleanCode")
          put("content", cleanSender)
          put("subTitle", "My Mail")
          put("colorTitle", "#FFFFFF")
          put("colorContent", "#B0B7C3")
        })
        put("highlightInfo", JSONObject().apply {
          put("title", cleanCode)
          put("content", cleanSender)
          put("colorTitle", "#64D2FF")
        })
        put("island", JSONObject().apply {
          put("islandPriority", 1)
          put("bigIslandArea", JSONObject().apply {
            put("textInfo", JSONObject().apply {
              put("title", cleanCode)
              put("content", cleanSender)
            })
          })
          put("smallIslandArea", JSONObject().apply {
            put("textInfo", JSONObject().apply {
              put("title", cleanCode)
            })
          })
        })
      })
    }.toString()

    val extras = Bundle().apply {
      putString("miui.focus.param", focusJson)
      putString("miui.focus.ticker", "OTP $cleanCode · $cleanSender")
      putBoolean("android.requestPromotedOngoing", true)
      putString("android.shortCriticalText", cleanCode)
    }

    return try {
      val openPi = launchAppPendingIntent(context, NOTIF_ID_OTP)
      val copyPi = copyOtpPendingIntent(context, cleanCode)
      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(resolveSmallIcon(context))
        .setContentTitle("OTP: $cleanCode")
        .setContentText("$cleanSender · Tap Copy to use")
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setAutoCancel(true)
        .setOnlyAlertOnce(true)
        .setTimeoutAfter(remainingMs)
        .setContentIntent(openPi)
        .addExtras(extras)
      if (copyPi != null) {
        builder.addAction(android.R.drawable.ic_menu_edit, "Copy $cleanCode", copyPi)
      }
      nm.notify(NOTIF_ID_OTP, builder.build())
      true
    } catch (_: Throwable) {
      false
    }
  }

  fun dismissOtpIsland(context: Context): Boolean {
    return try {
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return false
      nm.cancel(NOTIF_ID_OTP)
      true
    } catch (_: Throwable) {
      false
    }
  }

  private fun showProgressLiveIsland(
    context: Context,
    notifId: Int,
    business: String,
    title: String,
    subtitle: String,
    shortChip: String,
    percent: Int,
    accentHex: String
  ): Boolean {
    val nm = ensureChannel(context) ?: return false
    val clamped = percent.coerceIn(0, 100)
    val focusJson = JSONObject().apply {
      put("param_v2", JSONObject().apply {
        put("business", business)
        put("ticker", "$title · $shortChip")
        put("enableFloat", true)
        put("updatable", true)
        put("islandProperty", 1)
        put("baseInfo", JSONObject().apply {
          put("type", 1)
          put("title", title)
          put("content", subtitle)
          put("subTitle", shortChip)
          put("colorTitle", "#FFFFFF")
          put("colorContent", "#B0B7C3")
        })
        put("progressInfo", JSONObject().apply {
          put("progress", clamped)
          put("colorProgress", accentHex)
          put("colorProgressEnd", "#64D2FF")
        })
        put("island", JSONObject().apply {
          put("islandPriority", 2)
          put("bigIslandArea", JSONObject().apply {
            put("textInfo", JSONObject().apply {
              put("title", title)
              put("content", shortChip)
            })
          })
          put("smallIslandArea", JSONObject().apply {
            put("textInfo", JSONObject().apply {
              put("title", shortChip)
            })
          })
        })
      })
    }.toString()

    val extras = Bundle().apply {
      putString("miui.focus.param", focusJson)
      putString("miui.focus.ticker", "$title · $shortChip")
      putBoolean("android.requestPromotedOngoing", true)
      putString("android.shortCriticalText", shortChip)
    }

    return try {
      val pi = launchAppPendingIntent(context, notifId)
      val notif = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val nb = Notification.Builder(context, CHANNEL_ID)
          .setSmallIcon(resolveSmallIcon(context))
          .setContentTitle(title)
          .setContentText(subtitle)
          .setOngoing(clamped < 100)
          .setOnlyAlertOnce(true)
          .setShowWhen(true)
          .setWhen(System.currentTimeMillis())
          .setCategory(Notification.CATEGORY_PROGRESS)
          .setVisibility(Notification.VISIBILITY_PUBLIC)
          .addExtras(extras)
        if (Build.VERSION.SDK_INT < 36) {
          nb.setProgress(100, clamped, false)
        }
        if (pi != null) nb.setContentIntent(pi)
        applyAndroid16LiveUpdateIfSupported(nb, clamped, shortChip)
        nb.build()
      } else {
        NotificationCompat.Builder(context, CHANNEL_ID)
          .setSmallIcon(resolveSmallIcon(context))
          .setContentTitle(title)
          .setContentText(subtitle)
          .setOngoing(clamped < 100)
          .setOnlyAlertOnce(true)
          .setProgress(100, clamped, false)
          .setContentIntent(pi)
          .addExtras(extras)
          .build()
      }
      recordPromotableFlag(notif)
      nm.notify(notifId, notif)
      true
    } catch (_: Throwable) {
      false
    }
  }

  private fun cancelById(context: Context, notifId: Int): Boolean {
    return try {
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return false
      nm.cancel(notifId)
      true
    } catch (_: Throwable) {
      false
    }
  }

  fun showUndoSendIsland(context: Context, recipient: String, remainingSec: Int, totalSec: Int): Boolean {
    val safeTotal = totalSec.coerceAtLeast(1)
    val safeRem = remainingSec.coerceAtLeast(0)
    val pct = (((safeTotal - safeRem).toFloat() / safeTotal.toFloat()) * 100f).toInt().coerceIn(0, 100)
    val label = recipient.trim().ifBlank { "Email" }
    return showProgressLiveIsland(
      context = context,
      notifId = NOTIF_ID_UNDO,
      business = "mymail_undo_send",
      title = "Sending to $label",
      subtitle = "Sending in ${safeRem}s · Tap My Mail to Undo",
      shortChip = "${safeRem}s",
      percent = pct,
      accentHex = "#0A84FF"
    )
  }

  fun dismissUndoSendIsland(context: Context): Boolean = cancelById(context, NOTIF_ID_UNDO)

  fun showTransferIsland(context: Context, fileName: String, percent: Int, isUpload: Boolean): Boolean {
    val clamped = percent.coerceIn(0, 100)
    val cleanFile = fileName.trim().ifBlank { "Attachment" }
    val verb = if (isUpload) "Uploading" else "Downloading"
    return showProgressLiveIsland(
      context = context,
      notifId = NOTIF_ID_TRANSFER,
      business = "mymail_transfer",
      title = "$verb attachment",
      subtitle = cleanFile,
      shortChip = "$clamped%",
      percent = clamped,
      accentHex = "#30D158"
    )
  }

  fun dismissTransferIsland(context: Context): Boolean = cancelById(context, NOTIF_ID_TRANSFER)

  fun showSyncIsland(context: Context, folderName: String, percent: Int): Boolean {
    val clamped = percent.coerceIn(0, 100)
    val cleanFolder = folderName.trim().ifBlank { "Mail" }
    return showProgressLiveIsland(
      context = context,
      notifId = NOTIF_ID_SYNC,
      business = "mymail_sync",
      title = "Syncing $cleanFolder",
      subtitle = "Updating offline mail cache ($clamped%)",
      shortChip = "$clamped%",
      percent = clamped,
      accentHex = "#5E5CE6"
    )
  }

  fun dismissSyncIsland(context: Context): Boolean = cancelById(context, NOTIF_ID_SYNC)

  fun getLiveUpdateDiagnostics(context: Context): Map<String, Any> {
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
    val notifEnabled = try {
      nm?.areNotificationsEnabled() == true
    } catch (_: Throwable) {
      false
    }
    val canPostPromoted = if (Build.VERSION.SDK_INT >= 36 && nm != null) {
      try {
        val m = NotificationManager::class.java.getMethod("canPostPromotedNotifications")
        (m.invoke(nm) as? Boolean) == true
      } catch (_: Throwable) {
        false
      }
    } else {
      false
    }
    return mapOf(
      "sdkInt" to Build.VERSION.SDK_INT,
      "notificationsEnabled" to notifEnabled,
      "canPostPromoted" to canPostPromoted,
      "hasPromotableCharacteristics" to lastPromotableCheck
    )
  }

  fun openLiveUpdateSettings(context: Context): Boolean {
    val pkg = context.packageName
    val actions = if (Build.VERSION.SDK_INT >= 36) {
      listOf(
        "android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS",
        Settings.ACTION_APP_NOTIFICATION_SETTINGS
      )
    } else {
      listOf(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
    }
    for (act in actions) {
      try {
        val intent = Intent(act).apply {
          putExtra(Settings.EXTRA_APP_PACKAGE, pkg)
          putExtra("android.provider.extra.APP_PACKAGE", pkg)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return true
      } catch (_: Throwable) {}
    }
    return false
  }
}
