package expo.modules.liquidglass

import android.app.Activity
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

internal object LiquidGlassRegistry {
  private val backdrops = HashMap<String, WeakReference<LiquidGlassBackdropView>>()
  private val surfaces = HashMap<String, CopyOnWriteArrayList<WeakReference<LiquidGlassSurfaceView>>>()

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

  fun notifySurfaces(groupId: String) {
    val list = surfaces[groupId] ?: return
    for (ref in list) {
      ref.get()?.notifyBackdropUpdated()
    }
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

float sdRoundRect(float2 p, float2 b, float r) {
  float2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

half4 main(float2 fragCoord) {
  float2 safeSize = max(uSize, float2(2.0));
  float2 halfSize = safeSize * 0.5;
  float minDim = min(safeSize.x, safeSize.y);
  float r = clamp(uRadius, 1.0, minDim * 0.5);

  float2 p = fragCoord - halfSize;
  float d = sdRoundRect(p, halfSize, r);
  float alpha = smoothstep(0.85, -0.85, d);
  if (alpha < 0.002) {
    return half4(0.0);
  }

  float distInside = max(-d, 0.0);

  // Analytic finite-difference outward surface normal
  float eps = 1.0;
  float gx = sdRoundRect(p + float2(eps, 0.0), halfSize, r) - sdRoundRect(p - float2(eps, 0.0), halfSize, r);
  float gy = sdRoundRect(p + float2(0.0, eps), halfSize, r) - sdRoundRect(p - float2(0.0, eps), halfSize, r);
  float2 grad = float2(gx, gy);
  float gradLen = length(grad);
  float2 n = gradLen > 0.001 ? (grad / gradLen) : float2(0.0, -1.0);

  // Medial-axis fade: center stays clean & crisp; optical refraction concentrates along curved rim
  float medialFade = smoothstep(0.35, 1.55, gradLen);
  float rimWidth = clamp(minDim * 0.36, 12.0, 24.0);
  float rimRamp = smoothstep(rimWidth, 0.0, distInside) * medialFade;
  float edgeGuard = smoothstep(0.0, 3.0, distInside) * (1.0 - 0.16 * smoothstep(10.0, 0.0, distInside));

  // 1. Convex optical edge refraction
  float bendPx = pow(rimRamp, 2.0) * rimWidth * 0.58 * uRefract * edgeGuard;
  float2 sampleCoord = fragCoord - n * bendPx;

  // 2. Single-pass sample + RGB chromatic dispersion along curved rim
  float dispPx = uChromatic * rimRamp * rimRamp * rimWidth * 0.56 * uRefract * edgeGuard;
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

  // 3. Subtle internal rim echo
  if (uReflect > 0.001 && rimRamp > 0.06) {
    float reflBand = pow(rimRamp, 2.6) * uReflect * edgeGuard;
    float2 reflCoord = clamp(fragCoord - n * (distInside * 1.9 + 2.5), float2(1.0), maxCoord);
    half3 reflCol = uBackdrop.eval(reflCoord).rgb;
    col = mix(col, reflCol, half(clamp(reflBand * 0.36, 0.0, 0.36)));
  }

  // 4. Vibrancy saturation boost + crystal-clear frost
  float luma = dot(float3(col), float3(0.2126, 0.7152, 0.0722));
  float3 vibrant = clamp(mix(float3(luma), float3(col), uVibrancy), 0.0, 1.0);
  col = half3(vibrant);

  float3 frostBase = uDark > 0.5 ? float3(0.08, 0.10, 0.14) : float3(0.97, 0.98, 1.0);
  // Keep pill pure crystal glass over white/light media (ZERO dark grey adaptBoost veil!)
  float adaptBoost = 0.0;
  float adaptFrost = clamp(uFrost + adaptBoost, 0.0, 0.68);
  col = mix(col, half3(frostBase), half(adaptFrost));

  // 5. Luminous bright colored glass tint
  if (uTintColor.a > 0.001) {
    float ta = clamp(uTintColor.a, 0.0, 0.92);
    float3 tinted = mix(float3(col), uTintColor.rgb, ta) + uTintColor.rgb * (luma * 0.18);
    col = half3(clamp(tinted, 0.0, 1.0));
  }

  // 6. Uniform crisp iOS 26 360-deg glass rim + subtle balanced Fresnel luster
  float2 lightDir = normalize(float2(-0.42, -0.91));
  float ndl = dot(n, lightDir);

  float rimOutline = smoothstep(1.85, 0.0, distInside);
  float rimBand = smoothstep(3.6, 0.0, distInside);
  float topSpec = pow(max(ndl, 0.0), 1.8) * rimBand;
  float botSpec = pow(max(-ndl, 0.0), 2.2) * rimBand * 0.48;
  float evenRim = rimOutline * (uDark > 0.5 ? 0.30 : 0.54);

  float2 uv = p / max(halfSize, float2(1.0));
  float diagSheen = smoothstep(0.65, -0.55, dot(uv, lightDir)) * (uDark > 0.5 ? 0.045 : 0.10);

  float innerShadow = smoothstep(7.5, 0.0, distInside) * max(-ndl, 0.0) * (uDark > 0.5 ? 0.10 : 0.05);
  col *= half(1.0 - innerShadow);

  float spec = evenRim
    + topSpec * (uDark > 0.5 ? 0.26 : 0.36)
    + botSpec * (uDark > 0.5 ? 0.14 : 0.20)
    + diagSheen;
  col = clamp(col + half3(spec), half3(0.0), half3(1.0));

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
  private var isRecording = false
  private var lastNotifyMs = 0L
  private var notifyScheduled = false
  private var highRefreshApplied = false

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
    rec.scale(0.5f, 0.5f)
    rec.drawRenderNode(bg)
    node.endRecording()
    if (pillBlurEffect == null) {
      val bPx = 1.75f * resources.displayMetrics.density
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
    rec.scale(0.25f, 0.25f)
    rec.drawRenderNode(bg)
    node.endRecording()
    if (cardBlurEffect == null) {
      val bPx = 2.4f * resources.displayMetrics.density
      cardBlurEffect = RenderEffect.createBlurEffect(bPx, bPx, Shader.TileMode.CLAMP)
      node.setRenderEffect(cardBlurEffect)
    }
    cardBlurVersion = backdropVersion
    return node
  }

  override fun dispatchDraw(canvas: Canvas) {
    val node = backdropNode
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && node != null && canvas.isHardwareAccelerated && !isRecording && width > 0 && height > 0) {
      isRecording = true
      try {
        node.setPosition(0, 0, width, height)
        val rec = node.beginRecording(width, height)
        super.dispatchDraw(rec)
        node.endRecording()
        canvas.drawRenderNode(node)
        backdropVersion++
      } finally {
        isRecording = false
      }
      val now = SystemClock.uptimeMillis()
      lastBackdropDrawMs = now
      // True 120Hz VSync cadence (8ms instead of 16ms 60Hz cap!) so glass refracts in 1:1 lockstep
      val elapsed = now - lastNotifyMs
      if (elapsed >= 12L) {
        lastNotifyMs = now
        LiquidGlassRegistry.notifySurfaces(groupId)
      } else if (!notifyScheduled) {
        notifyScheduled = true
        postDelayed(notifyRunnable, 12L - elapsed)
      }
    } else {
      super.dispatchDraw(canvas)
    }
  }
}

class LiquidGlassSurfaceView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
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

  var tintAlpha: Float = 0f
    set(value) {
      val c = value.coerceIn(0f, 0.95f)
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

  private fun parseTint(hex: String) {
    if (hex.isBlank()) {
      tintR = 0f; tintG = 0f; tintB = 0f
      return
    }
    try {
      val c = Color.parseColor(hex)
      tintR = Color.red(c) / 255f
      tintG = Color.green(c) / 255f
      tintB = Color.blue(c) / 255f
    } catch (_: Throwable) {
      tintR = 0f; tintG = 0f; tintB = 0f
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
      rec.clipRect(0, 0, width, height)
      rec.drawColor(if (isDark) Color.rgb(11, 14, 20) else Color.rgb(239, 234, 226))
      rec.concat(mBgToSurf)
      rec.scale(scaleUp, scaleUp)
      rec.drawRenderNode(srcNode)
      node.endRecording()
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
      shader.setFloatUniform("uTintColor", tintR, tintG, tintB, tintAlpha)

      node.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "uBackdrop"))
      hasEffectAttached = true
      lastEffectW = width
      lastEffectH = height
      effectDirty = false
    }

    canvas.drawRenderNode(node)
  }

  private fun drawFallbackGlass(canvas: Canvas) {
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

  override fun dispatchDraw(canvas: Canvas) {
    pendingInvalidation = false
    if (!isDrawingGlass && width > 1 && height > 1) {
      isDrawingGlass = true
      try {
        val backdrop = LiquidGlassRegistry.getBackdrop(groupId)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backdrop != null && canvas.isHardwareAccelerated && runtimeShader != null && effectNode != null) {
          drawNativeLiquidGlass(canvas, backdrop)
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

    AsyncFunction("installApk") { uriStr: String ->
      val ctx = appContext.reactContext
        ?: return@AsyncFunction mapOf("ok" to false, "status" to "no_context", "error" to "Context unavailable")
      AppUpdaterHelper.installApk(ctx, uriStr)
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
      4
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

