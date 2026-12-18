# Style 4: C + broken colour at half strength (GK_VARIANT=CD)

- Base is colour test C: side sun, warm light and cool shadows, aerial perspective, detail protection. D's multicoloured strokes are added on top at half strength.
- Terracotta roofs never get lemon strokes.
- On dense facades the strokes are up to 80 % weaker, driven by an edge-density mask.
- The dome's shadow on the roof is a clean, soft rose-cobalt glaze with the tiles showing through.
- One sun for all four frames: azimuth 215°, elevation 30°. At 252° the town in K1 and K3 fell into blue shadow. The cost is that the apse in CHURCH is mostly lit and its faces separate less than in colour-test/CHURCH-A/B.
- Pure C and full D on CHURCH, with the roof fix: CHURCH-C.jpg, CHURCH-D.jpg.

`style2_check.py` (check.txt), failures:
- detail density: K2 8.8, K3 13.0, CHURCH 14.6 (the distance is calmer on purpose, so the target needs retuning);
- paper share: CHURCH 0.216.

Cast hue now passes in all four frames.

Not fixed:
- a pale streak on the slope in K1/K2 and an oval in K2;
- the west part of the town in K1 and K3 is the coolest area of the picture;
- the church's flat blue shadow at the bottom right of CHURCH.

## v2 (current files; v1 kept as *-v1.jpg)

- Owner's choice: C + soft D (GK_VARIANT=CD).
- CHURCH has its own low west sun (252°/30°, switch `GK_CHURCH_SUN=own|shared`), so the faces of the apse and the tower read as separate volumes again. K1–K3 keep the shared sun at 215°/30°.
- Pale streak on the slope in K1/K2 and oval in K2: the hill's brush-cover noise was stretched vertically and in places let bare paper show through. Cover far from the camera is now 1.0; both spots are gone.
- West part of town in K1/K3: warm peach reflected light inside the blue shadows.
- Cast shadows: blue-green passages and warm touches inside the cobalt, so CHURCH's shadow at bottom right is no longer flat.

check: cast hue K2 0.38 and K3 0.36 (deliberately mixed shadows); detail density K2 9.2, K3 11.6, CHURCH 8.8; paper share CHURCH 0.207; ink share CHURCH 0.033 (new with the own sun, not yet checked).
