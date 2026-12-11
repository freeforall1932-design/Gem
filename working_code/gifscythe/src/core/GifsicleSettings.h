// GifsicleSettings.h - Structured settings that mirror the Gifscythe UI
// controls. Every field maps to a gifsicle command-line option. Keeping the
// "what the user set" separate from gifsicle's options lets us (a) expose a
// live raw-CLI pane (see GifsicleCommand), and (b) model the UI on XNConvert's
// ease-of-use while retaining full terminal control.
//
// This module is Qt-INDEPENDENT (STL only) so it compiles and is unit-tested
// without the GUI toolkit.
//
// Product: Gifscythe. This is the engine control layer.

#ifndef GIFSCYTHE_CORE_GIFSICLE_SETTINGS_H
#define GIFSCYTHE_CORE_GIFSICLE_SETTINGS_H

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace gs {

// ---- Mode: which top-level gifsicle mode to run (at most one) ----
enum class Mode {
  Auto,     // no explicit mode; gifsicle decides (merge by default)
  Merge,    // -m
  Batch,    // -b
  Explode,  // -e
};

// ---- Resize / scale ----
enum class ResizeKind {
  None,
  Fit,        // --resize-fit WxH
  Touch,      // --resize-touch WxH
  Exact,      // --resize WxH
  Scale,      // --scale XxY
  Width,      // --resize-width W
  Height,     // --resize-height H
};

// ---- Rotate ----
enum class Rotation { None, R90, R180, R270 };

// ---- Sentinels for the multi-state numeric controls ----
// The loop and thread controls are NOT plain numbers: a negative value means
// "say nothing to the engine" and a second negative value means "say the
// opposite thing". They are named here so the C++ core, the CLI, the Qt panel
// and the JS mirrors quote one contract instead of each file re-deriving "-2
// means play once" from a comment. (DS-06 / P0-2, U-63 / P1-40.)
inline constexpr int GS_THREADS_UNSET = -1;   // emit no -j   (engine default: 1 thread)
inline constexpr int GS_THREADS_AUTO  = 0;    // emit bare -j (engine default count = 8)

inline constexpr int GS_LOOPCOUNT_UNSET   = -1;  // emit no loop option
inline constexpr int GS_LOOPCOUNT_ONCE    = -2;  // emit --no-loopcount (play once)
inline constexpr int GS_LOOPCOUNT_FOREVER = 0;   // emit --loopcount=0
// The Netscape extension stores the count in 16 bits. Measured on the bundled
// 1.96: `--loopcount=65536` exits 0 and silently produces "loop forever".
inline constexpr int GS_LOOPCOUNT_MAX     = 65535;

// ---- The full set of UI-driven settings ----
struct Settings {
  // Mode
  Mode mode = Mode::Auto;

  // Info / verbose (not used to produce output, but part of the app)
  bool info = false;

  // ---- Frame / image ----
  bool interlace = false;
  bool flip_horizontal = false;
  bool flip_vertical = false;
  Rotation rotation = Rotation::None;
  unsigned position_x = 0;
  unsigned position_y = 0;
  bool has_position = false;

  // Crop
  bool crop = false;
  unsigned crop_x = 0;
  unsigned crop_y = 0;
  unsigned crop_w = 0;
  unsigned crop_h = 0;
  bool crop_transparency = false;

  // ---- Animation ----
  // delay_cs is in gifsicle units: 1/100 second (NOT milliseconds).
  int delay_cs = -1;              // -d, in 1/100 sec; -1 = unchanged
  int disposal = -1;              // -D, 0..7; -1 = unchanged
  // -l. FOUR states, named by GS_LOOPCOUNT_* above: -2 = play once
  // (--no-loopcount), -1 = unchanged, 0 = forever, 1..65535 = count. The upper
  // bound is the engine's own (a 16-bit Netscape field); larger values wrap.
  int loopcount = GS_LOOPCOUNT_UNSET;
  int optimize_level = -1;        // -O; -1 = none/unchanged, 0..3 (0 = off)
  bool unoptimize = false;        // -U
  // -j. THREE states, named by GS_THREADS_* above: -1 = say nothing (the
  // engine default, which is single-threaded), 0 = bare -j (auto, 8 threads),
  // >0 = -jN. Anything below -1 is a typo and Validate.h says so (DS-06/DS-09).
  int threads = GS_THREADS_UNSET;

  // ---- Whole-GIF ----
  int color_count = -1;           // -k, 2..256; -1 = unchanged
  bool dither = false;            // -f (default Floyd–Steinberg when true)
  std::string dither_method;      // "" = off; "floyd-steinberg"|"ro64"|... → --dither=X
  int lossy = -1;                 // --lossy; -1 = unchanged
  // gamma_str: "" = unchanged; "srgb"|"oklab"|"2.2" etc. (named or numeric)
  std::string gamma_str;
  double gamma = -1.0;            // legacy numeric; -1 = unchanged (used if gamma_str empty)
  std::string color_method;       // --color-method
  bool careful = false;           // --careful

  // Resize
  ResizeKind resize_kind = ResizeKind::None;
  unsigned resize_w = 0;
  unsigned resize_h = 0;
  double scale_x = 1.0;
  double scale_y = 1.0;
  std::string resize_method;      // --resize-method

  // Transparency / background color
  std::string background;         // --background COL (e.g. "#ffffff")
  std::string transparent;        // --transparent COL

  // Comments / names / extensions
  bool remove_comments = false;   // --no-comments
  bool remove_names = false;      // --no-names
  bool remove_extensions = false; // --no-extensions
  std::vector<std::string> comments; // --comment TEXT (per frame insert)

  // ---- Inputs / outputs ----
  std::vector<std::string> inputs;   // GIF files or frames "#0", etc.
  std::string output;                // -o FILE, or "" for stdout
  // -E. Only observable when the input already carries frame-name extensions:
  // the per-frame `--name` writer is deliberately NOT modelled (see the
  // "what the engine can do that this layer does not" table in the product
  // README, audit U-75 / P3-12), so `-E` and `-e` differ by suffix shape only.
  bool explode_by_name = false;
};

// Equality for round-trip tests (inputs/output/comments compared fully).
inline bool operator==(const Settings& a, const Settings& b) {
  return a.mode == b.mode
      && a.info == b.info
      && a.interlace == b.interlace
      && a.flip_horizontal == b.flip_horizontal
      && a.flip_vertical == b.flip_vertical
      && a.rotation == b.rotation
      && a.position_x == b.position_x
      && a.position_y == b.position_y
      && a.has_position == b.has_position
      && a.crop == b.crop
      && a.crop_x == b.crop_x && a.crop_y == b.crop_y
      && a.crop_w == b.crop_w && a.crop_h == b.crop_h
      && a.crop_transparency == b.crop_transparency
      && a.delay_cs == b.delay_cs
      && a.disposal == b.disposal
      && a.loopcount == b.loopcount
      && a.optimize_level == b.optimize_level
      && a.unoptimize == b.unoptimize
      && a.threads == b.threads
      && a.color_count == b.color_count
      && a.dither == b.dither
      && a.dither_method == b.dither_method
      && a.lossy == b.lossy
      && a.gamma_str == b.gamma_str
      && a.gamma == b.gamma
      && a.color_method == b.color_method
      && a.careful == b.careful
      && a.resize_kind == b.resize_kind
      && a.resize_w == b.resize_w && a.resize_h == b.resize_h
      && a.scale_x == b.scale_x && a.scale_y == b.scale_y
      && a.resize_method == b.resize_method
      && a.background == b.background
      && a.transparent == b.transparent
      && a.remove_comments == b.remove_comments
      && a.remove_names == b.remove_names
      && a.remove_extensions == b.remove_extensions
      && a.comments == b.comments
      && a.inputs == b.inputs
      && a.output == b.output
      && a.explode_by_name == b.explode_by_name;
}

inline bool operator!=(const Settings& a, const Settings& b) { return !(a == b); }

// S48-08: compute the exact output dimensions gifsicle produces for a resize
// setting (`reference_code/gifsicle/src/xform.c: resize_dimensions()`), so
// {DstWidth}/{DstHeight} templates and notes match actual encoded output for
// Fit/Touch/Width/Height/Exact/Scale.
inline void compute_resized_dimensions(unsigned src_w, unsigned src_h,
                                       const Settings& s,
                                       unsigned* out_w, unsigned* out_h) {
  if (!out_w || !out_h) return;
  *out_w = src_w;
  *out_h = src_h;
  if (src_w == 0 || src_h == 0 || s.resize_kind == ResizeKind::None) return;

  auto round_dim = [](double v) -> unsigned {
    if (v <= 0.5) return 1u;
    const unsigned long rounded = static_cast<unsigned long>(std::floor(v + 0.5));
    return rounded == 0 ? 1u : static_cast<unsigned>(std::min<unsigned long>(65535ul, rounded));
  };

  if (s.resize_kind == ResizeKind::Scale) {
    if (s.scale_x > 0.0) *out_w = round_dim(static_cast<double>(src_w) * s.scale_x);
    if (s.scale_y > 0.0) *out_h = round_dim(static_cast<double>(src_h) * s.scale_y);
    return;
  }

  double nw = 0.0;
  double nh = 0.0;
  switch (s.resize_kind) {
    case ResizeKind::Width:
      if (s.resize_w == 0) return;
      nw = static_cast<double>(s.resize_w);
      nh = static_cast<double>(src_h) * nw / static_cast<double>(src_w);
      break;
    case ResizeKind::Height:
      if (s.resize_h == 0) return;
      nh = static_cast<double>(s.resize_h);
      nw = static_cast<double>(src_w) * nh / static_cast<double>(src_h);
      break;
    case ResizeKind::Exact:
    case ResizeKind::Fit:
    case ResizeKind::Touch:
      nw = static_cast<double>(s.resize_w);
      nh = static_cast<double>(s.resize_h);
      if (nw < 0.5 && nh < 0.5) return;
      if (nw < 0.5) nw = static_cast<double>(src_w) * nh / static_cast<double>(src_h);
      else if (nh < 0.5) nh = static_cast<double>(src_h) * nw / static_cast<double>(src_w);
      if (s.resize_kind == ResizeKind::Fit || s.resize_kind == ResizeKind::Touch) {
        const double xf = nw / static_cast<double>(src_w);
        const double yf = nh / static_cast<double>(src_h);
        const double factor = (s.resize_kind == ResizeKind::Fit) ? std::min(xf, yf) : std::max(xf, yf);
        nw = static_cast<double>(src_w) * factor;
        nh = static_cast<double>(src_h) * factor;
      }
      break;
    case ResizeKind::None:
    case ResizeKind::Scale:
      return;
  }

  *out_w = round_dim(nw);
  *out_h = round_dim(nh);
}

}  // namespace gs

#endif  // GIFSCYTHE_CORE_GIFSICLE_SETTINGS_H
