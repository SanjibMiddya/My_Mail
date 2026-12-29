package expo.modules.liquidglass

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager

/**
 * Safe Android `<activity-alias>` Dynamic App Icon Switcher (M1..M4).
 * Checks that aliases exist in the installed APK before toggling so older Dev APKs never crash.
 */
internal object AppIconHelper {
  private val ALIAS_MAP = mapOf(
    "m1" to ".MainActivityM1",
    "m2" to ".MainActivityM2",
    "m3" to ".MainActivityM3",
    "m4" to ".MainActivityM4"
  )

  fun setAppIcon(context: Context, styleId: String): Boolean {
    val cleanId = styleId.trim().lowercase()
    val targetRel = ALIAS_MAP[cleanId] ?: return false
    val pkg = context.packageName
    val pm = context.packageManager

    // Verify alias exists in the currently installed APK manifest before mutating launcher components
    val targetComp = ComponentName(pkg, "$pkg$targetRel")
    val aliasExists = try {
      @Suppress("DEPRECATION")
      pm.getActivityInfo(targetComp, PackageManager.MATCH_DISABLED_COMPONENTS)
      true
    } catch (_: Throwable) {
      false
    }
    if (!aliasExists) return false

    return try {
      // Enable target alias FIRST so launcher always has an active icon entry
      pm.setComponentEnabledSetting(
        targetComp,
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
        PackageManager.DONT_KILL_APP
      )
      for ((id, rel) in ALIAS_MAP) {
        if (id == cleanId) continue
        val comp = ComponentName(pkg, "$pkg$rel")
        try {
          pm.setComponentEnabledSetting(
            comp,
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP
          )
        } catch (_: Throwable) {
          // Ignore individual alias errors
        }
      }
      true
    } catch (_: Throwable) {
      false
    }
  }

  fun getActiveAppIcon(context: Context): String {
    val pkg = context.packageName
    val pm = context.packageManager
    for ((id, rel) in ALIAS_MAP) {
      val comp = ComponentName(pkg, "$pkg$rel")
      try {
        val state = pm.getComponentEnabledSetting(comp)
        if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
          return id
        }
      } catch (_: Throwable) {
        // Ignore
      }
    }
    return "m1"
  }
}
