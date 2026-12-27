#!/usr/bin/env bash
# Depo kökünden çalışır; ekran görüntüleri ve günlük sonuc/ altına düşer.
set -u
mkdir -p sonuc
(cd backend && python tests/sahte_sunucu.py > ../sonuc/sunucu.log 2>&1) &
adb install -r frontend/android/app/build/outputs/apk/release/app-release.apk || exit 1
adb shell cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton || true
adb logcat -c
(cd sonuc && "$HOME/.maestro/bin/maestro" test --debug-output maestro ../frontend/tests/telefon/akis.yaml)
code=$?
adb exec-out screencap -p > sonuc/son.png
adb logcat -d > sonuc/logcat.txt
if grep -E "FATAL EXCEPTION|ReactNativeJS.*(Error|Exception)" sonuc/logcat.txt; then echo "Uygulamada hata var"; code=1; fi
exit $code
