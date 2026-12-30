#!/usr/bin/env python3
"""Generate the DJI D-Log M LUTs in .assets/luts/dji (the LUT library repo).

The DJI Osmo Action 5 Pro records D-Log M as 10-bit HEVC tagged plain bt709,
so nothing in the file says it is log: it just looks grey (wide luma spread
of ~750/1023, saturation ~27-40 where a normal clip sits ~55). A creative LUT
built for Rec.709 (the film stocks, Kodak 2383) on top of that blows out the
road and looks washed out. These convert first:

  dlogm_to_709      S-curve contrast + saturation: log back to a normal picture
  dlogm_cinematic   the same, then the warm basics/cinematic grade
  dlogm_cool        the same, then basics/cool
  dlogm_<stock>     film stocks (2383, Portra, Velvia, Classic Chrome, Acros),
                    each fed the log the way it looked best

Each chain is an ffmpeg filter string, run over a HALD identity image and
written out as a 36^3 .cube, so AVE applies it as one ordinary LUT.
An approximation, not DJI's official LUT; swap in DJI's when it is downloaded.

Run: python src/server/scripts/generate-dlogm-luts.py
"""
import struct
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / ".assets" / "luts" / "dji"
LEVEL = 6  # HALD level 6 -> a 36^3 cube (the usual 33 is not a HALD size)

NORMALISE = "curves=all='0/0 0.15/0.04 0.4/0.33 0.7/0.8 0.92/0.98 1/1',eq=saturation=1.8:gamma=0.97"
# A lighter lift for the film stocks: they expect flat input, so they only need
# the log's grey taken out, not a full conversion.
LIFT = "curves=all='0/0 0.12/0.06 0.45/0.42 0.8/0.85 1/1',eq=saturation=1.25"
FILM = ROOT / ".assets" / "luts" / "film-luts" / "luts"
BASICS = ROOT / ".assets" / "luts" / "basics"  # from generate-basic-luts.py
CHAINS = {
    "dlogm_to_709": NORMALISE,
    "dlogm_cinematic": f"{NORMALISE},lut3d=file={BASICS / 'cinematic.cube'}",
    "dlogm_cool": f"{NORMALISE},lut3d=file={BASICS / 'cool.cube'}",
    # Film stocks, picked on a D-Log M highway frame: some read best straight
    # on the log, some after the lift.
    "dlogm_kodak_2383": f"lut3d=file={FILM / 'print/kodak_2383_cuspclip.cube'}",
    "dlogm_portra_400": f"lut3d=file={FILM / 'negative_new/kodak_portra_400.cube'}",
    "dlogm_velvia_50": f"{LIFT},lut3d=file={FILM / 'colorslide/fuji_velvia_50.cube'}",
    "dlogm_classic_chrome": f"{LIFT},lut3d=file={FILM / 'fujixtransiii/fuji_xtrans_iii_classic_chrome.cube'}",
    "dlogm_acros": f"{LIFT},lut3d=file={FILM / 'bw/fuji_neopan_acros_100.cube'}",
}


def bake(name, chain):
    n = LEVEL * LEVEL
    side = LEVEL ** 3
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "hald.rgb48"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"haldclutsrc=level={LEVEL}",
                        "-frames:v", "1", "-vf", f"format=rgb48le,{chain},format=rgb48le",
                        "-f", "rawvideo", "-pix_fmt", "rgb48le", str(raw)], check=True)
        data = raw.read_bytes()
    assert len(data) == side * side * 6, len(data)
    vals = struct.unpack(f"<{side * side * 3}H", data)
    lines = [f'TITLE "{name}"', f"LUT_3D_SIZE {n}", ""]
    # A HALD image and a .cube both run red fastest, then green, then blue.
    for i in range(n ** 3):
        r, g, b = vals[i * 3: i * 3 + 3]
        lines.append(f"{r / 65535:.6f} {g / 65535:.6f} {b / 65535:.6f}")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.cube").write_text("\n".join(lines) + "\n")
    print(OUT / f"{name}.cube")


if __name__ == "__main__":
    for name, chain in CHAINS.items():
        bake(name, chain)
