package expo.modules.liquidglass

import android.animation.ValueAnimator
import android.app.Activity
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.view.animation.PathInterpolator
import android.app.KeyguardManager
import android.content.Context
import android.media.AudioManager
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.SystemClock
import android.view.PixelCopy
import android.view.MotionEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.ViewTreeObserver
import android.view.Window
import android.view.WindowManager
import androidx.annotation.RequiresApi
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.lang.ref.WeakReference
import java.util.Arrays
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.math.abs
import kotlin.math.min

interface BackdropAware {
  fun notifyBackdropUpdated()
}

internal object LiquidGlassRegistry {
  private val backdrops = HashMap<String, WeakReference<LiquidGlassBackdropView>>()
  private val surfaces = HashMap<String, CopyOnWriteArrayList<WeakReference<LiquidGlassSurfaceView>>>()
  private val bridges = HashMap<String, CopyOnWriteArrayList<WeakReference<LiquidGlassMorphBridgeView>>>()
  private val waves = HashMap<String, CopyOnWriteArrayList<WeakReference<LiquidGlassWaveView>>>()
  private val listeners = HashMap<String, CopyOnWriteArrayList<WeakReference<BackdropAware>>>()

  val mainHandler: Handler by lazy { Handler(Looper.getMainLooper()) }
  val lumaHandler: Handler by lazy {
    val thread = HandlerThread("LiquidGlassLumaSampler").apply {
      isDaemon = true
      start()
    }
    Handler(thread.looper)
  }

  @Synchronized
  fun registerBackdrop(groupId: String, view: LiquidGlassBackdropView) {
    backdrops[groupId] = WeakReference(view)
    notifySurfaces(groupId)
  }

  @Synchronized
  fun unregisterBackdrop(groupId: String, view: LiquidGlassBackdropView) {
    if (backdrops[groupId]?.get() === view) {
      backdrops.remove(groupId)
    }
  }

  @Synchronized
  fun getBackdrop(groupId: String): LiquidGlassBackdropView? {
    return backdrops[groupId]?.get()
  }

  @Synchronized
  fun registerSurface(groupId: String, surface: LiquidGlassSurfaceView) {
    val list = surfaces.getOrPut(groupId) { CopyOnWriteArrayList() }
    list.removeAll { it.get() == null || it.get() === surface }
    list.add(WeakReference(surface))
  }

  @Synchronized
  fun unregisterSurface(groupId: String, surface: LiquidGlassSurfaceView) {
    surfaces[groupId]?.removeAll { it.get() == null || it.get() === surface }
  }

  @Synchronized
  fun registerBridge(groupId: String, bridge: LiquidGlassMorphBridgeView) {
    val list = bridges.getOrPut(groupId) { CopyOnWriteArrayList() }
    list.removeAll { it.get() == null || it.get() === bridge }
    list.add(WeakReference(bridge))
  }

  @Synchronized
  fun unregisterBridge(groupId: String, bridge: LiquidGlassMorphBridgeView) {
    bridges[groupId]?.removeAll { it.get() == null || it.get() === bridge }
  }

  @Synchronized
  fun registerWave(groupId: String, wave: LiquidGlassWaveView) {
    val list = waves.getOrPut(groupId) { CopyOnWriteArrayList() }
    list.removeAll { it.get() == null || it.get() === wave }
    list.add(WeakReference(wave))
  }

  @Synchronized
  fun unregisterWave(groupId: String, wave: LiquidGlassWaveView) {
    waves[groupId]?.removeAll { it.get() == null || it.get() === wave }
  }

  @Synchronized
  fun registerListener(groupId: String, listener: BackdropAware) {
    val list = listeners.getOrPut(groupId) { CopyOnWriteArrayList() }
    list.removeAll { it.get() == null || it.get() === listener }
    list.add(WeakReference(listener))
  }

  @Synchronized
  fun unregisterListener(groupId: String, listener: BackdropAware) {
    listeners[groupId]?.removeAll { it.get() == null || it.get() === listener }
  }

  fun notifySurfaces(groupId: String) {
    surfaces[groupId]?.forEach { it.get()?.notifyBackdropUpdated() }
    bridges[groupId]?.forEach { it.get()?.notifyBackdropUpdated() }
    waves[groupId]?.forEach { it.get()?.notifyBackdropUpdated() }
    listeners[groupId]?.forEach { it.get()?.notifyBackdropUpdated() }
  }
}

/**
 * Apple WWDC25 Liquid Glass AGSL Fragment Shader v4.4 (Ultra-Lean 120Hz Release Engine):
 * - Zero dead touch-glow / gyro branches -> minimal GPU register pressure & maximum fill rate at 120Hz!
 * - Shared downsampled GPU backdrop (0.5x pills / 0.25x cards — ZERO ghosting, ZERO chained blur!)
 * - Exact affine matrix backdrop projection (100% pixel-locked during animations & jelly bounce!)
 * - Analytic sdRoundRect SDF + smooth outward normal + crisp distortion-free center
 * - Convex optical edge refraction + subtle RGB chromatic dispersion along curved rim
 * - Vibrancy saturation boost + luminous bright colored glass tint
 * - Directional Fresnel specular rim + diagonal glass sheen + opposite inner shadow
 */
private const val LIQUID_GLASS_AGSL = """
uniform shader uBackdrop;
uniform float2 uSize;
uniform float uRadius;
uniform float uDark;
uniform float uRefract;
uniform float uChromatic;
uniform float uReflect;
uniform float uVibrancy;
uniform float uFrost;
uniform float4 uTintColor;
uniform float uEdgeFade;
uniform float uSurfaceMode;  // 0=liquid, 1=frosted, 2=hybrid, 3=clear
uniform float uCaustic;      // 0..0.45 optical rim caustic focus
uniform float uRimMirror;    // 0..0.55 surrounding color mirror on facing rim
uniform float2 uLightDir;    // normalized directional light (pointer-reactive!)

float sdRoundRect(float2 p, float2 b, float r) {
  float2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

half4 main(float2 fragCoord) {
  float2 safeSize = max(uSize, float2(2.0));
  float2 halfSize = safeSize * 0.5;
  float minDim = min(safeSize.x, safeSize.y);
  float r = clamp(uRadius, 1.0, minDim * 0.5);

  if (uEdgeFade > 0.5) {
    float2 maxC = safeSize - float2(1.0);
    float2 sc = clamp(fragCoord, float2(1.0), maxC);
    half3 eCol = uBackdrop.eval(sc).rgb;
    if (uTintColor.a > 0.001) {
      eCol = half3(mix(float3(eCol), uTintColor.rgb, clamp(uTintColor.a, 0.0, 0.90)));
    }
    float t = uEdgeFade < 1.5
      ? clamp(1.0 - (fragCoord.y / safeSize.y), 0.0, 1.0)
      : clamp(fragCoord.y / safeSize.y, 0.0, 1.0);
    float f = smoothstep(0.08, 0.96, t);
    float edgeAlpha = pow(f, 1.85);
    return half4(eCol * half(edgeAlpha), half(edgeAlpha));
  }

  float2 p = fragCoord - halfSize;
  float d = sdRoundRect(p, halfSize, r);
  float alpha = smoothstep(0.85, -0.85, d);
  if (alpha < 0.002) {
    return half4(0.0);
  }

  float distInside = max(-d, 0.0);
  float eps = 1.0;
  float gx = sdRoundRect(p + float2(eps, 0.0), halfSize, r) - sdRoundRect(p - float2(eps, 0.0), halfSize, r);
  float gy = sdRoundRect(p + float2(0.0, eps), halfSize, r) - sdRoundRect(p - float2(0.0, eps), halfSize, r);
  float2 grad = float2(gx, gy);
  float gradLen = length(grad);
  float2 n = gradLen > 0.001 ? (grad / gradLen) : float2(0.0, -1.0);

  float medialFade = smoothstep(0.35, 1.55, gradLen);
  float rimWidth = clamp(minDim * 0.38, 28.0, 72.0);
  float rimRamp = smoothstep(rimWidth, 0.0, distInside) * medialFade;
  float edgeGuard = smoothstep(0.0, 3.0, distInside) * (1.0 - 0.16 * smoothstep(10.0, 0.0, distInside));

  float modeRefract = uSurfaceMode > 2.5 ? uRefract * 1.24 : (uSurfaceMode > 0.5 && uSurfaceMode < 1.5 ? uRefract * 0.45 : uRefract);
  float modeChroma = uSurfaceMode > 2.5 ? max(uChromatic, 0.072) : uChromatic;

  // 1. Convex optical edge refraction
  float bendPx = pow(rimRamp, 1.85) * rimWidth * 0.62 * modeRefract * edgeGuard;
  float2 domeZoom = (p / max(halfSize, float2(1.0))) * (minDim * 0.032) * clamp(modeRefract, 0.0, 2.0) * (1.0 - rimRamp * 0.45);
  float2 sampleCoord = fragCoord - n * bendPx - domeZoom;

  // 2. Single-pass sample + RGB chromatic dispersion along curved rim
  float dispPx = modeChroma * rimRamp * rimRamp * rimWidth * 0.56 * modeRefract * edgeGuard;
  float2 maxCoord = safeSize - float2(1.0);
  float2 cG = clamp(sampleCoord, float2(1.0), maxCoord);
  half3 col;
  if (dispPx > 0.15) {
    float2 cR = clamp(sampleCoord - n * dispPx, float2(1.0), maxCoord);
    float2 cB = clamp(sampleCoord + n * dispPx, float2(1.0), maxCoord);
    col = half3(
      uBackdrop.eval(cR).r,
      uBackdrop.eval(cG).g,
      uBackdrop.eval(cB).b
    );
  } else {
    col = uBackdrop.eval(cG).rgb;
  }

  // 3. Surroundings Rim Mirror + Internal Rim Echo (ported from engine.ts mirror-lab)
  float mirrorGain = max(uReflect * 0.36, uRimMirror);
  if (mirrorGain > 0.001 && rimRamp > 0.05) {
    float reflBand = pow(rimRamp, 2.35) * mirrorGain * edgeGuard;
    float2 reflCoord = clamp(fragCoord + n * (distInside * 1.4 + 4.5), float2(1.0), maxCoord);
    half3 reflCol = uBackdrop.eval(reflCoord).rgb;
    float reflSat = dot(float3(reflCol), float3(0.2126, 0.7152, 0.0722));
    float3 vividRefl = clamp(mix(float3(reflSat), float3(reflCol), 1.35), 0.0, 1.0);
    col = mix(col, half3(vividRefl), half(clamp(reflBand, 0.0, 0.44)));
  }

  // 4. Vibrancy + FROSTED / HYBRID tone curve (ported from glass-surface.tsx FROSTED & HYBRID!)
  float luma = dot(float3(col), float3(0.2126, 0.7152, 0.0722));
  float3 vibrant = clamp(mix(float3(luma), float3(col), uVibrancy), 0.0, 1.0);

  if (uSurfaceMode > 0.5 && uSurfaceMode < 2.5) {
    float gammaV = uDark > 0.5 ? 0.80 : 1.40;
    float liftV = uDark > 0.5 ? (30.0 / 255.0) : (128.0 / 255.0);
    float gainV = (uDark > 0.5) ? (uSurfaceMode > 1.5 ? 0.62 : 0.83) : 0.55;
    float3 toned = pow(max(vibrant, float3(0.0001)), float3(gammaV));
    vibrant = clamp(toned * gainV + float3(liftV * (1.0 - gainV)), 0.0, 1.0);
  }
  col = half3(vibrant);

  float3 frostBase = uDark > 0.5 ? float3(0.08, 0.10, 0.14) : float3(0.95, 0.965, 0.988);
  float adaptFrost = uSurfaceMode > 2.5 ? 0.0 : clamp(uFrost, 0.0, 0.68);
  col = mix(col, half3(frostBase), half(adaptFrost));

  // 5. Chromatic vs Neutral Glass Tint
  float tintChroma = max(uTintColor.r, max(uTintColor.g, uTintColor.b)) - min(uTintColor.r, min(uTintColor.g, uTintColor.b));
  if (uTintColor.a > 0.001 && uSurfaceMode < 2.5) {
    float ta = clamp(uTintColor.a, 0.0, 1.0);
    if (tintChroma > 0.18) {
      float3 deepTint = uTintColor.rgb * (uDark > 0.5 ? 0.92 : 0.88);
      float3 tinted = mix(float3(col) * 0.65, deepTint, ta) + uTintColor.rgb * (luma * 0.08);
      col = half3(clamp(tinted, 0.0, 1.0));
    } else {
      float3 tinted = mix(float3(col), uTintColor.rgb, ta);
      col = half3(clamp(tinted, 0.0, 1.0));
    }
  }

  // 6. Directional Fresnel Specular + Hybrid Rim Boost + Optical Caustic Band
  if (modeRefract > 0.001 || mirrorGain > 0.001 || uSurfaceMode > 0.5) {
    float2 lightDir = length(uLightDir) > 0.01 ? normalize(uLightDir) : normalize(float2(-0.36, -0.93));
    float ndl = dot(n, lightDir);
    float2 uv = p / max(halfSize, float2(1.0));

    float rimOutline = smoothstep(3.2, 0.0, distInside);
    float rimBand = smoothstep(13.5, 0.0, distInside);
    float hybridBoost = (uSurfaceMode > 1.5 && uSurfaceMode < 2.5) ? 1.32 : 1.0;
    float topSpec = pow(max(ndl, 0.0), 1.6) * rimBand * hybridBoost;
    float botSpec = pow(max(-ndl, 0.0), 2.1) * rimBand * 0.42;

    float causticBand = smoothstep(22.0, 5.0, distInside) * smoothstep(0.0, 5.0, distInside) * pow(max(-ndl, 0.0), 1.4) * uCaustic;

    float domeGrad = clamp(-uv.y * 0.5 + 0.5, 0.0, 1.0);
    float innerShadow = smoothstep(8.0, 0.0, distInside) * max(-ndl, 0.0) * (tintChroma > 0.18 ? 0.20 : (uDark > 0.5 ? 0.14 : 0.035));
    col *= half(1.0 - innerShadow);

    float topDome = pow(domeGrad, 2.3) * (tintChroma > 0.18 ? 0.12 : (uDark > 0.5 ? 0.045 : 0.03));
    float evenRim = rimOutline * (tintChroma > 0.18 ? 0.40 : (uDark > 0.5 ? 0.36 : 0.26));
    float diagSheen = smoothstep(0.60, -0.55, dot(uv, lightDir)) * (tintChroma > 0.18 ? 0.08 : (uDark > 0.5 ? 0.042 : 0.025));

    float spec = evenRim
      + topSpec * (tintChroma > 0.18 ? 0.38 : (uDark > 0.5 ? 0.36 : 0.30))
      + botSpec * (tintChroma > 0.18 ? 0.16 : (uDark > 0.5 ? 0.18 : 0.12))
      + causticBand
      + topDome
      + diagSheen;
    col = clamp(col + half3(spec), half3(0.0), half3(1.0));
  }

  return half4(col * half(alpha), half(alpha));
}
"""

class LiquidGlassBackdropView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var groupId: String = "chat"
    set(value) {
      if (field == value) return
      LiquidGlassRegistry.unregisterBackdrop(field, this)
      field = value
      if (isAttachedToWindow) {
        LiquidGlassRegistry.registerBackdrop(field, this)
      }
    }

  internal var backdropNode: RenderNode? = null
  private var pillBlurNode: RenderNode? = null
  private var cardBlurNode: RenderNode? = null
  private var pillBlurEffect: RenderEffect? = null
  private var cardBlurEffect: RenderEffect? = null
  private var pillBlurVersion: Long = -1L
  private var cardBlurVersion: Long = -1L

  internal var backdropVersion: Long = 0L
  internal var lastBackdropDrawMs: Long = 0L
  internal var isRecording = false
  private var lastNotifyMs = 0L
  private var notifyScheduled = false
  private var highRefreshApplied = false
  private val visRect = Rect()

  private val notifyRunnable = Runnable {
    notifyScheduled = false
    lastNotifyMs = SystemClock.uptimeMillis()
    LiquidGlassRegistry.notifySurfaces(groupId)
  }

  init {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      backdropNode = RenderNode("LiquidGlassBackdrop")
      pillBlurNode = RenderNode("LiquidGlassPillBlurHalf")
      cardBlurNode = RenderNode("LiquidGlassCardBlurQuarter")
    }
    setWillNotDraw(false)
  }

  private fun findActivity(): Activity? {
    appContext.currentActivity?.let { return it }
    var ctx: Context? = context
    while (ctx is ContextWrapper) {
      if (ctx is Activity) return ctx
      ctx = ctx.baseContext
    }
    return null
  }

  /**
   * Request the display's highest native refresh rate (e.g. 120Hz on HyperOS / LTPO OLED panels)
   * at the current physical resolution so Android never downclocks the chat window to 60Hz.
   */
  private fun requestHighRefreshRate() {
    if (highRefreshApplied || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
    try {
      val activity = findActivity() ?: return
      val window = activity.window ?: return
      val disp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        activity.display
      } else {
        @Suppress("DEPRECATION")
        activity.windowManager.defaultDisplay
      } ?: return
      val cur = disp.mode
      val best = disp.supportedModes
        .filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
        .maxByOrNull { it.refreshRate }
      if (best != null && best.refreshRate > cur.refreshRate + 1f) {
        val lp = window.attributes
        if (lp.preferredDisplayModeId != best.modeId) {
          lp.preferredDisplayModeId = best.modeId
          window.attributes = lp
        }
      }
      highRefreshApplied = true
    } catch (_: Throwable) {
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    if (changed) {
      invalidate()
      LiquidGlassRegistry.notifySurfaces(groupId)
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    requestHighRefreshRate()
    LiquidGlassRegistry.registerBackdrop(groupId, this)
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(notifyRunnable)
    notifyScheduled = false
    LiquidGlassRegistry.unregisterBackdrop(groupId, this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      backdropNode?.discardDisplayList()
      pillBlurNode?.discardDisplayList()
      cardBlurNode?.discardDisplayList()
    }
    super.onDetachedFromWindow()
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  internal fun getOrUpdatePillBlurNode(): RenderNode? {
    val bg = backdropNode ?: return null
    val node = pillBlurNode ?: return null
    if (!bg.hasDisplayList() || width <= 2 || height <= 2) return null
    if (pillBlurVersion == backdropVersion && node.hasDisplayList()) return node
    val hw = (width / 2).coerceAtLeast(2)
    val hh = (height / 2).coerceAtLeast(2)
    node.setPosition(0, 0, hw, hh)
    node.setClipToBounds(true)
    val rec = node.beginRecording(hw, hh)
    try {
      rec.scale(0.5f, 0.5f)
      rec.drawRenderNode(bg)
    } finally {
      node.endRecording()
    }
    if (pillBlurEffect == null) {
      val bPx = 2.4f * resources.displayMetrics.density
      pillBlurEffect = RenderEffect.createBlurEffect(bPx, bPx, Shader.TileMode.CLAMP)
      node.setRenderEffect(pillBlurEffect)
    }
    pillBlurVersion = backdropVersion
    return node
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  internal fun getOrUpdateCardBlurNode(): RenderNode? {
    val bg = backdropNode ?: return null
    val node = cardBlurNode ?: return null
    if (!bg.hasDisplayList() || width <= 4 || height <= 4) return null
    if (cardBlurVersion == backdropVersion && node.hasDisplayList()) return node
    val qw = (width / 4).coerceAtLeast(2)
    val qh = (height / 4).coerceAtLeast(2)
    node.setPosition(0, 0, qw, qh)
    node.setClipToBounds(true)
    val rec = node.beginRecording(qw, qh)
    try {
      rec.scale(0.25f, 0.25f)
      rec.drawRenderNode(bg)
    } finally {
      node.endRecording()
    }
    if (cardBlurEffect == null) {
      val bPx = 6.0f * resources.displayMetrics.density
      cardBlurEffect = RenderEffect.createBlurEffect(bPx, bPx, Shader.TileMode.CLAMP)
      node.setRenderEffect(cardBlurEffect)
    }
    cardBlurVersion = backdropVersion
    return node
  }

  override fun dispatchDraw(canvas: Canvas) {
    val node = backdropNode
    val isVisibleOnScreen = visibility == VISIBLE && alpha > 0.01f && getGlobalVisibleRect(visRect)
    val shouldRecord = isVisibleOnScreen || (node != null && !node.hasDisplayList())
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && node != null && canvas.isHardwareAccelerated && !isRecording && width > 0 && height > 0 && shouldRecord) {
      isRecording = true
      var recorded = false
      try {
        node.setPosition(0, 0, width, height)
        val rec = node.beginRecording(width, height)
        try {
          // Record the actual view background (#000000 / #FFFFFF / #1C1C1E) so empty areas are NEVER transparent!
          background?.draw(rec)
          super.dispatchDraw(rec)
        } finally {
          node.endRecording()
        }
        canvas.drawRenderNode(node)
        backdropVersion++
        recorded = true
      } catch (_: Throwable) {
        super.dispatchDraw(canvas)
      } finally {
        isRecording = false
      }
      if (recorded) {
        val now = SystemClock.uptimeMillis()
        lastBackdropDrawMs = now
        val minIntervalMs = if (groupId == "mail_reader") 24L else 16L
        val elapsed = now - lastNotifyMs
        if (elapsed >= minIntervalMs) {
          lastNotifyMs = now
          LiquidGlassRegistry.notifySurfaces(groupId)
        } else if (!notifyScheduled) {
          notifyScheduled = true
          postDelayed(notifyRunnable, minIntervalMs - elapsed)
        }
      }
    } else {
      super.dispatchDraw(canvas)
    }
  }
}

class LiquidGlassSurfaceView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override fun dispatchTouchEvent(ev: MotionEvent?): Boolean = false
  override fun onInterceptTouchEvent(ev: MotionEvent?): Boolean = false
  override fun onTouchEvent(event: MotionEvent?): Boolean = false

  private val onContrastChange by EventDispatcher()

  var groupId: String = "chat"
    set(value) {
      if (field == value) return
      LiquidGlassRegistry.unregisterSurface(field, this)
      field = value
      effectDirty = true
      lastBackdropVersion = -1L
      if (isAttachedToWindow) {
        LiquidGlassRegistry.registerSurface(field, this)
        invalidate()
      }
    }

  var isDark: Boolean = true
    set(value) {
      if (field != value) {
        field = value
        reportedLightBackdrop = !value
        lastLumaBgVersion = -1L
        effectDirty = true
        invalidate()
      }
    }

  var cornerRadiusDp: Float = 24f
    set(value) {
      if (field != value) {
        field = value
        effectDirty = true
        invalidateOutline()
        invalidate()
      }
    }

  var blurRadiusDp: Float = 6.0f
    set(value) {
      val clamped = value.coerceIn(0f, 32f)
      if (field != clamped) {
        field = clamped
        lastBackdropVersion = -1L
        invalidate()
      }
    }

  var refractionStrength: Float = 0.98f
    set(value) {
      val c = value.coerceIn(0f, 2.2f)
      if (field != c) { field = c; effectDirty = true; invalidate() }
    }

  var chromaticStrength: Float = 0.044f
    set(value) {
      val c = value.coerceIn(0f, 0.14f)
      if (field != c) { field = c; effectDirty = true; invalidate() }
    }

  var edgeReflectionStrength: Float = 0.06f
    set(value) {
      val c = value.coerceIn(0f, 1.0f)
      if (field != c) { field = c; effectDirty = true; invalidate() }
    }

  var vibrancy: Float = 1.26f
    set(value) {
      val c = value.coerceIn(0.8f, 2.0f)
      if (field != c) { field = c; effectDirty = true; invalidate() }
    }

  var frostStrength: Float = 0.14f
    set(value) {
      val c = value.coerceIn(0f, 0.7f)
      if (field != c) { field = c; effectDirty = true; invalidate() }
    }

  var tintColorHex: String = ""
    set(value) {
      if (field != value) {
        field = value
        parseTint(value)
        effectDirty = true
        invalidate()
      }
    }

  private var parsedTintAlpha: Float = 0f

  var tintAlpha: Float = 0f
    set(value) {
      val c = value.coerceIn(0f, 1.0f)
      if (field != c) { field = c; effectDirty = true; invalidate() }
    }

  var surfaceMode: Float = 0f
    set(value) { val cl = value.coerceIn(0f, 3f); if (field != cl) { field = cl; effectDirty = true; invalidate() } }

  var causticStrength: Float = 0.08f
    set(value) { val cl = value.coerceIn(0f, 0.45f); if (field != cl) { field = cl; effectDirty = true; invalidate() } }

  var rimMirrorStrength: Float = 0.14f
    set(value) { val cl = value.coerceIn(0f, 0.55f); if (field != cl) { field = cl; effectDirty = true; invalidate() } }

  var lightDirX: Float = -0.36f
    set(value) { val cl = value.coerceIn(-1f, 1f); if (field != cl) { field = cl; effectDirty = true; invalidate() } }

  var lightDirY: Float = -0.93f
    set(value) { val cl = value.coerceIn(-1f, 1f); if (field != cl) { field = cl; effectDirty = true; invalidate() } }

  var edgeFade: Float = 0f
    set(value) {
      val c = value.coerceIn(0f, 2f)
      if (field != c) { field = c; effectDirty = true; invalidate() }
    }

  var interactive: Boolean = false

  var liveTrack: Boolean = false
    set(value) {
      if (field == value) return
      field = value
      updatePreDrawHook()
    }

  var adaptiveContrast: Boolean = false
    set(value) {
      if (field == value) return
      field = value
      lastLumaBgVersion = -1L
      if (value && isAttachedToWindow) {
        scheduleLumaSample()
      }
    }

  var sampleInsetLeftDp: Float = 0f
    set(value) {
      if (field == value) return
      field = value
      lastLumaBgVersion = -1L
      if (adaptiveContrast && isAttachedToWindow) scheduleLumaSample()
    }

  var sampleInsetRightDp: Float = 0f
    set(value) {
      if (field == value) return
      field = value
      lastLumaBgVersion = -1L
      if (adaptiveContrast && isAttachedToWindow) scheduleLumaSample()
    }

  private var tintR = 0f
  private var tintG = 0f
  private var tintB = 0f

  private var runtimeShader: RuntimeShader? = null
  private var effectNode: RenderNode? = null
  private var hasEffectAttached = false
  private var lastEffectW = -1
  private var lastEffectH = -1
  private var lastBackdropVersion: Long = -1L
  private var lastW: Int = -1
  private var lastH: Int = -1
  private var effectDirty: Boolean = true

  // Reusable zero-alloc affine matrices for exact scaled/translated backdrop projection
  private val mSurf = Matrix()
  private val mSurfInv = Matrix()
  private val mBg = Matrix()
  private val mBgToSurf = Matrix()
  private val mCheck = Matrix()
  private val surfVals = FloatArray(9)
  private val lastSurfVals = FloatArray(9) { Float.NaN }
  private val checkVals = FloatArray(9)

  // Scroll-safe background-thread async PixelCopy adaptive luminance (ZERO fling frame drops!)
  private var sampleBitmap: Bitmap? = null
  private val samplePixels = IntArray(48) // 12 x 4
  private val sampleLumas = FloatArray(48)
  private val sampleLoc = IntArray(2)
  private val sampleRect = Rect()
  private var isSamplingLuma = false
  private var lastLumaMs = 0L
  private var lastLumaBgVersion = -1L
  private var reportedLightBackdrop = false
  private var lumaRunnablePending = false
  private val lumaSampleRunnable = Runnable {
    lumaRunnablePending = false
    runAsyncLumaSample()
  }
  private val lumaSettleRunnable = Runnable {
    runAsyncLumaSample()
  }

  private var preDrawAttached = false
  private val mCheckBg = Matrix()
  private val mCheckInv = Matrix()
  private val preDrawListener = ViewTreeObserver.OnPreDrawListener {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && isAttachedToWindow && visibility == VISIBLE && width > 1 && height > 1) {
      val bg = LiquidGlassRegistry.getBackdrop(groupId)
      mCheck.reset()
      transformMatrixToGlobal(mCheck)
      var moved = false
      if (bg != null && mCheck.invert(mCheckInv)) {
        mCheckBg.reset()
        bg.transformMatrixToGlobal(mCheckBg)
        mCheckInv.preConcat(mCheckBg)
        mCheckInv.getValues(checkVals)
      } else {
        mCheck.getValues(checkVals)
      }
      for (i in 0 until 9) {
        val diff = abs(checkVals[i] - lastSurfVals[i])
        if (diff.isNaN() || diff > 0.0008f) {
          moved = true
          break
        }
      }
      if (moved) {
        invalidate()
        if (adaptiveContrast) scheduleLumaSample()
      }
    }
    true
  }

  private var pendingInvalidation = false
  private var isDrawingGlass = false

  private val fallbackPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val fallbackBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
  }
  private val fallbackRect = RectF()

  init {
    setWillNotDraw(false)
    clipToOutline = true
    outlineProvider = object : ViewOutlineProvider() {
      override fun getOutline(view: View, outline: Outline) {
        val w = view.width
        val h = view.height
        if (w <= 0 || h <= 0) return
        val rPx = min(cornerRadiusDp * resources.displayMetrics.density, min(w, h) * 0.5f)
        outline.setRoundRect(0, 0, w, h, rPx)
      }
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      try {
        runtimeShader = RuntimeShader(LIQUID_GLASS_AGSL)
        effectNode = RenderNode("LiquidGlassSurface")
      } catch (_: Throwable) {
        runtimeShader = null
        effectNode = null
      }
    }
  }

  private fun findWindow(): Window? {
    appContext.currentActivity?.window?.let { return it }
    var ctx: Context? = context
    while (ctx is ContextWrapper) {
      if (ctx is Activity) return ctx.window
      ctx = ctx.baseContext
    }
    return null
  }

  private fun scheduleLumaSample() {
    if (!adaptiveContrast || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (!isAttachedToWindow || visibility != VISIBLE) return
    // Always refresh settle timer so we get one crisp sample 160ms after scrolling stops
    removeCallbacks(lumaSettleRunnable)
    postDelayed(lumaSettleRunnable, 160L)

    if (isSamplingLuma || lumaRunnablePending) return
    val now = SystemClock.uptimeMillis()
    val backdrop = LiquidGlassRegistry.getBackdrop(groupId)
    val activelyScrolling = backdrop != null && (now - backdrop.lastBackdropDrawMs) < 40L
    // Keep PixelCopy gentle (~3Hz) during fast flings to avoid SurfaceFlinger GPU fence stalls
    val minInterval = if (activelyScrolling) 340L else 180L
    val elapsed = now - lastLumaMs
    val delay = if (elapsed >= minInterval) 24L else (minInterval - elapsed)
    lumaRunnablePending = true
    postDelayed(lumaSampleRunnable, delay)
  }

  private fun runAsyncLumaSample() {
    if (!adaptiveContrast || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (!isAttachedToWindow || visibility != VISIBLE || width < 12 || height < 12 || isSamplingLuma) return
    val backdrop = LiquidGlassRegistry.getBackdrop(groupId)
    val bgVer = backdrop?.backdropVersion ?: 0L
    if (bgVer == lastLumaBgVersion) return

    val window = findWindow() ?: return
    val decor = window.decorView
    if (decor.width <= 4 || decor.height <= 4) return

    getLocationInWindow(sampleLoc)
    val l = sampleLoc[0].coerceIn(0, decor.width - 1)
    val t = sampleLoc[1].coerceIn(0, decor.height - 1)
    val r = (sampleLoc[0] + width).coerceIn(0, decor.width)
    val b = (sampleLoc[1] + height).coerceIn(0, decor.height)
    val w = r - l
    val h = b - t
    if (w < 10 || h < 10) return

    val dens = resources.displayMetrics.density
    val insetL = (sampleInsetLeftDp * dens).toInt().coerceAtLeast(0)
    val insetR = (sampleInsetRightDp * dens).toInt().coerceAtLeast(0)
    val padX = (w * 0.10f).toInt().coerceAtMost(10)
    val padY = (h * 0.20f).toInt().coerceAtMost(12)
    val sx0 = (l + maxOf(padX, insetL)).coerceAtMost(r - 4)
    val sx1 = (r - maxOf(padX, insetR)).coerceAtLeast(sx0 + 4)
    sampleRect.set(sx0, t + padY, sx1, b - padY)
    if (sampleRect.width() < 4 || sampleRect.height() < 4) return

    val bmp = sampleBitmap ?: Bitmap.createBitmap(12, 4, Bitmap.Config.ARGB_8888).also {
      sampleBitmap = it
    }

    isSamplingLuma = true
    lastLumaMs = SystemClock.uptimeMillis()
    lastLumaBgVersion = bgVer
    val darkSnapshot = isDark

    try {
      PixelCopy.request(
        window,
        sampleRect,
        bmp,
        { result ->
          try {
            if (result == PixelCopy.SUCCESS) {
              bmp.getPixels(samplePixels, 0, 12, 0, 0, 12, 4)
              for (i in 0 until 48) {
                val c = samplePixels[i]
                val pr = ((c shr 16) and 0xFF) / 255f
                val pg = ((c shr 8) and 0xFF) / 255f
                val pb = (c and 0xFF) / 255f
                sampleLumas[i] = 0.2126f * pr + 0.7152f * pg + 0.0722f * pb
              }
              Arrays.sort(sampleLumas)
              // Trim bottom 21% (dark text strokes) & top 29% (white text/specular) for pure backdrop luma!
              var sum = 0f
              for (i in 10 until 34) {
                sum += sampleLumas[i]
              }
              val avgLuma = sum / 24f

              // Calibrated hysteresis: dark wallpaper/bubbles/green #1DAB61 (~0.44) stay WHITE text;
              // bright white/pastel photos (~0.70+) smoothly switch to DARK #0B141A text!
              val nextLight = if (reportedLightBackdrop) {
                if (darkSnapshot) avgLuma > 0.34f else avgLuma > 0.36f
              } else {
                if (darkSnapshot) avgLuma > 0.42f else avgLuma > 0.44f
              }

              if (nextLight != reportedLightBackdrop) {
                reportedLightBackdrop = nextLight
                LiquidGlassRegistry.mainHandler.post {
                  if (isAttachedToWindow) {
                    onContrastChange(mapOf("isLight" to nextLight, "luma" to avgLuma))
                  }
                }
              }
            }
          } catch (_: Throwable) {
          } finally {
            isSamplingLuma = false
          }
        },
        LiquidGlassRegistry.lumaHandler
      )
    } catch (_: Throwable) {
      isSamplingLuma = false
    }
  }

  private fun updatePreDrawHook() {
    if (liveTrack && isAttachedToWindow) {
      if (!preDrawAttached && viewTreeObserver.isAlive) {
        viewTreeObserver.addOnPreDrawListener(preDrawListener)
        preDrawAttached = true
      }
    } else if (preDrawAttached) {
      if (viewTreeObserver.isAlive) {
        viewTreeObserver.removeOnPreDrawListener(preDrawListener)
      }
      preDrawAttached = false
    }
  }

  private fun parseTint(raw: String) {
    val s = raw.trim()
    if (s.isBlank() || s.equals("transparent", ignoreCase = true)) {
      tintR = 0f; tintG = 0f; tintB = 0f; parsedTintAlpha = 0f
      return
    }
    if (s.startsWith("rgb", ignoreCase = true)) {
      val inner = s.substringAfter('(', "").substringBefore(')', "")
      val parts = inner.split(',')
      if (parts.size >= 3) {
        val r = parts[0].trim().toFloatOrNull() ?: 0f
        val g = parts[1].trim().toFloatOrNull() ?: 0f
        val b = parts[2].trim().toFloatOrNull() ?: 0f
        val a = if (parts.size >= 4) (parts[3].trim().toFloatOrNull() ?: 1f) else 1f
        tintR = (r / 255f).coerceIn(0f, 1f)
        tintG = (g / 255f).coerceIn(0f, 1f)
        tintB = (b / 255f).coerceIn(0f, 1f)
        parsedTintAlpha = a.coerceIn(0f, 1f)
        return
      }
    }
    try {
      val c = Color.parseColor(s)
      tintR = Color.red(c) / 255f
      tintG = Color.green(c) / 255f
      tintB = Color.blue(c) / 255f
      parsedTintAlpha = Color.alpha(c) / 255f
    } catch (_: Throwable) {
      tintR = 0f; tintG = 0f; tintB = 0f; parsedTintAlpha = 0f
    }
  }

  fun notifyBackdropUpdated() {
    if (!isAttachedToWindow || visibility != VISIBLE || pendingInvalidation) return
    pendingInvalidation = true
    postInvalidateOnAnimation()
    if (adaptiveContrast) {
      scheduleLumaSample()
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    effectDirty = true
    lastBackdropVersion = -1L
    lastLumaBgVersion = -1L
    reportedLightBackdrop = !isDark
    lastSurfVals.fill(Float.NaN)
    LiquidGlassRegistry.registerSurface(groupId, this)
    updatePreDrawHook()
    invalidate()
    if (adaptiveContrast) {
      scheduleLumaSample()
    }
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(lumaSampleRunnable)
    removeCallbacks(lumaSettleRunnable)
    lumaRunnablePending = false
    if (preDrawAttached && viewTreeObserver.isAlive) {
      viewTreeObserver.removeOnPreDrawListener(preDrawListener)
    }
    preDrawAttached = false
    LiquidGlassRegistry.unregisterSurface(groupId, this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      effectNode?.discardDisplayList()
    }
    super.onDetachedFromWindow()
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun drawNativeLiquidGlass(canvas: Canvas, backdropView: LiquidGlassBackdropView) {
    val shader = runtimeShader ?: return
    val node = effectNode ?: return

    val isCardTier = blurRadiusDp > 9.0f
    val isClearTier = blurRadiusDp < 0.5f
    val srcNode: RenderNode? = when {
      isClearTier -> backdropView.backdropNode
      isCardTier -> backdropView.getOrUpdateCardBlurNode()
      else -> backdropView.getOrUpdatePillBlurNode()
    }
    val scaleUp = when {
      isClearTier -> 1.0f
      isCardTier -> 4.0f
      else -> 2.0f
    }

    if (srcNode == null || !srcNode.hasDisplayList() || width <= 1 || height <= 1) {
      drawFallbackGlass(canvas)
      return
    }

    mSurf.reset()
    transformMatrixToGlobal(mSurf)
    if (!mSurf.invert(mSurfInv)) {
      return
    }
    mBg.reset()
    backdropView.transformMatrixToGlobal(mBg)
    mBgToSurf.set(mSurfInv)
    mBgToSurf.preConcat(mBg)

    mBgToSurf.getValues(surfVals)
    var matrixChanged = width != lastW || height != lastH
    if (!matrixChanged) {
      for (i in 0 until 9) {
        if (abs(surfVals[i] - lastSurfVals[i]) > 0.0008f) {
          matrixChanged = true
          break
        }
      }
    }

    val bgVer = backdropView.backdropVersion
    val backdropChanged = bgVer != lastBackdropVersion
    val sizeChanged = width != lastEffectW || height != lastEffectH

    if (!matrixChanged && !backdropChanged && !effectDirty && hasEffectAttached && node.hasDisplayList()) {
      canvas.drawRenderNode(node)
      return
    }

    if (matrixChanged || backdropChanged || !node.hasDisplayList()) {
      node.setPosition(0, 0, width, height)
      node.setClipToBounds(true)
      val rec = node.beginRecording(width, height)
      try {
        rec.clipRect(0, 0, width, height)
        rec.drawColor(if (isDark) Color.BLACK else Color.WHITE)
        rec.concat(mBgToSurf)
        rec.scale(scaleUp, scaleUp)
        rec.drawRenderNode(srcNode)
      } finally {
        node.endRecording()
      }
      lastW = width
      lastH = height
      System.arraycopy(surfVals, 0, lastSurfVals, 0, 9)
      lastBackdropVersion = bgVer
    }

    if (!hasEffectAttached || effectDirty || sizeChanged) {
      val density = resources.displayMetrics.density
      val rPx = min(cornerRadiusDp * density, min(width, height) * 0.5f)
      shader.setFloatUniform("uSize", width.toFloat(), height.toFloat())
      shader.setFloatUniform("uRadius", rPx)
      shader.setFloatUniform("uDark", if (isDark) 1f else 0f)
      shader.setFloatUniform("uRefract", refractionStrength)
      shader.setFloatUniform("uChromatic", chromaticStrength)
      shader.setFloatUniform("uReflect", edgeReflectionStrength)
      shader.setFloatUniform("uVibrancy", vibrancy)
      shader.setFloatUniform("uFrost", frostStrength)
      val effAlpha = if (tintAlpha > 0.001f) tintAlpha else parsedTintAlpha
      shader.setFloatUniform("uTintColor", tintR, tintG, tintB, effAlpha)
      shader.setFloatUniform("uEdgeFade", edgeFade)
      shader.setFloatUniform("uSurfaceMode", surfaceMode)
      shader.setFloatUniform("uCaustic", causticStrength)
      shader.setFloatUniform("uRimMirror", rimMirrorStrength)
      shader.setFloatUniform("uLightDir", lightDirX, lightDirY)

      node.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "uBackdrop"))
      hasEffectAttached = true
      lastEffectW = width
      lastEffectH = height
      effectDirty = false
    }

    canvas.drawRenderNode(node)
  }

  private fun drawFallbackGlass(canvas: Canvas) {
    if (edgeFade > 0.5f) return
    val density = resources.displayMetrics.density
    val rPx = min(cornerRadiusDp * density, min(width, height) * 0.5f)
    fallbackRect.set(0f, 0f, width.toFloat(), height.toFloat())
    fallbackPaint.color = if (tintAlpha > 0.05f) {
      Color.argb(
        (tintAlpha * 235f).toInt().coerceIn(50, 240),
        (tintR * 255f).toInt(),
        (tintG * 255f).toInt(),
        (tintB * 255f).toInt()
      )
    } else if (isDark) {
      Color.argb(176, 18, 22, 30)
    } else {
      Color.argb(210, 255, 255, 255)
    }
    canvas.drawRoundRect(fallbackRect, rPx, rPx, fallbackPaint)

    fallbackBorderPaint.strokeWidth = 0.9f * density
    fallbackBorderPaint.color = if (isDark) Color.argb(56, 255, 255, 255) else Color.argb(220, 255, 255, 255)
    canvas.drawRoundRect(fallbackRect, rPx, rPx, fallbackBorderPaint)
  }

  private fun isDescendantOf(ancestor: View): Boolean {
    var p = parent
    while (p is View) {
      if (p === ancestor) return true
      p = p.parent
    }
    return false
  }

  override fun dispatchDraw(canvas: Canvas) {
    pendingInvalidation = false
    if (!isDrawingGlass && width > 1 && height > 1) {
      isDrawingGlass = true
      try {
        val backdrop = LiquidGlassRegistry.getBackdrop(groupId)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backdrop != null && !backdrop.isRecording && !isDescendantOf(backdrop) && canvas.isHardwareAccelerated && runtimeShader != null && effectNode != null) {
          try {
            drawNativeLiquidGlass(canvas, backdrop)
          } catch (_: Throwable) {
            drawFallbackGlass(canvas)
          }
        } else {
          drawFallbackGlass(canvas)
        }
      } finally {
        isDrawingGlass = false
      }
    }
    super.dispatchDraw(canvas)
  }
}

class LiquidGlassBackdropModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LiquidGlassBackdrop")

    AsyncFunction("getPdfPageCount") { uriStr: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction 0
      PdfRenderHelper.getPageCount(ctx, uriStr)
    }

    AsyncFunction("renderPdfPage") { uriStr: String, pageIndex: Int, targetWidth: Int ->
      val ctx = appContext.reactContext ?: return@AsyncFunction null
      PdfRenderHelper.renderPage(ctx, uriStr, pageIndex, targetWidth)
    }

    Function("openMediaInDefaultViewer") { uriStr: String, mimeType: String ->
      val ctx = appContext.reactContext ?: return@Function false
      MediaViewerHelper.openInDefaultViewer(ctx, uriStr, mimeType)
    }

    Function("canInstallPackages") {
      val ctx = appContext.reactContext ?: return@Function false
      AppUpdaterHelper.canInstallPackages(ctx)
    }

    Function("openInstallPermissionSettings") {
      val ctx = appContext.reactContext ?: return@Function false
      AppUpdaterHelper.openInstallPermissionSettings(ctx)
    }

    Function("showUpdateHyperIsland") { version: String, percent: Int, statusText: String ->
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.showUpdateIsland(ctx, version, percent, statusText)
    }

    Function("dismissUpdateHyperIsland") {
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.dismissUpdateIsland(ctx)
    }

    Function("showOtpHyperIsland") { sender: String, otpCode: String, expiresAtMs: Double ->
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.showOtpIsland(ctx, sender, otpCode, expiresAtMs.toLong())
    }

    Function("dismissOtpHyperIsland") {
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.dismissOtpIsland(ctx)
    }

    Function("setAppIconStyle") { styleId: String ->
      val ctx = appContext.reactContext ?: return@Function false
      val ok = AppIconHelper.setAppIcon(ctx, styleId)
      if (ok) AppIconHelper.syncTaskDescription(appContext.currentActivity, styleId)
      ok
    }

    Function("getAppIconStyle") {
      val ctx = appContext.reactContext ?: return@Function "m3"
      AppIconHelper.getActiveAppIcon(ctx)
    }

    Function("applyPendingAppIconStyle") {
      val ctx = appContext.reactContext ?: return@Function false
      AppIconHelper.applyPendingAppIcon(ctx)
    }

    Function("showUndoSendHyperIsland") { recipient: String, remainingSec: Int, totalSec: Int ->
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.showUndoSendIsland(ctx, recipient, remainingSec, totalSec)
    }

    Function("dismissUndoSendHyperIsland") {
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.dismissUndoSendIsland(ctx)
    }

    Function("showTransferHyperIsland") { fileName: String, percent: Int, isUpload: Boolean ->
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.showTransferIsland(ctx, fileName, percent, isUpload)
    }

    Function("dismissTransferHyperIsland") {
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.dismissTransferIsland(ctx)
    }

    Function("showSyncHyperIsland") { folderName: String, percent: Int ->
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.showSyncIsland(ctx, folderName, percent)
    }

    Function("dismissSyncHyperIsland") {
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.dismissSyncIsland(ctx)
    }

    Function("getLiveUpdateDiagnostics") {
      val ctx = appContext.reactContext ?: return@Function mapOf(
        "sdkInt" to Build.VERSION.SDK_INT,
        "notificationsEnabled" to false,
        "canPostPromoted" to false,
        "hasPromotableCharacteristics" to false
      )
      HyperIslandHelper.getLiveUpdateDiagnostics(ctx)
    }

    Function("openLiveUpdateSettings") {
      val ctx = appContext.reactContext ?: return@Function false
      HyperIslandHelper.openLiveUpdateSettings(ctx)
    }

    AsyncFunction("installApk") { uriStr: String ->
      val ctx = appContext.reactContext
        ?: return@AsyncFunction mapOf("ok" to false, "status" to "no_context", "error" to "Context unavailable")
      AppUpdaterHelper.installApk(ctx, uriStr)
    }

    AsyncFunction("listDevicePhotos") { limit: Int ->
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any>>()
      DeviceMediaHelper.listDevicePhotos(ctx, limit)
    }

    AsyncFunction("listDeviceDocuments") { limit: Int ->
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any>>()
      DeviceMediaHelper.listDeviceDocuments(ctx, limit)
    }

    View(LiquidGlassBackdropView::class) {
      Prop("groupId") { view: LiquidGlassBackdropView, groupId: String ->
        view.groupId = groupId
      }
    }
  }
}

class LiquidGlassSurfaceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LiquidGlassSurface")
    Constant("isSupported") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    }
    Constant("engineVersion") {
      7
    }
    View(LiquidGlassSurfaceView::class) {
      Events("onContrastChange")
      Prop("groupId") { view: LiquidGlassSurfaceView, groupId: String -> view.groupId = groupId }
      Prop("isDark") { view: LiquidGlassSurfaceView, v: Boolean -> view.isDark = v }
      Prop("cornerRadius") { view: LiquidGlassSurfaceView, v: Float -> view.cornerRadiusDp = v }
      Prop("blurRadius") { view: LiquidGlassSurfaceView, v: Float -> view.blurRadiusDp = v }
      Prop("refraction") { view: LiquidGlassSurfaceView, v: Float -> view.refractionStrength = v }
      Prop("chromatic") { view: LiquidGlassSurfaceView, v: Float -> view.chromaticStrength = v }
      Prop("edgeReflection") { view: LiquidGlassSurfaceView, v: Float -> view.edgeReflectionStrength = v }
      Prop("vibrancy") { view: LiquidGlassSurfaceView, v: Float -> view.vibrancy = v }
      Prop("frost") { view: LiquidGlassSurfaceView, v: Float -> view.frostStrength = v }
      Prop("tintColor") { view: LiquidGlassSurfaceView, v: String -> view.tintColorHex = v }
      Prop("tintAlpha") { view: LiquidGlassSurfaceView, v: Float -> view.tintAlpha = v }
      Prop("edgeFade") { view: LiquidGlassSurfaceView, v: Float -> view.edgeFade = v }
      Prop("surfaceMode") { view: LiquidGlassSurfaceView, v: Float -> view.surfaceMode = v }
      Prop("causticStrength") { view: LiquidGlassSurfaceView, v: Float -> view.causticStrength = v }
      Prop("rimMirrorStrength") { view: LiquidGlassSurfaceView, v: Float -> view.rimMirrorStrength = v }
      Prop("lightDirX") { view: LiquidGlassSurfaceView, v: Float -> view.lightDirX = v }
      Prop("lightDirY") { view: LiquidGlassSurfaceView, v: Float -> view.lightDirY = v }
      Prop("interactive") { view: LiquidGlassSurfaceView, v: Boolean -> view.interactive = v }
      Prop("liveTrack") { view: LiquidGlassSurfaceView, v: Boolean -> view.liveTrack = v }
      Prop("adaptiveContrast") { view: LiquidGlassSurfaceView, v: Boolean -> view.adaptiveContrast = v }
      Prop("sampleInsetLeft") { view: LiquidGlassSurfaceView, v: Float -> view.sampleInsetLeftDp = v }
      Prop("sampleInsetRight") { view: LiquidGlassSurfaceView, v: Float -> view.sampleInsetRightDp = v }
      // No-op backward-compatible props (glow completely removed)
      Prop("touchX") { _: LiquidGlassSurfaceView, _: Float -> }
      Prop("touchY") { _: LiquidGlassSurfaceView, _: Float -> }
      Prop("touchActive") { _: LiquidGlassSurfaceView, _: Boolean -> }
    }
  }
}

/**
 * iOS 27 Pure Liquid Glass Metaball Bridge AGSL Fragment Shader (120Hz):
 * - Single-pass analytic SDF union of Pill A + Detaching Circle/Pill B using Cubic Smooth-Min (`sminCubic`).
 * - As `uProgress` moves 0 -> 1, a genuine liquid meniscus neck stretches between Shape A & Shape B,
 *   seamlessly transitioning from crystal glass (A) into translucent tinted glass (B, e.g. Apple Red)
 *   right through the liquid neck, then pinching cleanly with surface tension!
 * - Analytic finite-difference normals on the merged metaball field wrap optical refraction,
 *   RGB chromatic dispersion, 360-deg Fresnel specular rim, AND high-floating elevation shadows
 *   continuously around the entire liquid bridge!
 */
private const val LIQUID_GLASS_BRIDGE_AGSL = """
uniform shader uBackdrop;
uniform float2 uSize;
uniform float4 uRectA;      // centerX, centerY, halfW, halfH (in px)
uniform float uRadiusA;
uniform float4 uRectB;      // centerX, centerY, halfW, halfH (in px)
uniform float uRadiusB;
uniform float uSmoothK;     // liquid metaball neck radius in px
uniform float uDark;
uniform float4 uTintA;      // r, g, b, alpha
uniform float4 uTintB;      // r, g, b, alpha
uniform float uRefract;
uniform float uFrost;

float sdRoundRect(float2 p, float2 b, float r) {
  float2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// Surface-tension quadratic liquid metaball smooth-min (pronounced glistening meniscus neck!)
float2 sminCubic(float a, float b, float k) {
  if (k <= 0.001) {
    return (a < b) ? float2(a, 0.0) : float2(b, 1.0);
  }
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  float d = mix(b, a, h) - k * h * (1.0 - h);
  return float2(d, 1.0 - h);
}

float2 evalField(float2 pos) {
  float dA = sdRoundRect(pos - uRectA.xy, uRectA.zw, uRadiusA);
  float dB = sdRoundRect(pos - uRectB.xy, uRectB.zw, uRadiusB);
  return sminCubic(dA, dB, uSmoothK);
}

half4 main(float2 fragCoord) {
  float2 safeSize = max(uSize, float2(2.0));
  float2 maxCoord = safeSize - float2(1.0);

  float2 res = evalField(fragCoord);
  float d = res.x;
  float h = clamp(res.y, 0.0, 1.0);

  // High-floating iOS 27 elevated drop shadow + soft tinted ambient glow directly under merged metaball!
  float2 shadowPos = fragCoord - float2(0.0, 10.0);
  float2 shRes = evalField(shadowPos);
  float shD = shRes.x;
  float shH = clamp(shRes.y, 0.0, 1.0);

  float outerShadow = smoothstep(26.0, -4.0, shD);
  float shadowAlpha = outerShadow * outerShadow * (uDark > 0.5 ? 0.52 : 0.13);
  float3 shadowRgb = mix(
    float3(0.0, 0.0, 0.0),
    uTintB.rgb * (uDark > 0.5 ? 0.45 : 0.55),
    shH * clamp(uTintB.a * 1.4, 0.0, 0.72)
  );

  float glassAlpha = smoothstep(1.0, -0.85, d);
  if (glassAlpha < 0.002) {
    if (shadowAlpha < 0.002) return half4(0.0);
    return half4(half3(shadowRgb * shadowAlpha), half(shadowAlpha));
  }

  float distInside = max(-d, 0.0);

  // Analytic gradient normal across the unified metaball bridge
  float eps = 1.15;
  float gx = evalField(fragCoord + float2(eps, 0.0)).x - evalField(fragCoord - float2(eps, 0.0)).x;
  float gy = evalField(fragCoord + float2(0.0, eps)).x - evalField(fragCoord - float2(0.0, eps)).x;
  float2 grad = float2(gx, gy);
  float gradLen = length(grad);
  float2 n = gradLen > 0.001 ? (grad / gradLen) : float2(0.0, -1.0);

  float rimWidth = 20.0;
  float rimRamp = smoothstep(rimWidth, 0.0, distInside);
  float edgeGuard = smoothstep(0.0, 3.0, distInside);

  // Convex optical lens refraction + subtle center magnification
  float bendPx = pow(rimRamp, 2.0) * rimWidth * 0.62 * uRefract * edgeGuard;
  float2 sampleCoord = fragCoord - n * bendPx;

  // RGB chromatic dispersion along liquid curved bevel
  float dispPx = 0.052 * rimRamp * rimRamp * rimWidth * uRefract * edgeGuard;
  float2 cG = clamp(sampleCoord, float2(1.0), maxCoord);
  half3 col;
  if (dispPx > 0.14) {
    float2 cR = clamp(sampleCoord - n * dispPx, float2(1.0), maxCoord);
    float2 cB = clamp(sampleCoord + n * dispPx, float2(1.0), maxCoord);
    col = half3(
      uBackdrop.eval(cR).r,
      uBackdrop.eval(cG).g,
      uBackdrop.eval(cB).b
    );
  } else {
    col = uBackdrop.eval(cG).rgb;
  }

  // Vibrancy + high-floating crystal frost
  float luma = dot(float3(col), float3(0.2126, 0.7152, 0.0722));
  float3 vibrant = clamp(mix(float3(luma), float3(col), 1.32), 0.0, 1.0);
  float3 frostBase = uDark > 0.5 ? float3(0.11, 0.12, 0.16) : float3(0.98, 0.99, 1.0);
  float3 glassCol = mix(vibrant, frostBase, clamp(uFrost, 0.0, 0.62));

  // Seamless color transfer across the liquid bridge (A tint -> B tint!)
  float4 blendedTint = mix(uTintA, uTintB, smoothstep(0.08, 0.92, h));
  float bChroma = max(blendedTint.r, max(blendedTint.g, blendedTint.b)) - min(blendedTint.r, min(blendedTint.g, blendedTint.b));
  if (blendedTint.a > 0.001) {
    float ta = clamp(blendedTint.a, 0.0, 0.94);
    if (bChroma > 0.18) {
      glassCol = clamp(mix(glassCol * 0.68, blendedTint.rgb * 0.90, ta) + blendedTint.rgb * (luma * 0.08), 0.0, 1.0);
    } else {
      glassCol = clamp(mix(glassCol, blendedTint.rgb, ta), 0.0, 1.0);
    }
  }

  // 360-deg iOS 27 Fresnel specular bevel rim + top dome highlight + subtle bottom bounce
  float2 lightDir = normalize(float2(-0.32, -0.94));
  float ndl = dot(n, lightDir);
  float rimOutline = smoothstep(2.1, 0.0, distInside);
  float rimBand = smoothstep(4.6, 0.0, distInside);
  float topSpec = pow(max(ndl, 0.0), 1.7) * rimBand;
  float botSpec = pow(max(-ndl, 0.0), 2.0) * rimBand * 0.55;
  float evenRim = rimOutline * (uDark > 0.5 ? 0.36 : 0.26);
  float innerShadow = smoothstep(8.5, 0.0, distInside) * max(-ndl, 0.0) * (uDark > 0.5 ? 0.12 : 0.06);
  glassCol *= (1.0 - innerShadow);

  float spec = evenRim + topSpec * (uDark > 0.5 ? 0.32 : 0.28) + botSpec * (uDark > 0.5 ? 0.16 : 0.10);
  glassCol = clamp(glassCol + float3(spec), 0.0, 1.0);

  // Premultiplied alpha composite of glass over high-floating shadow
  float outA = glassAlpha + shadowAlpha * (1.0 - glassAlpha);
  float3 outRgb = glassCol * glassAlpha + shadowRgb * shadowAlpha * (1.0 - glassAlpha);
  return half4(half3(outRgb), half(outA));
}
"""

class LiquidGlassMorphBridgeView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override fun dispatchTouchEvent(ev: MotionEvent?): Boolean = false
  override fun onInterceptTouchEvent(ev: MotionEvent?): Boolean = false
  override fun onTouchEvent(event: MotionEvent?): Boolean = false

  var groupId: String = "mail_reader"
    set(value) {
      if (field == value) return
      LiquidGlassRegistry.unregisterBridge(field, this)
      field = value
      effectDirty = true
      lastBackdropVersion = -1L
      if (isAttachedToWindow) {
        LiquidGlassRegistry.registerBridge(field, this)
        invalidate()
      }
    }

  var isDark: Boolean = true
    set(value) { if (field != value) { field = value; effectDirty = true; invalidate() } }

  private var bridgeAnimator: ValueAnimator? = null

  var expanded: Boolean = false
    set(value) {
      if (field == value) return
      field = value
      animateTo(if (value) 1f else 0f)
    }

  var progress: Float = 0f
    set(value) {
      val c = value.coerceIn(0f, 1.15f)
      if (abs(field - c) > 0.0005f) {
        field = c
        effectDirty = true
        invalidate()
      }
    }

  private fun animateTo(target: Float) {
    bridgeAnimator?.cancel()
    val start = progress
    val anim = ValueAnimator.ofFloat(start, target).apply {
      duration = if (target > start) 380L else 320L
      interpolator = PathInterpolator(0.22f, 1.0f, 0.36f, 1.0f)
      addUpdateListener { va ->
        progress = (va.animatedValue as Float)
      }
    }
    bridgeAnimator = anim
    anim.start()
  }

  var pillWidthDp: Float = 152f
    set(value) { if (field != value) { field = value; effectDirty = true; invalidate() } }

  var pillHeightDp: Float = 46f
    set(value) { if (field != value) { field = value; effectDirty = true; invalidate() } }

  var bubbleSizeDp: Float = 46f
    set(value) { if (field != value) { field = value; effectDirty = true; invalidate() } }

  var splitGapDp: Float = 14f
    set(value) { if (field != value) { field = value; effectDirty = true; invalidate() } }

  var tintColorA: String = ""
    set(value) { if (field != value) { field = value; parseColor(value, tintA); effectDirty = true; invalidate() } }

  var tintAlphaA: Float = 0.16f
    set(value) { if (field != value) { field = value; effectDirty = true; invalidate() } }

  var tintColorB: String = "#FF3B30"
    set(value) { if (field != value) { field = value; parseColor(value, tintB); effectDirty = true; invalidate() } }

  var tintAlphaB: Float = 0.62f
    set(value) { if (field != value) { field = value; effectDirty = true; invalidate() } }

  private val tintA = FloatArray(3)
  private val tintB = floatArrayOf(1f, 0.23f, 0.19f)

  private var runtimeShader: RuntimeShader? = null
  private var effectNode: RenderNode? = null
  private var hasEffectAttached = false
  private var effectDirty = true
  private var lastBackdropVersion = -1L
  private var lastW = -1
  private var lastH = -1
  private var pendingInvalidation = false
  private var isDrawing = false

  private val mSurf = Matrix()
  private val mSurfInv = Matrix()
  private val mBg = Matrix()
  private val mBgToSurf = Matrix()
  private val surfVals = FloatArray(9)
  private val lastSurfVals = FloatArray(9) { Float.NaN }

  private val fbPaintA = Paint(Paint.ANTI_ALIAS_FLAG)
  private val fbPaintB = Paint(Paint.ANTI_ALIAS_FLAG)
  private val fbRect = RectF()

  init {
    setWillNotDraw(false)
    clipToOutline = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      try {
        runtimeShader = RuntimeShader(LIQUID_GLASS_BRIDGE_AGSL)
        effectNode = RenderNode("LiquidGlassMorphBridge")
      } catch (_: Throwable) {
        runtimeShader = null
        effectNode = null
      }
    }
  }

  private fun parseColor(hex: String, out: FloatArray) {
    if (hex.isBlank()) { out[0] = 0f; out[1] = 0f; out[2] = 0f; return }
    try {
      val c = Color.parseColor(hex)
      out[0] = Color.red(c) / 255f
      out[1] = Color.green(c) / 255f
      out[2] = Color.blue(c) / 255f
    } catch (_: Throwable) {}
  }

  fun notifyBackdropUpdated() {
    if (!isAttachedToWindow || visibility != VISIBLE || pendingInvalidation) return
    pendingInvalidation = true
    postInvalidateOnAnimation()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    effectDirty = true
    lastBackdropVersion = -1L
    lastSurfVals.fill(Float.NaN)
    LiquidGlassRegistry.registerBridge(groupId, this)
    invalidate()
  }

  override fun onDetachedFromWindow() {
    bridgeAnimator?.cancel()
    bridgeAnimator = null
    LiquidGlassRegistry.unregisterBridge(groupId, this)
    super.onDetachedFromWindow()
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun drawNativeBridge(canvas: Canvas, backdropView: LiquidGlassBackdropView) {
    val shader = runtimeShader ?: return
    val node = effectNode ?: return
    val srcNode = backdropView.getOrUpdatePillBlurNode()
    if (srcNode == null || !srcNode.hasDisplayList() || width <= 2 || height <= 2) {
      drawFallbackBridge(canvas)
      return
    }

    mSurf.reset()
    transformMatrixToGlobal(mSurf)
    if (!mSurf.invert(mSurfInv)) return
    mBg.reset()
    backdropView.transformMatrixToGlobal(mBg)
    mBgToSurf.set(mSurfInv)
    mBgToSurf.preConcat(mBg)
    mBgToSurf.getValues(surfVals)

    var matrixChanged = width != lastW || height != lastH
    if (!matrixChanged) {
      for (i in 0 until 9) {
        if (abs(surfVals[i] - lastSurfVals[i]) > 0.0008f) { matrixChanged = true; break }
      }
    }
    val bgVer = backdropView.backdropVersion
    val backdropChanged = bgVer != lastBackdropVersion

    if (!matrixChanged && !backdropChanged && !effectDirty && hasEffectAttached && node.hasDisplayList()) {
      canvas.drawRenderNode(node)
      return
    }

    if (matrixChanged || backdropChanged || !node.hasDisplayList()) {
      node.setPosition(0, 0, width, height)
      node.setClipToBounds(false)
      val rec = node.beginRecording(width, height)
      try {
        rec.drawColor(if (isDark) Color.BLACK else Color.WHITE)
        rec.concat(mBgToSurf)
        rec.scale(2.0f, 2.0f)
        rec.drawRenderNode(srcNode)
      } finally {
        node.endRecording()
      }
      lastW = width
      lastH = height
      System.arraycopy(surfVals, 0, lastSurfVals, 0, 9)
      lastBackdropVersion = bgVer
    }

    val dens = resources.displayMetrics.density
    val padLeft = 18f * dens
    val p = progress.coerceIn(0f, 1.15f)
    val pClamped = p.coerceIn(0f, 1f)

    // Left main capsule A stays anchored cleanly; Bubble B emerges out the right edge through a liquid bridge!
    val pillH = pillHeightDp * dens
    val bubD = bubbleSizeDp * dens
    val halfH = pillH * 0.5f
    val cy = halfH + 6f * dens

    // Capsule A smoothly contracts slightly as Bubble B detaches (classic Apple surface-volume conservation!)
    val baseW = pillWidthDp * dens
    val currW = baseW - (bubD * 0.24f * pClamped)
    val cxA = padLeft + currW * 0.5f
    val halfWA = currW * 0.5f

    // Bubble B starts strictly inside Capsule A when collapsed (`p < 0.005`) so ZERO seam/wedge appears,
    // then glides smoothly out the right edge through a liquid bridge!
    val pSmooth = pClamped * pClamped * (3f - 2f * pClamped)
    val startCxB = padLeft + baseW - halfH
    val endCxB = padLeft + currW + splitGapDp * dens + bubD * 0.5f
    val cxB = if (pClamped < 0.005f) cxA else startCxB + (endCxB - startCxB) * p
    val halfB = if (pClamped < 0.005f) halfH * 0.45f else bubD * 0.5f

    // Pronounced Apple Liquid Glass surface-tension neck: stretches thick mid-pull, thins & snaps at p ~ 0.86!
    val kNorm = if (pClamped > 0.005f && pClamped < 0.86f) {
      val t = pClamped / 0.86f
      val arch = kotlin.math.sin(t * Math.PI).toFloat().coerceAtLeast(0f)
      Math.pow(arch.toDouble(), 0.72).toFloat()
    } else {
      0f
    }
    val smoothK = (44f * dens) * kNorm
    val stretchDrop = (bubD * 0.14f) * kNorm

    // Interpolate BOTH RGB & alpha of Bubble B from TintA -> TintB so collapsed pill is 100% uniform glass!
    val bR = tintA[0] + (tintB[0] - tintA[0]) * pSmooth
    val bG = tintA[1] + (tintB[1] - tintA[1]) * pSmooth
    val bB = tintA[2] + (tintB[2] - tintA[2]) * pSmooth
    val bAlpha = tintAlphaA + (tintAlphaB - tintAlphaA) * pSmooth

    shader.setFloatUniform("uSize", width.toFloat(), height.toFloat())
    shader.setFloatUniform("uRectA", cxA, cy, halfWA, halfH)
    shader.setFloatUniform("uRadiusA", halfH)
    shader.setFloatUniform("uRectB", cxB, cy, halfB + stretchDrop, halfB - stretchDrop * 0.35f)
    shader.setFloatUniform("uRadiusB", halfB)
    shader.setFloatUniform("uSmoothK", smoothK)
    shader.setFloatUniform("uDark", if (isDark) 1f else 0f)
    shader.setFloatUniform("uTintA", tintA[0], tintA[1], tintA[2], tintAlphaA)
    shader.setFloatUniform("uTintB", bR, bG, bB, bAlpha)
    shader.setFloatUniform("uRefract", 1.15f)
    shader.setFloatUniform("uFrost", if (isDark) 0.10f else 0.12f)

    node.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "uBackdrop"))
    hasEffectAttached = true
    effectDirty = false
    canvas.drawRenderNode(node)
  }

  private fun drawFallbackBridge(canvas: Canvas) {
    val dens = resources.displayMetrics.density
    val padLeft = 18f * dens
    val p = progress.coerceIn(0f, 1f)
    val pillH = pillHeightDp * dens
    val bubD = bubbleSizeDp * dens
    val halfH = pillH * 0.5f
    val top = 6f * dens
    val baseW = pillWidthDp * dens
    val currW = baseW - (bubD * 0.24f * p)

    fbPaintA.color = if (isDark) Color.argb(220, 36, 36, 42) else Color.argb(238, 255, 255, 255)
    fbRect.set(padLeft, top, padLeft + currW, top + pillH)
    canvas.drawRoundRect(fbRect, halfH, halfH, fbPaintA)

    if (p > 0.05f) {
      val startCxB = padLeft + baseW - halfH
      val endCxB = padLeft + currW + splitGapDp * dens + bubD * 0.5f
      val cxB = startCxB + (endCxB - startCxB) * p
      val r = bubD * 0.5f
      fbPaintB.color = Color.argb(
        (p * 225f).toInt().coerceIn(30, 235),
        (tintB[0] * 255f).toInt(),
        (tintB[1] * 255f).toInt(),
        (tintB[2] * 255f).toInt()
      )
      canvas.drawCircle(cxB, top + halfH, r, fbPaintB)
    }
  }

  private fun isDescendantOf(ancestor: View): Boolean {
    var p = parent
    while (p is View) {
      if (p === ancestor) return true
      p = p.parent
    }
    return false
  }

  override fun dispatchDraw(canvas: Canvas) {
    pendingInvalidation = false
    if (!isDrawing && width > 2 && height > 2) {
      isDrawing = true
      try {
        val backdrop = LiquidGlassRegistry.getBackdrop(groupId)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backdrop != null && !backdrop.isRecording && !isDescendantOf(backdrop) && canvas.isHardwareAccelerated && runtimeShader != null && effectNode != null) {
          try {
            drawNativeBridge(canvas, backdrop)
          } catch (_: Throwable) {
            drawFallbackBridge(canvas)
          }
        } else {
          drawFallbackBridge(canvas)
        }
      } finally {
        isDrawing = false
      }
    }
    super.dispatchDraw(canvas)
  }
}

class LiquidGlassMorphBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LiquidGlassMorphBridge")
    Constant("isSupported") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU }
    View(LiquidGlassMorphBridgeView::class) {
      Prop("groupId") { view: LiquidGlassMorphBridgeView, v: String -> view.groupId = v }
      Prop("isDark") { view: LiquidGlassMorphBridgeView, v: Boolean -> view.isDark = v }
      Prop("expanded") { view: LiquidGlassMorphBridgeView, v: Boolean -> view.expanded = v }
      Prop("progress") { view: LiquidGlassMorphBridgeView, v: Float -> view.progress = v }
      Prop("pillWidth") { view: LiquidGlassMorphBridgeView, v: Float -> view.pillWidthDp = v }
      Prop("pillHeight") { view: LiquidGlassMorphBridgeView, v: Float -> view.pillHeightDp = v }
      Prop("bubbleSize") { view: LiquidGlassMorphBridgeView, v: Float -> view.bubbleSizeDp = v }
      Prop("splitGap") { view: LiquidGlassMorphBridgeView, v: Float -> view.splitGapDp = v }
      Prop("tintColorA") { view: LiquidGlassMorphBridgeView, v: String -> view.tintColorA = v }
      Prop("tintAlphaA") { view: LiquidGlassMorphBridgeView, v: Float -> view.tintAlphaA = v }
      Prop("tintColorB") { view: LiquidGlassMorphBridgeView, v: String -> view.tintColorB = v }
      Prop("tintAlphaB") { view: LiquidGlassMorphBridgeView, v: Float -> view.tintAlphaB = v }
    }
  }
}
