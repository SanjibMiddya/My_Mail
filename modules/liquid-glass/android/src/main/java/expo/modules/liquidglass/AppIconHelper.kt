package expo.modules.liquidglass

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Deferred Android `<activity-alias>` Dynamic App Icon Switcher (M1..M4) + Recents TaskDescription Icon Sync.
 * - Never closes the running app when selecting a new icon; applies launcher alias on background/close.
 * - Updates Recent Apps / Task Switcher card icon immediately via `Activity.setTaskDescription`.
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

  private val RES_MAP = mapOf(
    "m1" to "ic_mymail_m1",
    "m2" to "ic_mymail_m2",
    "m3" to "ic_mymail_m3",
    "m4" to "ic_mymail_m4"
  )

  @Volatile
  private var pendingIconId: String? = null

  @Volatile
  private var lastActivityRef: WeakReference<Activity>? = null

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
      override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
        lastActivityRef = WeakReference(activity)
      }
      override fun onActivityStarted(activity: Activity) {
        lastActivityRef = WeakReference(activity)
        startedActivities.incrementAndGet()
        syncTaskDescription(activity, getActiveAppIcon(activity))
      }
      override fun onActivityResumed(activity: Activity) {
        lastActivityRef = WeakReference(activity)
        syncTaskDescription(activity, getActiveAppIcon(activity))
      }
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

  fun syncTaskDescription(activity: Activity?, styleId: String? = null) {
    val act = activity ?: lastActivityRef?.get() ?: return
    val id = (styleId ?: getActiveAppIcon(act)).trim().lowercase()
    val resName = RES_MAP[id] ?: return
    val res = act.resources
    val pkg = act.packageName
    val iconRes = res.getIdentifier(resName, "mipmap", pkg).takeIf { it != 0 }
      ?: res.getIdentifier(resName, "drawable", pkg).takeIf { it != 0 }
      ?: return
    val appLabel = try {
      act.applicationInfo.loadLabel(act.packageManager).toString()
    } catch (_: Throwable) {
      "My Mail"
    }
    act.runOnUiThread {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          val td = ActivityManager.TaskDescription.Builder()
            .setLabel(appLabel)
            .setIcon(iconRes)
            .build()
          act.setTaskDescription(td)
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          @Suppress("DEPRECATION")
          act.setTaskDescription(ActivityManager.TaskDescription(appLabel, iconRes))
        }
      } catch (_: Throwable) {}
    }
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
    return "m2"
  }

  fun setAppIcon(context: Context, styleId: String): Boolean {
    val cleanId = styleId.trim().lowercase()
    val targetRel = ALIAS_MAP[cleanId] ?: return false
    if (!aliasExists(context, targetRel)) return false

    ensureLifecycleHook(context)
    syncTaskDescription(context as? Activity, cleanId)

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
    ensureLifecycleHook(context)
    val queued = pendingIconId ?: prefs(context).getString(KEY_PENDING_ICON, null)
    if (!queued.isNullOrBlank() && ALIAS_MAP.containsKey(queued)) {
      return queued
    }
    return getEnabledLauncherAliasId(context)
  }
}
