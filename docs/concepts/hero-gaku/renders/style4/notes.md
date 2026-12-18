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
