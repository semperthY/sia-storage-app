package com.semperthy.siastorage.tanix

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.View
import kotlin.math.roundToInt

// React Native Pressable handles clicks from Android but its background can
// cover Android's default focus highlight. A view overlay follows scrolling
// and never takes key events away from an editor or a system dialog.
internal fun installRemoteFocus(decor: View) {
  val density = decor.resources.displayMetrics.density
  val ring = GradientDrawable().apply {
    setColor(Color.TRANSPARENT)
    setStroke((3 * density).roundToInt(), Color.rgb(113, 237, 213))
    cornerRadius = 8 * density
  }
  val resize = View.OnLayoutChangeListener { view, _, _, _, _, _, _, _, _ ->
    ring.setBounds(0, 0, view.width, view.height)
  }
  var marked: View? = null
  fun show(next: View?) {
    marked?.let {
      it.overlay.remove(ring)
      it.removeOnLayoutChangeListener(resize)
    }
    marked = next?.takeIf { it.isClickable || it is android.widget.EditText }
    marked?.let {
      ring.setBounds(0, 0, it.width, it.height)
      it.addOnLayoutChangeListener(resize)
      it.overlay.add(ring)
    }
  }
  decor.viewTreeObserver.addOnGlobalFocusChangeListener { _, next ->
    show(if (decor.isInTouchMode) null else next)
  }
  decor.viewTreeObserver.addOnTouchModeChangeListener { touch ->
    show(if (touch) null else decor.findFocus())
  }
}
