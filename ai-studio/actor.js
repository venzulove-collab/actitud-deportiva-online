export function actor(x, t, suit, cap, kind) {
  const { PI: pi, cos, sin } = Math;
  const black = "#0c142a",
    navy = "#161f40",
    blue = suit,
    light = "#366de2",
    white = "#fff8ec",
    shade = "#132e83",
    skin = "#e49666";
  function path(d, c, s = black, w = 2.4) {
    let p = new Path2D(d);
    if (c) {
      x.fillStyle = c;
      x.fill(p);
    }
    if (s) {
      x.lineWidth = w;
      x.strokeStyle = s;
      x.lineJoin = "round";
      x.lineCap = "round";
      x.stroke(p);
    }
  }
  function ell(a, b, r, t, c, s = null, w = 2) {
    x.beginPath();
    x.ellipse(a, b, r, t, 0, 0, 2 * pi);
    x.fillStyle = c;
    x.fill();
    if (s) {
      x.lineWidth = w;
      x.strokeStyle = s;
      x.stroke();
    }
  }
  function part(a, b, c, d, fn) {
    x.save();
    x.translate(a, b);
    x.rotate(-Math.atan2(c - a, d - b));
    fn(Math.hypot(c - a, d - b));
    x.restore();
  }
  function skate(t, side, lean, lift) {
    x.save();
    x.rotate(-lean * 0.27);
    x.translate(0, -lift * 2);
    for (let i = 3; i >= 0; i--) {
      let u = i * side * 4.4,
        v = 32 - i * 5;
      ell(u, v, 6.5, 12, "#ccd1da", black, 2.4);
      ell(u + side * 2, v, 3.2, 9, "#7f879b");
      ell(u + side * 2, v, 2.3, 5, black);
      ell(u + side * 2, v + 3 * sin(t * 37 + i), 1.15, 1.8, "#f6c491");
    }
    path("M-8 18 L15 6 L19 15 L4 30 L-6 29 Z", "#636778");
    path(
      "M-14 -5 Q-11 -12 8 -9 L14 0 Q25 4 23 13 L10 21 Q-5 26 -16 20 L-17 10 Z",
      "#202238",
    );
    path("M-14 -3 L6 -5 L12 5 L1 17 L-13 19 Z", "#373d55", null);
    path("M-14 3 L7 0 M-10 15 L8 11", null, "#78839b", 2);
    path("M-13 8 L3 6", null, "#fce2b4", 2.3);
    x.restore();
  }
  function racer(t, X, Y, z, q, whitehat, turn) {
    x.save();
    x.translate(X, Y);
    x.scale(z, z);
    let cyc = t * 2 * pi * (whitehat ? 1.11 : 1.06) + q,
      sw = sin(cyc),
      push = cos(cyc),
      lean = turn + 0.13 * sw,
      hip = 27 * sw + turn * 62,
      hy = -176 - 9 * push * push,
      sh = hip + lean * 132,
      sy = hy - 74 + 4 * push;
    ell(0, 0, 119, 10, "#12213b38");
    let legs = [-1, 1].map((k) => {
      let f = (cyc / (2 * pi) + (k == 1 ? 0.5 : 0) + 3) % 1,
        stance = f < 0.56,
        ph = stance ? f / 0.56 : (f - 0.56) / 0.44,
        off = stance
          ? -(0.5 + 0.5 * cos(ph * pi)) * 20 + 99 * ph ** 1.7
          : 99 - 119 * (ph * ph * (3 - 2 * ph)),
        lift = stance ? 0 : sin(pi * ph),
        ax = k * (17 + off) + hip * 0.42,
        ay = -44 - 38 * lift,
        hx = hip + 22 * k,
        ky = hy + 41 + 19 * Math.abs(off / 105),
        kx = hx * 0.41 + ax * 0.59 + k * 16 + lean * 28;
      return { k, ax, ay, hx, ky, kx, lift };
    });
    for (let { ax, ay, lift } of legs)
      ell(ax, 2, 21, 4, "rgba(10,20,48," + (0.66 - 0.42 * lift) + ")");
    for (let { k, ax, ay, hx, kx, ky, lift } of legs.sort(
      (a, b) => a.lift - b.lift,
    )) {
      part(kx, ky, ax, ay, (L) => {
        x.scale(k, L / 103);
        path(
          "M-16 -8 Q-22 13 -17 29 Q-20 51 -9 73 L-8 103 L10 103 Q9 79 16 58 Q24 38 16 15 L15 -7 Z",
          skin,
        );
        path(
          "M-16 0 Q-7 26 -11 43 L-4 72 L0 95 L-7 99 Q-8 75 -13 59 Q-20 41 -16 27 Z",
          "#ac5541",
          null,
        );
        path("M10 28 Q17 34 10 56 L6 65", null, "#ffbf87", 3);
        path("M-11 78 Q0 82 12 78 L11 104 L-10 104 Z", "#e6e6eb");
        path("M-9 85 L9 85", null, shade, 2);
      });
      x.save();
      x.translate(ax, ay);
      x.scale(k, 1);
      skate(t, 1, lean * k, lift);
      x.restore();
      part(hx, hy + 1, kx, ky, (L) => {
        x.scale(k, L / 76);
        path("M-23 -10 Q-38 10 -17 72 L17 76 Q33 24 23 -10 Z", navy);
        path("M10 0 L22 1 Q31 21 18 59 L12 60 Q21 34 10 0", "#34416c", null);
        path("M20 3 Q27 32 16 61", null, white, 5);
        path("M-19 53 L20 58 L17 73 L-16 69 Z", blue);
        path("M-18 54 L19 59", null, white, 4);
      });
    }
    x.save();
    x.translate(hip, hy);
    x.rotate(lean * 0.23);
    path(
      "M-49 -25 Q-60 8 -36 22 Q-13 30 0 12 Q18 29 39 20 Q60 3 47 -26 Z",
      navy,
    );
    path(
      "M-41 -9 Q-23 -22 11 -15 L40 -20 Q12 -1 2 9 Q-16 -4 -41 -9",
      "#283659",
      null,
    );
    path("M-46 -22 Q0 -9 46 -22 L46 -16 Q0 -1 -47 -17 Z", white, null);
    x.restore();
    for (let k of [-1, 1]) {
      let swing = k * push,
        ex = sh + k * (65 + 22 * (1 - swing)),
        ey = sy + 34 + 23 * swing,
        wx = ex + k * (-4 - 30 * swing),
        wy = ey + 26 + 43 * swing;
      part(sh + k * 41, sy, ex, ey, (L) => {
        x.scale(k, L / 67);
        path("M-13 0 Q-12 -13 8 -10 L14 2 L11 66 Q0 76 -11 67 Z", blue);
        path("M6 -1 L10 53", null, light, 5);
      });
      part(ex, ey, wx, wy, (L) => {
        x.scale(k, L / 58);
        path("M-11 -2 Q0 -12 11 -3 L8 58 L-8 58 Q-15 25 -11 -2 Z", shade);
        path("M-3 1 L3 2 L6 48 L-2 48 Z", blue, null);
        path("M-6 57 L6 57 L9 68 L5 83 Q0 89 -4 82 L-8 68 Z", skin);
        path("M-8 50 L8 50 L8 63 L-7 63 Z", black);
      });
    }
    part(sh, sy, hip, hy - 20, (L) => {
      x.scale(1, L / 62);
      path(
        "M-17 -18 Q-54 -19 -59 4 L-49 30 L-45 60 Q-2 78 46 61 L52 27 L59 5 Q53 -17 15 -18 Z",
        blue,
      );
      path("M-56 3 Q-40 -21 8 -13 Q-35 -4 -29 30 Q-47 15 -56 3", light, null);
      path(
        "M-40 24 Q-14 52 36 30 L20 47 L43 39 L44 60 Q10 70 -43 59 L-44 39 L-24 49 Z",
        shade,
        null,
      );
      path("M-49 9 Q-45 33 -41 58 M49 9 Q45 33 41 58", null, "#e3eaff", 3);
      path("M-50 -9 Q-30 -19 -24 -16", null, "#ffc797", 3);
    });
    x.save();
    x.translate(sh + lean * 33, sy - 24);
    x.rotate(lean * 0.51);
    path("M-23 -5 L-18 16 Q0 30 18 15 L24 -6 Z", "#693c38");
    ell(0, 1, 23, 19, "#171626");
    ell(-24, 0, 4, 8, skin, black);
    ell(24, 0, 4, 8, skin, black);
    path("M-29 -4 Q-32 -39 0 -40 Q32 -39 29 -4 L20 6 L-20 6 Z", cap);
    path(
      "M-29 -4 Q-4 1 28 -7 L21 6 L-21 6 Z",
      whitehat ? "#9995a4" : shade,
      null,
    );
    for (let k of [-2, -1, 0, 1, 2]) {
      x.save();
      x.translate(k * 10, -22);
      x.rotate(k * 0.155);
      ell(0, 0, 2.8, 12 - Math.abs(k), black);
      x.restore();
    }
    path("M-25 -24 Q-19 -36 0 -38", null, "#ffe49f", 2.6);
    path("M-12 6 L12 6", null, "#151523", 5);
    x.restore();
    x.restore();
  }
  x.save();
  x.translate(x.canvas.width * 0.5, x.canvas.height * 0.83);
  let sc = Math.min(x.canvas.width / 480, x.canvas.height / 440);
  x.scale(sc, sc);
  if (kind === "jump") x.translate(0, -58 * Math.max(0, sin(t * 6.283)));
  racer(
    t * (kind === "run" ? 1.52 : 1),
    0,
    0,
    1,
    0,
    false,
    kind === "run" ? 0.21 : 0.05,
  );
  x.restore();
}
