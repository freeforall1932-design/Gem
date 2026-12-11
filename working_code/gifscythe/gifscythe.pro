# gifscythe.pro - qmake project for the Gifscythe Qt6 GUI (secondary to CMake).
#
# Preferred build path is CMake (see CMakeLists.txt / build.sh --all) — and since
# GS-210 (S37) build.sh dispatches CMake FIRST, falling back to qmake only when
# CMake is unavailable or fails.
# This .pro is kept for environments that only have qmake.
#
#   qmake6 gifscythe.pro && make
#
# The engine control layer (src/core/) is header-only and shared via INCLUDEPATH.
# The gifsicle engine binary is produced by scripts/build_engine.sh (subprocess).

QT += widgets
CONFIG += c++17
# GUI subsystem on Windows: do not create a console when the app is launched
# by double-click. The engine child is hidden separately by QProcess.
win32:CONFIG += windows
TARGET = gifscythe
TEMPLATE = app

# Version is informational here; runtime uses src/core/version.h (from VERSION.md).
# GS-210 (S37): this line cannot drift silently — tests/test_build_options.py
# parses it and VERSION.md and fails when they disagree (with a mutation leg that
# proves the guard bites). qmake is the FALLBACK build path: build.sh tries CMake first.
VERSION = 0.2.0

SOURCES += \
    src/qtui/main.cpp \
    src/qtui/MainWindow.cpp \
    src/qtui/SettingsPanel.cpp \
    src/qtui/PreviewPanel.cpp

HEADERS += \
    src/qtui/MainWindow.h \
    src/qtui/DropListWidget.h \
    src/qtui/SettingsPanel.h \
    src/qtui/PreviewPanel.h \
    src/core/GifFacts.h \
    src/core/GifsicleSettings.h \
    src/core/GifsicleCommand.h \
    src/core/SettingsIO.h \
    src/core/EngineLocator.h \
    src/core/InputAdmission.h \
    src/core/NameTemplate.h \
    src/core/Collision.h \
    src/core/MediaFormat.h \
    src/core/FfmpegLocator.h \
    src/core/FfmpegCommand.h \
    src/core/OutputVerify.h \
    src/core/OutputName.h \
    src/core/OutputPlan.h \
    src/core/Validate.h \
    src/core/ExplodeVerify.h \
    src/core/WinUnicode.h \
    src/core/version.h

INCLUDEPATH += src
