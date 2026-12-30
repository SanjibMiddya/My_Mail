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
import android.view.animation.PathInterpolator
import androidx.annotation.RequiresApi
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs
import kotlin.math.min

private const val LIQUID_GLASS_CONTROL_AGSL = """
uniform shader uBackdrop;
uniform float2 uSize;
uniform float uDensity;
uniform float uControlType;   // 0=switch, 1=slider, 2=checkbox
uniform float uDark;
uniform float uValue;         // 0..1 smooth animated value / checked
uniform float uLensOpen;      // 0..1 smooth animated lens swell & clarity
uniform float uStretch;       // -1..1 gentle velocity stretch
uniform float uShapeCircle;   // 0=rounded square checkbox, 1=circle
uniform float uTrackW;        // track/well width in px
uniform float uTrackH;        // track/well height in px
uniform float3 uAccent;       // accent RGB 0..1
uniform float uRestFrost;     // 1=solid white pill at rest, 0=always clear glass

float sdRoundRect(float2 p, float2 b, float r) {
  float2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

float sdSegment(float2 p, float2 a, float2 b) {
  float2 pa = p - a;
  float2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

// Evaluates the real backdrop + the control's track/fill/well/checkmark at ANY coordinate p.
// Calling this at refracted coordinates bends BOTH the control track AND the backdrop behind it!
float4 evalControlScene(float2 p, float2 center, float2 maxC) {
  float3 bg = float3(uBackdrop.eval(clamp(p, float2(1.0), maxC)).rgb);
  float2 rel = p - center;

  if (uControlType < 0.5) {
    // 0: SWITCH TRACK
    float2 tb = float2(uTrackW * 0.5, uTrackH * 0.5);
    float dT = sdRoundRect(rel, tb, tb.y);
    float aT = smoothstep(1.0, -1.0, dT);
    if (aT > 0.001) {
      float3 offCol = uDark > 0.5 ? float3(0.24, 0.25, 0.29) : float3(0.79, 0.81, 0.85);
      float3 trackCol = mix(offCol, uAccent, clamp(uValue, 0.0, 1.0));
      float innerDepth = smoothstep(4.5 * uDensity, 0.0, max(-dT, 0.0));
      float topShade = clamp(-rel.y / max(tb.y, 1.0), 0.0, 1.0);
      trackCol *= (1.0 - innerDepth * (0.06 + 0.10 * topShade));
      return float4(mix(bg, trackCol, aT), aT);
    }
    return float4(bg, 0.0);
  } else if (uControlType < 1.5) {
    // 1: RANGE SLIDER TRACK + COLORED FILL
    float2 tb = float2(uTrackW * 0.5, uTrackH * 0.5);
    float dT = sdRoundRect(rel, tb, tb.y);
    float aT = smoothstep(1.0, -1.0, dT);
    if (aT > 0.001) {
      float3 offCol = uDark > 0.5
        ? mix(bg, float3(1.0, 1.0, 1.0), 0.16)
        : mix(bg, float3(0.0, 0.0, 0.0), 0.11);
      float fillX = -tb.x + uTrackW * clamp(uValue, 0.0, 1.0);
      float fillMask = smoothstep(1.0, -1.0, rel.x - fillX);
      float3 trackCol = mix(offCol, uAccent, fillMask);
      float innerShade = smoothstep(2.6 * uDensity, 0.0, max(-dT, 0.0)) * 0.08;
      trackCol *= (1.0 - innerShade);
      return float4(mix(bg, trackCol, aT), aT);
    }
    return float4(bg, 0.0);
  } else {
    // 2: CHECKBOX WELL + ACCENT FILL + ANALYTICAL SELF-DRAWING CHECKMARK
    float halfS = uTrackH * 0.5;
    float rad = mix(uTrackH * 0.30, halfS, uShapeCircle);
    float dW = sdRoundRect(rel, float2(halfS, halfS), rad);
    float aW = smoothstep(1.0, -1.0, dW);
    if (aW > 0.001) {
      float3 emptyCol = uDark > 0.5
        ? mix(bg, float3(1.0, 1.0, 1.0), 0.10)
        : mix(bg, float3(0.0, 0.0, 0.0), 0.07);
      float borderRing = smoothstep(1.8 * uDensity, 0.4 * uDensity, max(-dW, 0.0));
      float3 borderCol = uDark > 0.5 ? float3(0.45, 0.48, 0.54) : float3(0.58, 0.61, 0.67);
      emptyCol = mix(emptyCol, borderCol, borderRing * 0.65);

      float v = clamp(uValue, 0.0, 1.0);
      float3 wellCol = mix(emptyCol, uAccent, v);

      // Analytical self-drawing checkmark (2 segments: A->B then B->C)
      if (v > 0.04) {
        float2 q = rel / max(uTrackH, 1.0);
        float2 ptA = float2(-0.25, 0.02);
        float2 ptB = float2(-0.06, 0.21);
        float2 ptC = float2(0.27, -0.19);
        float p1 = clamp(v / 0.42, 0.0, 1.0);
        float p2 = clamp((v - 0.38) / 0.62, 0.0, 1.0);
        float dCheck = sdSegment(q, ptA, mix(ptA, ptB, p1));
        if (p2 > 0.001) {
          dCheck = min(dCheck, sdSegment(q, ptB, mix(ptB, ptC, p2)));
        }
        float strokeR = 0.068;
        float aa = 1.25 / max(uTrackH, 1.0);
        float checkA = smoothstep(strokeR + aa, strokeR - aa, dCheck) * smoothstep(0.04, 0.18, v);
        wellCol = mix(wellCol, float3(1.0, 1.0, 1.0), checkA);
      }
      return float4(mix(bg, wellCol, aW), aW);
    }
    return float4(bg, 0.0);
  }
}

half4 main(float2 fragCoord) {
  float2 safeSize = max(uSize, float2(2.0));
  float2 maxC = safeSize - float2(1.0);
  float2 center = safeSize * 0.5;
  float v = clamp(uValue, 0.0, 1.0);
  float openL = clamp(uLensOpen, 0.0, 1.0);
  float absSt = min(abs(uStretch), 1.0);

  // Compute lens center, half-extents, corner radius & optical clarity per control type
  float2 lensC = center;
  float2 lensB = float2(10.0, 10.0);
  float lensR = 10.0;
  float clarity = 0.0;

  if (uControlType < 0.5) {
    // Switch knob: exact liquid-glass-main proportions (TRACK 137x60, KNOB 81x51 -> aspect 1.588)
    float pad = uTrackH * 0.075;
    float restH = max(uTrackH - pad * 2.0, 8.0);
    float restW = restH * 1.588;
    float travel = max(uTrackW - restW - pad * 2.0, 1.0);
    lensC.x = center.x - travel * 0.5 + v * travel;
    float growW = mix(1.0, 1.38, openL);
    float growH = mix(1.0, 1.34, openL);
    lensB = float2(restW * 0.5 * growW, restH * 0.5 * growH);
    lensR = min(lensB.x, lensB.y);
    clarity = mix(1.0 - uRestFrost, 1.0, openL);
  } else if (uControlType < 1.5) {
    // RangeSlider thumb: crisp white pill at rest -> wide sleek crystal lens when held
    float restW = 34.0 * uDensity;
    float restH = max(uTrackH * 1.65, 20.0 * uDensity);
    float openW = 54.0 * uDensity;
    float openH = max(uTrackH * 2.45, 30.0 * uDensity);
    lensC.x = center.x - uTrackW * 0.5 + v * uTrackW;
    float hw = mix(restW, openW, openL) * 0.5;
    float hh = mix(restH, openH, openL) * 0.5;
    lensB = float2(hw, hh);
    lensR = min(lensB.x, lensB.y);
    clarity = mix(1.0 - uRestFrost, 1.0, openL);
  } else {
    // Checkbox: exact liquid-glass-main CAP=1.20 overhanging crystal cap, swells 1.16x on press
    float capHalf = uTrackH * 0.5 * mix(1.20, 1.36, openL);
    lensB = float2(capHalf, capHalf);
    lensR = mix(capHalf * 0.60, capHalf, uShapeCircle);
    clarity = 1.0;
  }

  float4 sceneBase = evalControlScene(fragCoord, center, maxC);
  float dLens = sdRoundRect(fragCoord - lensC, lensB, lensR);

  // Soft elevated shadow directly under lens (zero Android box artifact!)
  float dShad = sdRoundRect(fragCoord - (lensC + float2(0.0, 2.8 * uDensity)), lensB, lensR);
  float shadBand = smoothstep(8.5 * uDensity, -2.0 * uDensity, dShad);
  float shadA = shadBand * shadBand * (uDark > 0.5 ? 0.36 : 0.16) * (1.0 - 0.35 * clarity);

  float lensA = smoothstep(1.0, -0.85, dLens);
  if (lensA < 0.002) {
    float outA = max(sceneBase.a, shadA);
    if (outA < 0.002) return half4(0.0);
    float3 outRgb = mix(sceneBase.rgb, float3(0.0), shadA * 0.85);
    return half4(half3(outRgb * outA), half(outA));
  }

  // Inside the lens: compute analytic SDF outward normal
  float distInside = max(-dLens, 0.0);
  float eps = 1.0;
  float gx = sdRoundRect(fragCoord + float2(eps, 0.0) - lensC, lensB, lensR)
           - sdRoundRect(fragCoord - float2(eps, 0.0) - lensC, lensB, lensR);
  float gy = sdRoundRect(fragCoord + float2(0.0, eps) - lensC, lensB, lensR)
           - sdRoundRect(fragCoord - float2(0.0, eps) - lensC, lensB, lensR);
  float2 grad = float2(gx, gy);
  float gLen = length(grad);
  float2 n = gLen > 0.001 ? (grad / gLen) : float2(0.0, -1.0);

  float minB = min(lensB.x, lensB.y);
  float isCb = step(1.5, uControlType);
  float rimW = isCb > 0.5
    ? clamp(minB * 0.42, 4.0 * uDensity, 14.0 * uDensity)
    : clamp(minB * 0.58, 7.0 * uDensity, 22.0 * uDensity);
  float rimRamp = smoothstep(rimW, 0.0, distInside);
  float edgeGuard = smoothstep(0.0, 2.0 * uDensity, distInside);

  // Genuine optical refraction: gentle outer bevel on Checkbox (keeps checkmark razor-sharp!),
  // strong curved lens magnification on Switch & RangeSlider!
  float magGain = isCb > 0.5 ? -0.045 : -0.10;
  float bendGain = isCb > 0.5 ? mix(0.34, 0.52, openL) : 0.64;
  float2 magShift = (fragCoord - lensC) * (magGain * clarity);
  float bendPx = pow(rimRamp, 1.80) * rimW * bendGain * clarity * edgeGuard;
  float2 sCoord = fragCoord + magShift - n * bendPx;

  float dispPx = (isCb > 0.5 ? 0.055 : 0.088) * rimRamp * rimRamp * rimW * clarity * edgeGuard;
  float3 refracted;
  if (dispPx > 0.16 && clarity > 0.05) {
    refracted = float3(
      evalControlScene(sCoord - n * dispPx, center, maxC).r,
      evalControlScene(sCoord, center, maxC).g,
      evalControlScene(sCoord + n * dispPx, center, maxC).b
    );
  } else {
    refracted = evalControlScene(sCoord, center, maxC).rgb;
  }

  // Vibrancy boost inside clear glass
  float luma = dot(refracted, float3(0.2126, 0.7152, 0.0722));
  refracted = clamp(mix(float3(luma), refracted, 1.0 + 0.28 * clarity), 0.0, 1.0);

  // Crisp luminous Apple white pill at rest vs pure crystal glass when open
  float2 uv = (fragCoord - lensC) / max(lensB, float2(1.0));
  float3 whitePill = mix(float3(0.99, 0.995, 1.0), float3(0.92, 0.94, 0.97), clamp(uv.y * 0.5 + 0.5, 0.0, 1.0) * 0.35);
  float3 col = mix(whitePill, refracted, clarity);

  // Directional Fresnel specular rim + caustic glow + soft top dome sheen
  float2 lightDir = normalize(float2(-0.34, -0.94));
  float ndl = dot(n, lightDir);
  float rimLine = smoothstep(2.4 * uDensity * 0.55, 0.0, distInside);
  float rimGlow = smoothstep(7.0 * uDensity * 0.55, 0.0, distInside);
  float topSpec = pow(max(ndl, 0.0), 1.65) * rimGlow;
  float botSpec = pow(max(-ndl, 0.0), 2.0) * rimGlow * 0.50;
  float caustic = smoothstep(10.0 * uDensity * 0.5, 2.0 * uDensity * 0.5, distInside)
                * smoothstep(0.0, 2.0 * uDensity * 0.5, distInside)
                * pow(max(-ndl, 0.0), 1.5) * 0.20 * clarity;
  float innerDark = smoothstep(5.5 * uDensity * 0.5, 0.0, distInside) * max(-ndl, 0.0) * (uDark > 0.5 ? 0.14 : 0.07);
  col *= (1.0 - innerDark);

  float specAmt = clarity * (
    rimLine * (uDark > 0.5 ? 0.44 : 0.34)
    + topSpec * (uDark > 0.5 ? 0.46 : 0.42)
    + botSpec * (uDark > 0.5 ? 0.24 : 0.18)
    + caustic
  ) + (1.0 - clarity) * (rimLine * 0.14 + topSpec * 0.10);
  col = clamp(col + float3(specAmt), 0.0, 1.0);

  // Hairline dark outer definition on light surfaces so white pill stays crisp
  if (uDark < 0.5) {
    float outerEdge = smoothstep(1.3 * uDensity * 0.5, 0.0, distInside);
    col = mix(col, col * 0.88, outerEdge * 0.38);
  }

  float underA = max(sceneBase.a, shadA);
  float3 underRgb = mix(sceneBase.rgb, float3(0.0), shadA * 0.85);
  float outA = lensA + underA * (1.0 - lensA);
  float3 outRgb = col * lensA + underRgb * underA * (1.0 - lensA);
  return half4(half3(outRgb), half(outA));
}
"""

class LiquidGlassControlView(context: Context, appContext: AppContext) :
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

  var controlType: String = "switch"
    set(value) { if (field != value) { field = value; invalidate() } }

  var isDark: Boolean = true
    set(value) { if (field != value) { field = value; invalidate() } }

  var accentHex: String = "#3291FF"
    set(value) {
      if (field != value) {
        field = value
        parseAccent(value)
        invalidate()
      }
    }

  var shapeCircle: Boolean = false
    set(value) { if (field != value) { field = value; invalidate() } }

  var trackWidthDp: Float = 56f
    set(value) { if (field != value) { field = value; invalidate() } }

  var trackHeightDp: Float = 30f
    set(value) { if (field != value) { field = value; invalidate() } }

  var restFrost: Float = 1.0f
    set(value) {
      val c = value.coerceIn(0f, 1f)
      if (field != c) { field = c; invalidate() }
    }

  private var targetValue: Float = 0f
  private var animValue: Float = 0f
  private var valueInitialized = false
  private var valueAnimator: ValueAnimator? = null

  var value: Float = 0f
    set(v) {
      val c = v.coerceIn(0f, 1f)
      field = c
      if (!valueInitialized) {
        valueInitialized = true
        targetValue = c
        animValue = c
        invalidate()
        return
      }
      if (abs(c - targetValue) < 0.0005f) return
      targetValue = c
      if (directScrub) {
        valueAnimator?.cancel()
        animValue = c
        invalidate()
      } else {
        animateValueTo(c)
      }
    }

  var directScrub: Boolean = false

  private var animLensOpen: Float = 0f
  private var lensAnimator: ValueAnimator? = null

  var lensPressed: Boolean = false
    set(v) {
      if (field == v) return
      field = v
      animateLensTo(if (v) 1f else 0f)
    }

  var stretch: Float = 0f
    set(v) {
      val c = v.coerceIn(-1f, 1f)
      if (abs(field - c) > 0.005f) {
        field = c
        invalidate()
      }
    }

  private var accR = 0.196f
  private var accG = 0.569f
  private var accB = 1.0f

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
        runtimeShader = RuntimeShader(LIQUID_GLASS_CONTROL_AGSL)
        effectNode = RenderNode("LiquidGlassControlNode")
      } catch (_: Throwable) {
        runtimeShader = null
        effectNode = null
      }
    }
  }

  private fun parseAccent(hex: String) {
    try {
      val c = Color.parseColor(hex.trim())
      accR = Color.red(c) / 255f
      accG = Color.green(c) / 255f
      accB = Color.blue(c) / 255f
    } catch (_: Throwable) {
      accR = 0.196f; accG = 0.569f; accB = 1.0f
    }
  }

  private fun animateValueTo(target: Float) {
    valueAnimator?.cancel()
    val start = animValue
    val isSwitch = controlType == "switch"
    val dur = if (isSwitch) 290L else 220L
    // For switch tap transitions, smoothly open the magnifying lens mid-flight then settle!
    if (isSwitch && !lensPressed) {
      animateLensPulse()
    }
    valueAnimator = ValueAnimator.ofFloat(start, target).apply {
      duration = dur
      interpolator = PathInterpolator(0.22f, 1.0f, 0.36f, 1.0f)
      addUpdateListener { va ->
        animValue = va.animatedValue as Float
        invalidate()
      }
    }.also { it.start() }
  }

  private fun animateLensTo(target: Float) {
    lensAnimator?.cancel()
    val start = animLensOpen
    lensAnimator = ValueAnimator.ofFloat(start, target).apply {
      duration = if (target > start) 210L else 260L
      interpolator = PathInterpolator(0.22f, 1.0f, 0.36f, 1.0f)
      addUpdateListener { va ->
        animLensOpen = va.animatedValue as Float
        invalidate()
      }
    }.also { it.start() }
  }

  private fun animateLensPulse() {
    lensAnimator?.cancel()
    lensAnimator = ValueAnimator.ofFloat(0f, 1f, 0f).apply {
      duration = 320L
      interpolator = PathInterpolator(0.32f, 0.0f, 0.24f, 1.0f)
      addUpdateListener { va ->
        animLensOpen = va.animatedValue as Float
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
    valueAnimator?.cancel(); valueAnimator = null
    lensAnimator?.cancel(); lensAnimator = null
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

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun drawNativeControl(canvas: Canvas, backdropView: LiquidGlassBackdropView?) {
    val shader = runtimeShader ?: return
    val node = effectNode ?: return

    val hasValidBg = backdropView != null &&
      backdropView.backdropNode?.hasDisplayList() == true &&
      !backdropView.isRecording &&
      !isDescendantOf(backdropView)

    var matrixChanged = width != lastW || height != lastH
    var bgVer = -1L
    if (hasValidBg && backdropView != null) {
      mSurf.reset()
      transformMatrixToGlobal(mSurf)
      if (mSurf.invert(mSurfInv)) {
        mBg.reset()
        backdropView.transformMatrixToGlobal(mBg)
        mBgToSurf.set(mSurfInv)
        mBgToSurf.preConcat(mBg)
        mBgToSurf.getValues(surfVals)
        if (!matrixChanged) {
          for (i in 0 until 9) {
            if (abs(surfVals[i] - lastSurfVals[i]) > 0.001f) { matrixChanged = true; break }
          }
        }
        bgVer = backdropView.backdropVersion
      }
    }

    if (matrixChanged || bgVer != lastBackdropVersion || !node.hasDisplayList()) {
      node.setPosition(0, 0, width, height)
      node.setClipToBounds(true)
      val rec = node.beginRecording(width, height)
      try {
        rec.drawColor(if (isDark) Color.rgb(12, 12, 16) else Color.WHITE)
        val bgNode = if (hasValidBg) backdropView?.backdropNode else null
        if (bgNode != null) {
          rec.concat(mBgToSurf)
          rec.drawRenderNode(bgNode)
        }
      } finally {
        node.endRecording()
      }
      lastW = width; lastH = height
      System.arraycopy(surfVals, 0, lastSurfVals, 0, 9)
      lastBackdropVersion = bgVer
    }

    val dens = resources.displayMetrics.density
    val typeCode = when (controlType) {
      "slider" -> 1f
      "checkbox" -> 2f
      else -> 0f
    }

    shader.setFloatUniform("uSize", width.toFloat(), height.toFloat())
    shader.setFloatUniform("uDensity", dens)
    shader.setFloatUniform("uControlType", typeCode)
    shader.setFloatUniform("uDark", if (isDark) 1f else 0f)
    shader.setFloatUniform("uValue", animValue.coerceIn(0f, 1f))
    shader.setFloatUniform("uLensOpen", animLensOpen.coerceIn(0f, 1f))
    shader.setFloatUniform("uStretch", stretch)
    shader.setFloatUniform("uShapeCircle", if (shapeCircle) 1f else 0f)
    shader.setFloatUniform("uTrackW", trackWidthDp * dens)
    shader.setFloatUniform("uTrackH", trackHeightDp * dens)
    shader.setFloatUniform("uAccent", accR, accG, accB)
    shader.setFloatUniform("uRestFrost", restFrost)

    node.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "uBackdrop"))
    canvas.drawRenderNode(node)
  }

  private fun drawFallbackControl(canvas: Canvas) {
    val dens = resources.displayMetrics.density
    val cx = width * 0.5f
    val cy = height * 0.5f
    val tw = trackWidthDp * dens
    val th = trackHeightDp * dens
    fbPaint.color = if (animValue > 0.5f) {
      Color.rgb((accR * 255).toInt(), (accG * 255).toInt(), (accB * 255).toInt())
    } else if (isDark) {
      Color.rgb(64, 66, 74)
    } else {
      Color.rgb(206, 210, 218)
    }
    fbRect.set(cx - tw * 0.5f, cy - th * 0.5f, cx + tw * 0.5f, cy + th * 0.5f)
    canvas.drawRoundRect(fbRect, th * 0.5f, th * 0.5f, fbPaint)
  }

  override fun dispatchDraw(canvas: Canvas) {
    pendingInvalidation = false
    if (!isDrawing && width > 2 && height > 2) {
      isDrawing = true
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && canvas.isHardwareAccelerated && runtimeShader != null && effectNode != null) {
          try {
            drawNativeControl(canvas, LiquidGlassRegistry.getBackdrop(groupId))
          } catch (_: Throwable) {
            drawFallbackControl(canvas)
          }
        } else {
          drawFallbackControl(canvas)
        }
      } finally {
        isDrawing = false
      }
    }
    super.dispatchDraw(canvas)
  }
}

class LiquidGlassControlModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LiquidGlassControl")
    Constant("isSupported") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU }
    View(LiquidGlassControlView::class) {
      Prop("groupId") { v: LiquidGlassControlView, s: String -> v.groupId = s }
      Prop("controlType") { v: LiquidGlassControlView, s: String -> v.controlType = s }
      Prop("isDark") { v: LiquidGlassControlView, b: Boolean -> v.isDark = b }
      Prop("accentColor") { v: LiquidGlassControlView, s: String -> v.accentHex = s }
      Prop("shapeCircle") { v: LiquidGlassControlView, b: Boolean -> v.shapeCircle = b }
      Prop("trackWidth") { v: LiquidGlassControlView, f: Float -> v.trackWidthDp = f }
      Prop("trackHeight") { v: LiquidGlassControlView, f: Float -> v.trackHeightDp = f }
      Prop("restFrost") { v: LiquidGlassControlView, f: Float -> v.restFrost = f }
      Prop("value") { v: LiquidGlassControlView, f: Float -> v.value = f }
      Prop("directScrub") { v: LiquidGlassControlView, b: Boolean -> v.directScrub = b }
      Prop("pressed") { v: LiquidGlassControlView, b: Boolean -> v.lensPressed = b }
      Prop("stretch") { v: LiquidGlassControlView, f: Float -> v.stretch = f }
    }
  }
}
