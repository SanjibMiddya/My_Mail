package expo.modules.liquidglass

import android.app.Activity
import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Deferred Android `<activity-alias>` Dynamic App Icon Switcher (M1..M4).
 * Never mutates launcher components in the foreground so Android 12-16 / HyperOS never closes the app.
 */
internal object AppIconHelper {
  private const val PREFS_NAME = "mymail_app_icon_prefs_v1"
  private const val KEY_PENDING_ICON = "pending_icon_style"

  private val ALIAS_MAP = mapOf(
    "m1" to ".MainActivityM1",
    "m2" to ".MainActivityM2",
    "m3" to ".MainActivityM3",
    "m4" to ".MainActivityM4"
  )

  @Volatile
  private var pendingIconId: String? = null

  private val lifecycleRegistered = AtomicBoolean(false)
  private val startedActivities = AtomicInteger(0)

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun ensureLifecycleHook(context: Context) {
    if (!lifecycleRegistered.compareAndSet(false, true)) return
    val app = context.applicationContext as? Application ?: run {
      lifecycleRegistered.set(false)
      return
    }
    if (startedActivities.get() <= 0) {
      startedActivities.set(1)
    }
    app.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
      override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
      override fun onActivityStarted(activity: Activity) {
        startedActivities.incrementAndGet()
      }
      override fun onActivityResumed(activity: Activity) {}
      override fun onActivityPaused(activity: Activity) {}
      override fun onActivityStopped(activity: Activity) {
        val remaining = startedActivities.decrementAndGet().coerceAtLeast(0)
        if (remaining == 0 && !activity.isChangingConfigurations) {
          applyPendingAppIcon(app)
        }
      }
      override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
      override fun onActivityDestroyed(activity: Activity) {}
    })
  }

  private fun aliasExists(context: Context, relName: String): Boolean {
    val pkg = context.packageName
    val pm = context.packageManager
    val comp = ComponentName(pkg, "$pkg$relName")
    return try {
      @Suppress("DEPRECATION")
      pm.getActivityInfo(comp, PackageManager.MATCH_DISABLED_COMPONENTS)
      true
    } catch (_: Throwable) {
      false
    }
  }

  private fun getEnabledLauncherAliasId(context: Context): String {
    val pkg = context.packageName
    val pm = context.packageManager
    for ((id, rel) in ALIAS_MAP) {
      val comp = ComponentName(pkg, "$pkg$rel")
      try {
        val state = pm.getComponentEnabledSetting(comp)
        if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
          return id
        }
      } catch (_: Throwable) {}
    }
    return "m1"
  }

  fun setAppIcon(context: Context, styleId: String): Boolean {
    val cleanId = styleId.trim().lowercase()
    val targetRel = ALIAS_MAP[cleanId] ?: return false
    if (!aliasExists(context, targetRel)) return false

    ensureLifecycleHook(context)

    val currentActive = getEnabledLauncherAliasId(context)
    if (currentActive == cleanId) {
      pendingIconId = null
      prefs(context).edit().remove(KEY_PENDING_ICON).apply()
      return true
    }

    pendingIconId = cleanId
    prefs(context).edit().putString(KEY_PENDING_ICON, cleanId).apply()
    return true
  }

  @Synchronized
  fun applyPendingAppIcon(context: Context): Boolean {
    val appCtx = context.applicationContext
    val queued = (pendingIconId ?: prefs(appCtx).getString(KEY_PENDING_ICON, null))
      ?.trim()
      ?.lowercase()
      ?: return false

    val targetRel = ALIAS_MAP[queued] ?: run {
      pendingIconId = null
      prefs(appCtx).edit().remove(KEY_PENDING_ICON).apply()
      return false
    }

    pendingIconId = null
    prefs(appCtx).edit().remove(KEY_PENDING_ICON).apply()

    if (!aliasExists(appCtx, targetRel)) return false
    if (getEnabledLauncherAliasId(appCtx) == queued) return true

    val pkg = appCtx.packageName
    val pm = appCtx.packageManager
    val targetComp = ComponentName(pkg, "$pkg$targetRel")

    return try {
      pm.setComponentEnabledSetting(
        targetComp,
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
        PackageManager.DONT_KILL_APP
      )
      for ((id, rel) in ALIAS_MAP) {
        if (id == queued) continue
        val comp = ComponentName(pkg, "$pkg$rel")
        try {
          pm.setComponentEnabledSetting(
            comp,
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP
          )
        } catch (_: Throwable) {}
      }
      true
    } catch (_: Throwable) {
      false
    }
  }

  fun getActiveAppIcon(context: Context): String {
    val queued = pendingIconId ?: prefs(context).getString(KEY_PENDING_ICON, null)
    if (!queued.isNullOrBlank() && ALIAS_MAP.containsKey(queued)) {
      return queued
    }
    return getEnabledLauncherAliasId(context)
  }
}
