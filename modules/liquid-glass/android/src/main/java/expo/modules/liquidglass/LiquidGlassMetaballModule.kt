package expo.modules.liquidglass

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.os.Build
import android.view.MotionEvent
import android.view.View
import android.view.animation.LinearInterpolator
import androidx.annotation.RequiresApi
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

private const val LIQUID_GLASS_METABALL_AGSL = """
uniform shader uBackdrop;
uniform float2 uSize;
uniform float uDensity;
uniform float uDark;
uniform float uSurfaceMode;   // 0=liquid, 1=frosted, 2=hybrid, 3=clear
uniform float uRefract;
uniform float uFrost;
uniform float uSmoothK;       // metaball liquid cohesion radius in px
uniform float4 uTintA;
uniform float4 uTintB;
uniform float uShapeCount;    // 1..5
uniform float4 uR0; uniform float uRad0;
uniform float4 uR1; uniform float uRad1;
uniform float4 uR2; uniform float uRad2;
uniform float4 uR3; uniform float uRad3;
uniform float4 uR4; uniform float uRad4;
uniform float uBlendB;        // 0..1 color blend weight for shapes 1..4

float sdRoundRect(float2 p, float2 b, float r) {
  float rr = min(r, min(b.x, b.y));
  float2 q = abs(p) - b + rr;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - rr;
}

float2 sminQuad(float a, float b, float k) {
  if (k <= 0.001) {
    return (a < b) ? float2(a, 0.0) : float2(b, 1.0);
  }
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  float d = mix(b, a, h) - k * h * (1.0 - h);
  return float2(d, 1.0 - h);
}

float2 evalField(float2 pos) {
  float d = sdRoundRect(pos - uR0.xy, uR0.zw, uRad0);
  float m = 0.0;
  if (uShapeCount > 1.5 && uR1.z > 0.5 && uR1.w > 0.5) {
    float d1 = sdRoundRect(pos - uR1.xy, uR1.zw, uRad1);
    float2 r1 = sminQuad(d, d1, uSmoothK);
    d = r1.x;
    m = max(m, r1.y * uBlendB);
  }
  if (uShapeCount > 2.5 && uR2.z > 0.5 && uR2.w > 0.5) {
    float d2 = sdRoundRect(pos - uR2.xy, uR2.zw, uRad2);
    float2 r2 = sminQuad(d, d2, uSmoothK);
    d = r2.x;
    m = max(m, r2.y * uBlendB);
  }
  if (uShapeCount > 3.5 && uR3.z > 0.5 && uR3.w > 0.5) {
    float d3 = sdRoundRect(pos - uR3.xy, uR3.zw, uRad3);
    float2 r3 = sminQuad(d, d3, uSmoothK);
    d = r3.x;
    m = max(m, r3.y * uBlendB);
  }
  if (uShapeCount > 4.5 && uR4.z > 0.5 && uR4.w > 0.5) {
    float d4 = sdRoundRect(pos - uR4.xy, uR4.zw, uRad4);
    float2 r4 = sminQuad(d, d4, uSmoothK);
    d = r4.x;
    m = max(m, r4.y * uBlendB);
  }
  return float2(d, clamp(m, 0.0, 1.0));
}

half4 main(float2 fragCoord) {
  float2 safeSize = max(uSize, float2(2.0));
  float2 maxCoord = safeSize - float2(1.0);

  float2 res = evalField(fragCoord);
  float d = res.x;
  float h = res.y;

  // Soft elevated drop shadow hugging the exact metaball silhouette
  float2 shRes = evalField(fragCoord - float2(0.0, 6.0 * uDensity));
  float shBand = smoothstep(20.0 * uDensity, -3.0 * uDensity, shRes.x);
  float shadowAlpha = shBand * shBand * (uDark > 0.5 ? 0.42 : 0.12);

  float glassAlpha = smoothstep(1.0, -0.85, d);
  if (glassAlpha < 0.002) {
    if (shadowAlpha < 0.002) return half4(0.0);
    return half4(half3(0.0), half(shadowAlpha));
  }

  float distInside = max(-d, 0.0);
  float eps = 1.15;
  float gx = evalField(fragCoord + float2(eps, 0.0)).x - evalField(fragCoord - float2(eps, 0.0)).x;
  float gy = evalField(fragCoord + float2(0.0, eps)).x - evalField(fragCoord - float2(0.0, eps)).x;
  float2 grad = float2(gx, gy);
  float gLen = length(grad);
  float2 n = gLen > 0.001 ? (grad / gLen) : float2(0.0, -1.0);

  float rimWidth = clamp(24.0 * uDensity, 28.0, 68.0);
  float rimRamp = smoothstep(rimWidth, 0.0, distInside);
  float edgeGuard = smoothstep(0.0, 2.5 * uDensity, distInside);

  float modeRef = uSurfaceMode > 2.5 ? uRefract * 1.25 : (uSurfaceMode > 0.5 && uSurfaceMode < 1.5 ? uRefract * 0.55 : uRefract);
  float bendPx = pow(rimRamp, 1.82) * rimWidth * 0.62 * modeRef * edgeGuard;
  float2 sampleCoord = fragCoord - n * bendPx;

  float dispPx = 0.062 * rimRamp * rimRamp * rimWidth * modeRef * edgeGuard;
  float2 cG = clamp(sampleCoord, float2(1.0), maxCoord);
  half3 col;
  if (dispPx > 0.14) {
    float2 cR = clamp(sampleCoord - n * dispPx, float2(1.0), maxCoord);
    float2 cB = clamp(sampleCoord + n * dispPx, float2(1.0), maxCoord);
    col = half3(uBackdrop.eval(cR).r, uBackdrop.eval(cG).g, uBackdrop.eval(cB).b);
  } else {
    col = uBackdrop.eval(cG).rgb;
  }

  float luma = dot(float3(col), float3(0.2126, 0.7152, 0.0722));
  float3 vibrant = clamp(mix(float3(luma), float3(col), 1.28), 0.0, 1.0);
  if (uSurfaceMode > 0.5 && uSurfaceMode < 2.5) {
    float gammaV = uDark > 0.5 ? 0.82 : 1.36;
    float liftV = uDark > 0.5 ? (30.0 / 255.0) : (128.0 / 255.0);
    float gainV = uDark > 0.5 ? (uSurfaceMode > 1.5 ? 0.64 : 0.82) : 0.56;
    float3 toned = pow(max(vibrant, float3(0.0001)), float3(gammaV));
    vibrant = clamp(toned * gainV + float3(liftV * (1.0 - gainV)), 0.0, 1.0);
  }

  float3 frostBase = uDark > 0.5 ? float3(0.09, 0.105, 0.14) : float3(0.96, 0.97, 0.99);
  float3 glassCol = mix(vibrant, frostBase, uSurfaceMode > 2.5 ? 0.0 : clamp(uFrost, 0.0, 0.65));

  float4 tint = mix(uTintA, uTintB, smoothstep(0.08, 0.92, h));
  float chroma = max(tint.r, max(tint.g, tint.b)) - min(tint.r, min(tint.g, tint.b));
  if (tint.a > 0.001 && uSurfaceMode < 2.5) {
    float ta = clamp(tint.a, 0.0, 0.94);
    if (chroma > 0.18) {
      glassCol = clamp(mix(glassCol * 0.66, tint.rgb * 0.92, ta) + tint.rgb * (luma * 0.08), 0.0, 1.0);
    } else {
      glassCol = clamp(mix(glassCol, tint.rgb, ta), 0.0, 1.0);
    }
  }

  // Continuous directional Fresnel specular rim + caustic glow around merged liquid body
  float2 lightDir = normalize(float2(-0.34, -0.94));
  float ndl = dot(n, lightDir);
  float rimLine = smoothstep(3.0, 0.0, distInside);
  float rimBand = smoothstep(13.0, 0.0, distInside);
  float topSpec = pow(max(ndl, 0.0), 1.65) * rimBand;
  float botSpec = pow(max(-ndl, 0.0), 2.0) * rimBand * 0.48;
  float caustic = smoothstep(20.0, 4.5, distInside) * smoothstep(0.0, 4.5, distInside) * pow(max(-ndl, 0.0), 1.5) * 0.14;
  float innerShade = smoothstep(10.0, 0.0, distInside) * max(-ndl, 0.0) * (uDark > 0.5 ? 0.14 : 0.05);
  glassCol *= (1.0 - innerShade);

  float spec = rimLine * (uDark > 0.5 ? 0.36 : 0.28)
             + topSpec * (uDark > 0.5 ? 0.36 : 0.30)
             + botSpec * (uDark > 0.5 ? 0.18 : 0.12)
             + caustic;
  glassCol = clamp(glassCol + float3(spec), 0.0, 1.0);

  if (uDark < 0.5 && chroma <= 0.18) {
    float outerEdge = smoothstep(2.2, 0.0, distInside);
    glassCol = mix(glassCol, glassCol * 0.88, outerEdge * 0.28);
  }

  float outA = glassAlpha + shadowAlpha * (1.0 - glassAlpha);
  float3 outRgb = glassCol * glassAlpha;
  return half4(half3(outRgb), half(outA));
}
"""

class LiquidGlassMetaballView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), BackdropAware {

  override fun dispatchTouchEvent(ev: MotionEvent?): Boolean = false
  override fun onInterceptTouchEvent(ev: MotionEvent?): Boolean = false
  override fun onTouchEvent(event: MotionEvent?): Boolean = false

  var groupId: String = "mail_settings"
    set(value) {
      if (field == value) return
      LiquidGlassRegistry.unregisterListener(field, this)
      field = value
      lastBackdropVersion = -1L
      if (isAttachedToWindow) {
        LiquidGlassRegistry.registerListener(field, this)
        invalidate()
      }
    }

  /**
   * Native 120Hz choreography modes:
   *  - "droplet_merge" : ActionButton (arrow droplet melts into main pill via smin bridge)
   *  - "neck_stretch"  : Select / DropdownMenu (panel swells out of trigger on stretching/snapping liquid neck)
   *  - "unfold_morph"  : Popover (single glass body unfolds from trigger button to popover card)
   *  - "grow_morph"    : Menu (asymmetric leading-edge spring grow from trigger to menu card)
   *  - "pinch_right"   : Input (clear X droplet pinches off right end of field capsule)
   *  - "bud_row"       : Search (1..4 layer droplets bud off right end in connected liquid chain)
   */
  var mode: String = "droplet_merge"
    set(value) { if (field != value) { field = value; invalidate() } }

  var isDark: Boolean = true
    set(value) { if (field != value) { field = value; invalidate() } }

  var surfaceMode: Float = 2f
    set(value) { field = value.coerceIn(0f, 3f); invalidate() }

  var refraction: Float = 1.48f
    set(value) { field = value.coerceIn(0f, 2.2f); invalidate() }

  var frost: Float = 0.08f
    set(value) { field = value.coerceIn(0f, 0.7f); invalidate() }

  var primaryX: Float = 0f
    set(value) { if (field != value) { field = value; invalidate() } }
  var primaryY: Float = 0f
    set(value) { if (field != value) { field = value; invalidate() } }
  var primaryW: Float = 120f
    set(value) { if (field != value) { field = value; invalidate() } }
  var primaryH: Float = 48f
    set(value) { if (field != value) { field = value; invalidate() } }
  var primaryRadius: Float = 24f
    set(value) { if (field != value) { field = value; invalidate() } }

  var secondaryX: Float = 0f
    set(value) { if (field != value) { field = value; invalidate() } }
  var secondaryY: Float = 0f
    set(value) { if (field != value) { field = value; invalidate() } }
  var secondaryW: Float = 220f
    set(value) { if (field != value) { field = value; invalidate() } }
  var secondaryH: Float = 200f
    set(value) { if (field != value) { field = value; invalidate() } }
  var secondaryRadius: Float = 24f
    set(value) { if (field != value) { field = value; invalidate() } }

  var dropletCount: Int = 1
    set(value) { field = value.coerceIn(1, 4); invalidate() }

  var dropletGap: Float = 8f
    set(value) { if (field != value) { field = value; invalidate() } }

  var smoothK: Float = 28f
    set(value) { if (field != value) { field = value; invalidate() } }

  var tintColorA: String = ""
    set(value) { if (field != value) { field = value; parseColor(value, tintA); invalidate() } }
  var tintAlphaA: Float = 0f
    set(value) { field = value.coerceIn(0f, 1f); invalidate() }

  var tintColorB: String = ""
    set(value) { if (field != value) { field = value; parseColor(value, tintB); invalidate() } }
  var tintAlphaB: Float = 0f
    set(value) { field = value.coerceIn(0f, 1f); invalidate() }

  private val tintA = FloatArray(4)
  private val tintB = FloatArray(4)

  private var morphProgress: Float = 0f
  private var activeInitialized = false
  private var morphAnimator: ValueAnimator? = null

  var active: Boolean = false
    set(value) {
      if (!activeInitialized) {
        activeInitialized = true
        field = value
        morphProgress = if (value) 1f else 0f
        invalidate()
        return
      }
      if (field == value) return
      field = value
      animateMorphTo(if (value) 1f else 0f)
    }

  private var runtimeShader: RuntimeShader? = null
  private var effectNode: RenderNode? = null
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
  private val fbPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val fbRect = RectF()

  init {
    setWillNotDraw(false)
    clipToOutline = false
    isClickable = false
    isFocusable = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      try {
        runtimeShader = RuntimeShader(LIQUID_GLASS_METABALL_AGSL)
        effectNode = RenderNode("LiquidGlassMetaballNode")
      } catch (_: Throwable) {
        runtimeShader = null
        effectNode = null
      }
    }
  }

  private fun parseColor(raw: String, out: FloatArray) {
    val s = raw.trim()
    if (s.isBlank() || s.equals("transparent", ignoreCase = true)) {
      out[0] = 0f; out[1] = 0f; out[2] = 0f; out[3] = 0f
      return
    }
    if (s.startsWith("rgb", ignoreCase = true)) {
      val parts = s.substringAfter('(', "").substringBefore(')', "").split(',')
      if (parts.size >= 3) {
        out[0] = ((parts[0].trim().toFloatOrNull() ?: 0f) / 255f).coerceIn(0f, 1f)
        out[1] = ((parts[1].trim().toFloatOrNull() ?: 0f) / 255f).coerceIn(0f, 1f)
        out[2] = ((parts[2].trim().toFloatOrNull() ?: 0f) / 255f).coerceIn(0f, 1f)
        out[3] = if (parts.size >= 4) (parts[3].trim().toFloatOrNull() ?: 1f).coerceIn(0f, 1f) else 1f
        return
      }
    }
    try {
      val c = Color.parseColor(s)
      out[0] = Color.red(c) / 255f
      out[1] = Color.green(c) / 255f
      out[2] = Color.blue(c) / 255f
      out[3] = Color.alpha(c) / 255f
    } catch (_: Throwable) {
      out[0] = 0f; out[1] = 0f; out[2] = 0f; out[3] = 0f
    }
  }

  private fun animateMorphTo(target: Float) {
    morphAnimator?.cancel()
    val start = morphProgress
    val opening = target > start
    val dur = when (mode) {
      "droplet_merge" -> if (opening) 380L else 360L
      "neck_stretch"  -> if (opening) 360L else 260L
      "unfold_morph"  -> if (opening) 340L else 240L
      "grow_morph"    -> if (opening) 350L else 240L
      "pinch_right"   -> if (opening) 320L else 260L
      "bud_row"       -> if (opening) 440L else 280L
      else            -> 320L
    }
    morphAnimator = ValueAnimator.ofFloat(start, target).apply {
      duration = dur
      interpolator = LinearInterpolator()
      addUpdateListener { va ->
        morphProgress = va.animatedValue as Float
        invalidate()
      }
    }.also { it.start() }
  }

  override fun notifyBackdropUpdated() {
    if (!isAttachedToWindow || visibility != VISIBLE || pendingInvalidation) return
    pendingInvalidation = true
    postInvalidateOnAnimation()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    lastBackdropVersion = -1L
    lastSurfVals.fill(Float.NaN)
    LiquidGlassRegistry.registerListener(groupId, this)
    invalidate()
  }

  override fun onDetachedFromWindow() {
    morphAnimator?.cancel(); morphAnimator = null
    LiquidGlassRegistry.unregisterListener(groupId, this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      effectNode?.discardDisplayList()
    }
    super.onDetachedFromWindow()
  }

  private fun isDescendantOf(ancestor: View): Boolean {
    var p = parent
    while (p is View) {
      if (p === ancestor) return true
      p = p.parent
    }
    return false
  }

  private fun easeOutCubic(t: Float): Float {
    val u = 1f - t.coerceIn(0f, 1f)
    return 1f - u * u * u
  }

  private fun easeOutBack(t: Float, overshoot: Float = 1.15f): Float {
    val u = t.coerceIn(0f, 1f) - 1f
    val c3 = overshoot + 1f
    return 1f + c3 * u * u * u + overshoot * u * u
  }

  private fun easeInOutCubic(t: Float): Float {
    val x = t.coerceIn(0f, 1f)
    return if (x < 0.5f) 4f * x * x * x else 1f - (-2f * x + 2f).toDouble().pow(3.0).toFloat() * 0.5f
  }

  private fun lerp(a: Float, b: Float, t: Float): Float = a + (b - a) * t

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun drawNativeMetaball(canvas: Canvas, backdropView: LiquidGlassBackdropView) {
    val shader = runtimeShader ?: return
    val node = effectNode ?: return

    val useCardTier = surfaceMode == 1f
    val srcNode = when {
      surfaceMode >= 2.5f -> backdropView.backdropNode
      useCardTier -> backdropView.getOrUpdateCardBlurNode()
      else -> backdropView.getOrUpdatePillBlurNode()
    }
    val scaleUp = when {
      surfaceMode >= 2.5f -> 1.0f
      useCardTier -> 4.0f
      else -> 2.0f
    }
    if (srcNode == null || !srcNode.hasDisplayList() || width <= 2 || height <= 2) {
      drawFallback(canvas)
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
    if (matrixChanged || bgVer != lastBackdropVersion || !node.hasDisplayList()) {
      node.setPosition(0, 0, width, height)
      node.setClipToBounds(false)
      val rec = node.beginRecording(width, height)
      try {
        rec.drawColor(if (isDark) Color.BLACK else Color.WHITE)
        rec.concat(mBgToSurf)
        rec.scale(scaleUp, scaleUp)
        rec.drawRenderNode(srcNode)
      } finally {
        node.endRecording()
      }
      lastW = width; lastH = height
      System.arraycopy(surfVals, 0, lastSurfVals, 0, 9)
      lastBackdropVersion = bgVer
    }

    val dens = resources.displayMetrics.density
    val p = morphProgress.coerceIn(0f, 1f)

    // Default zeroed shapes
    var shapeCount = 1f
    var effK = 0f
    var blendB = 1f
    var r0x = 0f; var r0y = 0f; var r0hw = 10f; var r0hh = 10f; var rad0 = 10f
    var r1x = 0f; var r1y = 0f; var r1hw = 0f; var r1hh = 0f; var rad1 = 0f
    var r2x = 0f; var r2y = 0f; var r2hw = 0f; var r2hh = 0f; var rad2 = 0f
    var r3x = 0f; var r3y = 0f; var r3hw = 0f; var r3hh = 0f; var rad3 = 0f
    var r4x = 0f; var r4y = 0f; var r4hw = 0f; var r4hh = 0f; var rad4 = 0f

    val px0 = primaryX * dens; val py0 = primaryY * dens
    val pw0 = primaryW * dens; val ph0 = primaryH * dens; val pr0 = primaryRadius * dens
    val sx0 = secondaryX * dens; val sy0 = secondaryY * dens
    val sw0 = secondaryW * dens; val sh0 = secondaryH * dens; val sr0 = secondaryRadius * dens
    val gapPx = dropletGap * dens
    val kBase = smoothK * dens

    when (mode) {
      "droplet_merge" -> {
        // p=0: droplet floats apart to right by gap; p=1: droplet melts completely into main pill!
        val e = easeInOutCubic(p)
        val totalW = pw0 + (ph0 + gapPx) * (1f - e * 0.62f)
        val mainW = lerp(pw0, pw0 + ph0 * 0.42f, e)
        val cy = height * 0.5f
        val leftEdge = (width - (pw0 + gapPx + ph0)) * 0.5f
        val mainLeft = lerp(leftEdge, (width - mainW) * 0.5f, e)
        r0x = mainLeft + mainW * 0.5f
        r0y = cy
        r0hw = mainW * 0.5f
        r0hh = ph0 * 0.5f
        rad0 = min(pr0, r0hh)

        val dropD = ph0
        val dropIdleCx = leftEdge + pw0 + gapPx + dropD * 0.5f
        val dropMergedCx = r0x + r0hw - r0hh
        r1x = lerp(dropIdleCx, dropMergedCx, e)
        r1y = cy
        val dropScale = lerp(1f, 0.72f, e)
        r1hw = dropD * 0.5f * dropScale
        r1hh = dropD * 0.5f * dropScale
        rad1 = r1hh
        shapeCount = if (p > 0.96f) 1f else 2f
        val bridgeArch = sin(p.toDouble() * PI).toFloat().coerceAtLeast(0f).toDouble().pow(0.72).toFloat()
        effK = kBase * bridgeArch
        blendB = 0f
      }

      "neck_stretch" -> {
        // Select & DropdownMenu: panel swells out of trigger pill with stretching & snapping liquid neck!
        val ePos = easeOutBack(p, 0.75f)
        val eSize = easeOutCubic(p)
        r0x = px0 + pw0 * 0.5f
        r0y = py0 + ph0 * 0.5f
        r0hw = pw0 * 0.5f
        r0hh = ph0 * 0.5f
        rad0 = min(pr0, r0hh)

        val targetCx = sx0 + sw0 * 0.5f
        val targetCy = sy0 + sh0 * 0.5f
        r1x = lerp(r0x, targetCx, ePos.coerceIn(0f, 1.06f))
        r1y = lerp(r0y, targetCy, ePos.coerceIn(0f, 1.06f))
        r1hw = lerp(r0hw * 0.88f, sw0 * 0.5f, eSize)
        r1hh = lerp(r0hh * 0.85f, sh0 * 0.5f, eSize)
        rad1 = lerp(rad0, sr0, eSize)
        shapeCount = if (p < 0.01f) 1f else 2f
        // Pronounced liquid neck while p in 0.04..0.82, snaps cleanly at 0.84!
        val neckT = if (p in 0.04f..0.84f) {
          val u = (p - 0.04f) / 0.80f
          sin(u.toDouble() * PI).toFloat().coerceAtLeast(0f).toDouble().pow(0.68).toFloat()
        } else 0f
        effK = kBase * 1.35f * neckT
        blendB = smoothstepF(0.18f, 0.72f, p)
      }

      "unfold_morph" -> {
        // Popover: single body unfolds right from trigger button into popover card & settles!
        val e = easeOutBack(p, 0.82f)
        val eRad = easeOutCubic(p)
        val srcCx = px0 + pw0 * 0.5f; val srcCy = py0 + ph0 * 0.5f
        val dstCx = sx0 + sw0 * 0.5f; val dstCy = sy0 + sh0 * 0.5f
        r0x = lerp(srcCx, dstCx, e.coerceIn(0f, 1.05f))
        r0y = lerp(srcCy, dstCy, e.coerceIn(0f, 1.05f))
        r0hw = max(lerp(pw0 * 0.5f, sw0 * 0.5f, e), 4f)
        r0hh = max(lerp(ph0 * 0.5f, sh0 * 0.5f, e), 4f)
        rad0 = min(lerp(pr0, sr0, eRad), min(r0hw, r0hh))
        shapeCount = 1f
        effK = 0f
        blendB = 0f
      }

      "grow_morph" -> {
        // Menu: asymmetric leading-edge spring (edge toward menu sprints ahead, trigger edge trails!)
        val eLead = easeOutBack(p, 0.92f).coerceIn(0f, 1.06f)
        val eTrail = easeInOutCubic(p)
        val srcL = px0; val srcR = px0 + pw0; val srcT = py0; val srcB = py0 + ph0
        val dstL = sx0; val dstR = sx0 + sw0; val dstT = sy0; val dstB = sy0 + sh0
        val growingDown = (dstT + dstB) >= (srcT + srcB)
        val curT = if (growingDown) lerp(srcT, dstT, eTrail) else lerp(srcT, dstT, eLead)
        val curB = if (growingDown) lerp(srcB, dstB, eLead) else lerp(srcB, dstB, eTrail)
        val curL = lerp(srcL, dstL, eLead)
        val curR = lerp(srcR, dstR, eLead)
        r0x = (curL + curR) * 0.5f
        r0y = (curT + curB) * 0.5f
        r0hw = max((curR - curL) * 0.5f, 4f)
        r0hh = max((curB - curT) * 0.5f, 4f)
        rad0 = min(lerp(pr0, sr0, easeOutCubic(p)), min(r0hw, r0hh))
        shapeCount = 1f
        effK = 0f
        blendB = 0f
      }

      "pinch_right" -> {
        // Input clear X droplet: pinches off right end of glass field when text is present!
        val e = easeOutCubic(p)
        val dropD = ph0
        val cy = height * 0.5f
        val fullW = max(pw0, ph0 * 2f)
        val shrunkW = max(fullW - (dropD + gapPx) * e, ph0)
        val leftX = px0
        r0x = leftX + shrunkW * 0.5f
        r0y = cy
        r0hw = shrunkW * 0.5f
        r0hh = ph0 * 0.5f
        rad0 = min(pr0, r0hh)

        val startDropCx = leftX + fullW - dropD * 0.5f - dropD * 0.35f
        val endDropCx = leftX + fullW - dropD * 0.5f
        r1x = lerp(startDropCx, endDropCx, e)
        r1y = cy
        val s = lerp(0.55f, 1.0f, e)
        r1hw = dropD * 0.5f * s
        r1hh = dropD * 0.5f * s
        rad1 = r1hh
        shapeCount = if (p < 0.02f) 1f else 2f
        val arch = sin(p.toDouble() * PI).toFloat().coerceAtLeast(0f).toDouble().pow(0.75).toFloat()
        effK = kBase * 0.85f * arch
        blendB = 0f
      }

      "bud_row" -> {
        // Search multi-layer droplets: 1..4 circular droplets bud off right end in a connected liquid string!
        val nDrops = dropletCount.coerceIn(1, 4)
        val e = easeOutCubic(p)
        val dropD = ph0
        val cy = height * 0.5f
        val totalBudSpace = nDrops * (dropD + gapPx)
        val fullW = max(pw0, ph0 * 2.5f)
        val fieldW = max(fullW - totalBudSpace * e, ph0 * 2.2f)
        val leftX = px0

        r0x = leftX + fieldW * 0.5f
        r0y = cy
        r0hw = fieldW * 0.5f
        r0hh = ph0 * 0.5f
        rad0 = min(pr0, r0hh)

        shapeCount = if (p < 0.02f) 1f else (1 + nDrops).toFloat()
        val arch = sin(p.toDouble() * PI).toFloat().coerceAtLeast(0f).toDouble().pow(0.72).toFloat()
        effK = kBase * 0.90f * arch
        blendB = 0f

        for (i in 0 until nDrops) {
          val stagger = ((p - i * 0.09f) / max(1f - (nDrops - 1) * 0.09f, 0.4f)).coerceIn(0f, 1f)
          val ei = easeOutCubic(stagger)
          val targetCx = leftX + fieldW + gapPx + dropD * 0.5f + i * (dropD + gapPx)
          val originCx = leftX + fieldW - dropD * 0.45f
          val cx = lerp(originCx, targetCx, ei)
          val rad = dropD * 0.5f * lerp(0.50f, 1.0f, ei)
          when (i) {
            0 -> { r1x = cx; r1y = cy; r1hw = rad; r1hh = rad; rad1 = rad }
            1 -> { r2x = cx; r2y = cy; r2hw = rad; r2hh = rad; rad2 = rad }
            2 -> { r3x = cx; r3y = cy; r3hw = rad; r3hh = rad; rad3 = rad }
            3 -> { r4x = cx; r4y = cy; r4hw = rad; r4hh = rad; rad4 = rad }
          }
        }
      }
    }

    val effAlphaA = if (tintAlphaA > 0.001f) tintAlphaA else tintA[3]
    val effAlphaB = if (tintAlphaB > 0.001f) tintAlphaB else if (tintB[3] > 0.001f) tintB[3] else effAlphaA
    val bR = if (tintColorB.isNotBlank()) tintB[0] else tintA[0]
    val bG = if (tintColorB.isNotBlank()) tintB[1] else tintA[1]
    val bB = if (tintColorB.isNotBlank()) tintB[2] else tintA[2]

    shader.setFloatUniform("uSize", width.toFloat(), height.toFloat())
    shader.setFloatUniform("uDensity", dens)
    shader.setFloatUniform("uDark", if (isDark) 1f else 0f)
    shader.setFloatUniform("uSurfaceMode", surfaceMode)
    shader.setFloatUniform("uRefract", refraction)
    shader.setFloatUniform("uFrost", frost)
    shader.setFloatUniform("uSmoothK", effK)
    shader.setFloatUniform("uTintA", tintA[0], tintA[1], tintA[2], effAlphaA)
    shader.setFloatUniform("uTintB", bR, bG, bB, effAlphaB)
    shader.setFloatUniform("uShapeCount", shapeCount)
    shader.setFloatUniform("uR0", r0x, r0y, r0hw, r0hh)
    shader.setFloatUniform("uRad0", rad0)
    shader.setFloatUniform("uR1", r1x, r1y, r1hw, r1hh)
    shader.setFloatUniform("uRad1", rad1)
    shader.setFloatUniform("uR2", r2x, r2y, r2hw, r2hh)
    shader.setFloatUniform("uRad2", rad2)
    shader.setFloatUniform("uR3", r3x, r3y, r3hw, r3hh)
    shader.setFloatUniform("uRad3", rad3)
    shader.setFloatUniform("uR4", r4x, r4y, r4hw, r4hh)
    shader.setFloatUniform("uRad4", rad4)
    shader.setFloatUniform("uBlendB", blendB)

    node.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "uBackdrop"))
    canvas.drawRenderNode(node)
  }

  private fun smoothstepF(e0: Float, e1: Float, x: Float): Float {
    val t = ((x - e0) / max(e1 - e0, 0.0001f)).coerceIn(0f, 1f)
    return t * t * (3f - 2f * t)
  }

  private fun drawFallback(canvas: Canvas) {
    val dens = resources.displayMetrics.density
    fbPaint.color = if (isDark) Color.argb(215, 28, 30, 36) else Color.argb(235, 255, 255, 255)
    fbRect.set(primaryX * dens, primaryY * dens, (primaryX + primaryW) * dens, (primaryY + primaryH) * dens)
    canvas.drawRoundRect(fbRect, primaryRadius * dens, primaryRadius * dens, fbPaint)
  }

  override fun dispatchDraw(canvas: Canvas) {
    pendingInvalidation = false
    if (!isDrawing && width > 2 && height > 2) {
      isDrawing = true
      try {
        val backdrop = LiquidGlassRegistry.getBackdrop(groupId)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backdrop != null && !backdrop.isRecording && !isDescendantOf(backdrop) && canvas.isHardwareAccelerated && runtimeShader != null && effectNode != null) {
          try {
            drawNativeMetaball(canvas, backdrop)
          } catch (_: Throwable) {
            drawFallback(canvas)
          }
        } else {
          drawFallback(canvas)
        }
      } finally {
        isDrawing = false
      }
    }
    super.dispatchDraw(canvas)
  }
}

class LiquidGlassMetaballModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LiquidGlassMetaball")
    Constant("isSupported") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU }
    View(LiquidGlassMetaballView::class) {
      Prop("groupId") { v: LiquidGlassMetaballView, s: String -> v.groupId = s }
      Prop("mode") { v: LiquidGlassMetaballView, s: String -> v.mode = s }
      Prop("isDark") { v: LiquidGlassMetaballView, b: Boolean -> v.isDark = b }
      Prop("surfaceMode") { v: LiquidGlassMetaballView, f: Float -> v.surfaceMode = f }
      Prop("refraction") { v: LiquidGlassMetaballView, f: Float -> v.refraction = f }
      Prop("frost") { v: LiquidGlassMetaballView, f: Float -> v.frost = f }
      Prop("primaryX") { v: LiquidGlassMetaballView, f: Float -> v.primaryX = f }
      Prop("primaryY") { v: LiquidGlassMetaballView, f: Float -> v.primaryY = f }
      Prop("primaryW") { v: LiquidGlassMetaballView, f: Float -> v.primaryW = f }
      Prop("primaryH") { v: LiquidGlassMetaballView, f: Float -> v.primaryH = f }
      Prop("primaryRadius") { v: LiquidGlassMetaballView, f: Float -> v.primaryRadius = f }
      Prop("secondaryX") { v: LiquidGlassMetaballView, f: Float -> v.secondaryX = f }
      Prop("secondaryY") { v: LiquidGlassMetaballView, f: Float -> v.secondaryY = f }
      Prop("secondaryW") { v: LiquidGlassMetaballView, f: Float -> v.secondaryW = f }
      Prop("secondaryH") { v: LiquidGlassMetaballView, f: Float -> v.secondaryH = f }
      Prop("secondaryRadius") { v: LiquidGlassMetaballView, f: Float -> v.secondaryRadius = f }
      Prop("dropletCount") { v: LiquidGlassMetaballView, n: Int -> v.dropletCount = n }
      Prop("dropletGap") { v: LiquidGlassMetaballView, f: Float -> v.dropletGap = f }
      Prop("smoothK") { v: LiquidGlassMetaballView, f: Float -> v.smoothK = f }
      Prop("tintColorA") { v: LiquidGlassMetaballView, s: String -> v.tintColorA = s }
      Prop("tintAlphaA") { v: LiquidGlassMetaballView, f: Float -> v.tintAlphaA = f }
      Prop("tintColorB") { v: LiquidGlassMetaballView, s: String -> v.tintColorB = s }
      Prop("tintAlphaB") { v: LiquidGlassMetaballView, f: Float -> v.tintAlphaB = f }
      Prop("active") { v: LiquidGlassMetaballView, b: Boolean -> v.active = b }
    }
  }
}
